<?php
declare(strict_types=1);

require_once __DIR__ . '/config.php';

function mask_word(string $word): string
{
    $w = trim($word);
    if ($w === '') {
        return '';
    }
    $first = mb_substr($w, 0, 1, 'UTF-8');
    return mb_strtoupper($first, 'UTF-8') . '***';
}

function mask_full_name(string $first, string $middle, string $surname): string
{
    $raw = trim("$first $middle $surname");
    $parts = preg_split('/\s+/u', $raw) ?: [];
    $masked = array_filter(array_map('mask_word', $parts));
    return implode(' ', $masked);
}

function mask_holder_no(string $holderNo): string
{
    if (preg_match('/^([A-Za-z]+)-([A-Za-z0-9]+)-(\d+)$/', $holderNo, $m)) {
        return $m[1] . '-****-' . $m[3];
    }
    if (strlen($holderNo) > 4) {
        return 'DM-****-' . substr($holderNo, -4);
    }
    return 'DM-****';
}

function add_months_ym(string $ym, int $delta): string
{
    [$y, $m] = array_map('intval', explode('-', $ym));
    $total = $y * 12 + ($m - 1) + $delta;
    $ny = intdiv($total, 12);
    $nm = ($total % 12) + 1;
    return sprintf('%04d-%02d', $ny, $nm);
}

function month_range_ym(string $startYm, string $endYm): array
{
    $out = [];
    for ($k = $startYm; $k <= $endYm; $k = add_months_ym($k, 1)) {
        $out[] = $k;
    }
    return $out;
}

function age_at_date(string $birthDate, string $onDate = APP_TODAY): int
{
    if ($birthDate === '') {
        return 0;
    }
    $b = new DateTimeImmutable($birthDate);
    $o = new DateTimeImmutable($onDate);
    return $b->diff($o)->y;
}

function contest_required_months(int $ageAtRegistration): int
{
    if ($ageAtRegistration >= 66) {
        return 36;
    }
    if ($ageAtRegistration >= 61) {
        return 24;
    }
    return 12;
}

function format_month_label(string $ym): string
{
    $dt = DateTimeImmutable::createFromFormat('!Y-m', $ym);
    return $dt ? $dt->format('F Y') : $ym;
}

/**
 * Derives full ledger state for a plan holder.
 * Only 'Paid' payments count toward streak, contestability, and last_payment_date.
 * 'Pending' payments are displayed as Pending Remittance and do NOT advance streak until Admin accepts.
 */
function derive_holder_ledger(array $holder, array $payments, string $today = APP_TODAY): array
{
    $curMonth = substr($today, 0, 7);
    $age = age_at_date((string)$holder['birth_date'], $today);
    $regAge = age_at_date((string)$holder['birth_date'], (string)$holder['registration_date']);
    $required = contest_required_months($regAge);

    $paidByMonth = [];
    $pendingByMonth = [];
    $rejectedByMonth = [];

    foreach ($payments as $p) {
        $m = (string)$p['month_covered'];
        $st = (string)$p['status'];
        if ($st === 'Paid') {
            $paidByMonth[$m] = $p;
        } elseif ($st === 'Pending') {
            $pendingByMonth[$m] = $p;
        } elseif ($st === 'Rejected') {
            if (!isset($rejectedByMonth[$m])) {
                $rejectedByMonth[$m] = $p;
            }
        }
    }

    $maxMonth = $curMonth;
    foreach (array_merge(array_keys($paidByMonth), array_keys($pendingByMonth)) as $m) {
        if ($m > $maxMonth) {
            $maxMonth = $m;
        }
    }

    $regMonth = substr((string)$holder['registration_date'], 0, 7);
    $streak = 0;
    $miss = 0;
    $lapsed = false;
    $completed = false;
    $everLapsed = false;
    $contestableDate = null;
    $rows = [];

    foreach (month_range_ym($regMonth, $maxMonth) as $m) {
        if (isset($paidByMonth[$m])) {
            $p = $paidByMonth[$m];
            $streak++;
            $miss = 0;
            $lapsed = false;
            if ($streak >= $required && !$completed) {
                $completed = true;
                $contestableDate = (string)$p['payment_date'];
            }
            $rows[] = [
                'month' => $m,
                'status' => 'Paid',
                'payment' => $p,
                'rejectedPayment' => null,
            ];
        } elseif (isset($pendingByMonth[$m])) {
            $rows[] = [
                'month' => $m,
                'status' => 'Pending',
                'payment' => $pendingByMonth[$m],
                'rejectedPayment' => null,
            ];
        } elseif ($m >= $curMonth) {
            $rows[] = [
                'month' => $m,
                'status' => isset($rejectedByMonth[$m]) ? 'Rejected' : 'Due',
                'payment' => $rejectedByMonth[$m] ?? null,
                'rejectedPayment' => $rejectedByMonth[$m] ?? null,
            ];
        } else {
            $miss++;
            if ($miss >= 2) {
                $lapsed = true;
                $everLapsed = true;
                $streak = 0;
                $completed = false;
                $contestableDate = null;
                $rows[] = [
                    'month' => $m,
                    'status' => 'Lapsed',
                    'payment' => $rejectedByMonth[$m] ?? null,
                    'rejectedPayment' => $rejectedByMonth[$m] ?? null,
                ];
            } else {
                $rows[] = [
                    'month' => $m,
                    'status' => 'Missed',
                    'payment' => $rejectedByMonth[$m] ?? null,
                    'rejectedPayment' => $rejectedByMonth[$m] ?? null,
                ];
            }
        }
    }

    $currentPaid = isset($paidByMonth[$curMonth]);
    $currentPending = isset($pendingByMonth[$curMonth]);

    $nextPayment = $curMonth;
    while (isset($paidByMonth[$nextPayment])) {
        $nextPayment = add_months_ym($nextPayment, 1);
    }

    $paidPayments = array_values($paidByMonth);
    usort($paidPayments, static fn(array $a, array $b): int => strcmp((string)$b['payment_date'], (string)$a['payment_date']));
    $lastPayment = $paidPayments[0] ?? null;

    $planStatus = $lapsed ? 'Lapsed' : 'Active';
    if ($lapsed) {
        $paymentStatus = 'Lapsed';
    } elseif ($currentPaid) {
        $paymentStatus = 'Up to Date';
    } elseif ($currentPending) {
        $paymentStatus = 'Pending';
    } elseif ($miss >= 1) {
        $paymentStatus = 'Overdue';
    } else {
        $paymentStatus = 'Due';
    }

    if ($completed) {
        $contestStatus = 'Completed';
    } elseif ($lapsed || ($everLapsed && $streak === 0)) {
        $contestStatus = 'Reset (Lapsed)';
    } else {
        $contestStatus = 'In Progress';
    }

    return [
        'age' => $age,
        'streak' => $streak,
        'required' => $required,
        'completed' => $completed,
        'contestableDate' => $contestableDate,
        'lapsed' => $lapsed,
        'planStatus' => $planStatus,
        'paymentStatus' => $paymentStatus,
        'contestStatus' => $contestStatus,
        'currentPaid' => $currentPaid,
        'currentPending' => $currentPending,
        'hasRejectedCurrent' => isset($rejectedByMonth[$curMonth]) && !$currentPaid && !$currentPending,
        'missedCount' => $miss,
        'lastPayment' => $lastPayment,
        'nextPayment' => $nextPayment,
        'rows' => array_reverse($rows),
    ];
}

/**
 * Recomputes and updates plan_holder summary columns and appends contestability_log when triggered.
 */
function recompute_and_sync_holder(PDO $pdo, int $holderId, ?string $eventRemark = null): array
{
    $stmtH = $pdo->prepare('SELECT * FROM plan_holder WHERE planholder_id = :id');
    $stmtH->execute([':id' => $holderId]);
    $holder = $stmtH->fetch();
    if (!$holder) {
        throw new RuntimeException("Plan holder #$holderId not found");
    }

    $stmtP = $pdo->prepare(
        'SELECT p.*, a.name AS agent_name
         FROM payment p
         LEFT JOIN agent a ON a.agent_id = COALESCE(p.collected_by_agent_id, :holder_agent)
         WHERE p.planholder_id = :id
         ORDER BY p.month_covered ASC, p.payment_id DESC'
    );
    $stmtP->execute([
        ':id' => $holderId,
        ':holder_agent' => $holder['agent_id'],
    ]);
    $payments = $stmtP->fetchAll();

    $d = derive_holder_ledger($holder, $payments);

    $upd = $pdo->prepare(
        'UPDATE plan_holder
         SET current_streak = :streak,
             required_contest_months = :req,
             is_contestable = :is_cont,
             contestable_date = :cont_date,
             last_payment_date = :last_pay,
             plan_status = :plan_status
         WHERE planholder_id = :id'
    );
    $upd->execute([
        ':streak' => $d['streak'],
        ':req' => $d['required'],
        ':is_cont' => $d['completed'] ? 'true' : 'false',
        ':cont_date' => $d['contestableDate'],
        ':last_pay' => $d['lastPayment']['payment_date'] ?? null,
        ':plan_status' => $d['planStatus'],
        ':id' => $holderId,
    ]);

    if ($eventRemark !== null) {
        $eventType = $d['completed'] ? 'COMPLETED' : ($d['lapsed'] ? 'RESET_LAPSED' : 'PROGRESS');
        $log = $pdo->prepare(
            'INSERT INTO contestability_log (planholder_id, event_type, streak_count, required_months, is_contestable, contestable_date, remarks)
             VALUES (:id, :etype, :streak, :req, :is_cont, :cont_date, :remarks)'
        );
        $log->execute([
            ':id' => $holderId,
            ':etype' => $eventType,
            ':streak' => $d['streak'],
            ':req' => $d['required'],
            ':is_cont' => $d['completed'] ? 'true' : 'false',
            ':cont_date' => $d['contestableDate'],
            ':remarks' => $eventRemark,
        ]);
    }

    return $d;
}
