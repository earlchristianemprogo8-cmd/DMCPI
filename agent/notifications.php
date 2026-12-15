<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
$method = require_method('GET', 'POST');
$agent = require_role('agent');
$agentId = $agent['id'];
$pdo = db();

if ($method === 'GET') {
    $unreadStmt = $pdo->prepare("SELECT COUNT(*) FROM notification WHERE recipient_role = 'agent' AND recipient_id = :aid AND is_read = FALSE");
    $unreadStmt->execute([':aid' => $agentId]);
    $unreadCount = (int)$unreadStmt->fetchColumn();

    $listStmt = $pdo->prepare(
        "SELECT notification_id, type, message, reference_id, is_read, created_at
         FROM notification
         WHERE recipient_role = 'agent' AND recipient_id = :aid
         ORDER BY is_read ASC, created_at DESC, notification_id DESC
         LIMIT 25"
    );
    $listStmt->execute([':aid' => $agentId]);
    $items = array_map(static fn(array $r): array => [
        'id' => (int)$r['notification_id'],
        'type' => $r['type'],
        'message' => $r['message'],
        'referenceId' => $r['reference_id'] !== null ? (int)$r['reference_id'] : null,
        'isRead' => (bool)$r['is_read'],
        'createdAt' => $r['created_at'],
    ], $listStmt->fetchAll());

    json_response([
        'unreadCount' => $unreadCount,
        'notifications' => $items,
    ]);
}

$body = read_json_body();
verify_csrf($body);

if (!empty($body['markAll'])) {
    $stmt = $pdo->prepare("UPDATE notification SET is_read = TRUE WHERE recipient_role = 'agent' AND recipient_id = :aid AND is_read = FALSE");
    $stmt->execute([':aid' => $agentId]);
    json_response(['ok' => true]);
}

$nid = (int)($body['id'] ?? 0);
if ($nid > 0) {
    $stmt = $pdo->prepare("UPDATE notification SET is_read = TRUE WHERE notification_id = :id AND recipient_role = 'agent' AND recipient_id = :aid");
    $stmt->execute([':id' => $nid, ':aid' => $agentId]);
}

json_response(['ok' => true]);
