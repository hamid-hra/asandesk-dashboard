"""ارسال کد یک‌بارمصرف از طریق وب‌سرویس سفیر بله (https://docs.bale.ai/safir)."""

import json
import logging
import urllib.error
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.utils import timezone

from .auth import normalize_digits, normalize_phone
from .models import OtpPurpose, WebOtp, WebUser

log = logging.getLogger(__name__)


class BaleError(Exception):
    def __init__(self, message: str, *, not_on_bale: bool = False, status: int = 502):
        super().__init__(message)
        self.message = message
        self.not_on_bale = not_on_bale
        self.status = status


def bale_phone_number(phone: str) -> str | None:
    """تبدیل شمارهٔ نرمال‌شده (09xxxxxxxxx یا +...) به فرمت سفیر بله (989xxxxxxxxx)."""
    norm = normalize_phone(phone)
    if not norm:
        return None
    if norm.startswith("09") and len(norm) == 11:
        return "98" + norm[1:]
    if norm.startswith("+"):
        return norm[1:]
    return None


def mask_phone(phone: str) -> str:
    if len(phone) >= 9:
        return f"{phone[:4]}***{phone[-4:]}"
    return phone


def _looks_not_on_bale(status_code: int, body_text: str) -> bool:
    low = (body_text or "").lower()
    if status_code in (400, 404, 422):
        hints = ("not found", "not_found", "no user", "no_user", "invalid phone", "phone", "user", "exist", "registered", "بله")
        if any(h in low for h in hints):
            return True
        if status_code == 404:
            return True
    return False


def send_bale_otp(phone: str, otp: str, *, timeout: float = 12.0) -> None:
    """ارسال پیام رمز یک‌بارمصرف با API سفیر بله (POST /api/v3/send_message)."""
    bale_num = bale_phone_number(phone)
    if not bale_num:
        raise BaleError("شماره موبایل معتبر نیست.", status=400)
    api_key = (settings.BALE_SAFIR_API_KEY or "").strip()
    bot_id = int(settings.BALE_SAFIR_BOT_ID or 0)
    if not api_key or not bot_id:
        raise BaleError("سرویس احراز هویت بله روی سرور پیکربندی نشده است.", status=503)

    payload = {
        "bot_id": bot_id,
        "phone_number": bale_num,
        "message_data": {
            "otp_message": {
                "otp": otp,
            }
        },
    }
    req = urllib.request.Request(
        settings.BALE_SAFIR_URL,
        data=json.dumps(payload).encode("utf-8"),
        method="POST",
        headers={
            "api-access-key": api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            if raw:
                try:
                    body = json.loads(raw)
                except ValueError:
                    body = None
                if isinstance(body, dict) and (body.get("ok") is False or body.get("error") or body.get("error_code")):
                    detail = str(body.get("description") or body.get("error") or body.get("message") or "")
                    if _looks_not_on_bale(400, detail):
                        raise BaleError("این شماره در پیام‌رسان بله ثبت نشده است.", not_on_bale=True, status=400)
                    log.warning("bale safir rejected phone %s: %s", mask_phone(phone), detail[:200])
                    raise BaleError("ارسال کد تایید در بله انجام نشد.", status=502)
    except BaleError:
        raise
    except urllib.error.HTTPError as e:
        raw = ""
        try:
            raw = e.read().decode("utf-8", errors="replace")
        except OSError:
            pass
        if _looks_not_on_bale(e.code, raw):
            raise BaleError("این شماره در پیام‌رسان بله ثبت نشده است.", not_on_bale=True, status=400) from e
        log.warning("bale safir http %s for %s: %s", e.code, mask_phone(phone), raw[:200])
        raise BaleError("ارسال کد تایید در بله انجام نشد. کمی بعد دوباره امتحان کنید.", status=502) from e
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
        log.warning("bale safir network error: %s", e)
        raise BaleError("ارتباط با سرویس بله برقرار نشد. کمی بعد دوباره امتحان کنید.", status=502) from e


def issue_otp(purpose: str, phone: str, *, user: WebUser | None = None) -> tuple[WebOtp, int]:
    """صدور و ارسال کد یک‌بارمصرف جدید؛ اگر در بازهٔ انتظار ارسال مجدد باشد BaleError(429) می‌دهد."""
    now = timezone.now()
    resend_sec = max(5, int(settings.WEB_OTP_RESEND_SECONDS))
    ttl_sec = max(60, int(settings.WEB_OTP_TTL_SECONDS))

    recent = (
        WebOtp.objects.filter(purpose=purpose, phone=phone, consumed_at__isnull=True, created_at__gt=now - timedelta(seconds=resend_sec))
        .order_by("-created_at")
        .first()
    )
    if recent is not None:
        wait = max(1, int(resend_sec - (now - recent.created_at).total_seconds()))
        raise BaleError(f"کد تایید به تازگی ارسال شده است. {wait} ثانیه دیگر دوباره تلاش کنید.", status=429)

    code = WebOtp.generate_code()
    send_bale_otp(phone, code)

    # کدهای قبلی مصرف‌نشده برای همین هدف/شماره باطل می‌شوند
    WebOtp.objects.filter(purpose=purpose, phone=phone, consumed_at__isnull=True).update(consumed_at=now)
    otp = WebOtp.objects.create(
        purpose=purpose,
        phone=phone,
        user=user,
        code_hash=WebOtp.hash_code(purpose, phone, code),
        created_at=now,
        expires_at=now + timedelta(seconds=ttl_sec),
    )
    # پاک‌سازی کدهای قدیمی‌تر از ۲۴ ساعت
    WebOtp.objects.filter(created_at__lt=now - timedelta(hours=24)).delete()
    return otp, resend_sec


def verify_otp(purpose: str, phone: str, raw_code, *, user: WebUser | None = None) -> tuple[WebOtp | None, str | None]:
    """بررسی و مصرف کد ۶ رقمی. خروجی: (WebOtp، None) یا (None، پیام خطا)."""
    code = normalize_digits(str(raw_code or "")).strip().replace(" ", "").replace("-", "")
    if not code.isdigit() or len(code) != 6:
        return None, "کد تایید ۶ رقمی را وارد کنید."
    now = timezone.now()
    qs = WebOtp.objects.filter(purpose=purpose, phone=phone, consumed_at__isnull=True, expires_at__gt=now)
    if user is not None:
        qs = qs.filter(user=user)
    otp = qs.order_by("-created_at").first()
    if otp is None:
        return None, "کد تایید منقضی یا نامعتبر است. دوباره کد بگیرید."
    if otp.attempts >= WebOtp.MAX_ATTEMPTS:
        otp.consumed_at = now
        otp.save(update_fields=["consumed_at"])
        return None, "تعداد تلاش‌های ناموفق بیش از حد مجاز بود. کد جدید بگیرید."
    if not otp.check_code(code):
        otp.attempts += 1
        fields = ["attempts"]
        if otp.attempts >= WebOtp.MAX_ATTEMPTS:
            otp.consumed_at = now
            fields.append("consumed_at")
        otp.save(update_fields=fields)
        return None, "کد تایید اشتباه است."
    otp.consumed_at = now
    otp.save(update_fields=["consumed_at"])
    return otp, None
