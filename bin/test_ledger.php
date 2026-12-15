<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/ledger_logic.php';

assert(mask_full_name('Juan', 'Reyes', 'Dela Cruz') === 'J*** R*** D*** C***');
assert(mask_holder_no('DM-2026-0142') === 'DM-****-0142');

// Pending payment must NOT count toward streak or contestability
$d = derive_holder_ledger(
    ['birth_date' => '1985-06-12', 'registration_date' => '2026-07-05'],
    [
        ['month_covered' => '2026-07', 'payment_date' => '2026-07-10', 'status' => 'Paid'],
        ['month_covered' => '2026-08', 'payment_date' => '2026-08-10', 'status' => 'Paid'],
        ['month_covered' => '2026-09', 'payment_date' => '2026-09-10', 'status' => 'Pending'],
    ],
    '2026-09-30'
);
if ($d['streak'] !== 2 || $d['paymentStatus'] !== 'Pending' || $d['completed'] !== false) {
    fwrite(STDERR, "Failed pending streak test\n");
    exit(1);
}

// 2 consecutive missed past months trigger Lapsed & streak reset
$lapsed = derive_holder_ledger(
    ['birth_date' => '1985-06-12', 'registration_date' => '2026-06-05'],
    [
        ['month_covered' => '2026-06', 'payment_date' => '2026-06-10', 'status' => 'Paid'],
    ],
    '2026-09-30'
);
if (!$lapsed['lapsed'] || $lapsed['planStatus'] !== 'Lapsed' || $lapsed['streak'] !== 0) {
    fwrite(STDERR, "Failed lapse reset test\n");
    exit(1);
}

// Contestability completion at 12 paid months (age 18-60)
$paid12 = [];
for ($m = 1; $m <= 12; $m++) {
    $ym = sprintf('2025-%02d', $m);
    $paid12[] = ['month_covered' => $ym, 'payment_date' => "$ym-15", 'status' => 'Paid'];
}
$comp = derive_holder_ledger(
    ['birth_date' => '1985-06-12', 'registration_date' => '2025-01-05'],
    $paid12,
    '2025-12-30'
);
if (!$comp['completed'] || $comp['streak'] !== 12 || $comp['contestStatus'] !== 'Completed') {
    fwrite(STDERR, "Failed contestability completion test\n");
    exit(1);
}

echo "LEDGER_LOGIC_OK\n";
