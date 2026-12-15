<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET', 'POST');

$q = trim((string)($_GET['q'] ?? ''));
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $body = read_json_body();
    $q = trim((string)($body['q'] ?? $q));
}

$q = preg_replace('/\s+/u', ' ', $q) ?? '';
if (mb_strlen($q, 'UTF-8') < 3) {
    json_error('Please enter at least 3 characters of the plan holder name.', 422);
}

$pdo = db();
$like = '%' . $q . '%';
$stmt = $pdo->prepare(
    "SELECT planholder_id, plan_holder_no, first_name, middle_name, surname
     FROM plan_holder
     WHERE CONCAT_WS(' ', first_name, middle_name, surname) ILIKE :q1
        OR CONCAT_WS(' ', first_name, surname) ILIKE :q2
        OR CONCAT_WS(', ', surname, first_name) ILIKE :q3
     ORDER BY surname ASC, first_name ASC
     LIMIT 10"
);
$stmt->execute([
    ':q1' => $like,
    ':q2' => $like,
    ':q3' => $like,
]);
$rows = $stmt->fetchAll();

$results = array_map(static fn(array $r): array => [
    'id' => (int)$r['planholder_id'],
    'maskedName' => mask_full_name((string)$r['first_name'], (string)$r['middle_name'], (string)$r['surname']),
    'maskedNo' => mask_holder_no((string)$r['plan_holder_no']),
], $rows);

json_response([
    'results' => $results,
    'count' => count($results),
    'csrfToken' => get_csrf_token(),
]);
