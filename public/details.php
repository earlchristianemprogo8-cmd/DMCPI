<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET');

start_secure_session();
$holderId = (int)($_GET['id'] ?? 0);
$verified = $_SESSION['public_verified'] ?? null;

if (
    !is_array($verified)
    || (int)($verified['holder_id'] ?? 0) !== $holderId
    || (int)($verified['expires_at'] ?? 0) <= time()
) {
    unset($_SESSION['public_verified']);
    json_error('Verification required or your 5-minute lookup session has expired.', 401);
}

$pdo = db();
$stmt = $pdo->prepare('SELECT * FROM plan_holder WHERE planholder_id = :id LIMIT 1');
$stmt->execute([':id' => $holderId]);
$holder = $stmt->fetch();
if (!$holder) {
    unset($_SESSION['public_verified']);
    json_error('Record not found.', 404);
}

$payStmt = $pdo->prepare(
    "SELECT payment_id, month_covered, payment_date, amount, status
     FROM payment
     WHERE planholder_id = :id
     ORDER BY month_covered ASC, payment_id DESC"
);
$payStmt->execute([':id' => $holderId]);
$payments = $payStmt->fetchAll();

$d = derive_holder_ledger($holder, $payments);

// Expose only the verified holder summary and minimal month-by-month payment details.
json_response([
    'id' => $holderId,
    'maskedName' => mask_full_name((string)$holder['first_name'], (string)$holder['middle_name'], (string)$holder['surname']),
    'maskedNo' => mask_holder_no((string)$holder['plan_holder_no']),
    'planName' => (string)$holder['plan_name_snapshot'],
    'monthlyPremium' => (float)$holder['monthly_premium_snapshot'],
    'planStatus' => $d['planStatus'], // Active | Lapsed
    'lastPaymentDate' => $d['lastPayment']['payment_date'] ?? null,
    'streak' => $d['streak'],
    'requiredMonths' => $d['required'],
    'contestabilityStatus' => $d['completed'] ? 'Contestable' : 'Not yet contestable',
    'nextDueMonth' => $d['nextPayment'],
    'paymentHistory' => array_map(static function (array $row): array {
        $payment = $row['payment'];

        return [
            'month' => (string)$row['month'],
            'status' => (string)$row['status'],
            'paymentDate' => is_array($payment) ? (string)$payment['payment_date'] : null,
            'amount' => is_array($payment) ? (float)$payment['amount'] : null,
        ];
    }, $d['rows']),
    'expiresAt' => (int)$verified['expires_at'],
    'asOfDate' => APP_TODAY,
]);
