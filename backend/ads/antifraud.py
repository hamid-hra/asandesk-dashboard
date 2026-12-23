"""سیستم ضدتقلب چندلایه برای نمایش و کلیک تبلیغات (Anti-Fraud Engine).

لایه‌های حفاظتی:
1. توکن امضاشده (HMAC-SHA256) وابسته به جایگاه + IP + مرورگر با انقضای ۴ ساعته (مسدود کردن ارسال مستقیم API).
2. بررسی Origin/Referer (جلوگیری از ارسال جعلی از سایت‌های دیگر).
3. فیلتر User-Agent ربات‌ها، اسکریپت‌ها و مرورگرهای Headless.
4. تأیید کلیک واقعی انسان (e.isTrusted) و حداقل زمان دیده‌شدن پیش از کلیک (۰.۴ ثانیه).
5. حذف تکرار سخت‌گیرانه به‌ازای هر کاربر/مرورگر (کلیک: ۱ بار در ۲۴ ساعت، نمایش: ۱ بار در ۳۰ دقیقه).
6. سقف تجمعی هر IP برای مقابله با باز کردن تب‌های متعدد یا Incognito (حداکثر ۳ کلیک و ۱۲ نمایش در ساعت برای هر جایگاه).
"""

from __future__ import annotations

import hashlib
import hmac
import secrets
import threading
import time
from collections import OrderedDict, deque
from urllib.parse import urlparse

TOKEN_MAX_AGE_SECONDS = 4 * 3600  # ۴ ساعت
TOKEN_FUTURE_SKEW_SECONDS = 60

CLICK_DEDUP_SECONDS = 24 * 3600  # هر کاربر حداکثر ۱ کلیک معتبر در ۲۴ ساعت روی هر جایگاه
IMPRESSION_DEDUP_SECONDS = 30 * 60  # هر کاربر حداکثر ۱ نمایش معتبر در ۳۰ دقیقه روی هر جایگاه
DISMISS_DEDUP_SECONDS = 30 * 60

IP_BURST_WINDOW_SECONDS = 3600  # پنجرهٔ ۱ ساعته برای مهار کلیکی‌سازی / تب‌های Incognito
IP_MAX_CLICKS_PER_HOUR = 3
IP_MAX_IMPRESSIONS_PER_HOUR = 12

MIN_CLICK_VIEW_SECONDS = 0.4  # کلیک سریع‌تر از ۴۰۰ میلی‌ثانیه پس از دیده‌شدن = مشکوک به اسکریپت
AUDIT_LOG_CAP_PER_IP_HOUR = 60  # جلوگیری از پر شدن دیتابیس در حملات flood

_BOT_UA_MARKERS = (
    "bot",
    "spider",
    "crawler",
    "curl",
    "wget",
    "python",
    "httpx",
    "aiohttp",
    "scrapy",
    "headless",
    "selenium",
    "playwright",
    "puppeteer",
    "phantomjs",
    "go-http-client",
    "apache-httpclient",
    "java/",
    "axios",
    "node-fetch",
    "undici",
    "postman",
    "insomnia",
    "libwww",
    "slurp",
    "facebookexternalhit",
)

REASON_LABELS: dict[str, tuple[str, str]] = {
    "dup_click": ("کلیک تکراری (بازه ۲۴ ساعته)", "Duplicate click (24h window)"),
    "dup_impression": ("نمایش تکراری (بازه ۳۰ دقیقه‌ای)", "Duplicate impression (30m window)"),
    "dup_dismiss": ("بستن تکراری", "Duplicate dismiss"),
    "ip_click_burst": ("تلاش انبوه کلیک از یک IP", "IP click burst limit"),
    "ip_imp_burst": ("باز کردن انبوه تب از یک IP", "IP impression burst limit"),
    "invalid_token": ("توکن نامعتبر / درخواست مستقیم API", "Invalid or missing ad token"),
    "expired_token": ("توکن منقضی‌شده", "Expired ad token"),
    "bot_ua": ("ربات یا مرورگر خودکار", "Bot / automated client"),
    "bad_origin": ("مبدأ (Origin) نامعتبر", "Invalid request origin"),
    "untrusted_click": ("کلیک غیرانسانی (اسکریپتی)", "Synthetic / untrusted click"),
    "too_fast_click": ("کلیک غیرعادی سریع (< ۰.۴ ثانیه)", "Abnormally fast click (< 0.4s)"),
}


def _short_hash(text: str, length: int = 16) -> str:
    return hashlib.sha256(text.encode("utf-8", "ignore")).hexdigest()[:length]


def normalize_ua(ua: str) -> str:
    return " ".join((ua or "").strip().split())[:200]


def compute_hashes(ip: str, ua: str, user_id: int | None = None) -> tuple[str, str]:
    """برگرداندن (client_hash, ip_hash) پایدار برای تشخیص تکرار بین تب‌ها و روزها."""
    ip_clean = (ip or "").strip() or "0.0.0.0"
    ua_clean = normalize_ua(ua)
    ip_hash = _short_hash(f"ad-ip|{ip_clean}", 24)
    if user_id is not None:
        client_hash = _short_hash(f"ad-u|{user_id}|{ip_clean}", 32)
    else:
        client_hash = _short_hash(f"ad-v|{ip_clean}|{ua_clean}", 32)
    return client_hash, ip_hash


def is_bot_ua(ua: str) -> bool:
    low = normalize_ua(ua).lower()
    if len(low) < 12:
        return True
    return any(marker in low for marker in _BOT_UA_MARKERS)


def origin_host_valid(origin: str, referer: str, expected_host: str) -> bool:
    """اگر Origin یا Referer ارسال شده باشد، باید دامنهٔ آن با هاست فعلی سرور هم‌خوانی داشته باشد."""
    exp = (expected_host or "").split(":", 1)[0].strip().lower()
    if not exp:
        return True
    for raw in (origin, referer):
        val = (raw or "").strip()
        if not val:
            continue
        try:
            parsed = urlparse(val)
        except ValueError:
            return False
        host = (parsed.hostname or "").strip().lower()
        if not host or host != exp:
            return False
    return True


def _sign_token(slot_id: str, ip_hash: str, ua_hash: str, ts: int, nonce: str, secret: str) -> str:
    msg = f"{slot_id}|{ip_hash}|{ua_hash}|{ts}|{nonce}".encode("utf-8")
    key = (secret or "asandesk-ad-fallback").encode("utf-8")
    return hmac.new(key, msg, hashlib.sha256).hexdigest()[:24]


def mint_ad_token(slot_id: str, ip: str, ua: str, secret: str, now: float | None = None) -> str:
    """صدور توکن امضاشده هنگام تحویل تبلیغ در GET /api/web/ads."""
    ts = int(time.time() if now is None else now)
    nonce = secrets.token_hex(6)
    _, ip_hash = compute_hashes(ip, ua)
    ua_hash = _short_hash(normalize_ua(ua), 12)
    sig = _sign_token(slot_id, ip_hash, ua_hash, ts, nonce, secret)
    return f"{ts}.{nonce}.{sig}"


def verify_ad_token(
    token: str,
    slot_id: str,
    ip: str,
    ua: str,
    secret: str,
    now: float | None = None,
    max_age: int = TOKEN_MAX_AGE_SECONDS,
) -> tuple[bool, str]:
    """اعتبارسنجی توکن امضاشده در POST /api/web/ads/event."""
    raw = (token or "").strip()
    if not raw or len(raw) > 80:
        return False, "invalid_token"
    parts = raw.split(".")
    if len(parts) != 3:
        return False, "invalid_token"
    ts_str, nonce, sig = parts
    if not ts_str.isdigit() or len(nonce) != 12 or len(sig) != 24:
        return False, "invalid_token"
    ts = int(ts_str)
    cur = int(time.time() if now is None else now)
    if ts > cur + TOKEN_FUTURE_SKEW_SECONDS:
        return False, "invalid_token"
    if cur - ts > max_age:
        return False, "expired_token"
    _, ip_hash = compute_hashes(ip, ua)
    ua_hash = _short_hash(normalize_ua(ua), 12)
    expected = _sign_token(slot_id, ip_hash, ua_hash, ts, nonce, secret)
    if not hmac.compare_digest(sig, expected):
        return False, "invalid_token"
    return True, ""


def dedup_window_for(event_type: str) -> int:
    if event_type == "click":
        return CLICK_DEDUP_SECONDS
    if event_type == "dismiss":
        return DISMISS_DEDUP_SECONDS
    return IMPRESSION_DEDUP_SECONDS


class AntiFraudStore:
    """حافظهٔ سریع ضدتقلب درون‌رم (thread-safe) برای جلوگیری از تکرار و حملات کلیکی."""

    def __init__(self, max_entries: int = 50000):
        self._lock = threading.Lock()
        self._max_entries = max_entries
        # (slot_id, event_type, client_hash) -> expires_at
        self._seen: OrderedDict[tuple[str, str, str], float] = OrderedDict()
        # (slot_id, event_type, ip_hash) -> deque[timestamp]
        self._ip_hits: OrderedDict[tuple[str, str, str], deque[float]] = OrderedDict()
        # ip_hash -> deque[timestamp] for throttling AdBlockedEvent DB inserts
        self._audit_hits: OrderedDict[str, deque[float]] = OrderedDict()

    def _trim_od(self, od: OrderedDict) -> None:
        while len(od) > self._max_entries:
            od.popitem(last=False)

    def check_client_dup(self, slot_id: str, event_type: str, client_hash: str, now: float | None = None) -> bool:
        """برگرداندن True اگر این کاربر اخیراً همین رویداد را روی این جایگاه ثبت کرده است."""
        t = time.time() if now is None else now
        key = (slot_id, event_type, client_hash)
        with self._lock:
            exp = self._seen.get(key)
            if exp is not None:
                if exp > t:
                    self._seen.move_to_end(key)
                    return True
                self._seen.pop(key, None)
            return False

    def check_ip_burst(self, slot_id: str, event_type: str, ip_hash: str, now: float | None = None) -> bool:
        """برگرداندن True اگر از این IP بیش از حد مجاز در ۱ ساعت اخیر روی این جایگاه رویداد ثبت شده باشد."""
        if event_type == "click":
            limit = IP_MAX_CLICKS_PER_HOUR
        elif event_type == "impression":
            limit = IP_MAX_IMPRESSIONS_PER_HOUR
        else:
            return False
        t = time.time() if now is None else now
        cutoff = t - IP_BURST_WINDOW_SECONDS
        key = (slot_id, event_type, ip_hash)
        with self._lock:
            dq = self._ip_hits.get(key)
            if not dq:
                return False
            while dq and dq[0] < cutoff:
                dq.popleft()
            if not dq:
                self._ip_hits.pop(key, None)
                return False
            self._ip_hits.move_to_end(key)
            return len(dq) >= limit

    def mark_accepted(self, slot_id: str, event_type: str, client_hash: str, ip_hash: str, now: float | None = None) -> None:
        t = time.time() if now is None else now
        ttl = dedup_window_for(event_type)
        c_key = (slot_id, event_type, client_hash)
        i_key = (slot_id, event_type, ip_hash)
        cutoff = t - IP_BURST_WINDOW_SECONDS
        with self._lock:
            self._seen[c_key] = t + ttl
            self._seen.move_to_end(c_key)
            self._trim_od(self._seen)

            if event_type in ("click", "impression"):
                dq = self._ip_hits.get(i_key)
                if dq is None:
                    dq = deque()
                    self._ip_hits[i_key] = dq
                while dq and dq[0] < cutoff:
                    dq.popleft()
                dq.append(t)
                self._ip_hits.move_to_end(i_key)
                self._trim_od(self._ip_hits)

    def allow_audit_log(self, ip_hash: str, now: float | None = None) -> bool:
        """محدود کردن ثبت لاگ رویدادهای مسدودشده در دیتابیس تا حملهٔ flood باعث پر شدن DB نشود."""
        t = time.time() if now is None else now
        cutoff = t - 3600
        with self._lock:
            dq = self._audit_hits.get(ip_hash)
            if dq is None:
                dq = deque()
                self._audit_hits[ip_hash] = dq
            while dq and dq[0] < cutoff:
                dq.popleft()
            if len(dq) >= AUDIT_LOG_CAP_PER_IP_HOUR:
                return False
            dq.append(t)
            self._audit_hits.move_to_end(ip_hash)
            self._trim_od(self._audit_hits)
            return True


ANTIFRAUD_STORE = AntiFraudStore()
