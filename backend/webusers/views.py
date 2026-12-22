"""API آسان دسک وب (زیر /api/web/؛ فقط از دامنهٔ وب در nginx باز است).

این‌ها View سادهٔ Django هستند، نه DRF: احراز هویت پنل (نشست Django و SessionAuthentication) این‌جا هیچ
اثری ندارد و لاگ فعالیت پنل هم کارهای کاربران وب را ثبت نمی‌کند.
"""

import json
import logging
import math
from datetime import timedelta
from functools import wraps

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import F
from django.http import JsonResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt

from accounts.throttles import request_ip, within_limit

from .auth import (
    CSRF_HEADER, REMEMBER_AGE, SHORT_AGE, clean_display_name, clear_session_cookie, find_user, normalize_phone,
    parse_login, password_errors, registration_errors, session_from_request, set_session_cookie,
)
from .bale import BaleError, issue_otp, mask_phone, verify_otp
from .models import DeletedWebIdentity, Direction, OtpPurpose, WebConnection, WebDevice, WebSession, WebUser, sha256

log = logging.getLogger(__name__)

MAX_BODY = 16 * 1024
UNSAFE = {"POST", "PUT", "PATCH", "DELETE"}


def error(message: str, status: int = 400, **extra) -> JsonResponse:
    return JsonResponse({"error": message, **extra}, status=status)


def web_view(methods: tuple[str, ...], auth: bool = True):
    """روش‌های مجاز، سرآیند ضد CSRF برای درخواست‌های تغییردهنده، خواندن JSON و (در صورت نیاز) ورود."""

    def deco(fn):
        @csrf_exempt
        @wraps(fn)
        def view(request, *args, **kwargs):
            if request.method not in methods:
                return error("روش درخواست مجاز نیست.", 405)
            if request.method in UNSAFE and request.META.get(CSRF_HEADER) != "1":
                return error("درخواست نامعتبر است.", 403, code="csrf")
            data = {}
            if request.method in UNSAFE and request.body:
                if len(request.body) > MAX_BODY:
                    return error("بدنهٔ درخواست بیش از حد بزرگ است.", 413)
                try:
                    data = json.loads(request.body)
                except (ValueError, UnicodeDecodeError):
                    return error("بدنهٔ درخواست JSON معتبر نیست.")
                if not isinstance(data, dict):
                    return error("بدنهٔ درخواست JSON معتبر نیست.")
            session = session_from_request(request)
            if auth and session is None:
                return error("ابتدا وارد حساب خود شوید.", 401, code="unauthorized")
            return fn(request, data, session, *args, **kwargs)

        return view

    return deco


def reconcile_open_connections(user: WebUser, now=None):
    """نشست‌های بازی که بیش از ۶۰ ثانیه ping نداشته‌اند بسته می‌شوند و مدتشان به مصرف کاربر اضافه می‌شود."""
    now = now or timezone.now()
    cutoff = now - timedelta(seconds=60)
    stale = list(user.connections.filter(ended_at__isnull=True))
    added = 0
    for conn in stale:
        anchor = conn.last_ping_at or conn.started_at
        if anchor < cutoff:
            updated = WebConnection.objects.filter(pk=conn.pk, user=user, ended_at__isnull=True).update(ended_at=anchor)
            if updated and not user.bale_verified and anchor > conn.started_at:
                added += int((anchor - conn.started_at).total_seconds())
    if added > 0:
        WebUser.objects.filter(pk=user.pk).update(trial_used_seconds=F("trial_used_seconds") + added)
        user.refresh_from_db(fields=["trial_used_seconds"])


def close_connection_and_charge(user: WebUser, conn: WebConnection, now=None):
    """بستن اتمیک یک نشست و ثبت مدت فعال آن برای سهمیهٔ ۱۵ دقیقه‌ای کاربر احرازنشده."""
    now = now or timezone.now()
    updated = WebConnection.objects.filter(pk=conn.pk, user=user, ended_at__isnull=True).update(ended_at=now, last_ping_at=now)
    if updated and not user.bale_verified and now > conn.started_at:
        secs = int((now - conn.started_at).total_seconds())
        if secs > 0:
            WebUser.objects.filter(pk=user.pk).update(trial_used_seconds=F("trial_used_seconds") + secs)
            user.refresh_from_db(fields=["trial_used_seconds"])


def deleted_cooldown_error(field: str, value: str | None, now=None) -> str | None:
    """بررسی ممنوعیت ۱۴ روزهٔ ثبت‌نام مجدد برای شماره یا ایمیلی که اخیراً حذف شده است."""
    if not value:
        return None
    now = now or timezone.now()
    rec = DeletedWebIdentity.objects.filter(blocked_until__gt=now, **{field: value}).order_by("-blocked_until").first()
    if rec is None:
        return None
    days_left = max(1, math.ceil((rec.blocked_until - now).total_seconds() / 86400))
    if field == "phone":
        return f"حساب کاربری با این شماره اخیراً پاک شده است؛ تا {days_left} روز دیگر امکان ثبت‌نام مجدد با این شماره وجود ندارد."
    return f"حساب کاربری با این ایمیل اخیراً پاک شده است؛ تا {days_left} روز دیگر امکان ثبت‌نام مجدد با این ایمیل وجود ندارد."


def trial_expired_error(user: WebUser) -> JsonResponse | None:
    now = timezone.now()
    reconcile_open_connections(user, now)
    if user.is_trial_expired(now):
        return error(
            "سهمیهٔ ۱۵ دقیقه‌ای اتصال بدون احراز هویت به پایان رسید. برای ادامه از طریق بله احراز هویت کنید.",
            403,
            code="verification_required",
        )
    return None


def me_payload(user: WebUser) -> dict:
    now = timezone.now()
    reconcile_open_connections(user, now)
    remaining = user.trial_remaining_seconds(now)
    return {
        "display_name": user.display_name,
        "name": user.name,
        "email": user.email or "",
        "phone": user.phone or "",
        "web_id": user.web_id,
        "created_at": user.created_at.isoformat(),
        "bale_verified": user.bale_verified,
        "trial_remaining": remaining,
        "trial_total": settings.WEB_UNVERIFIED_TRIAL_SECONDS,
        "trial_used": user.active_trial_seconds(now) if not user.bale_verified else 0,
        "trial_expired": user.is_trial_expired(now),
    }


def start_session(request, user: WebUser, remember: bool) -> JsonResponse:
    now = timezone.now()
    ip = request_ip(request)
    _, raw = WebSession.issue(
        user, REMEMBER_AGE if remember else SHORT_AGE, ip, request.META.get("HTTP_USER_AGENT", ""),
    )
    WebUser.objects.filter(pk=user.pk).update(last_login_at=now, last_seen_at=now, last_ip=ip)
    WebSession.objects.filter(user=user, expires_at__lte=now).delete()
    response = JsonResponse({"user": me_payload(user)})
    set_session_cookie(request, response, raw, remember)
    return response


# ---------- حساب ----------

@web_view(("GET",), auth=False)
def config(request, data, session):
    """تنظیمات عمومی برنامهٔ وب؛ از .env سرور می‌آید تا برای عوض کردن آدرس‌ها بیلد دوباره لازم نباشد."""
    return JsonResponse({
        "key": settings.WEB_RS_PUBLIC_KEY,
        "id_ws": settings.WEB_ID_WS,
        "relay_ws": settings.WEB_RELAY_WS,
        "relay_ws_map": settings.WEB_RELAY_WS_MAP,
        "relay_domain": settings.WEB_RELAY_DOMAIN,
        "gw_ws": settings.WEB_GW_WS,
        "rendezvous_host": settings.WEB_RENDEZVOUS_HOST,
        "download_url": settings.WEB_DOWNLOAD_URL,
        "bale_bot_url": settings.BALE_VERIFY_BOT_URL,
        "trial_seconds": settings.WEB_UNVERIFIED_TRIAL_SECONDS,
        "delete_cooldown_days": settings.WEB_DELETE_COOLDOWN_DAYS,
    })


@web_view(("POST",), auth=False)
def check_identifier(request, data, session):
    """مرحلهٔ ۱ ثبت‌نام: بررسی معتبر، یکتا و نبودن در بازهٔ ممنوعیت ۱۴ روزهٔ حذف حساب."""
    if not within_limit("webcheck", request, 30, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    parsed = parse_login(data.get("identifier"))
    if parsed is None:
        msg = "ایمیل یا شمارهٔ موبایل معتبر نیست."
        return error(msg, fields={"identifier": msg})
    field, value = parsed
    if WebUser.objects.filter(**{field: value}).exists():
        msg = "با این ایمیل قبلا حساب ساخته شده است." if field == "email" else "با این شماره قبلا حساب ساخته شده است."
        return error(msg, fields={"identifier": msg})
    cooldown_msg = deleted_cooldown_error(field, value)
    if cooldown_msg:
        return error(cooldown_msg, 403, code="delete_cooldown", fields={"identifier": cooldown_msg})
    return JsonResponse({"ok": True, "kind": field, "value": value})


@web_view(("POST",), auth=False)
def check_password(request, data, session):
    """مرحلهٔ ۲ ثبت‌نام: بررسی قواعد رمز عبور پیش از رفتن به مرحلهٔ بعد."""
    if not within_limit("webcheck", request, 30, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    parsed = parse_login(data.get("identifier"))
    probe = WebUser(
        email=parsed[1] if parsed and parsed[0] == "email" else None,
        phone=parsed[1] if parsed and parsed[0] == "phone" else None,
    )
    problem = password_errors(data.get("password"), probe)
    if problem:
        return error(problem, fields={"password": problem})
    return JsonResponse({"ok": True})


@web_view(("POST",), auth=False)
def send_otp(request, data, session):
    """ارسال کد تایید ۶ رقمی در بله برای ثبت‌نام، ورود با کد یک‌بارمصرف یا فراموشی رمز عبور."""
    if not within_limit("webotp_ip", request, 20, 3600):
        return error("درخواست‌های کد تایید بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)
    purpose = str(data.get("purpose") or "").strip()
    if purpose not in (OtpPurpose.REGISTER, OtpPurpose.LOGIN, OtpPurpose.RESET):
        return error("نوع درخواست معتبر نیست.")

    user: WebUser | None = None
    target_phone: str | None = None

    if purpose == OtpPurpose.REGISTER:
        target_phone = normalize_phone(data.get("phone"))
        if not target_phone:
            msg = "شمارهٔ موبایل معتبر نیست."
            return error(msg, fields={"phone": msg})
        if WebUser.objects.filter(phone=target_phone).exists():
            msg = "با این شماره قبلا حساب ساخته شده است."
            return error(msg, fields={"phone": msg})
        cooldown_msg = deleted_cooldown_error("phone", target_phone)
        if cooldown_msg:
            return error(cooldown_msg, 403, code="delete_cooldown", fields={"phone": cooldown_msg})
    else:
        identifier = data.get("identifier")
        if not isinstance(identifier, str) or not identifier.strip():
            msg = "ایمیل یا شمارهٔ موبایل را وارد کنید."
            return error(msg, fields={"identifier": msg})
        user = find_user(identifier)
        if user is None:
            msg = "حسابی با این ایمیل یا شماره پیدا نشد."
            return error(msg, fields={"identifier": msg})
        if user.is_blocked:
            return error("این حساب مسدود شده است. با پشتیبانی آسان دسک تماس بگیرید.", 403, code="blocked")
        if not user.phone:
            msg = (
                "برای این حساب شمارهٔ موبایل ثبت نشده است. با رمز عبور وارد شوید."
                if purpose == OtpPurpose.LOGIN
                else "این حساب شمارهٔ موبایل متصل به بله ندارد. برای بازیابی رمز با پشتیبانی تماس بگیرید."
            )
            return error(msg, code="no_phone")
        target_phone = user.phone

    if not within_limit(f"webotp_ph:{target_phone}", request, 6, 3600):
        return error("تعداد ارسال کد برای این شماره بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)

    try:
        _, resend_after = issue_otp(purpose, target_phone, user=user)
    except BaleError as exc:
        code = "not_on_bale" if exc.not_on_bale else "bale_error"
        return error(exc.message, exc.status, code=code)

    return JsonResponse({"ok": True, "resend_after": resend_after, "masked_phone": mask_phone(target_phone)})


@web_view(("POST",), auth=False)
def register(request, data, session):
    if not within_limit("websignup", request, settings.WEB_SIGNUPS_PER_IP_HOUR, 3600):
        return error("ثبت‌نام‌های زیادی از این شبکه انجام شده است. کمی بعد دوباره امتحان کنید.", 429)
    clean, errors = registration_errors(data)
    if errors:
        return error("لطفا خطاهای فرم را برطرف کنید.", fields=errors)

    now = timezone.now()
    skip_bale = bool(data.get("skip_bale", False))
    otp_code = str(data.get("otp_code") or "").strip()
    email = clean.get("email")
    phone = clean.get("phone")
    bale_verified = False

    for fld, val in (("email", email), ("phone", phone)):
        cooldown_msg = deleted_cooldown_error(fld, val, now)
        if cooldown_msg:
            return error(cooldown_msg, 403, code="delete_cooldown", fields={"identifier": cooldown_msg})

    if otp_code and not skip_bale:
        raw_phone = data.get("phone")
        target_phone = normalize_phone(raw_phone) if raw_phone else phone
        if not target_phone:
            msg = "شمارهٔ موبایل معتبر نیست."
            return error(msg, fields={"phone": msg})
        if target_phone != phone:
            if WebUser.objects.filter(phone=target_phone).exists():
                msg = "با این شماره قبلا حساب ساخته شده است."
                return error(msg, fields={"phone": msg})
            cooldown_msg = deleted_cooldown_error("phone", target_phone, now)
            if cooldown_msg:
                return error(cooldown_msg, 403, code="delete_cooldown", fields={"phone": cooldown_msg})
        _, otp_err = verify_otp(OtpPurpose.REGISTER, target_phone, otp_code)
        if otp_err:
            return error(otp_err, fields={"otp_code": otp_err})
        phone = target_phone
        bale_verified = True

    user = WebUser(
        display_name=clean["display_name"],
        email=email,
        phone=phone,
        bale_verified=bale_verified,
        bale_verified_at=now if bale_verified else None,
        trial_started_at=None if bale_verified else now,
        signup_ip=request_ip(request),
    )
    user.set_password(clean["password"])
    try:
        with transaction.atomic():
            user.ensure_identity()
            user.save()
    except IntegrityError:
        # دو ثبت‌نام هم‌زمان با یک مقدار؛ بررسی بالا قبل از ذخیره بود
        return error("این ایمیل یا شماره قبلا ثبت شده است.", fields={"identifier": "این ایمیل یا شماره قبلا ثبت شده است."})
    log.info("web user %s registered (bale_verified=%s)", user.web_id, bale_verified)
    return start_session(request, user, remember=True)


@web_view(("POST",), auth=False)
def login_otp(request, data, session):
    """ورود به آسان دسک وب با کد یک‌بارمصرف بله."""
    if not within_limit("weblogin", request, settings.WEB_LOGINS_PER_IP_MINUTE, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    identifier = data.get("identifier")
    code = data.get("code")
    if not isinstance(identifier, str) or not identifier.strip():
        return error("ایمیل یا شمارهٔ موبایل را وارد کنید.", fields={"identifier": "ایمیل یا شمارهٔ موبایل را وارد کنید."})
    user = find_user(identifier)
    if user is None or not user.phone:
        return error("حسابی با این مشخصات پیدا نشد.")
    if user.is_blocked:
        return error("این حساب مسدود شده است. با پشتیبانی آسان دسک تماس بگیرید.", 403, code="blocked")
    _, otp_err = verify_otp(OtpPurpose.LOGIN, user.phone, code, user=user)
    if otp_err:
        return error(otp_err, fields={"code": otp_err})
    if not user.bale_verified:
        user.bale_verified = True
        user.bale_verified_at = timezone.now()
        user.save(update_fields=["bale_verified", "bale_verified_at"])
    return start_session(request, user, remember=bool(data.get("remember", True)))


@web_view(("POST",), auth=False)
def reset_password(request, data, session):
    """تنظیم رمز عبور تازه پس از تایید کد بله (فراموشی رمز عبور)."""
    if not within_limit("webreset", request, settings.WEB_LOGINS_PER_IP_MINUTE, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    identifier = data.get("identifier")
    code = data.get("code")
    new_password = data.get("password")
    if not isinstance(identifier, str) or not identifier.strip():
        return error("ایمیل یا شمارهٔ موبایل را وارد کنید.", fields={"identifier": "ایمیل یا شمارهٔ موبایل را وارد کنید."})
    user = find_user(identifier)
    if user is None or not user.phone:
        return error("حسابی با این مشخصات پیدا نشد.")
    if user.is_blocked:
        return error("این حساب مسدود شده است. با پشتیبانی آسان دسک تماس بگیرید.", 403, code="blocked")
    problem = password_errors(new_password, user)
    if problem:
        return error(problem, fields={"password": problem})
    _, otp_err = verify_otp(OtpPurpose.RESET, user.phone, code, user=user)
    if otp_err:
        return error(otp_err, fields={"code": otp_err})
    user.set_password(new_password)
    upd_fields = ["password"]
    if not user.bale_verified:
        user.bale_verified = True
        user.bale_verified_at = timezone.now()
        upd_fields.extend(["bale_verified", "bale_verified_at"])
    user.save(update_fields=upd_fields)
    WebSession.objects.filter(user=user).delete()
    return JsonResponse({"ok": True})


@web_view(("POST",))
def verify_bale_send(request, data, session):
    """ارسال کد تایید بله برای کاربر واردشده. اگر کاربر با شماره ثبت‌نام کرده، شماره قابل تغییر نیست."""
    user = session.user
    if user.bale_verified:
        return JsonResponse({"already_verified": True, "user": me_payload(user)})
    if not within_limit("webotp_ip", request, 20, 3600):
        return error("درخواست‌های کد تایید بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)
    raw_phone = data.get("phone")
    if user.phone:
        # شمارهٔ ثبت‌نام‌شده قفل است و کاربر باید با همان شماره احراز هویت کند
        if raw_phone:
            req_phone = normalize_phone(raw_phone)
            if req_phone != user.phone:
                msg = "شمارهٔ موبایل ثبت‌شده قابل تغییر نیست. باید با همان شماره‌ای که ثبت‌نام کرده‌اید احراز هویت کنید."
                return error(msg, 400, fields={"phone": msg})
        target_phone = user.phone
    else:
        target_phone = normalize_phone(raw_phone)
        if not target_phone:
            msg = "شمارهٔ موبایل معتبر نیست."
            return error(msg, fields={"phone": msg})
        if WebUser.objects.filter(phone=target_phone).exclude(pk=user.pk).exists():
            msg = "این شماره قبلا برای حساب دیگری ثبت شده است."
            return error(msg, fields={"phone": msg})
        cooldown_msg = deleted_cooldown_error("phone", target_phone)
        if cooldown_msg:
            return error(cooldown_msg, 403, code="delete_cooldown", fields={"phone": cooldown_msg})
    if not within_limit(f"webotp_ph:{target_phone}", request, 6, 3600):
        return error("تعداد ارسال کد برای این شماره بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)
    try:
        _, resend_after = issue_otp(OtpPurpose.VERIFY, target_phone, user=user)
    except BaleError as exc:
        code = "not_on_bale" if exc.not_on_bale else "bale_error"
        return error(exc.message, exc.status, code=code)
    return JsonResponse({"ok": True, "resend_after": resend_after, "masked_phone": mask_phone(target_phone)})


@web_view(("POST",))
def verify_bale_confirm(request, data, session):
    """تایید کد بله برای کاربر واردشده و باز کردن کامل دسترسی آسان دسک وب."""
    user = session.user
    if user.bale_verified:
        return JsonResponse({"user": me_payload(user)})
    raw_phone = data.get("phone")
    if user.phone:
        if raw_phone:
            req_phone = normalize_phone(raw_phone)
            if req_phone != user.phone:
                msg = "شمارهٔ موبایل ثبت‌شده قابل تغییر نیست. باید با همان شماره‌ای که ثبت‌نام کرده‌اید احراز هویت کنید."
                return error(msg, 400, fields={"phone": msg})
        target_phone = user.phone
    else:
        target_phone = normalize_phone(raw_phone)
        if not target_phone:
            msg = "شمارهٔ موبایل معتبر نیست."
            return error(msg, fields={"phone": msg})
        if WebUser.objects.filter(phone=target_phone).exclude(pk=user.pk).exists():
            msg = "این شماره قبلا برای حساب دیگری ثبت شده است."
            return error(msg, fields={"phone": msg})
        cooldown_msg = deleted_cooldown_error("phone", target_phone)
        if cooldown_msg:
            return error(cooldown_msg, 403, code="delete_cooldown", fields={"phone": cooldown_msg})
    _, otp_err = verify_otp(OtpPurpose.VERIFY, target_phone, data.get("code"), user=user)
    if otp_err:
        return error(otp_err, fields={"code": otp_err})
    now = timezone.now()
    user.phone = target_phone
    user.bale_verified = True
    user.bale_verified_at = now
    try:
        user.save(update_fields=["phone", "bale_verified", "bale_verified_at"])
    except IntegrityError:
        msg = "این شماره قبلا برای حساب دیگری ثبت شده است."
        return error(msg, fields={"phone": msg})
    return JsonResponse({"user": me_payload(user)})


@web_view(("POST",))
def delete_account_otp(request, data, session):
    """ارسال کد تایید بله برای احراز هویت پیش از پاک کردن حساب کاربری."""
    user = session.user
    if not user.phone:
        return error("برای این حساب شمارهٔ موبایل ثبت نشده است.", 400, code="no_phone")
    if not within_limit("webotp_ip", request, 20, 3600):
        return error("درخواست‌های کد تایید بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)
    if not within_limit(f"webotp_ph:{user.phone}", request, 6, 3600):
        return error("تعداد ارسال کد برای این شماره بیش از حد مجاز است. کمی بعد دوباره امتحان کنید.", 429)
    try:
        _, resend_after = issue_otp(OtpPurpose.DELETE, user.phone, user=user)
    except BaleError as exc:
        code = "not_on_bale" if exc.not_on_bale else "bale_error"
        return error(exc.message, exc.status, code=code)
    return JsonResponse({"ok": True, "resend_after": resend_after, "masked_phone": mask_phone(user.phone)})


@web_view(("POST",))
def delete_account(request, data, session):
    """پاک کردن حساب کاربری توسط خود کاربر؛ با احراز هویت بله (در صورت تایید بله) یا رمز عبور."""
    if not within_limit("webdel", request, 5, 3600):
        return error("تلاش بیش از حد؛ کمی بعد دوباره امتحان کنید.", 429)
    user = session.user
    if user.bale_verified and user.phone:
        _, otp_err = verify_otp(OtpPurpose.DELETE, user.phone, data.get("code"), user=user)
        if otp_err:
            return error(otp_err, 400, fields={"code": otp_err})
    else:
        password = data.get("password")
        if not isinstance(password, str) or not password or not user.check_password(password):
            msg = "رمز عبور اشتباه است."
            return error(msg, 400, fields={"password": msg})
    now = timezone.now()
    cooldown_days = max(1, int(settings.WEB_DELETE_COOLDOWN_DAYS))
    with transaction.atomic():
        DeletedWebIdentity.objects.create(
            phone=user.phone or "",
            email=user.email or "",
            deleted_at=now,
            blocked_until=now + timedelta(days=cooldown_days),
        )
        user.delete()
    response = JsonResponse({"ok": True, "cooldown_days": cooldown_days})
    clear_session_cookie(response)
    return response


@web_view(("POST",), auth=False)
def login(request, data, session):
    if not within_limit("weblogin", request, settings.WEB_LOGINS_PER_IP_MINUTE, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    identifier = data.get("identifier")
    password = data.get("password")
    if not isinstance(identifier, str) or not isinstance(password, str) or not identifier or not password:
        return error("ایمیل یا شمارهٔ موبایل و رمز عبور را وارد کنید.")
    user = find_user(identifier)
    if user is None:
        # هش کردن بی‌فایده تا زمان پاسخ «چنین کاربری نیست» با «رمز اشتباه» یکی باشد (مثل ModelBackend)
        WebUser().set_password(password)
        return error("ایمیل/موبایل یا رمز عبور اشتباه است.")
    if not user.check_password(password):
        return error("ایمیل/موبایل یا رمز عبور اشتباه است.")
    if user.is_blocked:
        return error("این حساب مسدود شده است. با پشتیبانی آسان دسک تماس بگیرید.", 403, code="blocked")
    return start_session(request, user, remember=bool(data.get("remember", True)))


@web_view(("POST",), auth=False)
def logout(request, data, session):
    if session is not None:
        session.delete()
    response = JsonResponse({})
    clear_session_cookie(response)
    return response


@web_view(("GET", "PATCH"))
def me(request, data, session):
    user = session.user
    if request.method == "PATCH":
        # فقط نام نمایشی را خود کاربر عوض می‌کند (اختیاری است و بعد از ثبت‌نام هم می‌شود گذاشتش)
        name = clean_display_name(data.get("display_name"))
        if name is None:
            problem = "نام نمایشی حداکثر ۶۴ نویسه است و < > نمی‌پذیرد."
            return error(problem, fields={"display_name": problem})
        user.display_name = name
        user.save(update_fields=["display_name"])
    return JsonResponse({"user": me_payload(user)})


@web_view(("POST",))
def change_password(request, data, session):
    if not within_limit("webpass", request, settings.WEB_LOGINS_PER_IP_MINUTE, 60):
        return error("تلاش بیش از حد؛ یک دقیقه بعد دوباره امتحان کنید.", 429)
    user = session.user
    current = data.get("current")
    if not isinstance(current, str) or not user.check_password(current):
        return error("رمز فعلی اشتباه است.", fields={"current": "رمز فعلی اشتباه است."})
    new = data.get("new")
    problem = password_errors(new, user)
    if problem:
        return error(problem, fields={"new": problem})
    user.set_password(new)
    user.save(update_fields=["password"])
    # ورود در مرورگرهای دیگر بسته می‌شود؛ همین مرورگر وارد می‌ماند
    WebSession.objects.filter(user=user).exclude(pk=session.pk).delete()
    return JsonResponse({})


@web_view(("GET",))
def peer(request, data, session):
    """شناسهٔ همتای این حساب برای ثبت در سرور شناسه؛ درگاه وب با کوکی همین کاربر این را می‌پرسد."""
    user = session.user
    expired = trial_expired_error(user)
    if expired is not None:
        return expired
    return JsonResponse({
        "web_id": user.web_id, "uuid": user.peer_uuid, "pk": user.sign_pk, "name": user.display_name,
    })


@web_view(("GET",))
def peer_key(request, data, session):
    """کلید خصوصی هویت این حساب، فقط برای مرورگر خود کاربر (امضای SignedId در اشتراک صفحه)."""
    if request.META.get(CSRF_HEADER) != "1":
        return error("درخواست نامعتبر است.", 403, code="csrf")
    user = session.user
    expired = trial_expired_error(user)
    if expired is not None:
        return expired
    # uuid همان «شناسهٔ ماشین» این حساب در API کلاینت‌هاست (heartbeat، بازخورد)، مثل برنامهٔ دسکتاپ
    response = JsonResponse({"web_id": user.web_id, "seed": user.sign_seed, "pk": user.sign_pk, "uuid": user.peer_uuid})
    response["Cache-Control"] = "no-store"
    return response


# ---------- دستگاه‌ها ----------

def device_payload(d: WebDevice) -> dict:
    return {
        "peer_id": d.peer_id, "name": d.name, "platform": d.platform, "favorite": d.favorite,
        "last_connected_at": d.last_connected_at.isoformat(),
    }


def clean_peer_id(value) -> str | None:
    v = "".join(str(value or "").split())
    return v if 6 <= len(v) <= 32 and v.replace("-", "").replace("_", "").isalnum() else None


@web_view(("GET", "POST"))
def devices(request, data, session):
    user = session.user
    if request.method == "GET":
        return JsonResponse({"devices": [device_payload(d) for d in user.devices.all()[:200]]})
    expired = trial_expired_error(user)
    if expired is not None:
        return expired
    peer_id = clean_peer_id(data.get("peer_id"))
    if peer_id is None:
        return error("کد دستگاه معتبر نیست.")
    name = str(data.get("name") or "")[:128]
    platform = str(data.get("platform") or "")[:32]
    device, created = WebDevice.objects.get_or_create(
        user=user, peer_id=peer_id, defaults={"name": name, "platform": platform},
    )
    if not created:
        device.last_connected_at = timezone.now()
        fields = ["last_connected_at"]
        if name:
            device.name = name
            fields.append("name")
        if platform:
            device.platform = platform
            fields.append("platform")
        device.save(update_fields=fields)
    return JsonResponse({"device": device_payload(device)})


@web_view(("PATCH", "DELETE"))
def device_detail(request, data, session, peer_id):
    device = WebDevice.objects.filter(user=session.user, peer_id=peer_id).first()
    if device is None:
        return error("این دستگاه در فهرست شما نیست.", 404)
    if request.method == "DELETE":
        device.delete()
        return JsonResponse({})
    if "favorite" in data:
        device.favorite = bool(data["favorite"])
    if "name" in data:
        device.name = str(data["name"] or "")[:128]
    device.save(update_fields=["favorite", "name"])
    return JsonResponse({"device": device_payload(device)})


# ---------- گزارش اتصال‌ها ----------

@web_view(("POST",))
def connections(request, data, session):
    user = session.user
    expired = trial_expired_error(user)
    if expired is not None:
        return expired
    direction = data.get("direction")
    if direction not in Direction.values:
        return error("جهت اتصال نامعتبر است.")
    # یک کاربر واقعی در دقیقه چند اتصال بیشتر نمی‌زند؛ سقف جلوی پر کردن جدول را می‌گیرد
    if not within_limit(f"webconn:{session.user_id}", request, 30, 60):
        return error("تلاش بیش از حد.", 429)
    now = timezone.now()
    conn = WebConnection.objects.create(
        user=user, direction=direction, peer_id=str(data.get("peer_id") or "")[:32],
        peer_name=str(data.get("peer_name") or "")[:128], ip=request_ip(request),
        started_at=now, last_ping_at=now,
    )
    return JsonResponse({"id": conn.pk, "trial_remaining": user.trial_remaining_seconds(now)})


@web_view(("POST",))
def connection_ping(request, data, session, pk):
    """تمدید نشست فعال و بررسی باقی‌ماندهٔ سهمیهٔ ۱۵ دقیقه‌ای اتصال بدون احراز هویت."""
    user = session.user
    now = timezone.now()
    conn = WebConnection.objects.filter(pk=pk, user=user, ended_at__isnull=True).first()
    if conn is not None:
        WebConnection.objects.filter(pk=conn.pk, ended_at__isnull=True).update(last_ping_at=now)
        conn.last_ping_at = now
    if user.bale_verified:
        return JsonResponse({"trial_remaining": None, "trial_expired": False})
    remaining = user.trial_remaining_seconds(now)
    if remaining is not None and remaining <= 0:
        if conn is not None:
            close_connection_and_charge(user, conn, now)
        return JsonResponse({"trial_remaining": 0, "trial_expired": True})
    return JsonResponse({"trial_remaining": remaining, "trial_expired": False})


@web_view(("POST",))
def connection_end(request, data, session, pk):
    user = session.user
    now = timezone.now()
    conn = WebConnection.objects.filter(pk=pk, user=user, ended_at__isnull=True).first()
    if conn is not None:
        close_connection_and_charge(user, conn, now)
    return JsonResponse({"user": me_payload(user)})
