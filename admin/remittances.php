<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
$method = require_method('GET', 'POST');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    $pendingStmt = $pdo->query(
        "SELECT p.*, h.plan_holder_no, h.first_name, h.surname, h.plan_name_snapshot,
                a.agent_id AS a_id, a.agent_code, a.name AS agent_name, a.contact AS agent_contact
         FROM payment p
         JOIN plan_holder h ON h.planholder_id = p.planholder_id
         JOIN agent a ON a.agent_id = COALESCE(p.collected_by_agent_id, h.agent_id)
         WHERE p.status = 'Pending'
         ORDER BY a.name ASC, p.payment_date ASC, p.payment_id ASC"
    );
    $rows = $pendingStmt->fetchAll();

    $groups = [];
    foreach ($rows as $r) {
        $aid = (int)$r['a_id'];
        if (!isset($groups[$aid])) {
            $groups[$aid] = [
                'agentId' => $aid,
                'agentCode' => $r['agent_code'],
                'agentName' => $r['agent_name'],
                'agentContact' => $r['agent_contact'],
                'expectedTotal' => 0.0,
                'count' => 0,
                'payments' => [],
            ];
        }
        $amt = (float)$r['amount'];
        $groups[$aid]['expectedTotal'] += $amt;
        $groups[$aid]['count']++;
        $groups[$aid]['payments'][] = [
            'id' => (int)$r['payment_id'],
            'code' => $r['payment_code'],
            'holderId' => (int)$r['planholder_id'],
            'holderNo' => $r['plan_holder_no'],
            'holderName' => trim($r['first_name'] . ' ' . $r['surname']),
            'planName' => $r['plan_name_snapshot'],
            'month' => $r['month_covered'],
            'paymentDate' => $r['payment_date'],
            'amount' => $amt,
            'receiptNo' => $r['receipt_no'],
            'note' => $r['note'],
            'createdAt' => $r['created_at'],
        ];
    }

    $historyStmt = $pdo->query(
        'SELECT r.*, a.name AS agent_name, a.agent_code, ad.full_name AS admin_name,
                COUNT(p.payment_id) AS payment_count
         FROM remittance r
         JOIN agent a ON a.agent_id = r.agent_id
         JOIN admin ad ON ad.admin_id = r.admin_id
         LEFT JOIN payment p ON p.remittance_id = r.remittance_id
         GROUP BY r.remittance_id, a.name, a.agent_code, ad.full_name
         ORDER BY r.created_at DESC, r.remittance_id DESC
         LIMIT 25'
    );
    $history = array_map(static fn(array $r): array => [
        'id' => (int)$r['remittance_id'],
        'referenceNo' => $r['reference_no'],
        'agentId' => (int)$r['agent_id'],
        'agentCode' => $r['agent_code'],
        'agentName' => $r['agent_name'],
        'adminName' => $r['admin_name'],
        'remittanceDate' => $r['remittance_date'],
        'expectedAmount' => (float)$r['expected_amount'],
        'totalAmount' => (float)$r['total_amount'],
        'paymentCount' => (int)$r['payment_count'],
        'remarks' => $r['remarks'],
        'createdAt' => $r['created_at'],
    ], $historyStmt->fetchAll());

    json_response([
        'groups' => array_values($groups),
        'totalPendingCount' => count($rows),
        'history' => $history,
    ]);
}

// POST: Accept or Reject pending agent collections
$body = read_json_body();
verify_csrf($body);

$action = trim((string)($body['action'] ?? ''));

if ($action === 'accept') {
    $agentId = (int)($body['agentId'] ?? 0);
    $paymentIds = array_values(array_unique(array_filter(array_map('intval', (array)($body['paymentIds'] ?? [])))));
    $remittanceDate = trim((string)($body['remittanceDate'] ?? APP_TODAY));
    $actualCash = isset($body['actualCash']) ? (float)$body['actualCash'] : null;
    $remarks = trim((string)($body['remarks'] ?? ''));

    if ($agentId <= 0 || count($paymentIds) === 0 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $remittanceDate)) {
        json_error('Select an agent, at least one pending payment, and a valid remittance date.', 422);
    }

    $placeholders = implode(',', array_fill(0, count($paymentIds), '?'));
    $stmt = $pdo->prepare(
        "SELECT p.*, h.first_name, h.surname, h.agent_id AS holder_agent_id
         FROM payment p
         JOIN plan_holder h ON h.planholder_id = p.planholder_id
         WHERE p.payment_id IN ($placeholders)
           AND p.status = 'Pending'
           AND COALESCE(p.collected_by_agent_id, h.agent_id) = ?"
    );
    $stmt->execute([...$paymentIds, $agentId]);
    $selected = $stmt->fetchAll();

    if (count($selected) !== count($paymentIds)) {
        json_error('Some selected payments are no longer pending or do not belong to this agent.', 409);
    }

    $expectedTotal = array_reduce($selected, static fn(float $acc, array $p): float => $acc + (float)$p['amount'], 0.0);
    $cashReceived = $actualCash ?? $expectedTotal;

    if (abs($cashReceived - $expectedTotal) > 0.009 && $remarks === '') {
        json_error('Actual cash received differs from expected total. Please enter a remark before confirming.', 422);
    }

    $pdo->beginTransaction();
    try {
        $nextRem = (int)$pdo->query('SELECT COALESCE(MAX(remittance_id), 0) + 1 FROM remittance')->fetchColumn();
        $refNo = sprintf('REM-%s-%04d', str_replace('-', '', substr($remittanceDate, 0, 7)), $nextRem);

        $insRem = $pdo->prepare(
            'INSERT INTO remittance (reference_no, agent_id, admin_id, remittance_date, expected_amount, total_amount, remarks)
             VALUES (:ref, :agent, :admin, :rdate, :exp, :tot, :rem)
             RETURNING remittance_id'
        );
        $insRem->execute([
            ':ref' => $refNo,
            ':agent' => $agentId,
            ':admin' => $admin['id'],
            ':rdate' => $remittanceDate,
            ':exp' => round($expectedTotal, 2),
            ':tot' => round($cashReceived, 2),
            ':rem' => $remarks,
        ]);
        $remittanceId = (int)$insRem->fetchColumn();

        $updPay = $pdo->prepare(
            "UPDATE payment
             SET status = 'Paid',
                 admin_id = :admin,
                 remittance_id = :rem_id,
                 date_recorded = NOW(),
                 receipt_no = COALESCE(NULLIF(receipt_no, ''), :fallback_ref)
             WHERE payment_id = :pid"
        );

        $affectedHolders = [];
        foreach ($selected as $idx => $p) {
            $pid = (int)$p['payment_id'];
            $hid = (int)$p['planholder_id'];
            $affectedHolders[$hid] = true;
            $updPay->execute([
                ':admin' => $admin['id'],
                ':rem_id' => $remittanceId,
                ':fallback_ref' => sprintf('%s-%02d', $refNo, $idx + 1),
                ':pid' => $pid,
            ]);
        }

        foreach (array_keys($affectedHolders) as $hid) {
            recompute_and_sync_holder($pdo, (int)$hid, "Remittance $refNo accepted by Admin");
        }

        create_notification(
            $pdo,
            'agent',
            $agentId,
            'remittance_accepted',
            sprintf(
                'Admin accepted your remittance %s (%d payment%s, ₱%s).',
                $refNo,
                count($selected),
                count($selected) === 1 ? '' : 's',
                number_format($cashReceived, 2)
            ),
            $remittanceId
        );

        audit_log($pdo, 'admin', $admin['id'], 'ADMIN_ACCEPT_REMITTANCE', 'remittance', $remittanceId, [
            'agentId' => $agentId,
            'paymentIds' => $paymentIds,
            'expectedTotal' => $expectedTotal,
            'actualCash' => $cashReceived,
            'remarks' => $remarks,
        ]);

        $pdo->commit();
        json_response([
            'ok' => true,
            'remittanceId' => $remittanceId,
            'referenceNo' => $refNo,
            'acceptedCount' => count($selected),
        ]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_error('Failed to accept remittance: ' . $e->getMessage(), 500);
    }
}

if ($action === 'reject') {
    $paymentIds = array_values(array_unique(array_filter(array_map('intval', (array)($body['paymentIds'] ?? [$body['paymentId'] ?? 0])))));
    $reason = trim((string)($body['reason'] ?? ''));

    if (count($paymentIds) === 0) {
        json_error('Select at least one pending payment to reject.', 422);
    }
    if ($reason === '') {
        json_error('A rejection reason is required.', 422);
    }
    if (mb_strlen($reason, 'UTF-8') > 100) {
        $reason = mb_substr($reason, 0, 100, 'UTF-8');
    }

    $placeholders = implode(',', array_fill(0, count($paymentIds), '?'));
    $stmt = $pdo->prepare(
        "SELECT p.*, h.first_name, h.surname, h.agent_id AS holder_agent_id
         FROM payment p
         JOIN plan_holder h ON h.planholder_id = p.planholder_id
         WHERE p.payment_id IN ($placeholders) AND p.status = 'Pending'"
    );
    $stmt->execute($paymentIds);
    $rows = $stmt->fetchAll();

    if (count($rows) === 0) {
        json_error('No matching pending payments found.', 404);
    }

    $pdo->beginTransaction();
    try {
        $upd = $pdo->prepare(
            "UPDATE payment
             SET status = 'Rejected',
                 rejection_reason = :reason,
                 admin_id = :admin,
                 date_recorded = NOW()
             WHERE payment_id = :pid"
        );
        foreach ($rows as $r) {
            $pid = (int)$r['payment_id'];
            $agentId = (int)($r['collected_by_agent_id'] ?? $r['holder_agent_id']);
            $holderName = trim($r['first_name'] . ' ' . $r['surname']);
            $upd->execute([
                ':reason' => $reason,
                ':admin' => $admin['id'],
                ':pid' => $pid,
            ]);

            create_notification(
                $pdo,
                'agent',
                $agentId,
                'payment_rejected',
                sprintf(
                    'Payment for %s (%s, ₱%s) was rejected: %s',
                    $holderName,
                    format_month_label((string)$r['month_covered']),
                    number_format((float)$r['amount'], 2),
                    $reason
                ),
                (int)$r['planholder_id']
            );

            audit_log($pdo, 'admin', $admin['id'], 'ADMIN_REJECT_PAYMENT', 'payment', $pid, [
                'holderId' => (int)$r['planholder_id'],
                'agentId' => $agentId,
                'reason' => $reason,
            ]);
        }

        $pdo->commit();
        json_response(['ok' => true, 'rejectedCount' => count($rows)]);
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_error('Failed to reject payment: ' . $e->getMessage(), 500);
    }
}

json_error('Invalid remittance action.', 422);
