<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
$method = require_method('GET', 'POST');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    $unreadStmt = $pdo->query("SELECT COUNT(*) FROM notification WHERE recipient_role = 'admin' AND is_read = FALSE");
    $unreadCount = (int)$unreadStmt->fetchColumn();

    $listStmt = $pdo->query(
        "SELECT notification_id, type, message, reference_id, is_read, created_at
         FROM notification
         WHERE recipient_role = 'admin'
         ORDER BY is_read ASC, created_at DESC, notification_id DESC
         LIMIT 25"
    );
    $items = array_map(static fn(array $r): array => [
        'id' => (int)$r['notification_id'],
        'type' => $r['type'],
        'message' => $r['message'],
        'referenceId' => $r['reference_id'] !== null ? (int)$r['reference_id'] : null,
        'isRead' => (bool)$r['is_read'],
        'createdAt' => $r['created_at'],
    ], $listStmt->fetchAll());

    $pendingStmt = $pdo->query("SELECT COUNT(*) FROM payment WHERE status = 'Pending'");
    $pendingRemittancesCount = (int)$pendingStmt->fetchColumn();

    json_response([
        'unreadCount' => $unreadCount,
        'pendingRemittancesCount' => $pendingRemittancesCount,
        'notifications' => $items,
    ]);
}

$body = read_json_body();
verify_csrf($body);

if (!empty($body['markAll'])) {
    $pdo->exec("UPDATE notification SET is_read = TRUE WHERE recipient_role = 'admin' AND is_read = FALSE");
    json_response(['ok' => true]);
}

$nid = (int)($body['id'] ?? 0);
if ($nid > 0) {
    $stmt = $pdo->prepare("UPDATE notification SET is_read = TRUE WHERE notification_id = :id AND recipient_role = 'admin'");
    $stmt->execute([':id' => $nid]);
}

json_response(['ok' => true]);
