<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
require_method('POST');

$body = read_json_body();
verify_csrf($body);

$holderId = (int)($body['id'] ?? 0);
$birthdate = trim((string)($body['birthdate'] ?? ''));

if ($holderId <= 0 || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $birthdate)) {
    json_error('Details do not match our records.', 401);
}

$pdo = db();
$ip = get_client_ip();

// Check 15-minute lockout threshold: 5 failed attempts per IP + per record
$lockStmt = $pdo->prepare(
    "SELECT COUNT(*)
     FROM lookup_attempt
     WHERE planholder_id = :hid
       AND ip_address = :ip
       AND success = FALSE
       AND attempted_at >= NOW() - INTERVAL '15 minutes'"
);
$lockStmt->execute([':hid' => $holderId, ':ip' => $ip]);
$failedCount = (int)$lockStmt->fetchColumn();

if ($failedCount >= 5) {
    audit_log($pdo, 'public', null, 'PUBLIC_LOOKUP_LOCKED', 'plan_holder', $holderId, ['ip' => $ip]);
    json_error('Too many failed verification attempts. Lookup for this record is locked for 15 minutes.', 429, [
        'locked' => true,
        'retryMinutes' => 15,
    ]);
}

$stmt = $pdo->prepare('SELECT planholder_id, birth_date FROM plan_holder WHERE planholder_id = :id LIMIT 1');
$stmt->execute([':id' => $holderId]);
$holder = $stmt->fetch();

$isMatch = $holder !== false && hash_equals((string)$holder['birth_date'], $birthdate);

// Record attempt in lookup_attempt
$ins = $pdo->prepare(
    'INSERT INTO lookup_attempt (planholder_id, ip_address, success) VALUES (:hid, :ip, :ok)'
);
$ins->execute([
    ':hid' => $holder ? $holderId : null,
    ':ip' => $ip,
    ':ok' => $isMatch ? 'true' : 'false',
]);

if (!$isMatch) {
    audit_log($pdo, 'public', null, 'PUBLIC_LOOKUP_FAIL', 'plan_holder', $holderId, ['ip' => $ip]);
    $remaining = max(0, 5 - ($failedCount + 1));
    json_error('Details do not match our records.', 401, [
        'remainingAttempts' => $remaining,
    ]);
}

start_secure_session();
$expiresAt = time() + 300; // 5-minute short verified window
$_SESSION['public_verified'] = [
    'holder_id' => $holderId,
    'expires_at' => $expiresAt,
];

audit_log($pdo, 'public', null, 'PUBLIC_LOOKUP_SUCCESS', 'plan_holder', $holderId, ['ip' => $ip]);

json_response([
    'ok' => true,
    'id' => $holderId,
    'expiresAt' => $expiresAt,
    'expiresInSeconds' => 300,
]);
