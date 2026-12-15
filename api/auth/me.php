<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/auth.php';

handle_preflight();
require_method('GET');

$user = current_user();
json_response([
    'authenticated' => $user !== null,
    'user' => $user,
    'csrfToken' => get_csrf_token(),
    'serverToday' => APP_TODAY,
    'curMonth' => APP_CUR_MONTH,
]);
