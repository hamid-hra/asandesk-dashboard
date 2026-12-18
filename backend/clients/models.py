import hashlib
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils import timezone


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def version_key(v: str) -> list[int]:
    """1.4.10.2 بعد از 1.4.9.3؛ «نامشخص» آخر."""
    if not v or not v[0].isdigit():
        return [-1]
    return [int(x) if x.isdigit() else -1 for x in re.split(r"[.+-]", v)]


def _base_version(v: str) -> tuple[int, ...]:
    main = v.split("-", 1)[0].split("+", 1)[0]
    parts = []
    for x in main.split("."):
        if x.isdigit():
            parts.append(int(x))
        else:
            break
    return tuple(parts)


def is_version_upgrade(old: str, new: str) -> bool:
    """آیا تغییر نسخه از old به new به‌روزرسانی به نسخهٔ جدیدتر است؟"""
    if not new or new == old:
        return False
    if not old or old == "legacy":
        return True
    bo, bn = _base_version(old), _base_version(new)
    if bo and bn:
        # هم‌طول کردن بخش‌های عددی (مثلاً 1.5 و 1.5.1 → (1,5,0) < (1,5,1))
        m = max(len(bo), len(bn))
        po = bo + (0,) * (m - len(bo))
        pn = bn + (0,) * (m - len(bn))
        if pn != po:
            return pn > po
        # نسخهٔ پایه یکی است: از بتا به پایدار (1.5.0-beta → 1.5.0) به‌روزرسانی است
        if "-" in old and "-" not in new:
            return True
        if "-" not in old and "-" in new:
            return False
    return version_key(new) > version_key(old)


def presence_refresh_cutoff(now):
    # Limit database last_seen writes to at most once per CLIENT_TOUCH_INTERVAL_SECONDS,
    # while staying safely inside CLIENT_OFFLINE_AFTER_SECONDS so active devices stay online.
    offline = max(0, settings.CLIENT_OFFLINE_AFTER_SECONDS)
    margin = min(120, offline // 2)
    seconds = min(max(0, settings.CLIENT_TOUCH_INTERVAL_SECONDS), max(0, offline - margin))
    return now - timedelta(seconds=seconds)


class Plan(models.TextChoices):
    FREE = "free", "رایگان"
    PRO = "pro", "حرفه‌ای"


class Account(models.Model):
    """حساب کاربری اپلیکیشن آسان‌دسک (ورود از داخل کلاینت). مالک از /admin می‌سازد."""

    email = models.EmailField("ایمیل", unique=True)
    name = models.CharField("نام", max_length=100, blank=True)
    password = models.CharField("رمز عبور", max_length=128)
    plan = models.CharField("طرح", max_length=8, choices=Plan.choices, default=Plan.FREE)
    is_active = models.BooleanField("فعال", default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_login = models.DateTimeField(null=True, blank=True, editable=False)

    class Meta:
        ordering = ["email"]
        verbose_name = "حساب کاربری اپلیکیشن"
        verbose_name_plural = "حساب‌های کاربری اپلیکیشن"

    def __str__(self):
        return self.name or self.email

    def set_password(self, raw: str):
        self.password = make_password(raw)

    def check_password(self, raw: str) -> bool:
        return check_password(raw, self.password)

    @property
    def display_name(self):
        return self.name or self.email.split("@")[0]


PLATFORMS = ("Windows", "macOS", "Linux", "Android", "iOS")


def platform_of(os_name: str) -> str:
    s = (os_name or "").lower()
    # آسان دسک وب: «AsanDesk Web · Chrome 130 · Windows» (webusers؛ مرورگر سیستم‌عامل را هم می‌گوید)
    if s.startswith("asandesk web"):
        return "Web"
    if "windows" in s:
        return "Windows"
    if "android" in s:
        return "Android"
    if "mac" in s or "darwin" in s:
        return "macOS"
    if "ios" in s or "iphone" in s or "ipad" in s:
        return "iOS"
    if s:
        return "Linux"
    return ""


class Client(models.Model):
    """دستگاهی که آسان‌دسک روی آن نصب است و با API سرور (heartbeat/sysinfo) گزارش می‌دهد."""

    rd_id = models.CharField("شناسه", max_length=32, unique=True)
    # uuid دستگاه در اولین تماس ثبت می‌شود؛ تماس‌های بعدی با همان شناسه باید همان uuid را داشته باشند
    uuid_hash = models.CharField(max_length=64, blank=True, editable=False)
    hostname = models.CharField("نام دستگاه", max_length=128, blank=True)
    os_user = models.CharField("کاربر سیستم‌عامل", max_length=128, blank=True)
    os = models.CharField("سیستم‌عامل", max_length=200, blank=True)
    cpu = models.CharField("پردازنده", max_length=200, blank=True)
    memory = models.CharField("حافظه", max_length=32, blank=True)
    version = models.CharField("نسخه برنامه", max_length=32, blank=True)
    # اولین نسخه‌ای که دستگاه با آن گزارش داده (یا «legacy» اگر قبلاً فقط از hbbs شناخته شده بود)
    initial_version = models.CharField("نسخهٔ اولیه", max_length=32, blank=True, editable=False)
    version_updated_at = models.DateTimeField("زمان آخرین به‌روزرسانی", null=True, blank=True, db_index=True)
    ip = models.CharField("IP", max_length=64, blank=True)
    # کلید «ارسال موقعیت تقریبی» در تنظیمات کلاینت (پرچم loc در sysinfo).
    # فقط وقتی روشن است IP ذخیره می‌شود؛ خاموش‌کردنش IP ذخیره‌شده را هم پاک می‌کند.
    share_location = models.BooleanField("اجازهٔ ثبت IP", default=False)
    account = models.ForeignKey(
        Account, verbose_name="حساب واردشده", null=True, blank=True, on_delete=models.SET_NULL, related_name="clients"
    )
    blocked = models.BooleanField("مسدود", default=False)
    # اولین باری که دستگاهِ مسدود گزارش داد اطلاعات سرور را از روی خودش برداشته است (heartbeat با revoked=true)
    revoked_at = models.DateTimeField("زمان پاک شدن اطلاعات سرور", null=True, blank=True, editable=False)
    first_seen = models.DateTimeField("اولین تماس", default=timezone.now)
    last_seen = models.DateTimeField("آخرین تماس", null=True, blank=True)
    sysinfo_at = models.DateTimeField(null=True, blank=True, editable=False)
    # دستگاهی که فقط از دیتابیس سرور شناسه (hbbs) شناخته شده و هنوز به API گزارش نداده است (نسخهٔ قدیمی برنامه).
    # با اولین heartbeat/sysinfo درست (uuid یکسان) به کلاینت عادی تبدیل می‌شود.
    legacy = models.BooleanField("قدیمی (بدون API)", default=False)

    class Meta:
        ordering = ["-last_seen"]
        # فهرست کلاینت‌ها ده‌ها هزار ردیف (دستگاه‌های قدیمی) دارد و روی این ستون‌ها فیلتر و مرتب می‌شود
        indexes = [
            models.Index(fields=["last_seen"], name="client_last_seen_idx"),
            models.Index(fields=["first_seen"], name="client_first_seen_idx"),
            models.Index(fields=["legacy"], name="client_legacy_idx"),
        ]
        verbose_name = "کلاینت"
        verbose_name_plural = "کلاینت‌ها"

    def __str__(self):
        return f"{self.rd_id} ({self.display_name})"

    def check_uuid(self, uuid: str) -> bool:
        return bool(uuid) and secrets.compare_digest(self.uuid_hash, sha256(uuid))

    @property
    def online(self) -> bool:
        if not self.last_seen:
            return False
        return (timezone.now() - self.last_seen).total_seconds() <= settings.CLIENT_OFFLINE_AFTER_SECONDS

    @property
    def platform(self) -> str:
        return platform_of(self.os)

    @property
    def display_name(self) -> str:
        if self.account_id:
            return self.account.display_name
        return self.hostname or self.rd_id


class ClientUpdate(models.Model):
    """ثبت هر بار به‌روزرسانی نرم‌افزار یک کلاینت به نسخهٔ جدیدتر (از تغییر version در sysinfo)."""

    client = models.ForeignKey(Client, on_delete=models.CASCADE, related_name="version_updates")
    # نسخهٔ قبلی؛ برای دستگاهی که از حالت legacy (بدون API) به‌روزرسانی شده «legacy» ذخیره می‌شود
    from_version = models.CharField("از نسخه", max_length=32, blank=True)
    to_version = models.CharField("به نسخه", max_length=32, db_index=True)
    updated_at = models.DateTimeField("زمان به‌روزرسانی", default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-updated_at"]
        indexes = [
            models.Index(fields=["to_version", "updated_at"], name="clientupd_ver_at_idx"),
        ]
        verbose_name = "به‌روزرسانی کلاینت"
        verbose_name_plural = "به‌روزرسانی‌های کلاینت"


class AccessToken(models.Model):
    """توکن ورود کلاینت به حساب (Bearer). خروج اجباری = حذف توکن‌های دستگاه."""

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name="tokens")
    client = models.ForeignKey(Client, null=True, blank=True, on_delete=models.CASCADE, related_name="tokens")
    token_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)

    @classmethod
    def issue(cls, account: Account, client: Client | None) -> str:
        token = secrets.token_urlsafe(32)
        cls.objects.create(account=account, client=client, token_hash=sha256(token))
        return token


class ConnType(models.IntegerChoices):
    DESKTOP = 0, "ریموت دسکتاپ"
    FILE = 1, "انتقال فایل"
    PORT_FORWARD = 2, "انتقال پورت"
    CAMERA = 3, "دوربین"
    TERMINAL = 4, "ترمینال"


class ConnSession(models.Model):
    """یک اتصال ریموت، از گزارش audit/conn کلاینتِ کنترل‌شونده."""

    client = models.ForeignKey(Client, on_delete=models.CASCADE, related_name="incoming")
    conn_id = models.IntegerField()
    session_id = models.CharField(max_length=24, blank=True)
    # کنترل‌کننده (شناسه و نام دستگاهی که وصل شده)
    peer_id = models.CharField(max_length=32, blank=True, db_index=True)
    peer_name = models.CharField(max_length=128, blank=True)
    conn_type = models.SmallIntegerField(null=True, blank=True)
    ip = models.CharField(max_length=64, blank=True)
    started_at = models.DateTimeField(default=timezone.now, db_index=True)
    # null = احراز هویت انجام نشد (رمز اشتباه، لغو و …)
    authorized_at = models.DateTimeField(null=True, blank=True, db_index=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    # چرا اتصال بدون احراز هویت تمام شد؛ فقط اگر اپ در گزارش close بفرستد («failed» یا «cancelled»)، وگرنه خالی
    result = models.CharField(max_length=12, blank=True, default="")

    class Meta:
        ordering = ["-started_at"]
        indexes = [
            models.Index(fields=["client", "conn_id", "ended_at"]),
            models.Index(
                fields=["client", "started_at"],
                condition=models.Q(ended_at__isnull=True),
                name="connsession_open_client_idx",
            ),
        ]

    @property
    def duration(self) -> timedelta:
        if not self.authorized_at:
            return timedelta(0)
        return max(timedelta(0), (self.ended_at or timezone.now()) - self.authorized_at)


# Reason codes the app sends for a failed connection (src/asandesk.rs conn_failure_reason in the client
# repo) and whose side each one is on; the panel groups its chart by this side.
CONN_FAILURE_GROUPS = {
    "server_unreachable": "server",
    "server_no_answer": "server",
    "server_error": "server",
    "relay_failed": "server",
    "key_mismatch": "server",
    "id_not_exist": "user",
    "wrong_password": "user",
    "wrong_2fa": "user",
    "too_many_attempts": "user",
    "offline": "peer",
    "rejected": "peer",
    "not_allowed": "peer",
    "peer_closed": "peer",
    "peer_unreachable": "network",
    "timeout": "network",
    "network": "network",
    "dropped": "network",
    "other": "other",
}


class ConnFailure(models.Model):
    """A connection attempt that failed on the controlling device, and why (POST /api/client/conn-failure)."""

    client = models.ForeignKey(Client, on_delete=models.CASCADE, related_name="conn_failures")
    # the ID the user tried to reach
    peer_id = models.CharField(max_length=32, blank=True)
    reason = models.CharField(max_length=24)
    # the app's own error text, for the reasons the code alone does not explain
    detail = models.CharField(max_length=200, blank=True)
    conn_type = models.CharField(max_length=12, blank=True)
    version = models.CharField(max_length=32, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)

    class Meta:
        ordering = ["-created_at"]


class TicketStatus(models.TextChoices):
    """بازخورد فقط «جدید» یا «بررسی‌شده» است؛ به کاربر پاسخی داده نمی‌شود."""

    OPEN = "open", "جدید"
    CLOSED = "closed", "بررسی‌شده"


class Priority(models.TextChoices):
    URGENT = "urgent", "فوری"
    HIGH = "high", "بالا"
    NORMAL = "normal", "عادی"
    LOW = "low", "کم"


class FeedbackCategory(models.TextChoices):
    """دستهٔ بازخوردی که اپلیکیشن می‌فرستد (فیلد category تیکت)."""

    BUG = "bug", "مشکل"
    IDEA = "idea", "پیشنهاد"
    OTHER = "other", "سایر"


TICKET_NUMBER_BASE = 1000


class Ticket(models.Model):
    client = models.ForeignKey(Client, verbose_name="کلاینت", on_delete=models.CASCADE, related_name="tickets")
    subject = models.CharField("موضوع", max_length=200)
    category = models.CharField("دسته", max_length=64, blank=True)
    priority = models.CharField("اولویت", max_length=8, choices=Priority.choices, default=Priority.NORMAL)
    status = models.CharField("وضعیت", max_length=8, choices=TicketStatus.choices, default=TicketStatus.OPEN)
    # اطلاعاتی که کلاینت خودکار پیوست می‌کند (نسخه، سیستم‌عامل، کیفیت شبکه …)
    diag = models.CharField("اطلاعات پیوست", max_length=300, blank=True)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    closed_at = models.DateTimeField(null=True, blank=True)
    # «ارسال بازخورد» از داخل اپلیکیشن: راه تماس اختیاری و لاگ برنامه از لحظهٔ باز شدن
    contact = models.CharField("راه تماس", max_length=120, blank=True)
    log_file = models.FileField("لاگ برنامه", upload_to="feedback-logs/%Y/%m", max_length=255, blank=True)
    log_size = models.PositiveIntegerField("حجم لاگ (بایت)", default=0)
    log_files = models.JSONField("فایل‌های داخل لاگ", default=list, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "بازخورد"
        verbose_name_plural = "بازخوردها"

    def __str__(self):
        return f"{self.code} {self.subject}"

    @property
    def code(self) -> str:
        return f"T-{TICKET_NUMBER_BASE + self.pk}"

    def set_status(self, status: str):
        self.status = status
        self.closed_at = timezone.now() if status == TicketStatus.CLOSED else None


class TicketImage(models.Model):
    """تصویری که کاربر همراه بازخورد فرستاده (حداکثر FEEDBACK_MAX_IMAGES عدد)."""

    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name="images")
    file = models.FileField("تصویر", upload_to="feedback-images/%Y/%m", max_length=255)
    # نوع را سرور از روی محتوای فایل تشخیص می‌دهد، نه از ورودی کلاینت
    mime = models.CharField(max_length=32)
    size = models.PositiveIntegerField("حجم (بایت)", default=0)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["pk"]
        verbose_name = "تصویر بازخورد"
        verbose_name_plural = "تصویرهای بازخورد"


class TicketMessage(models.Model):
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name="messages")
    from_client = models.BooleanField(default=True)
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    text = models.TextField()
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["created_at", "pk"]
