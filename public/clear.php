<?php
declare(strict_types=1);

require_once __DIR__ . '/../includes/auth.php';

handle_preflight();
require_method('POST');

start_secure_session();
unset($_SESSION['public_verified']);

json_response(['ok' => true]);
