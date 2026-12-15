<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET');
require_role('admin');

$pdo = db();
$curMonth = APP_CUR_MONTH;

// Bulk load holders and payments (avoids N+1 queries)
$holders = $pdo->query(
    'SELECT h.*, a.name AS agent_name, a.agent_code
     FROM plan_holder h
     JOIN agent a ON a.agent_id = h.agent_id
     ORDER BY h.registration_date DESC, h.planholder_id DESC'
)->fetchAll();

$payments = $pdo->query(
    'SELECT p.*, a.name AS agent_name
     FROM payment p
     LEFT JOIN agent a ON a.agent_id = p.collected_by_agent_id
     ORDER BY p.payment_date DESC, p.payment_id DESC'
)->fetchAll();

$byHolder = [];
foreach ($payments as $p) {
    $byHolder[(int)$p['planholder_id']][] = $p;
}

$activeCount = 0;
$lapsedCount = 0;
$dueOrOverdueCount = 0;
$contestableCount = 0;
$paidThisMonthHolders = [];
$newMembersThisMonth = 0;
$planCounts = [];
$nearingContestability = [];

foreach ($holders as $h) {
    $hid = (int)$h['planholder_id'];
    $d = derive_holder_ledger($h, $byHolder[$hid] ?? []);
    if ($d['lapsed']) {
        $lapsedCount++;
    } else {
        $activeCount++;
    }
    if (in_array($d['paymentStatus'], ['Due', 'Overdue', 'Pending'], true)) {
        $dueOrOverdueCount++;
    }
    if ($d['completed']) {
        $contestableCount++;
    }
    if ($d['currentPaid']) {
        $paidThisMonthHolders[$hid] = true;
    }
    if (str_starts_with((string)$h['registration_date'], $curMonth)) {
        $newMembersThisMonth++;
    }
    $pn = (string)$h['plan_name_snapshot'];
    $planCounts[$pn] = ($planCounts[$pn] ?? 0) + 1;

    if (!$d['lapsed'] && !$d['completed'] && $d['streak'] >= max(1, $d['required'] - 3)) {
        $nearingContestability[] = [
            'id' => $hid,
            'holderNo' => $h['plan_holder_no'],
            'name' => trim($h['first_name'] . ' ' . $h['surname']),
            'planName' => $pn,
            'streak' => $d['streak'],
            'required' => $d['required'],
            'remaining' => $d['required'] - $d['streak'],
        ];
    }
}

usort($nearingContestability, static fn(array $a, array $b): int => $a['remaining'] <=> $b['remaining']);

$totalCollectedThisMonth = 0.0;
$pendingRemittancesCount = 0;
$pendingRemittancesAmount = 0.0;
$recentPaid = [];

foreach ($payments as $p) {
    if ($p['status'] === 'Paid' && str_starts_with((string)$p['payment_date'], $curMonth)) {
        $totalCollectedThisMonth += (float)$p['amount'];
    }
    if ($p['status'] === 'Pending') {
        $pendingRemittancesCount++;
        $pendingRemittancesAmount += (float)$p['amount'];
    }
}

// Monthly revenue for last 9 months ending in APP_CUR_MONTH
$startChartYm = add_months_ym($curMonth, -8);
$monthlySeries = [];
foreach (month_range_ym($startChartYm, $curMonth) as $ym) {
    $sum = 0.0;
    foreach ($payments as $p) {
        if ($p['status'] === 'Paid' && str_starts_with((string)$p['payment_date'], $ym)) {
            $sum += (float)$p['amount'];
        }
    }
    $dt = DateTimeImmutable::createFromFormat('!Y-m', $ym);
    $monthlySeries[] = [
        'ym' => $ym,
        'label' => $dt ? $dt->format('M') : $ym,
        'revenue' => round($sum, 2),
    ];
}

arsort($planCounts);
$plansBreakdown = [];
foreach ($planCounts as $name => $cnt) {
    $plansBreakdown[] = ['name' => $name, 'count' => $cnt];
}

$recentRegistrations = array_map(static function (array $h) use ($byHolder): array {
    $d = derive_holder_ledger($h, $byHolder[(int)$h['planholder_id']] ?? []);
    return [
        'id' => (int)$h['planholder_id'],
        'holderNo' => $h['plan_holder_no'],
        'name' => trim($h['first_name'] . ' ' . $h['surname']),
        'planName' => $h['plan_name_snapshot'],
        'agentName' => $h['agent_name'],
        'regDate' => $h['registration_date'],
        'planStatus' => $d['planStatus'],
    ];
}, array_slice($holders, 0, 6));

$paidPayments = array_values(array_filter($payments, static fn(array $p): bool => $p['status'] === 'Paid'));
$holderMap = [];
foreach ($holders as $h) {
    $holderMap[(int)$h['planholder_id']] = $h;
}
foreach (array_slice($paidPayments, 0, 6) as $p) {
    $h = $holderMap[(int)$p['planholder_id']] ?? null;
    if (!$h) {
        continue;
    }
    $recentPaid[] = [
        'id' => (int)$p['payment_id'],
        'code' => $p['payment_code'],
        'holderId' => (int)$h['planholder_id'],
        'holderNo' => $h['plan_holder_no'],
        'holderName' => trim($h['first_name'] . ' ' . $h['surname']),
        'amount' => (float)$p['amount'],
        'date' => $p['payment_date'],
        'agentName' => $p['agent_name'] ?? $h['agent_name'],
        'status' => $p['status'],
    ];
}

json_response([
    'curMonth' => $curMonth,
    'curMonthLabel' => format_month_label($curMonth),
    'kpis' => [
        'totalHolders' => count($holders),
        'paidThisMonth' => count($paidThisMonthHolders),
        'newMembersThisMonth' => $newMembersThisMonth,
        'totalCollectedThisMonth' => round($totalCollectedThisMonth, 2),
        'pendingRemittancesCount' => $pendingRemittancesCount,
        'pendingRemittancesAmount' => round($pendingRemittancesAmount, 2),
        'lapsedAccounts' => $lapsedCount,
        'nearingContestabilityCount' => count($nearingContestability),
    ],
    'overview' => [
        'active' => $activeCount,
        'paidThisMonth' => count($paidThisMonthHolders),
        'dueOrOverdue' => $dueOrOverdueCount,
        'lapsed' => $lapsedCount,
        'contestable' => $contestableCount,
    ],
    'monthlyRevenue' => $monthlySeries,
    'planBreakdown' => $plansBreakdown,
    'nearingContestability' => array_slice($nearingContestability, 0, 8),
    'recentRegistrations' => $recentRegistrations,
    'recentPayments' => $recentPaid,
]);
