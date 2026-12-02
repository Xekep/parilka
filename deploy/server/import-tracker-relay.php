<?php
// Reuse the owner's existing relay configuration on the same server. Never
// export the tracker bot token, database credentials, or relay key to stdout.
declare(strict_types=1);
$root = '/var/www/t.terraria-z.ru/public';
$envFile = $argv[1] ?? '';
if (!$envFile || !is_file($envFile)) exit(1);
try {
    chdir($root);
    require_once $root . '/src/runtime.php';
    require_once $root . '/vendor/autoload.php';
    require_once $root . '/src/Database.php';
    $config = require $root . '/config/config.php';
    $db = (new \TerraZ\Tracker\Database($config['database']))->pdo();
    $proxy = (new \TerraZ\Tracker\SettingsRepository($db, $config))->telegramProxy(true);
    $url = \TerraZ\Tracker\TelegramTransport::workerOrigin((string) ($proxy['worker_url'] ?? ''));
    $key = (string) ($proxy['worker_secret'] ?? '');
    if (!\TerraZ\Tracker\TelegramTransport::validSecret($key)) throw new RuntimeException('Relay key missing');
    $existing = file_get_contents($envFile);
    $existing = preg_replace('/^TELEGRAM_(?:PROXY_MODE|WORKER_URL|WORKER_SECRET)=.*(?:\r?\n|$)/m', '', $existing);
    $data = rtrim($existing) . "\nTELEGRAM_PROXY_MODE=cloudflare\nTELEGRAM_WORKER_URL=" . $url . "\nTELEGRAM_WORKER_SECRET=" . $key . "\n";
    if (file_put_contents($envFile, $data, LOCK_EX) === false) throw new RuntimeException('Cannot write environment');
    chmod($envFile, 0600);
    fwrite(STDOUT, "Tracker Worker relay configured.\n");
} catch (Throwable $error) {
    fwrite(STDERR, "Tracker Worker relay could not be configured.\n");
    exit(1);
}
