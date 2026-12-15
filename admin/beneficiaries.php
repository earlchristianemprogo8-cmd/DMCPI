<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/config.php';

handle_preflight();
$method = require_method('POST', 'PUT', 'DELETE');
$admin = require_role('admin');
$body = read_json_body();
verify_csrf($body);

$pdo = db();

if ($method === 'POST' || $method === 'PUT') {
    $holderId = (int)($body['holderId'] ?? 0);
    $beneficiaryId = (int)($body['id'] ?? 0);
    $name = trim((string)($body['name'] ?? ''));
    $birthDate = trim((string)($body['birthDate'] ?? ''));
    $relationship = trim((string)($body['relationship'] ?? ''));
    $civil = trim((string)($body['civil'] ?? ''));

    if ($holderId <= 0 && $method === 'POST') {
        json_error('Plan holder ID is required.', 422);
    }
    if ($method === 'PUT' && $beneficiaryId <= 0) {
        json_error('Beneficiary ID is required.', 422);
    }
    if ($name === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $birthDate) || $birthDate > APP_TODAY || $relationship === '' || $civil === '') {
        json_error('All beneficiary fields (name, valid birth date, relationship, civil status) are required.', 422);
    }

    if ($method === 'POST') {
        $chk = $pdo->prepare('SELECT planholder_id FROM plan_holder WHERE planholder_id = :id LIMIT 1');
        $chk->execute([':id' => $holderId]);
        if (!$chk->fetch()) {
            json_error('Plan holder not found.', 404);
        }

        $ins = $pdo->prepare(
            'INSERT INTO beneficiary (planholder_id, full_name, birth_date, relationship, civil_status)
             VALUES (:hid, :name, :dob, :rel, :civ)
             RETURNING beneficiary_id'
        );
        $ins->execute([
            ':hid' => $holderId,
            ':name' => $name,
            ':dob' => $birthDate,
            ':rel' => $relationship,
            ':civ' => $civil,
        ]);
        $newId = (int)$ins->fetchColumn();
        audit_log($pdo, 'admin', $admin['id'], 'ADMIN_ADD_BENEFICIARY', 'beneficiary', $newId, ['holderId' => $holderId, 'name' => $name]);
        json_response(['id' => $newId], 201);
    }

    $upd = $pdo->prepare(
        'UPDATE beneficiary
         SET full_name = :name,
             birth_date = :dob,
             relationship = :rel,
             civil_status = :civ
         WHERE beneficiary_id = :id
         RETURNING planholder_id'
    );
    $upd->execute([
        ':name' => $name,
        ':dob' => $birthDate,
        ':rel' => $relationship,
        ':civ' => $civil,
        ':id' => $beneficiaryId,
    ]);
    $hid = $upd->fetchColumn();
    if (!$hid) {
        json_error('Beneficiary not found.', 404);
    }
    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_UPDATE_BENEFICIARY', 'beneficiary', $beneficiaryId, ['holderId' => (int)$hid, 'name' => $name]);
    json_response(['ok' => true]);
}

// DELETE
$beneficiaryId = (int)($body['id'] ?? $_GET['id'] ?? 0);
if ($beneficiaryId <= 0) {
    json_error('Beneficiary ID is required.', 422);
}

$cur = $pdo->prepare('SELECT beneficiary_id, planholder_id, full_name FROM beneficiary WHERE beneficiary_id = :id LIMIT 1');
$cur->execute([':id' => $beneficiaryId]);
$row = $cur->fetch();
if (!$row) {
    json_error('Beneficiary not found.', 404);
}

$cntStmt = $pdo->prepare('SELECT COUNT(*) FROM beneficiary WHERE planholder_id = :hid');
$cntStmt->execute([':hid' => (int)$row['planholder_id']]);
if ((int)$cntStmt->fetchColumn() <= 1) {
    json_error('A plan holder must have at least one beneficiary.', 422);
}

$del = $pdo->prepare('DELETE FROM beneficiary WHERE beneficiary_id = :id');
$del->execute([':id' => $beneficiaryId]);
audit_log($pdo, 'admin', $admin['id'], 'ADMIN_DELETE_BENEFICIARY', 'beneficiary', $beneficiaryId, [
    'holderId' => (int)$row['planholder_id'],
    'name' => $row['full_name'],
]);

json_response(['ok' => true]);
