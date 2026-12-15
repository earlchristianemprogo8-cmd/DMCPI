<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
$method = require_method('GET', 'POST', 'PUT', 'PATCH');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    $id = (int)($_GET['id'] ?? 0);
    if ($id > 0) {
        $stmt = $pdo->prepare('SELECT agent_id, agent_code, name, age, contact, email, address, username, is_active FROM agent WHERE agent_id = :id LIMIT 1');
        $stmt->execute([':id' => $id]);
        $a = $stmt->fetch();
        if (!$a) {
            json_error('Agent not found.', 404);
        }

        $hStmt = $pdo->prepare('SELECT * FROM plan_holder WHERE agent_id = :id ORDER BY planholder_id ASC');
        $hStmt->execute([':id' => $id]);
        $holders = $hStmt->fetchAll();

        $pStmt = $pdo->prepare(
            'SELECT p.* FROM payment p JOIN plan_holder h ON h.planholder_id = p.planholder_id WHERE h.agent_id = :id ORDER BY p.month_covered ASC, p.payment_id DESC'
        );
        $pStmt->execute([':id' => $id]);
        $byHolder = [];
        foreach ($pStmt->fetchAll() as $p) {
            $byHolder[(int)$p['planholder_id']][] = $p;
        }

        $list = array_map(static function (array $h) use ($byHolder): array {
            $d = derive_holder_ledger($h, $byHolder[(int)$h['planholder_id']] ?? []);
            return [
                'id' => (int)$h['planholder_id'],
                'holderCode' => $h['plan_holder_code'] ?? sprintf('PH-%04d', (int)$h['planholder_id']),
                'holderNo' => $h['plan_holder_no'],
                'name' => trim($h['first_name'] . ' ' . $h['surname']),
                'planName' => $h['plan_name_snapshot'],
                'monthlyPremium' => (float)$h['monthly_premium_snapshot'],
                'currentPaid' => $d['currentPaid'],
                'currentPending' => $d['currentPending'],
                'lastPaymentDate' => $d['lastPayment']['payment_date'] ?? null,
                'streak' => $d['streak'],
                'planStatus' => $d['planStatus'],
                'paymentStatus' => $d['paymentStatus'],
            ];
        }, $holders);

        json_response([
            'agent' => [
                'id' => (int)$a['agent_id'],
                'code' => $a['agent_code'],
                'name' => $a['name'],
                'age' => (int)$a['age'],
                'contact' => $a['contact'],
                'email' => $a['email'],
                'address' => $a['address'],
                'username' => $a['username'],
                'isActive' => (bool)$a['is_active'],
            ],
            'holders' => $list,
        ]);
    }

    $statusFilter = strtolower(trim((string)($_GET['status'] ?? 'all'))); // all | active | inactive
    $q = mb_strtolower(trim((string)($_GET['q'] ?? '')), 'UTF-8');

    $rows = $pdo->query(
        "SELECT a.agent_id, a.agent_code, a.name, a.age, a.contact, a.email, a.address, a.username, a.is_active,
                COUNT(DISTINCT h.planholder_id) AS holder_count,
                COUNT(DISTINCT CASE WHEN p.status = 'Pending' THEN p.payment_id END) AS pending_count
         FROM agent a
         LEFT JOIN plan_holder h ON h.agent_id = a.agent_id
         LEFT JOIN payment p ON p.collected_by_agent_id = a.agent_id AND p.status = 'Pending'
         GROUP BY a.agent_id
         ORDER BY a.agent_code ASC"
    )->fetchAll();

    $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(agent_id), 0) + 1 FROM agent')->fetchColumn();
    $agents = [];
    foreach ($rows as $r) {
        $isActive = (bool)$r['is_active'];
        if ($statusFilter === 'active' && !$isActive) {
            continue;
        }
        if ($statusFilter === 'inactive' && $isActive) {
            continue;
        }
        if ($q !== '') {
            $blob = mb_strtolower($r['name'] . ' ' . $r['agent_code'] . ' ' . $r['contact'] . ' ' . $r['email'] . ' ' . ($r['username'] ?? ''), 'UTF-8');
            if (!str_contains($blob, $q)) {
                continue;
            }
        }
        $agents[] = [
            'id' => (int)$r['agent_id'],
            'code' => $r['agent_code'],
            'name' => $r['name'],
            'age' => (int)$r['age'],
            'contact' => $r['contact'],
            'email' => $r['email'],
            'address' => $r['address'],
            'username' => $r['username'],
            'isActive' => $isActive,
            'holderCount' => (int)$r['holder_count'],
            'pendingCount' => (int)$r['pending_count'],
        ];
    }

    json_response([
        'agents' => $agents,
        'nextAgentCode' => sprintf('AG-%03d', $nextNum),
    ]);
}

$body = read_json_body();
verify_csrf($body);

if ($method === 'PUT' || $method === 'PATCH') {
    $agentId = (int)($body['id'] ?? 0);
    $isActive = (bool)($body['isActive'] ?? true);
    if ($agentId <= 0) {
        json_error('Agent ID is required.', 422);
    }

    $upd = $pdo->prepare('UPDATE agent SET is_active = :active WHERE agent_id = :id RETURNING name, agent_code');
    $upd->execute([
        ':active' => $isActive ? 'true' : 'false',
        ':id' => $agentId,
    ]);
    $row = $upd->fetch();
    if (!$row) {
        json_error('Agent not found.', 404);
    }

    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_TOGGLE_AGENT_STATUS', 'agent', $agentId, [
        'code' => $row['agent_code'],
        'isActive' => $isActive,
    ]);

    json_response(['ok' => true, 'isActive' => $isActive]);
}

// POST: Register new Agent with bcrypt login account
$name = trim((string)($body['name'] ?? ''));
$age = (int)($body['age'] ?? 0);
$contact = trim((string)($body['contact'] ?? ''));
$email = trim((string)($body['email'] ?? ''));
$address = trim((string)($body['address'] ?? ''));
$username = trim((string)($body['username'] ?? ''));
$password = (string)($body['password'] ?? '');

if ($name === '' || $age < 18 || $contact === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || $address === '') {
    json_error('Please complete all required agent fields (age must be >= 18).', 422);
}
if (strlen($username) < 3 || strlen($password) < 6) {
    json_error('Username (>= 3 chars) and password (>= 6 chars) are required for the agent portal account.', 422);
}

$dup = $pdo->prepare('SELECT 1 FROM agent WHERE LOWER(username) = LOWER(:u) OR LOWER(email) = LOWER(:e) LIMIT 1');
$dup->execute([':u' => $username, ':e' => $email]);
if ($dup->fetch()) {
    json_error('Username or email is already registered.', 409);
}

$nextNum = (int)$pdo->query('SELECT COALESCE(MAX(agent_id), 0) + 1 FROM agent')->fetchColumn();
$code = sprintf('AG-%03d', $nextNum);

$ins = $pdo->prepare(
    'INSERT INTO agent (agent_code, name, age, contact, email, address, username, password_hash, is_active)
     VALUES (:code, :name, :age, :contact, :email, :address, :username, :hash, TRUE)
     RETURNING agent_id'
);
$ins->execute([
    ':code' => $code,
    ':name' => $name,
    ':age' => $age,
    ':contact' => $contact,
    ':email' => $email,
    ':address' => $address,
    ':username' => $username,
    ':hash' => password_hash($password, PASSWORD_BCRYPT),
]);
$newId = (int)$ins->fetchColumn();
audit_log($pdo, 'admin', $admin['id'], 'ADMIN_REGISTER_AGENT', 'agent', $newId, ['code' => $code, 'username' => $username]);

json_response(['id' => $newId, 'code' => $code, 'username' => $username], 201);
