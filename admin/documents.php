<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
$method = require_method('GET', 'POST', 'DELETE');
$admin = require_role('admin'); // Strictly admin-only (agents cannot access vault documents)
$pdo = db();

if ($method === 'GET') {
    $docId = (int)($_GET['id'] ?? 0);
    if ($docId > 0) {
        $stmt = $pdo->prepare('SELECT * FROM plan_holder_document WHERE document_id = :id LIMIT 1');
        $stmt->execute([':id' => $docId]);
        $doc = $stmt->fetch();
        if (!$doc) {
            json_error('Document not found.', 404);
        }
        $path = UPLOAD_DIR . DIRECTORY_SEPARATOR . basename((string)$doc['stored_path']);
        if (!is_file($path)) {
            json_error('Document file missing from vault storage.', 404);
        }
        send_cors_headers();
        header('Content-Type: ' . ($doc['mime_type'] ?: 'application/octet-stream'));
        header('Content-Disposition: inline; filename="' . basename((string)$doc['file_name']) . '"');
        header('Content-Length: ' . filesize($path));
        readfile($path);
        exit;
    }

    $holderId = (int)($_GET['holderId'] ?? 0);
    $stmt = $pdo->prepare('SELECT * FROM plan_holder_document WHERE planholder_id = :hid ORDER BY uploaded_at DESC');
    $stmt->execute([':hid' => $holderId]);
    json_response(['documents' => $stmt->fetchAll()]);
}

if ($method === 'POST') {
    verify_csrf($_POST);

    $holderId = (int)($_POST['holderId'] ?? 0);
    $title = trim((string)($_POST['title'] ?? ''));
    $docType = trim((string)($_POST['docType'] ?? 'Supporting Document'));

    if ($holderId <= 0 || empty($_FILES['file'])) {
        json_error('Plan holder and file upload are required.', 422);
    }

    $file = $_FILES['file'];
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        json_error('File upload failed.', 400);
    }
    if ((int)$file['size'] > 10 * 1024 * 1024) {
        json_error('File size must not exceed 10 MB.', 422);
    }

    $ext = strtolower(pathinfo((string)$file['name'], PATHINFO_EXTENSION));
    $allowedExt = ['pdf', 'png', 'jpg', 'jpeg', 'webp'];
    if (!in_array($ext, $allowedExt, true)) {
        json_error('Allowed file types: PDF, PNG, JPG, JPEG, WEBP.', 422);
    }

    if (!is_dir(UPLOAD_DIR)) {
        mkdir(UPLOAD_DIR, 0775, true);
    }
    $stored = sprintf('doc_%d_%s.%s', $holderId, bin2hex(random_bytes(8)), $ext);
    $dest = UPLOAD_DIR . DIRECTORY_SEPARATOR . $stored;

    if (!move_uploaded_file((string)$file['tmp_name'], $dest)) {
        json_error('Failed to store uploaded file.', 500);
    }

    $mime = mime_content_type($dest) ?: (string)($file['type'] ?? 'application/octet-stream');
    $stmt = $pdo->prepare(
        'INSERT INTO plan_holder_document (planholder_id, doc_title, doc_type, file_name, stored_path, mime_type, file_size, uploaded_by_admin_id)
         VALUES (:hid, :title, :dtype, :fname, :spath, :mime, :size, :admin)
         RETURNING document_id'
    );
    $stmt->execute([
        ':hid' => $holderId,
        ':title' => $title !== '' ? $title : basename((string)$file['name']),
        ':dtype' => $docType,
        ':fname' => basename((string)$file['name']),
        ':spath' => $stored,
        ':mime' => $mime,
        ':size' => (int)$file['size'],
        ':admin' => $admin['id'],
    ]);
    $docId = (int)$stmt->fetchColumn();
    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_UPLOAD_DOCUMENT', 'plan_holder_document', $docId, ['holderId' => $holderId]);

    json_response(['id' => $docId], 201);
}

// DELETE
$body = read_json_body();
verify_csrf($body);
$docId = (int)($body['id'] ?? $_GET['id'] ?? 0);
$stmt = $pdo->prepare('DELETE FROM plan_holder_document WHERE document_id = :id RETURNING stored_path, planholder_id');
$stmt->execute([':id' => $docId]);
$deleted = $stmt->fetch();
if (!$deleted) {
    json_error('Document not found.', 404);
}
$path = UPLOAD_DIR . DIRECTORY_SEPARATOR . basename((string)$deleted['stored_path']);
if (is_file($path)) {
    @unlink($path);
}
audit_log($pdo, 'admin', $admin['id'], 'ADMIN_DELETE_DOCUMENT', 'plan_holder_document', $docId, ['holderId' => (int)$deleted['planholder_id']]);

json_response(['ok' => true]);
