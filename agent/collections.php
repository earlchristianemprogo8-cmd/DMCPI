<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET');
$agent = require_role('agent');
$agentId = $agent['id'];
$pdo = db();

$filter = strtolower(trim((string)($_GET['filter'] ?? 'all'))); // all | due | overdue | pending | paid | rejected
$q = mb_strtolower(trim((string)($_GET['q'] ?? '')), 'UTF-8');
$curMonth = APP_CUR_MONTH;

// Strictly scope to plan holders assigned to this agent
$hStmt = $pdo->prepare('SELECT * FROM plan_holder WHERE agent_id = :aid ORDER BY surname ASC, first_name ASC');
$hStmt->execute([':aid' => $agentId]);
$holders = $hStmt->fetchAll();

$pStmt = $pdo->prepare(
    'SELECT p.*
     FROM payment p
     JOIN plan_holder h ON h.planholder_id = p.planholder_id
     WHERE h.agent_id = :aid
     ORDER BY p.month_covered ASC, p.payment_id DESC'
);
$pStmt->execute([':aid' => $agentId]);
$payments = $pStmt->fetchAll();

$byHolder = [];
foreach ($payments as $p) {
    $byHolder[(int)$p['planholder_id']][] = $p;
}

$totalToCollect = 0.0;
$totalPendingRemittance = 0.0;
$totalRemittedApproved = 0.0;
$overdueCount = 0;

$items = [];

foreach ($holders as $h) {
    $hid = (int)$h['planholder_id'];
    $hPayments = $byHolder[$hid] ?? [];
    $d = derive_holder_ledger($h, $hPayments);

    $pendingThisMonth = null;
    $rejectedLatest = null;
    $paidThisMonth = null;

    foreach ($hPayments as $p) {
        if ($p['status'] === 'Pending' && $p['month_covered'] === $curMonth) {
            $pendingThisMonth = $p;
        }
        if ($p['status'] === 'Paid' && $p['month_covered'] === $curMonth) {
            $paidThisMonth = $p;
        }
        if ($p['status'] === 'Rejected') {
            $rejectedLatest = $p;
        }
    }

    // Also include any pending payment from earlier missed months
    $anyPending = null;
    foreach ($hPayments as $p) {
        if ($p['status'] === 'Pending') {
            $anyPending = $p;
            $totalPendingRemittance += (float)$p['amount'];
        } elseif ($p['status'] === 'Paid' && $p['month_covered'] === $curMonth) {
            $totalRemittedApproved += (float)$p['amount'];
        }
    }

    $dueMonth = $d['nextPayment'];
    $monthly = (float)$h['monthly_premium_snapshot'];

    if ($paidThisMonth) {
        $collectionStatus = 'Paid';
    } elseif ($pendingThisMonth || $anyPending) {
        $collectionStatus = 'Pending Remittance';
    } elseif ($d['missedCount'] >= 1 || $d['lapsed']) {
        $collectionStatus = 'Overdue';
        $overdueCount++;
        $totalToCollect += $monthly;
    } elseif ($rejectedLatest && !$paidThisMonth && !$pendingThisMonth) {
        $collectionStatus = 'Rejected';
        $totalToCollect += $monthly;
    } else {
        $collectionStatus = 'Unpaid';
        $totalToCollect += $monthly;
    }

    $name = trim($h['first_name'] . ' ' . $h['surname']);
    $searchBlob = mb_strtolower($h['plan_holder_no'] . ' ' . $name . ' ' . $h['surname'], 'UTF-8');
    if ($q !== '' && !str_contains($searchBlob, $q)) {
        continue;
    }

    $matchesFilter = match ($filter) {
        'due' => in_array($collectionStatus, ['Unpaid', 'Rejected'], true),
        'overdue' => $collectionStatus === 'Overdue',
        'pending' => $collectionStatus === 'Pending Remittance',
        'paid' => $collectionStatus === 'Paid',
        'rejected' => $collectionStatus === 'Rejected' || $rejectedLatest !== null,
        default => true,
    };

    if (!$matchesFilter) {
        continue;
    }

    $items[] = [
        'holderId' => $hid,
        'holderNo' => $h['plan_holder_no'],
        'name' => $name,
        'planName' => $h['plan_name_snapshot'],
        'monthlyPremium' => $monthly,
        'dueMonth' => $anyPending ? $anyPending['month_covered'] : ($paidThisMonth ? $curMonth : $dueMonth),
        'collectionStatus' => $collectionStatus,
        'planStatus' => $d['planStatus'],
        'streak' => $d['streak'],
        'required' => $d['required'],
        'pendingPayment' => $anyPending ? [
            'id' => (int)$anyPending['payment_id'],
            'code' => $anyPending['payment_code'],
            'month' => $anyPending['month_covered'],
            'amount' => (float)$anyPending['amount'],
            'date' => $anyPending['payment_date'],
            'note' => $anyPending['note'],
            'ref' => $anyPending['receipt_no'],
        ] : null,
        'rejectedPayment' => $rejectedLatest ? [
            'id' => (int)$rejectedLatest['payment_id'],
            'month' => $rejectedLatest['month_covered'],
            'amount' => (float)$rejectedLatest['amount'],
            'reason' => $rejectedLatest['rejection_reason'],
        ] : null,
    ];
}

json_response([
    'curMonth' => $curMonth,
    'curMonthLabel' => format_month_label($curMonth),
    'summary' => [
        'assignedCount' => count($holders),
        'totalToCollect' => round($totalToCollect, 2),
        'totalPendingRemittance' => round($totalPendingRemittance, 2),
        'totalRemittedApproved' => round($totalRemittedApproved, 2),
        'overdueCount' => $overdueCount,
    ],
    'items' => $items,
]);
