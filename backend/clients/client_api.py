"""API که خود اپلیکیشن آسان‌دسک صدا می‌زند (سازگار با API سرور RustDesk).

کلاینت وقتی `api-server` تنظیم شده باشد این مسیرها را صدا می‌زند:
  /api/heartbeat، /api/sysinfo، /api/sysinfo_ver، /api/audit/conn،
  /api/login، /api/currentUser، /api/logout، /api/login-options
به‌علاوه /api/client/feedback (ارسال بازخورد از داخل اپلیکیشن؛ پاسخی به کاربر برنمی‌گردد)
و /api/client/conn-failure (دلیل اتصال ناموفق، از دستگاه کنترل‌کننده).

بدنه درخواست‌ها JSON است ولی کلاینت همیشه Content-Type نمی‌فرستد، پس بدنه دستی خوانده می‌شود.
احراز هویت دستگاه: جفت (id, uuid). uuid در اولین تماس ثبت می‌شود (TOFU).
"""

import base64
from collections import OrderedDict, deque
import hmac
import json
import logging
import os
import threading
import time
import zlib
from datetime import timedelta

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef, Q, Sum
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.views import View
from django.views.decorators.csrf import csrf_exempt
from django.utils.decorators import method_decorator
from rest_framework.throttling import SimpleRateThrottle

from accounts.throttles import request_ip, within_limit

from .models import (
    CONN_FAILURE_GROUPS, AccessToken, Account, Client, ClientUpdate, ConnFailure, ConnSession, FeedbackCategory, Priority, Ticket,
    TicketImage, TicketMessage, is_version_upgrade, presence_refresh_cutoff, sha256,
)

log = logging.getLogger(__name__)

MAX_BODY = 64 * 1024


def is_old_client_version(version: str) -> bool:
    """آیا نسخهٔ کلاینت قدیمی‌تر از آستانهٔ تله‌متری کامل (پیش‌فرض 1.5.5) است؟"""
    min_ver = (getattr(settings, "CLIENT_MIN_FULL_TELEMETRY_VERSION", "1.5.5") or "").strip()
    if not min_ver or not version:
        return False
    return is_version_upgrade(version, min_ver)


class _DeviceRamCache:
    """کش LRU درون‌حافظه‌ای برای پاسخ فوق‌سریع به heartbeat/audit تکراری بدون زدن به دیتابیس.

    هر ورودی ~۲۰۰ بایت رم می‌گیرد (برای ۲۵۰٬۰۰۰ دستگاه زیر ۵۰ مگابایت).
    دستگاه‌های قدیمی (< 1.5.5 مثل 1.5.0) تا ۳۰ دقیقه از رم جواب می‌گیرند و گزارش audit/conn
    اضافی آن‌ها رد می‌شود، اما دستگاه‌های جدید (>= 1.5.5) کامل و دقیق در دیتابیس ثبت می‌شوند.
    """

    def __init__(self):
        self._lock = threading.Lock()
        self._data: OrderedDict[str, tuple[str, str, bool, bool, bool, float, float]] = OrderedDict()
        self._started_at = time.time()
        self._hb_total = 0
        self._hb_ram_hits = 0
        self._hb_db_hits = 0
        self._audit_dropped = 0
        self._audit_saved = 0
        self._sysinfo_saved = 0
        self._recent_ts: deque[float] = deque()

    def _tick_rpm(self, now_m: float) -> None:
        self._recent_ts.append(now_m)
        cutoff = now_m - 60.0
        while self._recent_ts and self._recent_ts[0] < cutoff:
            self._recent_ts.popleft()

    def record_hb(self, *, ram_hit: bool) -> None:
        now_m = time.monotonic()
        with self._lock:
            self._hb_total += 1
            if ram_hit:
                self._hb_ram_hits += 1
            else:
                self._hb_db_hits += 1
            self._tick_rpm(now_m)

    def record_audit(self, *, dropped: bool) -> None:
        now_m = time.monotonic()
        with self._lock:
            if dropped:
                self._audit_dropped += 1
            else:
                self._audit_saved += 1
            self._tick_rpm(now_m)

    def record_sysinfo(self) -> None:
        now_m = time.monotonic()
        with self._lock:
            self._sysinfo_saved += 1
            self._tick_rpm(now_m)

    def get(self, rd_id: str):
        with self._lock:
            entry = self._data.get(rd_id)
            if entry is not None:
                self._data.move_to_end(rd_id)
            return entry

    def put(
        self,
        rd_id: str,
        *,
        uuid_hash: str,
        version: str,
        blocked: bool,
        sysinfo_ok: bool,
        last_touch: float,
    ) -> None:
        now_m = time.monotonic()
        old = is_old_client_version(version)
        val = (uuid_hash, version, blocked, sysinfo_ok, old, now_m, last_touch)
        cap = max(1000, int(getattr(settings, "CLIENT_CACHE_MAX_ENTRIES", 250000)))
        with self._lock:
            self._data[rd_id] = val
            self._data.move_to_end(rd_id)
            while len(self._data) > cap:
                self._data.popitem(last=False)

    def invalidate(self, rd_id: str) -> None:
        with self._lock:
            self._data.pop(rd_id, None)

    def stats(self) -> dict:
        now_m = time.monotonic()
        cutoff = now_m - 60.0
        with self._lock:
            while self._recent_ts and self._recent_ts[0] < cutoff:
                self._recent_ts.popleft()
            entries = len(self._data)
            legacy_entries = sum(1 for v in self._data.values() if v[4])
            new_entries = entries - legacy_entries
            hb_total = self._hb_total
            hb_ram = self._hb_ram_hits
            hb_db = self._hb_db_hits
            audit_drop = self._audit_dropped
            audit_save = self._audit_saved
            sysinfo_save = self._sysinfo_saved
            rpm = len(self._recent_ts)
        hit_rate = round((hb_ram / hb_total) * 100.0, 1) if hb_total else 0.0
        cap = max(1000, int(getattr(settings, "CLIENT_CACHE_MAX_ENTRIES", 250000)))
        return {
            "entries": entries,
            "max_entries": cap,
            "legacy_entries": legacy_entries,
            "new_entries": new_entries,
            "est_ram_mb": round((entries * 220) / (1024 * 1024), 2),
            "hb_total": hb_total,
            "hb_ram_hits": hb_ram,
            "hb_db_hits": hb_db,
            "hit_rate_pct": hit_rate,
            "audit_dropped": audit_drop,
            "audit_saved": audit_save,
            "sysinfo_saved": sysinfo_save,
            "rpm": rpm,
            "min_full_version": str(getattr(settings, "CLIENT_MIN_FULL_TELEMETRY_VERSION", "1.5.5")),
            "drop_old_audit": bool(getattr(settings, "CLIENT_DROP_OLD_AUDIT", True)),
            "uptime_seconds": max(0, int(time.time() - self._started_at)),
            "pid": os.getpid(),
        }


_DEV_CACHE = _DeviceRamCache()


def _control_token() -> str:
    tok = os.environ.get("CONTROL_TOKEN", "").strip()
    if tok:
        return tok
    try:
        return settings.CONTROL_TOKEN_FILE.read_text().strip()
    except OSError:
        return ""


@csrf_exempt
def internal_telemetry_stats(request):
    """آمار زندهٔ کش RAM تله‌متری (فقط داخل شبکهٔ داکر با X-Control-Token)."""
    tok = _control_token()
    sent = request.META.get("HTTP_X_CONTROL_TOKEN", "")
    if not tok or not sent or not hmac.compare_digest(sent, tok):
        return JsonResponse({"error": "forbidden"}, status=403)
    return JsonResponse(_DEV_CACHE.stats())


def read_json(request) -> dict:
    if len(request.body) > MAX_BODY:
        return {}
    try:
        data = json.loads(request.body or b"{}")
    except (ValueError, UnicodeDecodeError):
        return {}
    return data if isinstance(data, dict) else {}


def s(data: dict, key: str, limit: int) -> str:
    v = data.get(key)
    return str(v).strip()[:limit] if v is not None else ""


def client_ip(request) -> str:
    # nginx آدرس واقعی را در X-Real-IP می‌گذارد
    return request_ip(request)


def sessions_to_reconcile(client_id, now):
    return ConnSession.objects.filter(
        client_id=client_id, ended_at__isnull=True, started_at__lt=now - timedelta(seconds=30)
    )


def device(data: dict, request, create: bool, *, heartbeat_at=None) -> tuple[Client | None, bool]:
    """کلاینت متناظر با (id, uuid). خروجی: (کلاینت، تازه ساخته شد؟). uuid نادرست → None."""
    rd_id = s(data, "id", 32)
    uuid = s(data, "uuid", 200)
    if not rd_id or not uuid:
        return None, False
    if heartbeat_at is None:
        clients = Client.objects.select_related("account")
    else:
        clients = Client.objects.only(
            "rd_id", "uuid_hash", "blocked", "legacy", "last_seen",
            "share_location", "ip", "sysinfo_at", "revoked_at", "initial_version", "version",
        ).annotate(has_sessions_to_reconcile=Exists(sessions_to_reconcile(OuterRef("pk"), heartbeat_at)))
    client = clients.filter(rd_id=rd_id).first()
    if client is None:
        if not create:
            return None, False
        # هر کسی می‌تواند شناسهٔ ساختگی بفرستد؛ ساخت دستگاه تازه به‌ازای هر IP سقف دارد
        if not within_limit("newdev", request, settings.CLIENT_NEW_DEVICES_PER_IP_HOUR, 3600):
            log.warning("new-device limit reached for %s", client_ip(request))
            return None, False
        try:
            with transaction.atomic():
                client = Client.objects.create(
                    rd_id=rd_id, uuid_hash=sha256(uuid), last_seen=timezone.now(),
                    # uuid همان شناسهٔ ماشین است و بعد از نصب دوباره عوض نمی‌شود: ماشین مسدودشده با شناسهٔ تازه هم مسدود است
                    blocked=machine_is_blocked(sha256(uuid)),
                )
            return client, True
        except IntegrityError:  # درخواست همزمان همین دستگاه
            client = clients.get(rd_id=rd_id)
    if not client.uuid_hash:
        # مالک «بازنشانی کلید دستگاه» را زده؛ اولین تماس بعدی uuid جدید را ثبت می‌کند
        client.uuid_hash = sha256(uuid)
        client.blocked = client.blocked or machine_is_blocked(client.uuid_hash)
        client.save(update_fields=["uuid_hash", "blocked"])
    elif not client.check_uuid(uuid):
        log.warning("client %s: uuid mismatch from %s", rd_id, client_ip(request))
        return None, False
    if client.legacy:
        # دستگاهی که قبلاً فقط از دیتابیس hbbs می‌شناختیم حالا خودش به API گزارش داد
        client.legacy = False
        upd_fields = ["legacy"]
        if not client.initial_version:
            client.initial_version = "legacy"
            upd_fields.append("initial_version")
        client.save(update_fields=upd_fields)
    return client, False


def machine_is_blocked(uuid_hash: str) -> bool:
    """Is any known device with this machine uuid blocked?"""
    return bool(uuid_hash) and Client.objects.filter(uuid_hash=uuid_hash, blocked=True).exists()


def touch(client: Client, request, now=None, *, presence_cutoff=None):
    """به‌روزرسانی آخرین تماس و IP در صورت نیاز."""
    now = now or timezone.now()
    cutoff = now - timedelta(seconds=10)
    if presence_cutoff is not None:
        cutoff = min(cutoff, presence_cutoff)
    if client.last_seen is None or client.last_seen <= cutoff:
        # Workers can load the same old value concurrently; recheck it in the UPDATE.
        updated = Client.objects.filter(pk=client.pk).filter(Q(last_seen__isnull=True) | Q(last_seen__lte=cutoff))
        if updated.update(last_seen=now):
            client.last_seen = now
    # IP فقط با اجازهٔ کاربر (کلید موقعیت در کلاینت؛ SysinfoView)
    ip = client_ip(request) if client.share_location else ""
    if ip and ip != client.ip:
        if Client.objects.filter(pk=client.pk, share_location=True).exclude(ip=ip).update(ip=ip):
            client.ip = ip


def text(body: str, status=200):
    return HttpResponse(body, status=status, content_type="text/plain; charset=utf-8")


@method_decorator(csrf_exempt, name="dispatch")
class ClientView(View):
    http_method_names = ["post"]


class HeartbeatView(ClientView):
    """هر ۱۵ ثانیه در نسخه‌های قدیمی (و هر ۱ ساعت در 1.5.5+). conns = شناسه اتصال‌های ورودی باز."""

    def post(self, request):
        data = read_json(request)
        rd_id = s(data, "id", 32)
        uuid = s(data, "uuid", 200)
        if not rd_id or not uuid:
            return JsonResponse({"error": "invalid id/uuid"}, status=401)

        modified_at = data.get("modified_at")
        mod_val = modified_at if isinstance(modified_at, int) else 0
        hdr_ver = (request.META.get("HTTP_X_ASAN_VERSION") or "").strip()[:32]
        hdr_is_new = bool(hdr_ver and not is_old_client_version(hdr_ver))

        # مسیر فوق‌سریع از کش RAM: برای heartbeatهای ۱۵ ثانیه‌ای نسخهٔ 1.5.0 بدون هیچ کوئری SQL
        cached = _DEV_CACHE.get(rd_id)
        if cached is not None:
            c_uuid_h, c_ver, c_blocked, c_sysinfo_ok, c_old, c_at, c_touch = cached
            if sha256(uuid) == c_uuid_h and c_sysinfo_ok and not c_blocked:
                now_m = time.monotonic()
                is_old = False if hdr_is_new else c_old
                ttl = (
                    int(getattr(settings, "CLIENT_LEGACY_CACHE_SECONDS", 1800))
                    if is_old
                    else int(getattr(settings, "CLIENT_NEW_CACHE_SECONDS", 300))
                )
                touch_gap = max(60, int(getattr(settings, "CLIENT_TOUCH_INTERVAL_SECONDS", 1800)))
                if (now_m - c_at) < ttl and (is_old or (now_m - c_touch) < touch_gap):
                    _DEV_CACHE.record_hb(ram_hit=True)
                    return JsonResponse({"modified_at": mod_val, "blocked": False})

        _DEV_CACHE.record_hb(ram_hit=False)
        now = timezone.now()
        client, created = device(data, request, create=True, heartbeat_at=now)
        if client is None:
            return JsonResponse({"error": "invalid id/uuid"}, status=401)
        touch(client, request, now, presence_cutoff=presence_refresh_cutoff(now))
        conns = [c for c in data.get("conns") or [] if isinstance(c, int)][:256]
        old_ver = False if hdr_is_new else is_old_client_version(client.version)
        # اتصال‌هایی که دیگر در فهرست نیستند بسته شده‌اند (برای 1.5.0 ترافیک اضافه را رد می‌کنیم)
        if not created and not old_ver and client.has_sessions_to_reconcile:
            sessions_to_reconcile(client.pk, now).exclude(conn_id__in=conns).update(ended_at=now)

        rsp = {"modified_at": mod_val}
        # اپلیکیشن فقط با «blocked: true» اطلاعات سرور را از دستگاه برمی‌دارد و فقط با «blocked: false»
        # (صریح) آن را برمی‌گرداند؛ پس این فیلد همیشه فرستاده می‌شود.
        rsp["blocked"] = client.blocked
        self.track_wipe(client, data)
        if created or client.sysinfo_at is None:
            rsp["sysinfo"] = True
        if client.blocked and conns:
            rsp["disconnect"] = conns

        _DEV_CACHE.put(
            client.rd_id,
            uuid_hash=client.uuid_hash,
            version=hdr_ver or client.version,
            blocked=client.blocked,
            sysinfo_ok=client.sysinfo_at is not None,
            last_touch=time.monotonic(),
        )
        return JsonResponse(rsp)

    @staticmethod
    def track_wipe(client: Client, data: dict):
        """revoked_at = اولین باری که دستگاهِ مسدود گزارش داد اطلاعات سرور را از روی خودش برداشته است."""
        wiped = client.blocked and data.get("revoked") is True
        if wiped and client.revoked_at is None:
            client.revoked_at = timezone.now()
            client.save(update_fields=["revoked_at"])
        elif not client.blocked and client.revoked_at is not None:
            client.revoked_at = None
            client.save(update_fields=["revoked_at"])


class SysinfoView(ClientView):
    def post(self, request):
        data = read_json(request)
        client, _ = device(data, request, create=True)
        if client is None:
            return text("ID_NOT_FOUND")
        prev_version = client.version
        new_version = s(data, "version", 32)
        now = timezone.now()
        client.hostname = s(data, "hostname", 128)
        client.os_user = s(data, "username", 128)
        client.os = s(data, "os", 200)
        client.cpu = s(data, "cpu", 200)
        client.memory = s(data, "memory", 32)
        client.version = new_version
        client.sysinfo_at = now
        # کلاینت‌هایی که پرچم loc نمی‌فرستند (قدیمی) موقعیت را خاموش نکرده‌اند
        client.share_location = bool(data.get("loc", True))
        fields = ["hostname", "os_user", "os", "cpu", "memory", "version", "sysinfo_at", "share_location"]
        upgraded_from = None
        if new_version:
            if not prev_version:
                if client.initial_version == "legacy":
                    # دستگاهی که قبلاً legacy بود حالا با نسخهٔ جدید گزارش داده: به‌روزرسانی محسوب می‌شود
                    upgraded_from = "legacy"
                elif not client.initial_version:
                    client.initial_version = new_version
                    fields.append("initial_version")
            elif is_version_upgrade(prev_version, new_version):
                upgraded_from = prev_version
        if upgraded_from is not None:
            client.version_updated_at = now
            fields.append("version_updated_at")
        if not client.share_location and client.ip:
            client.ip = ""
            fields.append("ip")
        client.save(update_fields=fields)
        if upgraded_from is not None:
            ClientUpdate.objects.create(client=client, from_version=upgraded_from, to_version=new_version, updated_at=now)
        touch(client, request)
        _DEV_CACHE.record_sysinfo()
        _DEV_CACHE.put(
            client.rd_id,
            uuid_hash=client.uuid_hash,
            version=client.version,
            blocked=client.blocked,
            sysinfo_ok=True,
            last_touch=time.monotonic(),
        )
        return text("SYSINFO_UPDATED")


class SysinfoVerView(ClientView):
    # نسخه قالب sysinfo سمت سرور؛ تا وقتی تغییر نکند کلاینت sysinfo تکراری نمی‌فرستد
    def post(self, request):
        return text("1")


CONN_RESULTS = ("failed", "cancelled")


class AuditConnView(ClientView):
    """گزارش کلاینت کنترل‌شونده: action=new (اتصال TCP)، بدون action با peer (احراز هویت موفق)، action=close."""

    def post(self, request):
        data = read_json(request)
        rd_id = s(data, "id", 32)
        uuid = s(data, "uuid", 200)
        if not rd_id or not uuid:
            return text("")
        hdr_ver = (request.META.get("HTTP_X_ASAN_VERSION") or "").strip()[:32]
        hdr_is_new = bool(hdr_ver and not is_old_client_version(hdr_ver))
        drop_old = bool(getattr(settings, "CLIENT_DROP_OLD_AUDIT", True))
        if drop_old and not hdr_is_new:
            cached = _DEV_CACHE.get(rd_id)
            if cached is not None and cached[4]:
                # نسخهٔ قدیمی (< 1.5.5 مثل 1.5.0) — بدون فشار به دیتابیس رد می‌شود
                _DEV_CACHE.record_audit(dropped=True)
                return text("")
        client, _ = device(data, request, create=False)
        if client is None:
            return text("")
        if drop_old and not hdr_is_new and is_old_client_version(client.version):
            _DEV_CACHE.record_audit(dropped=True)
            _DEV_CACHE.put(
                client.rd_id,
                uuid_hash=client.uuid_hash,
                version=client.version,
                blocked=client.blocked,
                sysinfo_ok=client.sysinfo_at is not None,
                last_touch=time.monotonic(),
            )
            return text("")
        _DEV_CACHE.record_audit(dropped=False)
        conn_id = data.get("conn_id")
        if not isinstance(conn_id, int):
            return text("")
        now = timezone.now()
        open_qs = ConnSession.objects.filter(client=client, conn_id=conn_id, ended_at__isnull=True)
        action = data.get("action")
        if action == "new":
            open_qs.update(ended_at=now)
            ConnSession.objects.create(
                client=client, conn_id=conn_id, session_id=s(data, "session_id", 24), ip=s(data, "ip", 64), started_at=now
            )
        elif action == "close":
            # اپ می‌تواند علت پایان یک اتصال بدون احراز هویت را هم بفرستد (result: failed | cancelled)
            result = data.get("result") if data.get("result") in CONN_RESULTS else ""
            open_qs.update(ended_at=now, **({"result": result} if result else {}))
        elif "peer" in data:
            peer = data.get("peer")
            peer_id, peer_name = "", ""
            if isinstance(peer, list) and peer:
                peer_id = str(peer[0])[:32]
                peer_name = str(peer[1])[:128] if len(peer) > 1 else ""
            conn_type = data.get("type") if isinstance(data.get("type"), int) else None
            fields = {"peer_id": peer_id, "peer_name": peer_name, "conn_type": conn_type, "authorized_at": now}
            if not open_qs.update(**fields):
                ConnSession.objects.create(client=client, conn_id=conn_id, session_id=s(data, "session_id", 24),
                                           started_at=now, **fields)
        return text("")


class AuditIgnoreView(ClientView):
    """audit/file و audit/alarm فعلاً ذخیره نمی‌شوند."""

    def post(self, request, kind=None):
        return text("")


class LoginThrottle(SimpleRateThrottle):
    scope = "client_login"
    rate = "10/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": client_ip(request) or "anon"}


def user_payload(account: Account) -> dict:
    return {
        "name": account.email,
        "display_name": account.display_name,
        "email": account.email,
        "note": "",
        "status": 1,
        "is_admin": False,
        "plan": account.plan,
    }


def bearer_account(request) -> tuple[Account | None, AccessToken | None]:
    auth = request.headers.get("Authorization", "")
    token = auth[7:].strip() if auth.startswith("Bearer ") else ""
    if not token:
        return None, None
    at = AccessToken.objects.select_related("account").filter(token_hash=sha256(token)).first()
    if at is None or not at.account.is_active:
        return None, None
    return at.account, at


class LoginView(ClientView):
    def post(self, request):
        throttle = LoginThrottle()
        if not throttle.allow_request(request, self):
            return JsonResponse({"error": "تلاش بیش از حد؛ کمی بعد دوباره امتحان کنید."}, status=429)
        data = read_json(request)
        email = s(data, "username", 254).lower()
        password = data.get("password") or ""
        account = Account.objects.filter(email__iexact=email).first()
        if account is None or not isinstance(password, str) or not account.check_password(password) or not account.is_active:
            return JsonResponse({"error": "ایمیل یا رمز عبور اشتباه است."})
        client, _ = device(data, request, create=True)
        if client is not None and client.blocked:
            return JsonResponse({"error": "این دستگاه مسدود شده است."})
        token = AccessToken.issue(account, client)
        now = timezone.now()
        account.last_login = now
        account.save(update_fields=["last_login"])
        if client is not None:
            client.account = account
            client.save(update_fields=["account"])
            touch(client, request, now)
        return JsonResponse({"access_token": token, "type": "access_token", "user": user_payload(account)})


class CurrentUserView(ClientView):
    def post(self, request):
        account, at = bearer_account(request)
        if account is None:
            return JsonResponse({"error": "unauthorized"}, status=401)
        return JsonResponse(user_payload(account))


class LogoutView(ClientView):
    def post(self, request):
        _, at = bearer_account(request)
        if at is not None:
            if at.client_id:
                Client.objects.filter(pk=at.client_id, account_id=at.account_id).update(account=None)
            at.delete()
        return JsonResponse({})


def login_options(request):
    # فقط ورود با ایمیل و رمز؛ OIDC نداریم
    return JsonResponse([], safe=False)


# ---------- بازخورد از داخل اپلیکیشن ----------

FEEDBACK_PRIORITY = {
    FeedbackCategory.BUG: Priority.NORMAL,
    FeedbackCategory.IDEA: Priority.LOW,
    FeedbackCategory.OTHER: Priority.NORMAL,
}


def feedback_subject(message: str) -> str:
    """موضوع = اولین خط غیرخالی متن کاربر (حداکثر ۸۰ نویسه)."""
    for line in message.splitlines():
        line = " ".join(line.split())
        if line:
            return line[:80]
    return "بازخورد"


def feedback_diag(data: dict) -> str:
    """خلاصهٔ فنی برای ستون «اطلاعات پیوست»: نسخه · سیستم‌عامل · صفحه · زبان/تم."""
    os_text = " ".join(x for x in (s(data, "os", 32), s(data, "os_version", 120)) if x)
    parts = [
        f"v{s(data, 'version', 32)}" if s(data, "version", 32) else "",
        os_text,
        s(data, "screen", 40),
        "/".join(x for x in (s(data, "lang", 8), s(data, "theme", 8)) if x),
    ]
    return " · ".join(p for p in parts if p)[:300]


def decode_feedback_log(data: dict) -> bytes | None:
    """لاگ پیوستی (gzip+base64) را باز می‌کند. بدون لاگ None؛ نامعتبر/بزرگ ValueError."""
    blob = data.get("log")
    if not data.get("log_attached", True) or not blob or not isinstance(blob, str):
        return None
    limit = settings.FEEDBACK_MAX_LOG_BYTES
    try:
        gz = base64.b64decode(blob, validate=True)
        d = zlib.decompressobj(16 + zlib.MAX_WBITS)
        raw = d.decompress(gz, limit + 1)
    except (ValueError, zlib.error):
        raise ValueError("invalid")
    if len(raw) > limit:
        raise ValueError("too-big")
    return raw


def sniff_image(raw: bytes) -> tuple[str, str] | None:
    """نوع تصویر را از روی ابتدای محتوا تشخیص می‌دهد: (mime, پسوند) یا None. نام و نوعی که کلاینت می‌گوید باور نمی‌شود."""
    if raw.startswith(b"\xff\xd8\xff"):
        return "image/jpeg", "jpg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png", "png"
    if raw[:6] in (b"GIF87a", b"GIF89a"):
        return "image/gif", "gif"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "image/webp", "webp"
    return None


def decode_feedback_images(data: dict) -> list[tuple[bytes, str, str]]:
    """تصویرهای پیوستی (`images`: فهرستی از {name, mime, data=base64}) را بررسی و باز می‌کند.

    خروجی: فهرست (محتوا، mime، پسوند). بدون تصویر فهرست خالی؛ نامعتبر ValueError("invalid")،
    بیش از سقف حجم ValueError("too-big").
    """
    items = data.get("images")
    if not items:
        return []
    if not isinstance(items, list) or len(items) > settings.FEEDBACK_MAX_IMAGES:
        raise ValueError("invalid")
    limit = settings.FEEDBACK_MAX_IMAGE_BYTES
    out = []
    for item in items:
        blob = item.get("data") if isinstance(item, dict) else None
        if not isinstance(blob, str) or not blob:
            raise ValueError("invalid")
        # پیش از decode: طول base64 تقریباً ۴/۳ حجم واقعی است؛ تصویر بزرگ را بی‌خود باز نمی‌کنیم
        if len(blob) > limit * 4 // 3 + 8:
            raise ValueError("too-big")
        try:
            raw = base64.b64decode(blob, validate=True)
        except ValueError:
            raise ValueError("invalid")
        if len(raw) > limit:
            raise ValueError("too-big")
        kind = sniff_image(raw)
        if kind is None:
            raise ValueError("invalid")
        out.append((raw, *kind))
    return out


def feedback_storage_used() -> int:
    """Bytes of attached logs and images (from the database, no disk scan)."""
    logs = Ticket.objects.aggregate(n=Sum("log_size"))["n"] or 0
    shots = TicketImage.objects.aggregate(n=Sum("size"))["n"] or 0
    return logs + shots


class ClientFeedbackView(ClientView):
    """«ارسال بازخورد» از داخل اپلیکیشن: متن کاربر + لاگ برنامه از لحظهٔ باز شدن + حداکثر ۳ تصویر.

    بدنهٔ JSON (جزئیات: docs/ASANDESK-FEEDBACK-API.md در ریپوی اپلیکیشن):
      id، uuid، category (bug|idea|other)، message، contact، version، os، os_version،
      screen، lang، theme، log_attached، log (gzip+base64)، log_files،
      images ([{name, mime, data}] با data=base64 خود تصویر).
    بازخورد به‌صورت یک «تیکت» ثبت می‌شود و لاگ بازشده و تصویرها کنارش نگه‌داری می‌شوند.
    """

    def post(self, request):
        if len(request.body) > settings.FEEDBACK_MAX_BODY:
            return JsonResponse({"error": "حجم درخواست زیاد است."}, status=413)
        try:
            data = json.loads(request.body or b"{}")
        except (ValueError, UnicodeDecodeError):
            data = {}
        if not isinstance(data, dict):
            data = {}
        # نسخه‌های اول اپ شناسه را device_id می‌فرستادند
        if not data.get("id") and data.get("device_id"):
            data["id"] = data["device_id"]
        # دستگاهی که تا حالا heartbeat نفرستاده (مثلاً گزارش پشتیبانی را خاموش کرده) همین‌جا ثبت می‌شود
        client, _ = device(data, request, create=True)
        if client is None:
            return JsonResponse({"error": "invalid id/uuid"}, status=401)
        touch(client, request)
        if client.blocked:
            return JsonResponse({"error": "این دستگاه مسدود شده است."}, status=403)

        message = s(data, "message", 4000)
        if len(message) < 5:
            return JsonResponse({"error": "متن بازخورد را بنویسید."}, status=400)
        if not within_limit("feedback", request, settings.CLIENT_FEEDBACK_PER_IP_HOUR, 3600):
            return JsonResponse({"error": "تعداد بازخوردها بیش از حد مجاز است."}, status=429)
        recent = client.tickets.filter(created_at__gte=timezone.now() - timedelta(hours=1)).count()
        if recent >= settings.CLIENT_FEEDBACK_PER_HOUR:
            return JsonResponse({"error": "تعداد بازخوردها بیش از حد مجاز است."}, status=429)
        # فضای کل لاگ و تصویر پر شده: بازخورد فقط با متن ذخیره می‌شود (جلوی پر کردن دیسک)
        full = feedback_storage_used() >= settings.FEEDBACK_MAX_TOTAL_BYTES
        if full:
            dropped = bool(data.get("log")) or bool(data.get("images"))
            data = {**data, "log": None, "images": None}
        else:
            dropped = False
        try:
            raw = decode_feedback_log(data)
        except ValueError as e:
            too_big = str(e) == "too-big"
            return JsonResponse(
                {"error": "حجم لاگ زیاد است." if too_big else "لاگ پیوست‌شده معتبر نیست."},
                status=413 if too_big else 400,
            )
        try:
            images = decode_feedback_images(data)
        except ValueError as e:
            too_big = str(e) == "too-big"
            return JsonResponse(
                {"error": "حجم تصویر زیاد است." if too_big else "تصویر پیوست‌شده معتبر نیست."},
                status=413 if too_big else 400,
            )

        category = s(data, "category", 16)
        if category not in FeedbackCategory.values:
            category = FeedbackCategory.OTHER
        files = data.get("log_files")
        files = [str(x)[:120] for x in files[:30]] if isinstance(files, list) else []
        with transaction.atomic():
            t = Ticket.objects.create(
                client=client,
                subject=feedback_subject(message),
                category=category,
                priority=FEEDBACK_PRIORITY[FeedbackCategory(category)],
                diag=feedback_diag(data),
                contact=s(data, "contact", 120),
            )
            TicketMessage.objects.create(ticket=t, from_client=True, text=message)
            if raw is not None:
                t.log_file.save(f"{t.code}.log", ContentFile(raw), save=False)
                t.log_size = len(raw)
                t.log_files = files
                t.save(update_fields=["log_file", "log_size", "log_files"])
            for n, (raw, mime, ext) in enumerate(images, 1):
                # نام فایل را خودمان می‌سازیم، نه از ورودی
                shot = TicketImage(ticket=t, mime=mime, size=len(raw))
                shot.file.save(f"{t.code}-{n}.{ext}", ContentFile(raw), save=False)
                shot.save()
        rsp = {"ok": True, "id": t.code, "code": t.code, "images": len(images)}
        if dropped:
            rsp["attachments_dropped"] = True
        return JsonResponse(rsp, status=201)


_last_failure_prune = 0.0


def prune_conn_failures():
    """Delete failure reports older than CONN_FAILURE_KEEP_DAYS, at most once an hour per process."""
    global _last_failure_prune
    if settings.CONN_FAILURE_KEEP_DAYS <= 0 or (_last_failure_prune and time.monotonic() - _last_failure_prune < 3600):
        return
    _last_failure_prune = time.monotonic()
    ConnFailure.objects.filter(created_at__lt=timezone.now() - timedelta(days=settings.CONN_FAILURE_KEEP_DAYS)).delete()


class ClientConnFailureView(ClientView):
    """A connection attempt from this device failed (report_conn_failure in the app's src/asandesk.rs).

    Body: id, uuid, peer (the ID that was dialled), reason (a code from CONN_FAILURE_GROUPS; anything
    else is kept as «other»), detail (the app's error text), type, version. The app sends it only while
    «ارسال اطلاعات برای پشتیبانی» is on, and at most once per peer and reason every 30 seconds.
    """

    def post(self, request):
        data = read_json(request)
        client, _ = device(data, request, create=True)
        if client is None:
            return JsonResponse({"error": "invalid id/uuid"}, status=401)
        touch(client, request)
        if client.blocked:
            return JsonResponse({"error": "blocked"}, status=403)
        since = timezone.now() - timedelta(hours=1)
        if client.conn_failures.filter(created_at__gte=since).count() >= settings.CLIENT_CONN_FAILURES_PER_HOUR:
            return JsonResponse({"error": "too many reports"}, status=429)
        reason = s(data, "reason", 24)
        ConnFailure.objects.create(
            client=client,
            peer_id=s(data, "peer", 32),
            reason=reason if reason in CONN_FAILURE_GROUPS else "other",
            detail=s(data, "detail", 200),
            conn_type=s(data, "type", 12),
            version=s(data, "version", 32),
        )
        prune_conn_failures()
        return JsonResponse({"ok": True}, status=201)
