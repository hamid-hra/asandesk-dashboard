<?php
/**
 * ⚠️ فایل محرمانه اتصال وب‌سایت به هوش مصنوعی آسان‌دسک
 *
 * هشدار بسیار مهم:
 * این فایل را هرگز داخل public_html یا www نگذارید!
 * آن را یک پوشه بالاتر از public_html قرار دهید:
 *   /home/<username>/asandesk-secrets/ai-config.php
 * و سطح دسترسی (Permission) آن را روی 600 یا 640 بگذارید.
 *
 * کلید API و Signing Secret را از پنل مدیریت آسان‌دسک ← بخش «هوش مصنوعی» ← «کلیدهای API» بسازید.
 */

return [
    // آدرس اندپوینت عمومی هوش مصنوعی روی سرور داشبورد آسان‌دسک
    'api_url' => 'https://api.asandesk.ir/api/ai/v1/chat',

    // کلید API ساخته‌شده در پنل آسان‌دسک (فقط یک‌بار هنگام ساخت نمایش داده می‌شود)
    'api_key' => 'adk_live_REPLACE_WITH_YOUR_KEY',

    // کلید امضای HMAC-SHA256 (توصیه می‌شود در پنل فعال باشد تا ضدجعل و ضدتکرار شود)
    'signing_secret' => 'adk_sec_REPLACE_WITH_YOUR_SECRET',

    // دامنه‌های مجاز همین وب‌سایت (خالی = خودکار همان دامنه فعلی)
    'allowed_hosts' => [
        'asandesk.ir',
        'www.asandesk.ir',
    ],

    // حداکثر زمان انتظار پاسخ (ثانیه)
    'timeout_seconds' => 45,
];
