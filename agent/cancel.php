<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
require_method('POST');
$agent = require_role('agent');
$agentId = $agent['id'];

$body = read_json_body();
verify_csrf($body);

$paymentId = (int)($body['paymentId'] ?? 0);
if ($paymentId <= 0) {
    json_error('Payment ID is required.', 422);
}

$pdo = db();
$stmt = $pdo->prepare('SELECT * FROM payment WHERE payment_id = :id LIMIT 1');
$stmt->execute([':id' => $paymentId]);
$payment = $stmt->fetch();

if (!$payment) {
    json_error('Payment not found.', 404);
}
if ((int)$payment['collected_by_agent_id'] !== $agentId) {
    json_error('Access denied: you cannot cancel another agent’s collection.', 403);
}
if ($payment['status'] !== 'Pending') {
    json_error('Only pending collections awaiting remittance can be cancelled.', 409);
}

$pdo->beginTransaction();
try {
    $del = $pdo->prepare("DELETE FROM payment WHERE payment_id = :id AND collected_by_agent_id = :aid AND status = 'Pending'");
    $del->execute([':id' => $paymentId, ':aid' => $agentId]);

    // Remove unread pending notification linked to this cancelled payment if any
    $delNotif = $pdo->prepare("DELETE FROM notification WHERE recipient_role = 'admin' AND type = 'pending_remittance' AND reference_id = :pid");
    $delNotif->execute([':pid' => $paymentId]);

    audit_log($pdo, 'agent', $agentId, 'AGENT_CANCEL_PAYMENT', 'payment', $paymentId, [
        'holderId' => (int)$payment['planholder_id'],
        'month' => $payment['month_covered'],
        'amount' => (float)$payment['amount'],
    ]);

    $pdo->commit();
    json_response(['ok' => true]);
} catch (Throwable $e) {
    $pdo->rollBack();
    json_error('Failed to cancel pending collection: ' . $e->getMessage(), 500);
}
