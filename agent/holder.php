<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET');
$agent = require_role('agent');
$agentId = $agent['id'];

$holderId = (int)($_GET['id'] ?? 0);
if ($holderId <= 0) {
    json_error('Plan holder ID is required.', 422);
}

$pdo = db();
$stmt = $pdo->prepare('SELECT * FROM plan_holder WHERE planholder_id = :id LIMIT 1');
$stmt->execute([':id' => $holderId]);
$h = $stmt->fetch();
if (!$h) {
    json_error('Plan holder not found.', 404);
}
if ((int)$h['agent_id'] !== $agentId) {
    audit_log($pdo, 'agent', $agentId, 'AGENT_FORBIDDEN_HOLDER_ACCESS', 'plan_holder', $holderId);
    json_error('Access denied: this plan holder is not assigned to your account.', 403);
}

$payStmt = $pdo->prepare(
    'SELECT * FROM payment WHERE planholder_id = :id ORDER BY month_covered ASC, payment_id DESC'
);
$payStmt->execute([':id' => $holderId]);
$payments = $payStmt->fetchAll();

$d = derive_holder_ledger($h, $payments);

// Limited agent ledger view (no vault documents, income, or other agents' data)
$rows = array_map(static function (array $r): array {
    $p = $r['payment'];
    $rej = $r['rejectedPayment'];
    return [
        'month' => $r['month'],
        'status' => $r['status'],
        'payment' => $p ? [
            'id' => (int)$p['payment_id'],
            'code' => $p['payment_code'],
            'date' => $p['payment_date'],
            'month' => $p['month_covered'],
            'amount' => (float)$p['amount'],
            'ref' => $p['receipt_no'],
            'status' => $p['status'],
            'note' => $p['note'],
            'rejectionReason' => $p['rejection_reason'],
        ] : null,
        'rejectedPayment' => $rej ? [
            'id' => (int)$rej['payment_id'],
            'code' => $rej['payment_code'],
            'date' => $rej['payment_date'],
            'amount' => (float)$rej['amount'],
            'reason' => $rej['rejection_reason'],
        ] : null,
    ];
}, $d['rows']);

json_response([
    'holder' => [
        'id' => (int)$h['planholder_id'],
        'holderNo' => $h['plan_holder_no'],
        'name' => trim($h['first_name'] . ' ' . $h['surname']),
        'planName' => $h['plan_name_snapshot'],
        'monthlyPremium' => (float)$h['monthly_premium_snapshot'],
        'regDate' => $h['registration_date'],
    ],
    'derived' => [
        'streak' => $d['streak'],
        'required' => $d['required'],
        'completed' => $d['completed'],
        'lapsed' => $d['lapsed'],
        'planStatus' => $d['planStatus'],
        'paymentStatus' => $d['paymentStatus'],
        'contestStatus' => $d['contestStatus'],
        'lastPaymentDate' => $d['lastPayment']['payment_date'] ?? null,
        'nextPayment' => $d['nextPayment'],
        'rows' => $rows,
    ],
]);
