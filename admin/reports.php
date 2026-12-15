<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
$method = require_method('GET', 'POST');
$admin = require_role('admin');
$pdo = db();

if ($method === 'GET') {
    // Return public lookup attempts & audit trail logs for admin security review
    $lookupRows = $pdo->query(
        'SELECT la.id, la.planholder_id, la.ip_address, la.attempted_at, la.success,
                h.plan_holder_no, h.first_name, h.surname
         FROM lookup_attempt la
         LEFT JOIN plan_holder h ON h.planholder_id = la.planholder_id
         ORDER BY la.attempted_at DESC, la.id DESC
         LIMIT 100'
    )->fetchAll();

    $auditRows = $pdo->query(
        'SELECT audit_id, user_type, user_id, action, target_table, target_id, details_json, timestamp, ip_address
         FROM audit_log
         ORDER BY timestamp DESC, audit_id DESC
         LIMIT 100'
    )->fetchAll();

    $lookupAttempts = array_map(static fn(array $r): array => [
        'id' => (int)$r['id'],
        'holderId' => $r['planholder_id'] !== null ? (int)$r['planholder_id'] : null,
        'holderNo' => $r['plan_holder_no'] ?? 'Unknown',
        'holderName' => $r['first_name'] ? trim($r['first_name'] . ' ' . $r['surname']) : 'Unknown',
        'ipAddress' => $r['ip_address'],
        'attemptedAt' => $r['attempted_at'],
        'success' => (bool)$r['success'],
    ], $lookupRows);

    $auditLogs = array_map(static fn(array $r): array => [
        'id' => (int)$r['audit_id'],
        'userType' => $r['user_type'],
        'userId' => $r['user_id'] !== null ? (int)$r['user_id'] : null,
        'action' => $r['action'],
        'targetTable' => $r['target_table'],
        'targetId' => $r['target_id'],
        'details' => json_decode((string)$r['details_json'], true) ?? [],
        'timestamp' => $r['timestamp'],
        'ipAddress' => $r['ip_address'],
    ], $auditRows);

    json_response([
        'lookupAttempts' => $lookupAttempts,
        'auditLogs' => $auditLogs,
    ]);
}

// POST: Generate report from live PostgreSQL records and log to report_log
$body = read_json_body();
verify_csrf($body);

$kind = trim((string)($body['kind'] ?? 'Monthly'));
$periodLabel = trim((string)($body['periodLabel'] ?? ''));
$start = trim((string)($body['start'] ?? ''));
$end = trim((string)($body['end'] ?? ''));
$planFilter = trim((string)($body['plan'] ?? ''));
$agentFilter = (int)($body['agentId'] ?? 0);
$statusFilter = strtoupper(trim((string)($body['status'] ?? '')));

if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $start) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $end)) {
    json_error('Valid start and end dates are required.', 422);
}

$holders = $pdo->query(
    'SELECT h.*, a.name AS agent_name FROM plan_holder h JOIN agent a ON a.agent_id = h.agent_id ORDER BY h.planholder_id ASC'
)->fetchAll();

$payments = $pdo->query(
    'SELECT p.*, a.name AS agent_name FROM payment p LEFT JOIN agent a ON a.agent_id = p.collected_by_agent_id ORDER BY p.month_covered ASC, p.payment_id DESC'
)->fetchAll();

$byHolder = [];
foreach ($payments as $p) {
    $byHolder[(int)$p['planholder_id']][] = $p;
}

$rows = [];
$newCount = 0;

foreach ($holders as $h) {
    if ($planFilter !== '' && $h['plan_name_snapshot'] !== $planFilter) {
        continue;
    }
    if ($agentFilter > 0 && (int)$h['agent_id'] !== $agentFilter) {
        continue;
    }
    if ($h['registration_date'] >= $start && $h['registration_date'] <= $end) {
        $newCount++;
    }

    $hid = (int)$h['planholder_id'];
    $d = derive_holder_ledger($h, $byHolder[$hid] ?? []);
    foreach ($d['rows'] as $r) {
        $p = $r['payment'];
        $rowStatusUpper = strtoupper((string)$r['status']);
        if (!in_array($rowStatusUpper, ['PAID', 'MISSED', 'LAPSED', 'PENDING'], true)) {
            continue;
        }
        $ym = (string)$r['month'];
        [$y, $m] = array_map('intval', explode('-', $ym));
        $lastDayOfMonth = sprintf('%04d-%02d-%02d', $y, $m, cal_days_in_month(CAL_GREGORIAN, $m, $y));
        $dateKey = $p ? (string)$p['payment_date'] : $lastDayOfMonth;

        if ($dateKey < $start || $dateKey > $end) {
            continue;
        }
        if ($statusFilter !== '' && $rowStatusUpper !== $statusFilter) {
            continue;
        }
        $rows[] = [
            'id' => $hid,
            'holderNo' => $h['plan_holder_no'],
            'name' => trim($h['first_name'] . ' ' . $h['surname']),
            'plan' => $h['plan_name_snapshot'],
            'agent' => $p['agent_name'] ?? $h['agent_name'],
            'date' => $p ? $p['payment_date'] : '',
            'month' => $ym,
            'amount' => ($p && $rowStatusUpper === 'PAID') ? (float)$p['amount'] : 0.0,
            'status' => $rowStatusUpper,
            'streak' => $d['streak'],
            'contest' => $d['contestStatus'],
        ];
    }
}

usort($rows, static fn(array $a, array $b): int => strcmp($b['month'], $a['month']) ?: strcmp($a['holderNo'], $b['holderNo']));

$totalRevenue = array_reduce($rows, static fn(float $acc, array $r): float => $acc + ($r['status'] === 'PAID' ? $r['amount'] : 0.0), 0.0);

$logStmt = $pdo->prepare(
    'INSERT INTO report_log (admin_id, report_kind, period_label, start_date, end_date, filters_json, row_count, total_revenue)
     VALUES (:admin, :kind, :label, :start, :end, :filters, :cnt, :rev)'
);
$logStmt->execute([
    ':admin' => $admin['id'],
    ':kind' => $kind,
    ':label' => $periodLabel !== '' ? $periodLabel : "$kind ($start – $end)",
    ':start' => $start,
    ':end' => $end,
    ':filters' => json_encode(['plan' => $planFilter, 'agentId' => $agentFilter, 'status' => $statusFilter]),
    ':cnt' => count($rows),
    ':rev' => round($totalRevenue, 2),
]);

audit_log($pdo, 'admin', $admin['id'], 'ADMIN_GENERATE_REPORT', 'report_log', '', [
    'kind' => $kind,
    'start' => $start,
    'end' => $end,
    'rows' => count($rows),
]);

json_response([
    'rows' => $rows,
    'newCount' => $newCount,
    'title' => $periodLabel !== '' ? "$kind Report — $periodLabel" : "$kind Report",
]);
