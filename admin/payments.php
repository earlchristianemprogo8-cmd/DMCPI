<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
$method = require_method('POST', 'PUT');
$admin = require_role('admin');
$body = read_json_body();
verify_csrf($body);

$pdo = db();

if ($method === 'POST') {
    $holderId = (int)($body['holderId'] ?? 0);
    $month = trim((string)($body['month'] ?? ''));
    $date = trim((string)($body['date'] ?? APP_TODAY));
    $amount = (float)($body['amount'] ?? 0);
    $agentId = (int)($body['agentId'] ?? 0);
    $receiptNo = trim((string)($body['ref'] ?? ''));
    $note = trim((string)($body['note'] ?? ''));

    if ($holderId <= 0 || !preg_match('/^\d{4}-\d{2}$/', $month) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
        json_error('Valid plan holder, month, and payment date are required.', 422);
    }
    if ($amount <= 0) {
        json_error('Payment amount must be greater than zero.', 422);
    }
    if ($receiptNo === '') {
        json_error('Receipt / OR number is required.', 422);
    }

    $hStmt = $pdo->prepare('SELECT planholder_id, agent_id FROM plan_holder WHERE planholder_id = :id');
    $hStmt->execute([':id' => $holderId]);
    $holder = $hStmt->fetch();
    if (!$holder) {
        json_error('Plan holder not found.', 404);
    }
    if ($agentId > 0) {
        $agChk = $pdo->prepare('SELECT is_active FROM agent WHERE agent_id = :aid LIMIT 1');
        $agChk->execute([':aid' => $agentId]);
        $agRow = $agChk->fetch();
        if (!$agRow || !(bool)$agRow['is_active']) {
            json_error('Selected agent is inactive and cannot be chosen for new collections.', 422);
        }
    } else {
        $agentId = (int)$holder['agent_id'];
    }

    $dupStmt = $pdo->prepare(
        "SELECT payment_id, status FROM payment WHERE planholder_id = :hid AND month_covered = :m AND status IN ('Paid', 'Pending') LIMIT 1"
    );
    $dupStmt->execute([':hid' => $holderId, ':m' => $month]);
    if ($dup = $dupStmt->fetch()) {
        json_error("Month $month already has a {$dup['status']} payment record.", 409);
    }

    $pdo->beginTransaction();
    try {
        $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(payment_id), 0) + 1 FROM payment')->fetchColumn();
        $code = sprintf('PAY-%05d', $nextNum);

        $ins = $pdo->prepare(
            "INSERT INTO payment (payment_code, planholder_id, month_covered, payment_date, amount, receipt_no, status, collected_by_agent_id, admin_id, note, date_recorded)
             VALUES (:code, :hid, :month, :pdate, :amt, :ref, 'Paid', :agent, :admin, :note, NOW())
             RETURNING payment_id"
        );
        $ins->execute([
            ':code' => $code,
            ':hid' => $holderId,
            ':month' => $month,
            ':pdate' => $date,
            ':amt' => $amount,
            ':ref' => $receiptNo,
            ':agent' => $agentId,
            ':admin' => $admin['id'],
            ':note' => $note !== '' ? $note : null,
        ]);
        $pid = (int)$ins->fetchColumn();

        $derived = recompute_and_sync_holder($pdo, $holderId, "Direct admin payment recorded ($code for $month)");
        audit_log($pdo, 'admin', $admin['id'], 'ADMIN_RECORD_PAYMENT', 'payment', $pid, [
            'holderId' => $holderId,
            'month' => $month,
            'amount' => $amount,
            'receiptNo' => $receiptNo,
        ]);

        $pdo->commit();
        json_response(['id' => $pid, 'code' => $code, 'streak' => $derived['streak']], 201);
    } catch (Throwable $e) {
        $pdo->rollBack();
        json_error('Failed to record payment: ' . $e->getMessage(), 500);
    }
}

// PUT: Edit existing Paid payment
$paymentId = (int)($body['id'] ?? 0);
$date = trim((string)($body['date'] ?? ''));
$amount = (float)($body['amount'] ?? 0);
$agentId = (int)($body['agentId'] ?? 0);
$receiptNo = trim((string)($body['ref'] ?? ''));
$note = trim((string)($body['note'] ?? ''));

if ($paymentId <= 0 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date) || $amount <= 0) {
    json_error('Valid payment ID, date, and amount are required.', 422);
}

$stmt = $pdo->prepare('SELECT * FROM payment WHERE payment_id = :id LIMIT 1');
$stmt->execute([':id' => $paymentId]);
$existing = $stmt->fetch();
if (!$existing) {
    json_error('Payment record not found.', 404);
}

$pdo->beginTransaction();
try {
    $upd = $pdo->prepare(
        'UPDATE payment
         SET payment_date = :pdate,
             amount = :amt,
             collected_by_agent_id = :agent,
             receipt_no = :ref,
             note = :note
         WHERE payment_id = :id'
    );
    $upd->execute([
        ':pdate' => $date,
        ':amt' => $amount,
        ':agent' => $agentId > 0 ? $agentId : $existing['collected_by_agent_id'],
        ':ref' => $receiptNo !== '' ? $receiptNo : null,
        ':note' => $note !== '' ? $note : null,
        ':id' => $paymentId,
    ]);

    recompute_and_sync_holder($pdo, (int)$existing['planholder_id'], "Payment {$existing['payment_code']} updated by Admin");
    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_EDIT_PAYMENT', 'payment', $paymentId, [
        'amount' => $amount,
        'date' => $date,
        'receiptNo' => $receiptNo,
    ]);

    $pdo->commit();
    json_response(['ok' => true]);
} catch (Throwable $e) {
    $pdo->rollBack();
    json_error('Failed to update payment: ' . $e->getMessage(), 500);
}
