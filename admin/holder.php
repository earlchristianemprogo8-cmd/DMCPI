<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';
require_once __DIR__ . '/../includes/ledger_logic.php';

handle_preflight();
require_method('GET');
require_role('admin');

$id = (int)($_GET['id'] ?? 0);
if ($id <= 0) {
    json_error('Plan holder ID is required.', 422);
}

$pdo = db();
$stmt = $pdo->prepare(
    'SELECT h.*, a.name AS agent_name, a.agent_code, a.contact AS agent_contact
     FROM plan_holder h
     JOIN agent a ON a.agent_id = h.agent_id
     WHERE h.planholder_id = :id
     LIMIT 1'
);
$stmt->execute([':id' => $id]);
$h = $stmt->fetch();
if (!$h) {
    json_error('Plan holder not found.', 404);
}

$benStmt = $pdo->prepare('SELECT * FROM beneficiary WHERE planholder_id = :id ORDER BY beneficiary_id ASC');
$benStmt->execute([':id' => $id]);
$beneficiaries = array_map(static fn(array $b): array => [
    'id' => (int)$b['beneficiary_id'],
    'name' => $b['full_name'],
    'birthDate' => $b['birth_date'],
    'age' => age_at_date((string)$b['birth_date']),
    'relationship' => $b['relationship'],
    'civil' => $b['civil_status'],
], $benStmt->fetchAll());

$payStmt = $pdo->prepare(
    'SELECT p.*, a.name AS agent_name, ad.full_name AS admin_name
     FROM payment p
     LEFT JOIN agent a ON a.agent_id = COALESCE(p.collected_by_agent_id, :holder_agent)
     LEFT JOIN admin ad ON ad.admin_id = p.admin_id
     WHERE p.planholder_id = :id
     ORDER BY p.month_covered ASC, p.payment_id DESC'
);
$payStmt->execute([':id' => $id, ':holder_agent' => (int)$h['agent_id']]);
$payments = $payStmt->fetchAll();

$d = derive_holder_ledger($h, $payments);

$formatPayment = static function (?array $p): ?array {
    if (!$p) {
        return null;
    }
    return [
        'id' => (int)$p['payment_id'],
        'code' => $p['payment_code'],
        'holderId' => (int)$p['planholder_id'],
        'date' => $p['payment_date'],
        'month' => $p['month_covered'],
        'amount' => (float)$p['amount'],
        'agentId' => $p['collected_by_agent_id'] !== null ? (int)$p['collected_by_agent_id'] : null,
        'agentName' => $p['agent_name'] ?? null,
        'adminId' => $p['admin_id'] !== null ? (int)$p['admin_id'] : null,
        'adminName' => $p['admin_name'] ?? null,
        'remittanceId' => $p['remittance_id'] !== null ? (int)$p['remittance_id'] : null,
        'ref' => $p['receipt_no'],
        'status' => $p['status'],
        'note' => $p['note'],
        'rejectionReason' => $p['rejection_reason'],
        'dateRecorded' => $p['date_recorded'],
    ];
};

$rows = array_map(static fn(array $r): array => [
    'month' => $r['month'],
    'status' => $r['status'],
    'payment' => $formatPayment($r['payment']),
    'rejectedPayment' => $formatPayment($r['rejectedPayment']),
], $d['rows']);

$docStmt = $pdo->prepare(
    'SELECT d.*, ad.full_name AS uploaded_by_name
     FROM plan_holder_document d
     LEFT JOIN admin ad ON ad.admin_id = d.uploaded_by_admin_id
     WHERE d.planholder_id = :id
     ORDER BY d.uploaded_at DESC'
);
$docStmt->execute([':id' => $id]);
$documents = array_map(static fn(array $doc): array => [
    'id' => (int)$doc['document_id'],
    'title' => $doc['doc_title'],
    'type' => $doc['doc_type'],
    'fileName' => $doc['file_name'],
    'mimeType' => $doc['mime_type'],
    'fileSize' => (int)$doc['file_size'],
    'uploadedBy' => $doc['uploaded_by_name'] ?? 'Admin',
    'uploadedAt' => $doc['uploaded_at'],
], $docStmt->fetchAll());

$logStmt = $pdo->prepare(
    'SELECT * FROM contestability_log WHERE planholder_id = :id ORDER BY created_at DESC, log_id DESC LIMIT 12'
);
$logStmt->execute([':id' => $id]);
$contestLogs = $logStmt->fetchAll();

$regAge = age_at_date((string)$h['birth_date'], (string)$h['registration_date']);

json_response([
    'holder' => [
        'id' => (int)$h['planholder_id'],
        'holderCode' => $h['plan_holder_code'] ?? sprintf('PH-%04d', (int)$h['planholder_id']),
        'holderNo' => $h['plan_holder_no'],
        'surname' => $h['surname'],
        'first' => $h['first_name'],
        'middle' => $h['middle_name'],
        'sex' => $h['sex'],
        'civil' => $h['civil_status'],
        'income' => $h['income_bracket'],
        'birthDate' => $h['birth_date'],
        'birthplace' => $h['birthplace'],
        'occupation' => $h['occupation'],
        'religion' => $h['religion'],
        'street' => $h['street'],
        'barangay' => $h['barangay'],
        'city' => $h['city'],
        'province' => $h['province'],
        'regDate' => $h['registration_date'],
        'regAge' => $regAge,
        'agentId' => (int)$h['agent_id'],
        'agentCode' => $h['agent_code'],
        'agentName' => $h['agent_name'],
        'plan' => [
            'id' => (int)$h['plan_id'],
            'name' => $h['plan_name_snapshot'],
            'monthly' => (float)$h['monthly_premium_snapshot'],
            'quarterly' => (float)$h['quarterly_premium_snapshot'],
            'semi' => (float)$h['semi_annual_snapshot'],
            'annual' => (float)$h['annual_premium_snapshot'],
            'memorial' => (float)$h['memorial_worth_snapshot'],
            'grocery' => (float)$h['grocery_worth_snapshot'],
            'term' => (int)$h['term_years_snapshot'],
            'spotCash' => isset($h['spot_cash_snapshot']) && $h['spot_cash_snapshot'] !== null ? (float)$h['spot_cash_snapshot'] : null,
        ],
        'beneficiaries' => $beneficiaries,
    ],
    'derived' => [
        'age' => $d['age'],
        'streak' => $d['streak'],
        'required' => $d['required'],
        'completed' => $d['completed'],
        'contestableDate' => $d['contestableDate'],
        'lapsed' => $d['lapsed'],
        'planStatus' => $d['planStatus'],
        'paymentStatus' => $d['paymentStatus'],
        'contestStatus' => $d['contestStatus'],
        'currentPaid' => $d['currentPaid'],
        'currentPending' => $d['currentPending'],
        'lastPayment' => $formatPayment($d['lastPayment']),
        'nextPayment' => $d['nextPayment'],
        'rows' => $rows,
    ],
    'documents' => $documents,
    'contestabilityLogs' => $contestLogs,
]);
