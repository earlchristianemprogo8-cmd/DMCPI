<?php
declare(strict_types=1);

set_exception_handler(function (Throwable $e): void {
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(['error' => 'Server error: ' . $e->getMessage()]);
});

/**
 * Front-controller router for PHP built-in server (`php -S 127.0.0.1:8000 router.php`).
 * Maps /api/{auth,public,admin,agent}/* requests to the role-organized PHP files.
 */

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$clean = '/' . ltrim($uriPath, '/');

if ($clean === '/') {
    http_response_code(200);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => true, 'service' => 'dmcpi-api']);
    exit;
}

// Support optional project folder prefix when served under /dmcpi-api/...
if (str_starts_with($clean, '/dmcpi-api/')) {
    $clean = substr($clean, strlen('/dmcpi-api'));
}

// Map /api/auth/* -> api/auth/*.php, /api/(public|admin|agent)/* -> (public|admin|agent)/*.php
$candidates = [];
if (str_starts_with($clean, '/api/')) {
    $sub = substr($clean, 4); // keeps leading slash, e.g. /auth/login or /admin/holders
    $candidates[] = __DIR__ . '/api' . $sub;
    $candidates[] = __DIR__ . '/api' . $sub . '.php';
    $candidates[] = __DIR__ . $sub;
    $candidates[] = __DIR__ . $sub . '.php';
} else {
    $candidates[] = __DIR__ . $clean;
    $candidates[] = __DIR__ . $clean . '.php';
}

foreach ($candidates as $file) {
    $real = realpath($file);
    $root = realpath(__DIR__);
    if ($real !== false && $root !== false && str_starts_with($real, $root) && is_file($real) && str_ends_with($real, '.php')) {
        require $real;
        exit;
    }
}

http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['error' => 'API endpoint not found: ' . $clean]);
