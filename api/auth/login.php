<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/auth.php';

handle_preflight();
require_method('POST');

$body = read_json_body();
verify_csrf($body);

$identifier = trim((string)($body['identifier'] ?? $body['username'] ?? ''));
$password = (string)($body['password'] ?? '');
$requestedRole = isset($body['role']) ? trim((string)$body['role']) : '';

if ($identifier === '' || $password === '') {
    json_error('Username/email and password are required.', 422);
}

$pdo = db();
$matchedUser = null;

if ($requestedRole === '' || $requestedRole === 'admin') {
    $stmt = $pdo->prepare(
        'SELECT admin_id AS id, username, full_name AS name, email, password_hash
         FROM admin
         WHERE LOWER(username) = LOWER(:ident) OR LOWER(email) = LOWER(:ident)
         LIMIT 1'
    );
    $stmt->execute([':ident' => $identifier]);
    $row = $stmt->fetch();
    if ($row && password_verify($password, (string)$row['password_hash'])) {
        $matchedUser = [
            'role' => 'admin',
            'id' => (int)$row['id'],
            'code' => 'ADMIN',
            'name' => (string)$row['name'],
            'username' => (string)$row['username'],
            'email' => (string)$row['email'],
        ];
    }
}

if ($matchedUser === null && ($requestedRole === '' || $requestedRole === 'agent')) {
    $stmt = $pdo->prepare(
        'SELECT agent_id AS id, agent_code AS code, name, username, email, password_hash, is_active
         FROM agent
         WHERE LOWER(username) = LOWER(:ident) OR LOWER(email) = LOWER(:ident)
         LIMIT 1'
    );
    $stmt->execute([':ident' => $identifier]);
    $row = $stmt->fetch();
    if ($row && (bool)$row['is_active'] && !empty($row['password_hash']) && password_verify($password, (string)$row['password_hash'])) {
        $matchedUser = [
            'role' => 'agent',
            'id' => (int)$row['id'],
            'code' => (string)$row['code'],
            'name' => (string)$row['name'],
            'username' => (string)$row['username'],
            'email' => (string)$row['email'],
        ];
    }
}

if ($matchedUser === null) {
    audit_log($pdo, $requestedRole === 'agent' ? 'agent' : 'admin', null, 'LOGIN_FAILED', 'auth', '', [
        'identifier' => $identifier,
        'requestedRole' => $requestedRole ?: 'auto',
    ]);
    json_error('Invalid credentials. Please check your username and password.', 401);
}

start_secure_session();
session_regenerate_id(true);
$_SESSION['auth_role'] = $matchedUser['role'];
$_SESSION['auth_id'] = $matchedUser['id'];
$_SESSION['auth_code'] = $matchedUser['code'];
$_SESSION['auth_name'] = $matchedUser['name'];
$_SESSION['auth_username'] = $matchedUser['username'];
$_SESSION['auth_email'] = $matchedUser['email'];
unset($_SESSION['public_verified']);

$_SESSION['csrf_token'] = bin2hex(random_bytes(32));

audit_log($pdo, $matchedUser['role'], $matchedUser['id'], 'LOGIN_SUCCESS', $matchedUser['role'], $matchedUser['id']);

json_response([
    'user' => $matchedUser,
    'csrfToken' => $_SESSION['csrf_token'],
    'serverToday' => APP_TODAY,
    'curMonth' => APP_CUR_MONTH,
]);
