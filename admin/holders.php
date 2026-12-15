<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
$method = require_method('GET', 'POST');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    $q = trim((string)($_GET['q'] ?? ''));
    $quick = (string)($_GET['quick'] ?? '') === '1';

    if ($quick) {
        if ($q === '') {
            json_response(['items' => []]);
        }
        $like = '%' . $q . '%';
        $stmt = $pdo->prepare(
            "SELECT h.planholder_id, h.plan_holder_no, h.plan_holder_code, h.first_name, h.middle_name, h.surname, h.birth_date, h.plan_name_snapshot, h.plan_status, a.name AS agent_name
             FROM plan_holder h
             JOIN agent a ON a.agent_id = h.agent_id
             WHERE h.plan_holder_no ILIKE :q1
                OR COALESCE(h.plan_holder_code, '') ILIKE :q0
                OR CONCAT_WS(' ', h.first_name, h.middle_name, h.surname) ILIKE :q2
                OR CONCAT_WS(', ', h.surname, h.first_name) ILIKE :q3
             ORDER BY h.surname ASC, h.first_name ASC
             LIMIT 8"
        );
        $stmt->execute([':q0' => $like, ':q1' => $like, ':q2' => $like, ':q3' => $like]);
        $items = array_map(static fn(array $r): array => [
            'id' => (int)$r['planholder_id'],
            'holderCode' => $r['plan_holder_code'] ?? sprintf('PH-%04d', (int)$r['planholder_id']),
            'holderNo' => $r['plan_holder_no'],
            'name' => trim($r['first_name'] . ' ' . $r['surname']),
            'birthDate' => $r['birth_date'],
            'planName' => $r['plan_name_snapshot'],
            'agentName' => $r['agent_name'],
            'planStatus' => $r['plan_status'],
        ], $stmt->fetchAll());
        json_response(['items' => $items]);
    }

    $planFilter = trim((string)($_GET['plan'] ?? ''));
    $agentFilter = (int)($_GET['agentId'] ?? 0);
    $planStatusFilter = trim((string)($_GET['planStatus'] ?? ''));
    $paymentStatusFilter = trim((string)($_GET['paymentStatus'] ?? ''));
    $regFrom = trim((string)($_GET['regFrom'] ?? ''));
    $monthFilter = trim((string)($_GET['month'] ?? ''));
    $sortBy = trim((string)($_GET['sortBy'] ?? 'holderNo'));
    $sortDir = strtolower(trim((string)($_GET['sortDir'] ?? 'asc'))) === 'desc' ? -1 : 1;
    $page = max(1, (int)($_GET['page'] ?? 1));
    $pageSize = max(5, min(100, (int)($_GET['pageSize'] ?? 12)));

    $holders = $pdo->query(
        'SELECT h.*, a.name AS agent_name, a.agent_code
         FROM plan_holder h
         JOIN agent a ON a.agent_id = h.agent_id
         ORDER BY h.planholder_id ASC'
    )->fetchAll();

    $payments = $pdo->query(
        'SELECT p.*, a.name AS agent_name
         FROM payment p
         LEFT JOIN agent a ON a.agent_id = p.collected_by_agent_id
         ORDER BY p.month_covered ASC, p.payment_id DESC'
    )->fetchAll();

    $byHolder = [];
    foreach ($payments as $p) {
        $byHolder[(int)$p['planholder_id']][] = $p;
    }

    $qLow = mb_strtolower($q, 'UTF-8');
    $filtered = [];

    foreach ($holders as $h) {
        $hid = (int)$h['planholder_id'];
        $d = derive_holder_ledger($h, $byHolder[$hid] ?? []);
        $holderCode = (string)($h['plan_holder_code'] ?? sprintf('PH-%04d', $hid));
        $fullSearch = mb_strtolower(
            $holderCode . ' ' . $h['plan_holder_no'] . ' ' . $h['first_name'] . ' ' . $h['middle_name'] . ' ' . $h['surname'] . ' ' . $h['first_name'] . ' ' . $h['surname'] . ' ' . $h['surname'] . ', ' . $h['first_name'],
            'UTF-8'
        );

        if ($qLow !== '' && !str_contains($fullSearch, $qLow)) {
            continue;
        }
        if ($planFilter !== '' && $h['plan_name_snapshot'] !== $planFilter) {
            continue;
        }
        if ($agentFilter > 0 && (int)$h['agent_id'] !== $agentFilter) {
            continue;
        }
        if ($planStatusFilter !== '' && strcasecmp($d['planStatus'], $planStatusFilter) !== 0) {
            continue;
        }
        if ($paymentStatusFilter !== '' && strcasecmp($d['paymentStatus'], $paymentStatusFilter) !== 0) {
            continue;
        }
        if ($regFrom !== '' && (string)$h['registration_date'] < $regFrom) {
            continue;
        }

        $monthRowStatus = null;
        if ($monthFilter !== '') {
            $foundRow = null;
            foreach ($d['rows'] as $r) {
                if ($r['month'] === $monthFilter) {
                    $foundRow = $r;
                    break;
                }
            }
            if ($foundRow === null) {
                continue;
            }
            $monthRowStatus = $foundRow['status'];
        }

        $filtered[] = [
            'id' => $hid,
            'holderCode' => $holderCode,
            'holderNo' => $h['plan_holder_no'],
            'name' => trim($h['first_name'] . ' ' . $h['surname']),
            'fullName' => trim($h['surname'] . ', ' . $h['first_name'] . ($h['middle_name'] !== '' ? ' ' . $h['middle_name'] : '')),
            'birthDate' => $h['birth_date'],
            'planName' => $h['plan_name_snapshot'],
            'monthlyPremium' => (float)$h['monthly_premium_snapshot'],
            'agentId' => (int)$h['agent_id'],
            'agentCode' => $h['agent_code'],
            'agentName' => $h['agent_name'],
            'regDate' => $h['registration_date'],
            'lastPaymentDate' => $d['lastPayment']['payment_date'] ?? null,
            'nextPayment' => $d['nextPayment'],
            'streak' => $d['streak'],
            'required' => $d['required'],
            'completed' => $d['completed'],
            'planStatus' => $d['planStatus'],
            'paymentStatus' => $d['paymentStatus'],
            'monthStatus' => $monthRowStatus,
        ];
    }

    usort($filtered, static function (array $a, array $b) use ($sortBy, $sortDir): int {
        $cmp = match ($sortBy) {
            'name' => strcasecmp($a['name'], $b['name']),
            'plan' => strcasecmp($a['planName'], $b['planName']),
            'agent' => strcasecmp($a['agentName'], $b['agentName']),
            'monthly' => $a['monthlyPremium'] <=> $b['monthlyPremium'],
            'lastPayment' => strcmp((string)($a['lastPaymentDate'] ?? ''), (string)($b['lastPaymentDate'] ?? '')),
            'streak' => $a['streak'] <=> $b['streak'],
            'status' => strcasecmp($a['planStatus'], $b['planStatus']),
            default => strcmp($a['holderNo'], $b['holderNo']),
        };
        return $cmp * $sortDir;
    });

    $total = count($filtered);
    $totalPages = max(1, (int)ceil($total / $pageSize));
    $page = min($page, $totalPages);
    $offset = ($page - 1) * $pageSize;
    $paged = array_slice($filtered, $offset, $pageSize);

    json_response([
        'items' => $paged,
        'total' => $total,
        'totalAll' => count($holders),
        'page' => $page,
        'pageSize' => $pageSize,
        'totalPages' => $totalPages,
    ]);
}

// POST: Register new Plan Holder + Beneficiaries
$body = read_json_body();
verify_csrf($body);

$required = ['surname', 'first', 'income', 'sex', 'civil', 'street', 'barangay', 'city', 'province', 'birthDate', 'birthplace', 'occupation'];
foreach ($required as $field) {
    if (trim((string)($body[$field] ?? '')) === '') {
        json_error("Field '$field' is required.", 422);
    }
}
$planId = (int)($body['planId'] ?? 0);
$agentId = (int)($body['agentId'] ?? 0);
$beneficiaries = $body['beneficiaries'] ?? [];
if ($planId <= 0 || $agentId <= 0 || !is_array($beneficiaries) || count($beneficiaries) === 0) {
    json_error('Plan, agent assignment, and at least one beneficiary are required.', 422);
}

$birthDate = trim((string)$body['birthDate']);
$regDate = trim((string)($body['regDate'] ?? APP_TODAY));
if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $birthDate) || age_at_date($birthDate, $regDate) < 18) {
    json_error('Plan holder must be at least 18 years old.', 422);
}

$planStmt = $pdo->prepare('SELECT * FROM plan_category WHERE plan_id = :id LIMIT 1');
$planStmt->execute([':id' => $planId]);
$plan = $planStmt->fetch();
if (!$plan || $plan['status'] !== 'Active' || (bool)($plan['is_archived'] ?? false)) {
    json_error('Selected plan is not active or has been archived.', 422);
}

$agentStmt = $pdo->prepare('SELECT agent_id FROM agent WHERE agent_id = :id AND is_active = TRUE LIMIT 1');
$agentStmt->execute([':id' => $agentId]);
if (!$agentStmt->fetch()) {
    json_error('Selected agent was not found.', 422);
}

$pdo->beginTransaction();
try {
    $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(planholder_id), 0) + 1 FROM plan_holder')->fetchColumn();
    $holderNo = sprintf('DM-%s-%04d', substr($regDate, 0, 4), $nextNum);
    $holderCode = sprintf('PH-%04d', $nextNum);
    $reqMonths = contest_required_months(age_at_date($birthDate, $regDate));

    $insH = $pdo->prepare(
        'INSERT INTO plan_holder (
            plan_holder_no, plan_holder_code, surname, first_name, middle_name, sex, civil_status, income_bracket,
            birth_date, birthplace, occupation, religion, street, barangay, city, province,
            registration_date, agent_id, plan_id,
            plan_name_snapshot, monthly_premium_snapshot, quarterly_premium_snapshot, semi_annual_snapshot,
            annual_premium_snapshot, memorial_worth_snapshot, grocery_worth_snapshot, term_years_snapshot,
            spot_cash_snapshot, required_contest_months
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING planholder_id'
    );
    $insH->execute([
        $holderNo,
        $holderCode,
        trim((string)$body['surname']),
        trim((string)$body['first']),
        trim((string)($body['middle'] ?? '')),
        trim((string)$body['sex']),
        trim((string)$body['civil']),
        trim((string)$body['income']),
        $birthDate,
        trim((string)$body['birthplace']),
        trim((string)$body['occupation']),
        trim((string)($body['religion'] ?? '')),
        trim((string)$body['street']),
        trim((string)$body['barangay']),
        trim((string)$body['city']),
        trim((string)$body['province']),
        $regDate,
        $agentId,
        $planId,
        $plan['plan_name'],
        $plan['monthly_premium'],
        $plan['quarterly_premium'],
        $plan['semi_annual_premium'],
        $plan['annual_premium'],
        $plan['memorial_worth'],
        $plan['grocery_worth'],
        $plan['term_years'],
        $plan['spot_cash'] ?? null,
        $reqMonths,
    ]);
    $newId = (int)$insH->fetchColumn();

    $insB = $pdo->prepare(
        'INSERT INTO beneficiary (planholder_id, full_name, birth_date, relationship, civil_status)
         VALUES (?, ?, ?, ?, ?)'
    );
    foreach ($beneficiaries as $b) {
        $bName = trim((string)($b['name'] ?? ''));
        $bDob = trim((string)($b['birthDate'] ?? ''));
        $bRel = trim((string)($b['relationship'] ?? ''));
        $bCiv = trim((string)($b['civil'] ?? ''));
        if ($bName === '' || $bDob === '' || $bRel === '' || $bCiv === '') {
            throw new InvalidArgumentException('All beneficiary fields are required.');
        }
        $insB->execute([$newId, $bName, $bDob, $bRel, $bCiv]);
    }

    recompute_and_sync_holder($pdo, $newId, 'Plan holder registered by Admin');
    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_REGISTER_HOLDER', 'plan_holder', $newId, ['holderNo' => $holderNo]);
    $pdo->commit();

    json_response(['id' => $newId, 'holderNo' => $holderNo, 'holderCode' => $holderCode], 201);
} catch (InvalidArgumentException $e) {
    $pdo->rollBack();
    json_error($e->getMessage(), 422);
} catch (Throwable $e) {
    $pdo->rollBack();
    json_error('Unable to register plan holder: ' . $e->getMessage(), 500);
}
