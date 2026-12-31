<?php
/**
 * AsanDesk Secure AI Chat Proxy (Same-Origin Bridge)
 *
 * Security model:
 * - The browser NEVER sees the AsanDesk API key or signing secret.
 * - Credentials are loaded ONLY from server environment variables or a PHP file
 *   placed OUTSIDE public_html (e.g. ~/asandesk-secrets/ai-config.php).
 * - Only same-origin POST AJAX requests from allowed website hosts are accepted.
 * - Supports both persistent visitor session sync (name + phone) and AI chat messages
 *   over a single HTTPS endpoint with Bearer + HMAC-SHA256 anti-replay signing.
 */

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex, nofollow');

function respond(int $status, array $payload): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['error' => 'Method Not Allowed']);
}

// 1. Load credentials strictly from outside public_html (or environment variables)
$config = [
    'api_url'         => getenv('ASANDESK_AI_API_URL') ?: 'https://api.asandesk.ir/api/ai/v1/chat',
    'api_key'         => getenv('ASANDESK_AI_KEY') ?: '',
    'signing_secret'  => getenv('ASANDESK_AI_SECRET') ?: '',
    'allowed_hosts'   => [],
    'timeout_seconds' => 45,
];

$docRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), '/\\');
$candidateSecretPaths = array_filter([
    getenv('ASANDESK_AI_CONFIG_PATH') ?: '',
    // cPanel: /home/USER/asandesk-secrets/ai-config.php | DirectAdmin: /home/USER/domains/DOMAIN/asandesk-secrets/ai-config.php
    $docRoot ? dirname($docRoot) . '/asandesk-secrets/ai-config.php' : '',
    // DirectAdmin home root: /home/USER/asandesk-secrets/ai-config.php (3 levels above domains/DOMAIN/public_html)
    $docRoot ? dirname($docRoot, 3) . '/asandesk-secrets/ai-config.php' : '',
    dirname($docRoot ?: __DIR__, 2) . '/asandesk-secrets/ai-config.php',
    // Fallback walk up outside public_html (works even inside subfolders like public_html/new/api/chat.php)
    dirname(__DIR__, 3) . '/asandesk-secrets/ai-config.php',
    dirname(__DIR__, 4) . '/asandesk-secrets/ai-config.php',
    dirname(__DIR__, 5) . '/asandesk-secrets/ai-config.php',
]);

foreach (array_unique($candidateSecretPaths) as $secretPath) {
    // هرگز فایل داخل public_html خوانده نشود
    if ($docRoot !== '' && strpos(str_replace('\\', '/', $secretPath), str_replace('\\', '/', $docRoot) . '/') === 0) {
        continue;
    }
    if ($secretPath !== '' && is_file($secretPath) && is_readable($secretPath)) {
        $loaded = require $secretPath;
        if (is_array($loaded)) {
            $config = array_merge($config, $loaded);
            break;
        }
    }
}

$apiKey = trim((string)($config['api_key'] ?? ''));
$signingSecret = trim((string)($config['signing_secret'] ?? ''));
$apiUrl = trim((string)($config['api_url'] ?? 'https://api.asandesk.ir/api/ai/v1/chat'));

if ($apiKey === '') {
    error_log('[AsanDesk AI Proxy] Missing ASANDESK_AI_KEY configuration.');
    respond(503, ['error' => 'سرویس دستیار هوشمند هنوز روی هاست پیکربندی نشده است.']);
}

// 2. Enforce Same-Origin + XHR check to prevent cross-site abuse
$currentHost = strtolower(preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
$allowedHosts = array_map('strtolower', (array)($config['allowed_hosts'] ?? []));
if (empty($allowedHosts) && $currentHost !== '') {
    $allowedHosts = [$currentHost];
}

$originHeader = trim((string)($_SERVER['HTTP_ORIGIN'] ?? ''));
$refererHeader = trim((string)($_SERVER['HTTP_REFERER'] ?? ''));
$xhrHeader = strtolower(trim((string)($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '')));

if ($xhrHeader !== 'xmlhttprequest') {
    respond(403, ['error' => 'درخواست نامعتبر است.']);
}

$sourceUrl = $originHeader !== '' ? $originHeader : $refererHeader;
if ($sourceUrl === '') {
    respond(403, ['error' => 'مبدأ درخواست مشخص نیست.']);
}
$sourceHost = strtolower((string)(parse_url($sourceUrl, PHP_URL_HOST) ?? ''));
if ($sourceHost === '' || !in_array($sourceHost, $allowedHosts, true)) {
    respond(403, ['error' => 'دسترسی از این دامنه مجاز نیست.']);
}

// 3. Read & validate JSON body (max 2.5 MB)
$maxBytes = 2_621_440;
$contentLength = (int)($_SERVER['CONTENT_LENGTH'] ?? 0);
if ($contentLength > $maxBytes) {
    respond(413, ['error' => 'حجم پیام یا تصویر بیش از حد مجاز است.']);
}

$rawBody = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
if ($rawBody === false || strlen($rawBody) === 0) {
    respond(400, ['error' => 'بدنه درخواست خالی است.']);
}
if (strlen($rawBody) > $maxBytes) {
    respond(413, ['error' => 'حجم پیام یا تصویر بیش از حد مجاز است.']);
}

$decoded = json_decode($rawBody, true);
if (!is_array($decoded)) {
    respond(400, ['error' => 'فرمت JSON نامعتبر است.']);
}

$action = strtolower(trim((string)($decoded['action'] ?? 'chat')));
if (!in_array($action, ['chat', 'session', 'history'], true)) {
    $action = 'chat';
}

$forwardPayload = [
    'action'       => $action,
    'sessionId'    => substr((string)($decoded['sessionId'] ?? ''), 0, 80),
    'sessionToken' => substr((string)($decoded['sessionToken'] ?? ''), 0, 80),
    'name'         => substr(trim((string)($decoded['name'] ?? '')), 0, 120),
    'phone'        => substr(trim((string)($decoded['phone'] ?? '')), 0, 32),
    'page'         => substr((string)($decoded['page'] ?? '/'), 0, 200),
];

if ($action === 'chat') {
    if (isset($decoded['messages']) && is_array($decoded['messages'])) {
        $forwardPayload['messages'] = array_slice($decoded['messages'], -14);
    } elseif (isset($decoded['message'])) {
        $forwardPayload['message'] = (string)$decoded['message'];
        if (isset($decoded['history']) && is_array($decoded['history'])) {
            $forwardPayload['history'] = array_slice($decoded['history'], -12);
        }
        if (!empty($decoded['imageDataUrl']) && is_string($decoded['imageDataUrl'])) {
            $forwardPayload['imageDataUrl'] = $decoded['imageDataUrl'];
        }
    } else {
        respond(400, ['error' => 'پیامی برای ارسال وجود ندارد.']);
    }
}

$forwardBody = json_encode($forwardPayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($forwardBody === false) {
    respond(400, ['error' => 'خطا در پردازش درخواست.']);
}

// 4. Resolve real end-visitor IP for per-visitor rate limiting
$visitorIp = trim((string)($_SERVER['HTTP_CF_CONNECTING_IP']
    ?? $_SERVER['HTTP_AR_REAL_IP']
    ?? $_SERVER['HTTP_X_REAL_IP']
    ?? $_SERVER['REMOTE_ADDR']
    ?? ''));
if (strpos($visitorIp, ',') !== false) {
    $visitorIp = trim(explode(',', $visitorIp)[0]);
}

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$siteOrigin = $originHeader !== '' ? $originHeader : ($scheme . '://' . $currentHost);

$headers = [
    'Content-Type: application/json; charset=utf-8',
    'Accept: application/json',
    'Authorization: Bearer ' . $apiKey,
    'X-Site-Origin: ' . $siteOrigin,
    'X-End-User-IP: ' . $visitorIp,
    'User-Agent: AsanDesk-Website-Proxy/1.1',
];

if ($signingSecret !== '') {
    $timestamp = (string)time();
    $sig = hash_hmac('sha256', $timestamp . '.' . $forwardBody, $signingSecret);
    $headers[] = 'X-Asan-Timestamp: ' . $timestamp;
    $headers[] = 'X-Asan-Signature: ' . $sig;
}

// 5. Forward request over HTTPS
$timeout = max(10, min(60, (int)($config['timeout_seconds'] ?? 45)));
$httpStatus = 0;
$responseBody = '';

if (function_exists('curl_init')) {
    $ch = curl_init($apiUrl);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_POSTFIELDS     => $forwardBody,
        CURLOPT_HTTPHEADER     => $headers,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => $timeout,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_FOLLOWLOCATION => false,
    ]);
    $rawResp = curl_exec($ch);
    $httpStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($rawResp === false) {
        error_log('[AsanDesk AI Proxy] cURL error: ' . $curlErr);
        respond(503, ['error' => 'ارتباط با سرور پشتیبانی هوشمند برقرار نشد. لطفاً لحظاتی دیگر دوباره تلاش کنید.']);
    }
    $responseBody = (string)$rawResp;
} else {
    $ctx = stream_context_create([
        'http' => [
            'method'        => 'POST',
            'header'        => implode("\r\n", $headers) . "\r\n",
            'content'       => $forwardBody,
            'timeout'       => $timeout,
            'ignore_errors' => true,
        ],
        'ssl' => [
            'verify_peer'      => true,
            'verify_peer_name' => true,
        ],
    ]);
    $rawResp = @file_get_contents($apiUrl, false, $ctx);
    if ($rawResp === false) {
        error_log('[AsanDesk AI Proxy] Stream request failed.');
        respond(503, ['error' => 'ارتباط با سرور پشتیبانی هوشمند برقرار نشد. لطفاً لحظاتی دیگر دوباره تلاش کنید.']);
    }
    $responseBody = (string)$rawResp;
    if (isset($http_response_header[0]) && preg_match('#\s(\d{3})\s#', $http_response_header[0], $m)) {
        $httpStatus = (int)$m[1];
    }
}

$upstreamJson = json_decode($responseBody, true);
if ($httpStatus >= 200 && $httpStatus < 300 && is_array($upstreamJson)) {
    if ($action === 'session' || $action === 'history') {
        respond(200, [
            'ok'             => true,
            'sessionToken'   => (string)($upstreamJson['sessionToken'] ?? ''),
            'conversationId' => (int)($upstreamJson['conversationId'] ?? 0),
            'returning'      => (bool)($upstreamJson['returning'] ?? false),
            'visitor'        => $upstreamJson['visitor'] ?? null,
            'messages'       => is_array($upstreamJson['messages'] ?? null) ? $upstreamJson['messages'] : [],
        ]);
    }
    if (isset($upstreamJson['reply'])) {
        respond(200, [
            'reply'        => (string)$upstreamJson['reply'],
            'sessionId'    => (string)($upstreamJson['sessionId'] ?? $forwardPayload['sessionId']),
            'sessionToken' => (string)($upstreamJson['sessionToken'] ?? $forwardPayload['sessionToken']),
            'visitor'      => $upstreamJson['visitor'] ?? null,
            'appended'     => $upstreamJson['appended'] ?? null,
        ]);
    }
}

if ($httpStatus === 400 || $httpStatus === 429) {
    $msg = is_array($upstreamJson) && !empty($upstreamJson['error'])
        ? (string)$upstreamJson['error']
        : ($httpStatus === 429
            ? 'تعداد درخواست‌های شما در این دقیقه به سقف مجاز رسیده است. لطفاً کمی صبر کنید.'
            : 'اطلاعات واردشده معتبر نیست.');
    respond($httpStatus, ['error' => $msg]);
}

error_log('[AsanDesk AI Proxy] Upstream returned HTTP ' . $httpStatus);
respond(503, [
    'error' => 'دستیار هوشمند در این لحظه موقتاً در دسترس نیست. لطفاً چند ثانیه دیگر تلاش کنید یا از طریق بله با پشتیبانی در ارتباط باشید.',
]);
