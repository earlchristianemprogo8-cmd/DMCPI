<?php
declare(strict_types=1);

/**
 * CLI setup script: creates tables (001_schema + 002_migration), and seeds realistic data
 * using real PHP password_hash(..., PASSWORD_BCRYPT) passwords.
 *
 * Usage:
 *   php bin/migrate_and_seed.php
 *   php bin/migrate_and_seed.php --fresh   (drops & recreates public schema first!)
 */

require_once __DIR__ . '/../includes/config.php';
require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

$fresh = in_array('--fresh', $argv ?? [], true);

$serverDsn = sprintf('pgsql:host=%s;port=%s;dbname=postgres', DB_HOST, DB_PORT);
$serverPdo = new PDO($serverDsn, DB_USER, DB_PASS, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
]);

$exists = $serverPdo->prepare('SELECT 1 FROM pg_database WHERE datname = :db');
$exists->execute([':db' => DB_NAME]);
if (!$exists->fetchColumn()) {
    $dbIdent = str_replace('"', '""', DB_NAME);
    $serverPdo->exec("CREATE DATABASE \"$dbIdent\"");
    echo "Created database: " . DB_NAME . PHP_EOL;
}

require_once __DIR__ . '/../includes/db.php';
$pdo = db();

if ($fresh) {
    $pdo->exec('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    echo "Reset public schema (--fresh)." . PHP_EOL;
}

function run_sql_statements(PDO $pdo, string $file): void
{
    $sql = file_get_contents($file);
    if ($sql === false) {
        throw new RuntimeException("Cannot read $file");
    }
    // Split ALTER TYPE statements if present before BEGIN so PostgreSQL executes them outside transaction
    $pdo->exec($sql);
}

$hasAdminTable = (bool)$pdo->query("SELECT to_regclass('public.admin')")->fetchColumn();
if (!$hasAdminTable) {
    run_sql_statements($pdo, __DIR__ . '/../sql/001_schema.sql');
    echo "Applied 001_schema.sql" . PHP_EOL;
}

$hasLookupTable = (bool)$pdo->query("SELECT to_regclass('public.lookup_attempt')")->fetchColumn();
if (!$hasLookupTable) {
    $mig = file_get_contents(__DIR__ . '/../sql/002_migration_security_agent_workflow.sql');
    if ($mig === false) {
        throw new RuntimeException('Cannot read migration file');
    }
    $beginPos = strpos($mig, 'BEGIN;');
    if ($beginPos !== false) {
        $pre = trim(substr($mig, 0, $beginPos));
        $tx = trim(substr($mig, $beginPos));
        foreach (array_filter(array_map('trim', explode(';', $pre))) as $stmt) {
            $cleanStmt = trim((string)preg_replace('/^\s*--.*$/m', '', $stmt));
            if ($cleanStmt !== '') {
                $pdo->exec($cleanStmt);
            }
        }
        $pdo->exec($tx);
    } else {
        $pdo->exec($mig);
    }
    echo "Applied 002_migration_security_agent_workflow.sql" . PHP_EOL;
}

$hasBenefitTable = (bool)$pdo->query("SELECT to_regclass('public.plan_benefit')")->fetchColumn();
if (!$hasBenefitTable) {
    run_sql_statements($pdo, __DIR__ . '/../sql/003_migration_incremental_addons.sql');
    echo "Applied 003_migration_incremental_addons.sql" . PHP_EOL;
}

if ((int)$pdo->query('SELECT COUNT(*) FROM admin')->fetchColumn() > 0) {
    echo "Database already seeded. Run with --fresh to rebuild." . PHP_EOL;
    exit(0);
}

$pdo->beginTransaction();
try {
    // 1. Seed Admin (password: admin123)
    $adminStmt = $pdo->prepare(
        'INSERT INTO admin (username, full_name, email, password_hash) VALUES (:u, :n, :e, :p) RETURNING admin_id'
    );
    $adminStmt->execute([
        ':u' => 'admin',
        ':n' => 'Admin Officer',
        ':e' => 'admin@diamondmemorial.ph',
        ':p' => password_hash('admin123', PASSWORD_BCRYPT),
    ]);
    $adminId = (int)$adminStmt->fetchColumn();

    // 2. Seed Plans
    $seedPlans = [
        ['PL-001', 'GLORY', 175, 525, 1050, 2100, 55000, 5000, 20, '2024-01-01', '2027-12-31', 'Active'],
        ['PL-002', 'STANDARD', 275, 825, 1650, 3300, 65000, 5000, 15, '2024-01-01', '2027-12-31', 'Active'],
        ['PL-003', 'SAFE', 750, 2250, 4500, 9000, 75000, 5000, 7, '2024-01-01', '2027-12-31', 'Active'],
        ['PL-004', 'HOLIDAY CARE', 320, 960, 1920, 3840, 68000, 7500, 12, '2025-11-01', '2026-01-31', 'Inactive'],
    ];
    $planIds = [];
    $planRows = [];
    $planStmt = $pdo->prepare(
        'INSERT INTO plan_category (plan_code, plan_name, monthly_premium, quarterly_premium, semi_annual_premium, annual_premium, memorial_worth, grocery_worth, term_years, effective_date, expiration_date, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING plan_id'
    );
    foreach ($seedPlans as $sp) {
        $planStmt->execute($sp);
        $pid = (int)$planStmt->fetchColumn();
        $planIds[] = $pid;
        $planRows[$pid] = $sp;
    }

    // 3. Seed Agents (default password for all agents: agent123)
    $seedAgents = [
        ['AG-001', 'Maria Santos', 42, '0917 482 3310', 'maria.santos@diamondmemorial.ph', 'Purok 3, Brgy. Parian, Calamba City, Laguna', 'maria.santos'],
        ['AG-002', 'Roberto Villanueva', 51, '0918 225 7741', 'r.villanueva@diamondmemorial.ph', 'Rizal St., Brgy. San Roque, San Pablo City, Laguna', 'r.villanueva'],
        ['AG-003', 'Liza Manalo', 36, '0927 614 0092', 'liza.manalo@diamondmemorial.ph', 'Purok 1, Brgy. Bagumbayan, Santa Cruz, Laguna', 'liza.manalo'],
        ['AG-004', 'Ramon Aquino', 47, '0935 870 1128', 'ramon.aquino@diamondmemorial.ph', 'Mabini Ave., Brgy. Batong Malake, Los Baños, Laguna', 'ramon.aquino'],
        ['AG-005', 'Cristina Bautista', 39, '0995 301 6654', 'c.bautista@diamondmemorial.ph', 'Purok 5, Brgy. Pansol, Calamba City, Laguna', 'c.bautista'],
    ];
    $agentIds = [];
    $agentHash = password_hash('agent123', PASSWORD_BCRYPT);
    $agentStmt = $pdo->prepare(
        'INSERT INTO agent (agent_code, name, age, contact, email, address, username, password_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING agent_id'
    );
    foreach ($seedAgents as $sa) {
        $agentStmt->execute([...$sa, $agentHash]);
        $agentIds[] = (int)$agentStmt->fetchColumn();
    }

    // 4. Seed 40 Plan Holders + Beneficiaries + Payments relative to APP_CUR_MONTH
    $names = [
        ['Dela Cruz', 'Juan', 'Reyes', 'Male'], ['Garcia', 'Ana', 'Lopez', 'Female'], ['Mendoza', 'Jose', 'Ramos', 'Male'],
        ['Torres', 'Rosalinda', 'Cruz', 'Female'], ['Flores', 'Eduardo', 'Santos', 'Male'], ['Navarro', 'Carmelita', 'Diaz', 'Female'],
        ['Castillo', 'Ricardo', 'Perez', 'Male'], ['Soriano', 'Teresita', 'Gomez', 'Female'], ['Ramirez', 'Antonio', 'Fernandez', 'Male'],
        ['Del Rosario', 'Luzviminda', 'Castro', 'Female'], ['Aguilar', 'Felipe', 'Morales', 'Male'], ['Pascual', 'Imelda', 'Rivera', 'Female'],
        ['Salazar', 'Rogelio', 'Domingo', 'Male'], ['Valdez', 'Josefina', 'Marquez', 'Female'], ['Cabrera', 'Danilo', 'Ocampo', 'Male'],
        ['Ignacio', 'Maricel', 'Tolentino', 'Female'], ['Santiago', 'Ernesto', 'Lim', 'Male'], ['De Guzman', 'Norma', 'Padilla', 'Female'],
        ['Mercado', 'Alfredo', 'Robles', 'Male'], ['Estrada', 'Gloria', 'Serrano', 'Female'], ['Francisco', 'Benjamin', 'Uy', 'Male'],
        ['Samonte', 'Evangeline', 'Tan', 'Female'], ['Villareal', 'Conrado', 'Abad', 'Male'], ['Lacson', 'Perla', 'Manalo', 'Female'],
        ['Gonzales', 'Arnel', 'Bernardo', 'Male'], ['Ramos', 'Leticia', 'Dizon', 'Female'], ['Cortez', 'Romeo', 'Galang', 'Male'],
        ['Sison', 'Aurora', 'Javier', 'Female'], ['Buenaventura', 'Nestor', 'Magno', 'Male'], ['Panganiban', 'Corazon', 'Legaspi', 'Female'],
        ['Macaraeg', 'Wilfredo', 'Sy', 'Male'], ['Enriquez', 'Marites', 'Yap', 'Female'], ['Dimaculangan', 'Rodel', 'Katigbak', 'Male'],
        ['Quiambao', 'Estela', 'Rivera', 'Female'], ['Tuazon', 'Virgilio', 'Lao', 'Male'], ['Bautista', 'Juanita', 'Cruz', 'Female'],
        ['Lopez', 'Marcelo', 'Dela Paz', 'Male'], ['Reyes', 'Dolores', 'Aquino', 'Female'], ['Manalastas', 'Efren', 'Sarmiento', 'Male'],
        ['Villanueva', 'Rebecca', 'Ong', 'Female'],
    ];
    $towns = [
        ['Brgy. Parian', 'Calamba City'], ['Brgy. San Roque', 'San Pablo City'], ['Brgy. Bagumbayan', 'Santa Cruz'],
        ['Brgy. Batong Malake', 'Los Baños'], ['Brgy. Pansol', 'Calamba City'], ['Brgy. Poblacion', 'Bay'],
    ];
    $jobs = ['Public School Teacher', 'Sari-sari Store Owner', 'Tricycle Driver', 'Farmer', 'Office Clerk', 'Retired', 'Vendor', 'Nurse', 'Carpenter', 'Housewife'];
    $incomes = ['Below ₱10,000', '₱10,000 – ₱20,000', '₱20,001 – ₱40,000', 'Above ₱40,000'];
    $benFirst = ['Maria', 'Jose', 'Angela', 'Mark', 'Kristine', 'Paolo', 'Grace', 'Jerome'];
    $rels = ['Spouse', 'Child', 'Child', 'Parent', 'Sibling'];
    $patterns = ['good', 'due', 'lapsed', 'gap', 'good', 'reinstated', 'good'];

    $curYm = APP_CUR_MONTH;
    $yearPrefix = substr($curYm, 0, 4);

    $holderStmt = $pdo->prepare(
        'INSERT INTO plan_holder (
            plan_holder_no, surname, first_name, middle_name, sex, civil_status, income_bracket,
            birth_date, birthplace, occupation, religion, street, barangay, city, province,
            registration_date, agent_id, plan_id,
            plan_name_snapshot, monthly_premium_snapshot, quarterly_premium_snapshot, semi_annual_snapshot,
            annual_premium_snapshot, memorial_worth_snapshot, grocery_worth_snapshot, term_years_snapshot,
            required_contest_months
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING planholder_id'
    );
    $benStmt = $pdo->prepare(
        'INSERT INTO beneficiary (planholder_id, full_name, birth_date, relationship, civil_status) VALUES (?, ?, ?, ?, ?)'
    );
    $payStmt = $pdo->prepare(
        'INSERT INTO payment (payment_code, planholder_id, month_covered, payment_date, amount, receipt_no, status, collected_by_agent_id, admin_id, note, date_recorded)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );

    $payCounter = 1;
    $holderIds = [];

    foreach ($names as $i => [$surname, $first, $middle, $sex]) {
        $planIdx = $i === 0 ? 1 : [1, 0, 1, 2, 0, 1, 0][$i % 7];
        $planId = $planIds[$planIdx];
        $sp = $planRows[$planId];
        $agentIdx = $i === 0 ? 0 : $i % 5;
        $agentId = $agentIds[$agentIdx];

        // Spread registration dates from 18 months ago up to current month; i===0 registered 7 months ago (nearing contestability / clean record)
        $monthsBack = $i === 0 ? 10 : ($i % 9 === 4 ? 0 : (3 + (($i * 5) % 16)));
        $regMonth = add_months_ym($curYm, -$monthsBack);
        $regDay = $monthsBack === 0 ? min(15, (int)substr(APP_TODAY, 8, 2)) : (1 + (($i * 3) % 25));
        $regDate = sprintf('%s-%02d', $regMonth, max(1, $regDay));

        $birthDate = $i === 0
            ? '1985-06-12'
            : sprintf('%04d-%02d-%02d', 1952 + (($i * 13) % 48), 1 + ($i % 12), 3 + (($i * 7) % 25));

        [$barangay, $city] = $towns[$i % count($towns)];
        $holderNo = sprintf('DM-%s-%04d', $yearPrefix, $i + 1);
        $reqMonths = contest_required_months(age_at_date($birthDate, $regDate));

        $holderStmt->execute([
            $holderNo, $surname, $first, $middle, $sex,
            $i === 0 ? 'Married' : ['Married', 'Single', 'Married', 'Widowed'][$i % 4],
            $i === 0 ? '₱20,001 – ₱40,000' : $incomes[$i % 4],
            $birthDate,
            $i === 0 ? 'Calamba City, Laguna' : "$city, Laguna",
            $i === 0 ? 'Public School Teacher' : $jobs[$i % count($jobs)],
            $i % 6 === 3 ? 'Iglesia ni Cristo' : 'Roman Catholic',
            'Purok ' . (1 + ($i % 7)), $barangay, $city, 'Laguna',
            $regDate, $agentId, $planId,
            $sp[1], $sp[2], $sp[3], $sp[4], $sp[5], $sp[6], $sp[7], $sp[8],
            $reqMonths,
        ]);
        $hid = (int)$holderStmt->fetchColumn();
        $holderIds[] = [$hid, $holderNo, "$first $surname", $agentId, $sp[2]];

        $benBirth = sprintf('%04d-%02d-14', 1975 + (($i * 11) % 40), 1 + (($i * 5) % 12));
        $benStmt->execute([$hid, $benFirst[$i % count($benFirst)] . ' ' . $surname, $benBirth, $rels[$i % count($rels)], $i % 3 === 0 ? 'Married' : 'Single']);
        if ($i % 4 === 1) {
            $benStmt->execute([$hid, $benFirst[($i + 3) % count($benFirst)] . ' ' . $surname, '2008-03-21', 'Child', 'Single']);
        }

        $pat = $i === 0 ? 'good' : ($regMonth === $curYm ? 'good' : $patterns[$i % count($patterns)]);
        $skip = [];
        if ($pat === 'due') {
            $skip[$curYm] = true;
        } elseif ($pat === 'lapsed') {
            foreach ([0, -1, -2] as $offset) {
                $skip[add_months_ym($curYm, $offset)] = true;
            }
        } elseif ($pat === 'gap') {
            $skip[add_months_ym($curYm, -4)] = true;
        } elseif ($pat === 'reinstated') {
            foreach ([-6, -5] as $offset) {
                $skip[add_months_ym($curYm, $offset)] = true;
            }
        }

        $day = $i === 0 ? 15 : 5 + (($i * 2) % 20);
        foreach (month_range_ym($regMonth, $curYm) as $m) {
            if (isset($skip[$m])) {
                continue;
            }
            // Leave holders #2 and #7 (both 'due' under AG-001 / AG-003) as Pending Remittance examples!
            $isPendingDemo = ($m === $curYm && in_array($i, [5, 11], true));
            $dd = $m === $regMonth ? max($day, (int)substr($regDate, 8, 2)) : $day;
            if ($m === $curYm) {
                $dd = min($dd, max(1, (int)substr(APP_TODAY, 8, 2)));
            }
            $payDate = sprintf('%s-%02d', $m, $dd);
            $mmdd = substr($m, 5, 2) . sprintf('%02d', $dd);
            $code = sprintf('PAY-%05d', $payCounter++);
            $orNo = $isPendingDemo ? null : sprintf('OR-%s-%s-%03d', substr($m, 0, 4), $mmdd, $i + 1);
            $status = $isPendingDemo ? 'Pending' : 'Paid';

            $payStmt->execute([
                $code,
                $hid,
                $m,
                $payDate,
                $sp[2],
                $orNo,
                $status,
                $agentId,
                $isPendingDemo ? null : $adminId,
                $isPendingDemo ? 'Collected cash in field, awaiting remittance turnover' : null,
                $isPendingDemo ? null : ($payDate . ' 14:30:00'),
            ]);

            if ($isPendingDemo) {
                $agentName = $seedAgents[$agentIdx][1];
                create_notification(
                    $pdo,
                    'admin',
                    null,
                    'pending_remittance',
                    sprintf('Agent %s collected ₱%s from %s %s for %s, awaiting remittance.', $agentName, number_format((float)$sp[2], 2), $first, $surname, format_month_label($m)),
                    $hid
                );
            }
        }

        recompute_and_sync_holder($pdo, $hid, 'Initial ledger seed synchronization');
    }

    $pdo->commit();
    echo "Seeded admin (admin@diamondmemorial.ph / admin123), 5 agents (username / agent123), 4 plans, 40 plan holders, payments, and pending remittances." . PHP_EOL;
} catch (Throwable $e) {
    $pdo->rollBack();
    fwrite(STDERR, 'Seed failed: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}
