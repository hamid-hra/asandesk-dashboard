"""احراز هویت و لایه‌های ضدسرقت برای اندپوینت عمومی چت هوش مصنوعی (/api/ai/v1/chat).

لایه‌های حفاظتی به ترتیب اجرا:
1. وضعیت فعال‌بودن کل سرویس هوش مصنوعی (Kill Switch)
2. احراز هویت کلید اختصاصی آسان‌دسک (SHA-256 lookup — کلید هرگز به‌صورت خام ذخیره نمی‌شود)
3. بررسی حالت پروکسی سمت سرور (مسدود کردن فراخوانی مستقیم مرورگر در صورت قفل بودن کلید)
4. بررسی فهرست سفید آی‌پی سرور هاست (IP / CIDR Allowlist) — حتی اگر کلید لو برود از سرور دیگری کار نمی‌کند!
5. بررسی فهرست سفید دامنه / مبدأ (Origin / X-Site-Origin / Referer Allowlist)
6. تأیید امضای رمزنگاری‌شده HMAC-SHA256 + پنجره زمانی ±۵ دقیقه (ضدجعل و ضدتکرار)
7. محدودیت نرخ به‌ازای هر بازدیدکننده (IP Rate Limit)
8. سقف درخواست روزانه کلید + سقف بودجه روزانه (تومان) برای کلید و کل سیستم
"""

import hashlib
import ipaddress
import time
from dataclasses import dataclass
from urllib.parse import urlparse

from django.core.cache import cache
from django.db.models import Sum
from django.utils import timezone

from accounts.throttles import request_ip

from .crypto import hash_api_key, verify_hmac_signature
from .models import AIApiKey, AIChatLog, AISettings

HMAC_MAX_SKEW_SECONDS = 300


@dataclass
class AuthResult:
    ok: bool
    status_code: int = 200
    error: str = ""
    error_code: str = ""
    api_key: AIApiKey | None = None
    caller_ip: str = ""
    visitor_ip: str = ""
    origin: str = ""


def _extract_raw_key(request) -> str:
    auth = (request.META.get("HTTP_AUTHORIZATION") or "").strip()
    if auth.lower().startswith("bearer "):
        return auth[7:].strip()
    return (request.META.get("HTTP_X_API_KEY") or "").strip()


def _normalize_origin(raw: str) -> str:
    val = (raw or "").strip()
    if not val:
        return ""
    if "://" not in val:
        val = "https://" + val
    parsed = urlparse(val)
    if not parsed.hostname:
        return ""
    host = parsed.hostname.lower()
    port = f":{parsed.port}" if parsed.port and parsed.port not in (80, 443) else ""
    scheme = (parsed.scheme or "https").lower()
    return f"{scheme}://{host}{port}"


def _extract_origin(request) -> str:
    for header in ("HTTP_X_SITE_ORIGIN", "HTTP_ORIGIN", "HTTP_REFERER"):
        val = (request.META.get(header) or "").strip()
        if val:
            norm = _normalize_origin(val)
            if norm:
                return norm
    return ""


def _ip_matches_list(ip_str: str, allowlist: list[str]) -> bool:
    if not allowlist:
        return True
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    for entry in allowlist:
        clean = str(entry or "").strip()
        if not clean:
            continue
        try:
            if "/" in clean:
                if addr in ipaddress.ip_network(clean, strict=False):
                    return True
            else:
                if addr == ipaddress.ip_address(clean):
                    return True
        except ValueError:
            continue
    return False


def _origin_matches_list(origin: str, allowlist: list[str]) -> bool:
    if not allowlist:
        return True
    if not origin:
        return False
    parsed_req = urlparse(origin)
    req_host = (parsed_req.hostname or "").lower()
    req_origin_norm = _normalize_origin(origin)
    for allowed in allowlist:
        raw = str(allowed or "").strip().lower()
        if not raw:
            continue
        if raw == "*":
            return True
        if "://" in raw:
            if _normalize_origin(raw) == req_origin_norm:
                return True
        else:
            # Bare domain like "asandesk.ir" or "*.asandesk.ir"
            if raw.startswith("*."):
                suffix = raw[1:]  # ".asandesk.ir"
                if req_host.endswith(suffix) and len(req_host) > len(suffix):
                    return True
            elif req_host == raw:
                return True
    return False


def _visitor_ip_within_limit(key_id: int, ip_str: str, limit_per_min: int) -> bool:
    if limit_per_min <= 0 or not ip_str:
        return True
    ip_hash = hashlib.sha256(ip_str.encode("utf-8")).hexdigest()[:20]
    cache_key = f"ai_rl:{key_id}:{ip_hash}"
    cache.add(cache_key, 0, 60)
    try:
        count = cache.incr(cache_key)
    except ValueError:
        cache.set(cache_key, 1, 60)
        count = 1
    return count <= limit_per_min


def hash_visitor_ip(ip_str: str) -> str:
    if not ip_str:
        return ""
    return hashlib.sha256(ip_str.encode("utf-8")).hexdigest()[:16]


def authenticate_public_request(request, raw_body: bytes, ai_settings: AISettings) -> AuthResult:
    caller_ip = request_ip(request)
    origin = _extract_origin(request)

    if not ai_settings.enabled:
        return AuthResult(
            ok=False,
            status_code=503,
            error="سرویس دستیار هوشمند موقتاً غیرفعال شده است.",
            error_code="ai_disabled",
            caller_ip=caller_ip,
            origin=origin,
        )

    raw_key = _extract_raw_key(request)
    if not raw_key or len(raw_key) < 16:
        return AuthResult(
            ok=False,
            status_code=401,
            error="کلید API معتبر ارسال نشده است.",
            error_code="missing_api_key",
            caller_ip=caller_ip,
            origin=origin,
        )

    key_hash = hash_api_key(raw_key)
    api_key = AIApiKey.objects.filter(key_hash=key_hash).first()
    if not api_key:
        return AuthResult(
            ok=False,
            status_code=401,
            error="کلید API نامعتبر است.",
            error_code="invalid_api_key",
            caller_ip=caller_ip,
            origin=origin,
        )

    if not api_key.active:
        return AuthResult(
            ok=False,
            status_code=403,
            error="این کلید API غیرفعال یا لغو شده است.",
            error_code="key_inactive",
            api_key=api_key,
            caller_ip=caller_ip,
            origin=origin,
        )

    # 1. Server-side proxy enforcement (block leaked keys called directly from a browser via CORS)
    sec_fetch_mode = (request.META.get("HTTP_SEC_FETCH_MODE") or "").strip().lower()
    sec_fetch_site = (request.META.get("HTTP_SEC_FETCH_SITE") or "").strip().lower()
    if not api_key.allow_browser_direct and sec_fetch_mode == "cors" and sec_fetch_site in ("cross-site", "same-site"):
        return AuthResult(
            ok=False,
            status_code=403,
            error="فراخوانی مستقیم از مرورگر برای این کلید مسدود است؛ باید از پروکسی سمت سرور استفاده شود.",
            error_code="browser_direct_blocked",
            api_key=api_key,
            caller_ip=caller_ip,
            origin=origin,
        )

    # 2. Allowed host server IPs / CIDRs
    allowed_ips = api_key.allowed_ips if isinstance(api_key.allowed_ips, list) else []
    if allowed_ips and not _ip_matches_list(caller_ip, allowed_ips):
        return AuthResult(
            ok=False,
            status_code=403,
            error="آدرس IP سرور درخواست‌دهنده در فهرست مجاز این کلید نیست.",
            error_code="ip_not_allowed",
            api_key=api_key,
            caller_ip=caller_ip,
            origin=origin,
        )

    # 3. Allowed website Origins / Domains
    allowed_origins = api_key.allowed_origins if isinstance(api_key.allowed_origins, list) else []
    if allowed_origins and not _origin_matches_list(origin, allowed_origins):
        return AuthResult(
            ok=False,
            status_code=403,
            error="دامنه (Origin) درخواست‌دهنده برای این کلید مجاز نیست.",
            error_code="origin_not_allowed",
            api_key=api_key,
            caller_ip=caller_ip,
            origin=origin,
        )

    # 4. HMAC-SHA256 anti-replay signature check
    if api_key.require_hmac:
        ts_header = (request.META.get("HTTP_X_ASAN_TIMESTAMP") or "").strip()
        sig_header = (request.META.get("HTTP_X_ASAN_SIGNATURE") or "").strip()
        try:
            ts_int = int(ts_header)
        except (TypeError, ValueError):
            ts_int = 0
        now_ts = int(time.time())
        if not ts_int or abs(now_ts - ts_int) > HMAC_MAX_SKEW_SECONDS:
            return AuthResult(
                ok=False,
                status_code=401,
                error="زمان امضای امنیتی درخواست نامعتبر یا منقضی است.",
                error_code="hmac_timestamp_invalid",
                api_key=api_key,
                caller_ip=caller_ip,
                origin=origin,
            )
        signing_secret = api_key.get_signing_secret()
        if not verify_hmac_signature(signing_secret, ts_header, raw_body, sig_header):
            return AuthResult(
                ok=False,
                status_code=401,
                error="امضای امنیتی (HMAC) درخواست نامعتبر است.",
                error_code="hmac_invalid",
                api_key=api_key,
                caller_ip=caller_ip,
                origin=origin,
            )

    # Resolve end-visitor IP (only trust X-End-User-IP because caller already passed key/IP/HMAC checks)
    end_user_ip = (request.META.get("HTTP_X_END_USER_IP") or "").strip()[:64]
    if end_user_ip:
        try:
            ipaddress.ip_address(end_user_ip)
        except ValueError:
            end_user_ip = ""
    visitor_ip = end_user_ip or caller_ip

    # 5. Per-visitor-IP rate limit
    eff_rl = api_key.rate_limit_per_ip_min or ai_settings.global_rate_limit_per_ip_min or 12
    if not _visitor_ip_within_limit(api_key.pk, visitor_ip, eff_rl):
        return AuthResult(
            ok=False,
            status_code=429,
            error="تعداد پیام‌های شما در این دقیقه به سقف مجاز رسیده است. لطفاً کمی صبر کنید.",
            error_code="rate_limited",
            api_key=api_key,
            caller_ip=caller_ip,
            visitor_ip=visitor_ip,
            origin=origin,
        )

    # 6. Daily request & Toman budget caps (both per-key and global circuit breaker)
    day_start = timezone.now().replace(hour=0, minute=0, second=0, microsecond=0)
    if api_key.daily_request_limit > 0 or api_key.daily_budget_toman > 0:
        key_today = AIChatLog.objects.filter(
            api_key=api_key, created_at__gte=day_start, status=AIChatLog.Status.OK
        ).aggregate(cost=Sum("cost_toman"))
        key_req_today = AIChatLog.objects.filter(
            api_key=api_key, created_at__gte=day_start, status=AIChatLog.Status.OK
        ).count()
        key_cost_today = int(key_today["cost"] or 0)
        if api_key.daily_request_limit > 0 and key_req_today >= api_key.daily_request_limit:
            return AuthResult(
                ok=False,
                status_code=429,
                error="سقف درخواست روزانه این کلید به پایان رسیده است.",
                error_code="key_daily_limit",
                api_key=api_key,
                caller_ip=caller_ip,
                visitor_ip=visitor_ip,
                origin=origin,
            )
        if api_key.daily_budget_toman > 0 and key_cost_today >= api_key.daily_budget_toman:
            return AuthResult(
                ok=False,
                status_code=429,
                error="سقف بودجه روزانه این کلید به پایان رسیده است.",
                error_code="key_budget_exceeded",
                api_key=api_key,
                caller_ip=caller_ip,
                visitor_ip=visitor_ip,
                origin=origin,
            )

    if ai_settings.global_daily_budget_toman > 0:
        global_today = AIChatLog.objects.filter(
            created_at__gte=day_start, status=AIChatLog.Status.OK
        ).aggregate(cost=Sum("cost_toman"))
        if int(global_today["cost"] or 0) >= ai_settings.global_daily_budget_toman:
            return AuthResult(
                ok=False,
                status_code=429,
                error="سقف بودجه روزانه سرویس هوش مصنوعی پر شده است.",
                error_code="global_budget_exceeded",
                api_key=api_key,
                caller_ip=caller_ip,
                visitor_ip=visitor_ip,
                origin=origin,
            )

    return AuthResult(
        ok=True,
        status_code=200,
        api_key=api_key,
        caller_ip=caller_ip,
        visitor_ip=visitor_ip,
        origin=origin,
    )
