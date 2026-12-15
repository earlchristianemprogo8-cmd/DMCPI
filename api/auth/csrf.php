<?php
declare(strict_types=1);

require_once __DIR__ . '/../../includes/auth.php';

handle_preflight();
require_method('GET');

json_response([
    'csrfToken' => get_csrf_token(),
    'serverToday' => APP_TODAY,
    'curMonth' => APP_CUR_MONTH,
    'user' => current_user(),
]);
