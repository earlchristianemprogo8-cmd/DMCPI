<?php
declare(strict_types=1);

/**
 * Loads configuration from .env (if present) and environment variables.
 */
function load_env_file(string $path): void
{
    if (!is_file($path)) {
        return;
    }
    $lines = file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    if ($lines === false) {
        return;
    }
    foreach ($lines as $line) {
        $trimmed = trim($line);
        if ($trimmed === '' || str_starts_with($trimmed, '#')) {
            continue;
        }
        $pos = strpos($trimmed, '=');
        if ($pos === false) {
            continue;
        }
        $key = trim(substr($trimmed, 0, $pos));
        $val = trim(substr($trimmed, $pos + 1));
        if ((str_starts_with($val, '"') && str_ends_with($val, '"')) || (str_starts_with($val, "'") && str_ends_with($val, "'"))) {
            $val = substr($val, 1, -1);
        }
        if ($key !== '' && getenv($key) === false) {
            putenv("$key=$val");
            $_ENV[$key] = $val;
        }
    }
}

load_env_file(__DIR__ . '/../.env');

function env_val(string $key, string $default = ''): string
{
    $v = getenv($key);
    if ($v === false || $v === '') {
        return $default;
    }
    return $v;
}

date_default_timezone_set('Asia/Manila');

$dbUrl = env_val('DATABASE_URL');
$parsedDb = $dbUrl !== '' ? parse_url($dbUrl) : false;
$dbQuery = [];
if ($parsedDb && isset($parsedDb['query'])) {
    parse_str($parsedDb['query'], $dbQuery);
}

define('DB_HOST', $parsedDb && isset($parsedDb['host']) ? $parsedDb['host'] : env_val('DB_HOST', '127.0.0.1'));
define('DB_PORT', $parsedDb && isset($parsedDb['port']) ? (string) $parsedDb['port'] : env_val('DB_PORT', '5432'));
define('DB_NAME', $parsedDb && isset($parsedDb['path']) ? ltrim($parsedDb['path'], '/') : env_val('DB_NAME', 'diamond_memorial_care'));
define('DB_USER', $parsedDb && isset($parsedDb['user']) ? urldecode($parsedDb['user']) : env_val('DB_USER', 'postgres'));
define('DB_PASS', $parsedDb && isset($parsedDb['pass']) ? urldecode($parsedDb['pass']) : env_val('DB_PASS', ''));
define('DB_SSLMODE', is_string($dbQuery['sslmode'] ?? null) ? $dbQuery['sslmode'] : env_val('DB_SSLMODE', ''));
define('APP_ORIGIN', env_val('APP_ORIGIN', 'http://localhost:5173'));
define('APP_TODAY', env_val('APP_TODAY', date('Y-m-d')));
define('APP_CUR_MONTH', substr(APP_TODAY, 0, 7));
define('UPLOAD_DIR', __DIR__ . '/../uploads');
