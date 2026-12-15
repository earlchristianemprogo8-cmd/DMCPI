<?php
declare(strict_types=1);

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/response.php';

function start_secure_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) {
        return;
    }

    $isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';

    ini_set('session.use_strict_mode', '1');
    ini_set('session.cookie_httponly', '1');
    ini_set('session.cookie_samesite', $isHttps ? 'None' : 'Lax');

    session_name('dmcpi_sid');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'httponly' => true,
        'samesite' => $isHttps ? 'None' : 'Lax',
        'secure' => $isHttps,
    ]);
    session_start();
}

function get_csrf_token(): string
{
    start_secure_session();
    if (empty($_SESSION['csrf_token']) || !is_string($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function verify_csrf(?array $body = null): void
{
    start_secure_session();
    $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? ($body['csrf_token'] ?? '');
    $expected = $_SESSION['csrf_token'] ?? '';
    if (!is_string($token) || !is_string($expected) || $expected === '' || !hash_equals($expected, $token)) {
        json_error('Invalid or expired security token (CSRF). Please refresh and try again.', 403);
    }
}

function get_client_ip(): string
{
    $forwarded = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
    if ($forwarded !== '') {
        $parts = explode(',', $forwarded);
        return substr(trim($parts[0]), 0, 45);
    }
    return substr((string)($_SERVER['REMOTE_ADDR'] ?? '127.0.0.1'), 0, 45);
}

function current_user(): ?array
{
    start_secure_session();
    $role = $_SESSION['auth_role'] ?? null;
    $id = $_SESSION['auth_id'] ?? null;
    if (!in_array($role, ['admin', 'agent'], true) || !is_int($id)) {
        return null;
    }
    return [
        'role' => $role,
        'id' => $id,
        'code' => (string)($_SESSION['auth_code'] ?? ''),
        'name' => (string)($_SESSION['auth_name'] ?? ''),
        'username' => (string)($_SESSION['auth_username'] ?? ''),
        'email' => (string)($_SESSION['auth_email'] ?? ''),
    ];
}

function require_role(string ...$roles): array
{
    $user = current_user();
    if ($user === null) {
        json_error('Authentication required.', 401);
    }
    if (!in_array($user['role'], $roles, true)) {
        json_error('Access denied for your role.', 403);
    }
    return $user;
}

function audit_log(
    PDO $pdo,
    string $userType,
    ?int $userId,
    string $action,
    string $targetTable = '',
    string|int $targetId = '',
    array $details = []
): void {
    $stmt = $pdo->prepare(
        'INSERT INTO audit_log (user_type, user_id, action, target_table, target_id, details_json, ip_address)
         VALUES (:user_type, :user_id, :action, :target_table, :target_id, :details_json, :ip_address)'
    );
    $stmt->execute([
        ':user_type' => $userType,
        ':user_id' => $userId,
        ':action' => $action,
        ':target_table' => $targetTable,
        ':target_id' => (string)$targetId,
        ':details_json' => json_encode($details, JSON_UNESCAPED_UNICODE),
        ':ip_address' => get_client_ip(),
    ]);
}

function create_notification(
    PDO $pdo,
    string $recipientRole,
    ?int $recipientId,
    string $type,
    string $message,
    ?int $referenceId = null
): void {
    $stmt = $pdo->prepare(
        'INSERT INTO notification (recipient_role, recipient_id, type, message, reference_id)
         VALUES (:role, :recipient_id, :type, :message, :reference_id)'
    );
    $stmt->execute([
        ':role' => $recipientRole,
        ':recipient_id' => $recipientId,
        ':type' => $type,
        ':message' => $message,
        ':reference_id' => $referenceId,
    ]);
}
