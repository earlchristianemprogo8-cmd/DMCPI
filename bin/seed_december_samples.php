<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/db.php';
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

$pdo = db();
$pdo->beginTransaction();

try {
    $adminId = (int)$pdo->query('SELECT admin_id FROM admin LIMIT 1')->fetchColumn();
    $holders = $pdo->query('SELECT * FROM plan_holder ORDER BY planholder_id ASC')->fetchAll();
    $nextPay = (int)$pdo->query('SELECT COALESCE(MAX(payment_id), 0) + 1 FROM payment')->fetchColumn();

    $insPay = $pdo->prepare(
        'INSERT INTO payment (payment_code, planholder_id, month_covered, payment_date, amount, receipt_no, status, collected_by_agent_id, admin_id, note, date_recorded)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO NOTHING'
    );
    $chk = $pdo->prepare(
        "SELECT 1 FROM payment WHERE planholder_id = ? AND month_covered = '2026-12' AND status IN ('Paid', 'Pending') LIMIT 1"
    );

    $paidAdded = 0;
    $pendingAdded = 0;

    foreach ($holders as $idx => $h) {
        $hid = (int)$h['planholder_id'];
        $chk->execute([$hid]);
        if ($chk->fetch()) {
            continue;
        }
        // Leave every 5th holder unpaid/due so reports also show variety
        if ($idx % 5 === 2) {
            continue;
        }

        $isPend = in_array($idx, [5, 11, 17], true);
        $day = 1 + ($idx % 14);
        $pdate = sprintf('2026-12-%02d', $day);
        $code = sprintf('PAY-%05d', $nextPay++);
        $orNo = $isPend ? null : sprintf('OR-2026-12%02d-%03d', $day, $idx + 1);
        $status = $isPend ? 'Pending' : 'Paid';

        $insPay->execute([
            $code,
            $hid,
            '2026-12',
            $pdate,
            $h['monthly_premium_snapshot'],
            $orNo,
            $status,
            $h['agent_id'],
            $isPend ? null : $adminId,
            $isPend ? 'Collected in field (Dec 2026), awaiting remittance' : 'December 2026 collection',
            $isPend ? null : $pdate . ' 15:00:00',
        ]);

        if ($isPend) {
            $pendingAdded++;
            create_notification(
                $pdo,
                'admin',
                null,
                'pending_remittance',
                sprintf(
                    'Agent collected ₱%s from %s %s for December 2026, awaiting remittance.',
                    number_format((float)$h['monthly_premium_snapshot'], 2),
                    $h['first_name'],
                    $h['surname']
                ),
                $hid
            );
        } else {
            $paidAdded++;
        }

        recompute_and_sync_holder($pdo, $hid, 'December 2026 sample payment sync');
    }

    $insLA = $pdo->prepare('INSERT INTO lookup_attempt (planholder_id, ip_address, attempted_at, success) VALUES (?, ?, ?, ?)');
    foreach ([
        [1, '127.0.0.1', '2026-12-15 09:12:00', 'true'],
        [2, '192.168.1.24', '2026-12-15 10:05:00', 'false'],
        [2, '192.168.1.24', '2026-12-15 10:06:00', 'true'],
        [4, '10.0.0.15', '2026-12-15 14:20:00', 'false'],
    ] as $la) {
        $insLA->execute($la);
    }

    audit_log($pdo, 'public', null, 'PUBLIC_LOOKUP_SUCCESS', 'plan_holder', 1, ['source' => 'sample_seed']);
    audit_log($pdo, 'public', null, 'PUBLIC_LOOKUP_FAIL', 'plan_holder', 4, ['reason' => 'birthdate_mismatch']);
    audit_log($pdo, 'agent', 1, 'AGENT_MARK_PAID', 'payment', '2026-12', ['note' => 'Sample Dec 2026 collection']);
    audit_log($pdo, 'admin', $adminId, 'ADMIN_ACCEPT_REMITTANCE', 'remittance', '2026-12', ['note' => 'Sample Dec 2026 remittance']);

    $pdo->commit();
    echo "Added Dec 2026 Paid: $paidAdded, Pending: $pendingAdded" . PHP_EOL;
    echo 'Total lookup_attempt: ' . $pdo->query('SELECT COUNT(*) FROM lookup_attempt')->fetchColumn() . PHP_EOL;
    echo 'Total audit_log: ' . $pdo->query('SELECT COUNT(*) FROM audit_log')->fetchColumn() . PHP_EOL;
} catch (Throwable $e) {
    $pdo->rollBack();
    fwrite(STDERR, 'Error: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
