<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('POST');
$agent = require_role('agent');
$agentId = $agent['id'];

$body = read_json_body();
verify_csrf($body);

$holderId = (int)($body['holderId'] ?? 0);
$month = trim((string)($body['month'] ?? APP_CUR_MONTH));
$paymentDate = trim((string)($body['paymentDate'] ?? APP_TODAY));
$amount = (float)($body['amount'] ?? 0);
$receiptNo = trim((string)($body['receiptNo'] ?? ''));
$note = trim((string)($body['note'] ?? ''));

if ($holderId <= 0 || !preg_match('/^\d{4}-\d{2}$/', $month) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $paymentDate)) {
    json_error('Valid plan holder, due month, and collection date are required.', 422);
}
if ($amount <= 0) {
    json_error('Collected amount must be greater than zero.', 422);
}

$pdo = db();
$hStmt = $pdo->prepare('SELECT planholder_id, agent_id, first_name, surname FROM plan_holder WHERE planholder_id = :id LIMIT 1');
$hStmt->execute([':id' => $holderId]);
$holder = $hStmt->fetch();

if (!$holder) {
    json_error('Plan holder not found.', 404);
}
if ((int)$holder['agent_id'] !== $agentId) {
    audit_log($pdo, 'agent', $agentId, 'AGENT_FORBIDDEN_COLLECT', 'plan_holder', $holderId);
    json_error('Access denied: you can only collect payments for your assigned plan holders.', 403);
}

$dupStmt = $pdo->prepare(
    "SELECT payment_id, status FROM payment WHERE planholder_id = :hid AND month_covered = :m AND status IN ('Paid', 'Pending') LIMIT 1"
);
$dupStmt->execute([':hid' => $holderId, ':m' => $month]);
if ($dup = $dupStmt->fetch()) {
    json_error("Month $month already has a {$dup['status']} payment.", 409);
}

$pdo->beginTransaction();
try {
    $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(payment_id), 0) + 1 FROM payment')->fetchColumn();
    $code = sprintf('PAY-%05d', $nextNum);

    // Saved as Pending (admin_id = NULL); does NOT update streak/contestability until admin accepts remittance
    $ins = $pdo->prepare(
        "INSERT INTO payment (payment_code, planholder_id, month_covered, payment_date, amount, receipt_no, status, collected_by_agent_id, admin_id, note)
         VALUES (:code, :hid, :month, :pdate, :amt, :ref, 'Pending', :agent, NULL, :note)
         RETURNING payment_id"
    );
    $ins->execute([
        ':code' => $code,
        ':hid' => $holderId,
        ':month' => $month,
        ':pdate' => $paymentDate,
        ':amt' => round($amount, 2),
        ':ref' => $receiptNo !== '' ? $receiptNo : null,
        ':agent' => $agentId,
        ':note' => $note !== '' ? $note : null,
    ]);
    $pid = (int)$ins->fetchColumn();

    $holderName = trim($holder['first_name'] . ' ' . $holder['surname']);
    create_notification(
        $pdo,
        'admin',
        null,
        'pending_remittance',
        sprintf(
            'Agent %s collected ₱%s from %s for %s, awaiting remittance.',
            $agent['name'],
            number_format($amount, 2),
            $holderName,
            format_month_label($month)
        ),
        $pid
    );

    audit_log($pdo, 'agent', $agentId, 'AGENT_MARK_PAID', 'payment', $pid, [
        'holderId' => $holderId,
        'month' => $month,
        'amount' => $amount,
        'receiptNo' => $receiptNo,
    ]);

    $pdo->commit();
    json_response([
        'id' => $pid,
        'code' => $code,
        'status' => 'Pending',
    ], 201);
} catch (Throwable $e) {
    $pdo->rollBack();
    json_error('Failed to record agent collection: ' . $e->getMessage(), 500);
}
