<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
$method = require_method('GET', 'POST', 'PUT', 'DELETE');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    $rows = $pdo->query(
        'SELECT p.*, COUNT(h.planholder_id) AS subscriber_count
         FROM plan_category p
         LEFT JOIN plan_holder h ON h.plan_id = p.plan_id
         GROUP BY p.plan_id
         ORDER BY p.is_archived ASC, p.plan_code ASC'
    )->fetchAll();

    $benefitRows = $pdo->query(
        'SELECT benefit_id, plan_id, title, description, sort_order
         FROM plan_benefit
         ORDER BY sort_order ASC, benefit_id ASC'
    )->fetchAll();

    $benefitsByPlan = [];
    foreach ($benefitRows as $b) {
        $benefitsByPlan[(int)$b['plan_id']][] = [
            'id' => (int)$b['benefit_id'],
            'title' => $b['title'],
            'description' => $b['description'],
        ];
    }

    $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(plan_id), 0) + 1 FROM plan_category')->fetchColumn();
    $plans = array_map(static fn(array $r): array => [
        'id' => (int)$r['plan_id'],
        'code' => $r['plan_code'],
        'name' => $r['plan_name'],
        'monthly' => (float)$r['monthly_premium'],
        'quarterly' => (float)$r['quarterly_premium'],
        'semi' => (float)$r['semi_annual_premium'],
        'annual' => (float)$r['annual_premium'],
        'memorial' => (float)$r['memorial_worth'],
        'grocery' => (float)$r['grocery_worth'],
        'term' => (int)$r['term_years'],
        'spotCash' => $r['spot_cash'] !== null ? (float)$r['spot_cash'] : null,
        'isArchived' => (bool)($r['is_archived'] ?? false),
        'benefits' => $benefitsByPlan[(int)$r['plan_id']] ?? [],
        'effective' => $r['effective_date'],
        'expiration' => $r['expiration_date'],
        'status' => $r['status'],
        'subscriberCount' => (int)$r['subscriber_count'],
    ], $rows);

    json_response([
        'plans' => $plans,
        'nextPlanCode' => sprintf('PL-%03d', $nextNum),
    ]);
}

$body = read_json_body();
verify_csrf($body);

if ($method === 'DELETE') {
    $id = (int)($body['id'] ?? $_GET['id'] ?? 0);
    if ($id <= 0) {
        json_error('Plan ID is required.', 422);
    }

    $cntStmt = $pdo->prepare('SELECT COUNT(*) FROM plan_holder WHERE plan_id = :id');
    $cntStmt->execute([':id' => $id]);
    $subCount = (int)$cntStmt->fetchColumn();
    if ($subCount > 0) {
        json_error(
            "Cannot delete this plan because $subCount plan holder(s) are subscribed to it. Archive the plan instead.",
            409,
            ['subscriberCount' => $subCount]
        );
    }

    $del = $pdo->prepare('DELETE FROM plan_category WHERE plan_id = :id RETURNING plan_name');
    $del->execute([':id' => $id]);
    $deletedName = $del->fetchColumn();
    if (!$deletedName) {
        json_error('Plan not found.', 404);
    }

    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_DELETE_PLAN', 'plan_category', $id, ['name' => $deletedName]);
    json_response(['ok' => true]);
}

$id = (int)($body['id'] ?? 0);
$name = strtoupper(trim((string)($body['name'] ?? '')));
$monthly = (float)($body['monthly'] ?? 0);
$quarterly = (float)($body['quarterly'] ?? 0);
$semi = (float)($body['semi'] ?? 0);
$annual = (float)($body['annual'] ?? 0);
$memorial = (float)($body['memorial'] ?? 0);
$grocery = (float)($body['grocery'] ?? 0);
$term = (int)($body['term'] ?? 0);
$spotCashRaw = $body['spotCash'] ?? null;
$spotCash = ($spotCashRaw !== null && $spotCashRaw !== '' && (float)$spotCashRaw > 0) ? (float)$spotCashRaw : null;
$isArchived = (bool)($body['isArchived'] ?? false);
$effective = trim((string)($body['effective'] ?? APP_TODAY));
$expiration = trim((string)($body['expiration'] ?? '2027-12-31'));
$status = ($body['status'] ?? 'Active') === 'Inactive' ? 'Inactive' : 'Active';
$benefits = is_array($body['benefits'] ?? null) ? $body['benefits'] : [];

if ($name === '' || $monthly <= 0 || $quarterly <= 0 || $semi <= 0 || $annual <= 0 || $memorial <= 0 || $grocery <= 0 || $term <= 0) {
    json_error('Plan name and positive numeric plan values are required.', 422);
}
if ($expiration < $effective) {
    json_error('Expiration date must be after effective date.', 422);
}

$syncBenefits = static function (PDO $pdo, int $planId, array $benefits): void {
    $delB = $pdo->prepare('DELETE FROM plan_benefit WHERE plan_id = :pid');
    $delB->execute([':pid' => $planId]);

    $insB = $pdo->prepare(
        'INSERT INTO plan_benefit (plan_id, title, description, sort_order) VALUES (:pid, :title, :desc, :ord)'
    );
    $ord = 0;
    foreach ($benefits as $b) {
        if (!is_array($b)) {
            continue;
        }
        $t = trim((string)($b['title'] ?? ''));
        $d = trim((string)($b['description'] ?? ''));
        if ($t === '') {
            continue;
        }
        $insB->execute([
            ':pid' => $planId,
            ':title' => $t,
            ':desc' => $d,
            ':ord' => $ord++,
        ]);
    }
};

$pdo->beginTransaction();
try {
    if ($method === 'POST' && $id === 0) {
        $nextNum = (int)$pdo->query('SELECT COALESCE(MAX(plan_id), 0) + 1 FROM plan_category')->fetchColumn();
        $code = sprintf('PL-%03d', $nextNum);
        $ins = $pdo->prepare(
            'INSERT INTO plan_category (plan_code, plan_name, monthly_premium, quarterly_premium, semi_annual_premium, annual_premium, memorial_worth, grocery_worth, term_years, spot_cash, is_archived, effective_date, expiration_date, status)
             VALUES (:code, :name, :m, :q, :s, :a, :mem, :gro, :term, :spot, :arch, :eff, :exp, :status)
             RETURNING plan_id'
        );
        $ins->execute([
            ':code' => $code,
            ':name' => $name,
            ':m' => $monthly,
            ':q' => $quarterly,
            ':s' => $semi,
            ':a' => $annual,
            ':mem' => $memorial,
            ':gro' => $grocery,
            ':term' => $term,
            ':spot' => $spotCash,
            ':arch' => $isArchived ? 'true' : 'false',
            ':eff' => $effective,
            ':exp' => $expiration,
            ':status' => $status,
        ]);
        $newId = (int)$ins->fetchColumn();
        $syncBenefits($pdo, $newId, $benefits);
        audit_log($pdo, 'admin', $admin['id'], 'ADMIN_CREATE_PLAN', 'plan_category', $newId, ['name' => $name]);
        $pdo->commit();
        json_response(['id' => $newId, 'code' => $code], 201);
    }

    if ($id <= 0) {
        $pdo->rollBack();
        json_error('Plan ID is required for update.', 422);
    }

    $upd = $pdo->prepare(
        'UPDATE plan_category
         SET plan_name = :name,
             monthly_premium = :m,
             quarterly_premium = :q,
             semi_annual_premium = :s,
             annual_premium = :a,
             memorial_worth = :mem,
             grocery_worth = :gro,
             term_years = :term,
             spot_cash = :spot,
             is_archived = :arch,
             effective_date = :eff,
             expiration_date = :exp,
             status = :status,
             updated_at = NOW()
         WHERE plan_id = :id'
    );
    $upd->execute([
        ':name' => $name,
        ':m' => $monthly,
        ':q' => $quarterly,
        ':s' => $semi,
        ':a' => $annual,
        ':mem' => $memorial,
        ':gro' => $grocery,
        ':term' => $term,
        ':spot' => $spotCash,
        ':arch' => $isArchived ? 'true' : 'false',
        ':eff' => $effective,
        ':exp' => $expiration,
        ':status' => $status,
        ':id' => $id,
    ]);
    $syncBenefits($pdo, $id, $benefits);
    audit_log($pdo, 'admin', $admin['id'], 'ADMIN_UPDATE_PLAN', 'plan_category', $id, [
        'name' => $name,
        'status' => $status,
        'isArchived' => $isArchived,
    ]);
    $pdo->commit();
    json_response(['ok' => true]);
} catch (Throwable $e) {
    $pdo->rollBack();
    json_error('Failed to save plan: ' . $e->getMessage(), 500);
}
