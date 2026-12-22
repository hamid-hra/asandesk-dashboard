"""حساب‌های «آسان دسک وب» (web.asandesk.ir).

این حساب‌ها از کاربران پنل (accounts.User) و حساب‌های داخل اپلیکیشن (clients.Account) جدا هستند:
کاربر وب هیچ راهی به پنل ندارد و ورودش کوکی جداگانهٔ خودش را دارد (auth.py).

هر حساب یک «کد» ثابت دارد (web_id) که دیگران برای دیدن صفحهٔ او وارد می‌کنند. درگاه وب (webgw) همین کد را
با uuid و کلید عمومی حساب در سرور شناسه (hbbs) ثبت می‌کند؛ کلید خصوصی (sign_seed) فقط به مرورگر خود کاربر
داده می‌شود تا در دست‌دادن رمزنگاری هویتش را امضا کند.
"""

import base64
import hashlib
import secrets
from datetime import timedelta

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models
from django.utils import timezone

# کد کاربران وب ده رقمی و با ۳ شروع می‌شود. شناسه‌ای که خود برنامهٔ دسکتاپ می‌سازد حداکثر 0x1FFFFFFF
# (۹ رقم) یا روی موبایل بین ۱ تا ۲ میلیارد است، پس این بازه با شناسهٔ خودکار هیچ دستگاهی برخورد نمی‌کند.
WEB_ID_MIN = 3_000_000_000
WEB_ID_MAX = 3_999_999_999


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


def new_web_id() -> str:
    while True:
        candidate = str(WEB_ID_MIN + secrets.randbelow(WEB_ID_MAX - WEB_ID_MIN + 1))
        if not WebUser.objects.filter(web_id=candidate).exists():
            return candidate


def new_peer_keys() -> tuple[str, str]:
    """(seed, public key) جفت‌کلید Ed25519 به base64؛ همان قالبی که برنامه و hbbs به کار می‌برند."""
    sk = Ed25519PrivateKey.generate()
    seed = sk.private_bytes_raw()
    pk = sk.public_key().public_bytes_raw()
    return b64(seed), b64(pk)


class WebUser(models.Model):
    # اختیاری؛ همان نامی که دستگاه مقابل هنگام اتصال می‌بیند
    display_name = models.CharField("نام نمایشی", max_length=64, blank=True)
    # ورود با ایمیل یا موبایل؛ دست‌کم یکی لازم است (constraint پایین). شکل یکسان‌شده ذخیره می‌شود و نبودنش NULL
    # است تا یکتا بودن، چند حساب بی‌ایمیل یا بی‌موبایل را رد نکند.
    email = models.CharField("ایمیل", max_length=254, unique=True, null=True, blank=True)
    phone = models.CharField("موبایل", max_length=16, unique=True, null=True, blank=True)
    # هش رمز با الگوریتم پیش‌فرض Django (PBKDF2)؛ خود رمز هرگز ذخیره نمی‌شود
    password = models.CharField("رمز عبور", max_length=128)

    web_id = models.CharField("کد اتصال", max_length=16, unique=True)
    peer_uuid = models.CharField(max_length=64, editable=False)
    sign_seed = models.CharField(max_length=64, editable=False)
    sign_pk = models.CharField(max_length=64, editable=False)

    is_blocked = models.BooleanField("مسدود", default=False)
    bale_verified = models.BooleanField("احراز هویت بله", default=False)
    bale_verified_at = models.DateTimeField("زمان احراز هویت بله", null=True, blank=True)
    trial_started_at = models.DateTimeField("شروع مهلت بدون احراز هویت", null=True, blank=True)
    # مجموع ثانیه‌های اتصال فعال مصرف‌شده پیش از احراز هویت بله (سقف پیش‌فرض: ۹۰۰ ثانیه = ۱۵ دقیقه)
    trial_used_seconds = models.PositiveIntegerField("مصرف اتصال بدون احراز هویت (ثانیه)", default=0)
    created_at = models.DateTimeField("زمان ثبت‌نام", default=timezone.now, db_index=True)
    last_login_at = models.DateTimeField("آخرین ورود", null=True, blank=True)
    last_seen_at = models.DateTimeField("آخرین فعالیت", null=True, blank=True)
    last_ip = models.CharField("آخرین IP", max_length=64, blank=True)
    signup_ip = models.CharField("IP ثبت‌نام", max_length=64, blank=True)

    class Meta:
        ordering = ["-created_at"]
        verbose_name = "کاربر وب"
        verbose_name_plural = "کاربران وب"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(email__isnull=False) | models.Q(phone__isnull=False), name="webuser_email_or_phone",
            ),
        ]

    def __str__(self):
        return f"{self.name} ({self.web_id})"

    @property
    def login(self) -> str:
        """ایمیل یا موبایلی که با آن وارد می‌شود."""
        return self.email or self.phone or ""

    @property
    def name(self) -> str:
        """نامی که در پنل و صفحهٔ خود کاربر دیده می‌شود: نام نمایشی، وگرنه ایمیل یا موبایل."""
        return self.display_name or self.login

    def set_password(self, raw: str):
        self.password = make_password(raw)

    def check_password(self, raw: str) -> bool:
        return check_password(raw, self.password)

    def ensure_identity(self):
        """کد، uuid و کلید حساب تازه را می‌سازد (قبل از اولین ذخیره صدا زده می‌شود)."""
        if not self.web_id:
            self.web_id = new_web_id()
        if not self.peer_uuid:
            self.peer_uuid = b64(secrets.token_bytes(16))
        if not self.sign_seed or not self.sign_pk:
            self.sign_seed, self.sign_pk = new_peer_keys()

    def active_trial_seconds(self, now=None) -> int:
        """جمع ثانیه‌های مصرف‌شده در نشست‌های فعال (بسته‌شده + نشست‌های باز فعلی)."""
        now = now or timezone.now()
        total = int(self.trial_used_seconds or 0)
        stale_cutoff = now - timedelta(seconds=60)
        for conn in self.connections.filter(ended_at__isnull=True):
            # اگر نشست باز برای بیش از ۶۰ ثانیه ping نداشته باشد، فقط تا آخرین ping حساب می‌شود
            end = conn.last_ping_at if (conn.last_ping_at and conn.last_ping_at < stale_cutoff) else now
            if end > conn.started_at:
                total += int((end - conn.started_at).total_seconds())
        return total

    def trial_remaining_seconds(self, now=None) -> int | None:
        """ثانیه‌های باقی‌مانده از سهمیهٔ ۱۵ دقیقه‌ای اتصال فعال کاربر بدون احراز هویت بله؛ برای احراز‌شده None."""
        if self.bale_verified:
            return None
        now = now or timezone.now()
        used = self.active_trial_seconds(now)
        return max(0, int(settings.WEB_UNVERIFIED_TRIAL_SECONDS - used))

    def is_trial_expired(self, now=None) -> bool:
        if self.bale_verified:
            return False
        left = self.trial_remaining_seconds(now)
        return left is not None and left <= 0


class OtpPurpose(models.TextChoices):
    REGISTER = "register", "ثبت‌نام"
    LOGIN = "login", "ورود"
    RESET = "reset", "بازیابی رمز"
    VERIFY = "verify", "احراز هویت"
    DELETE = "delete", "حذف حساب"


class WebOtp(models.Model):
    """کد یک‌بارمصرف ۶ رقمی ارسال‌شده از طریق پیام‌رسان بله (فقط هش کد ذخیره می‌شود)."""

    MAX_ATTEMPTS = 5

    purpose = models.CharField(max_length=16, choices=OtpPurpose.choices, db_index=True)
    phone = models.CharField(max_length=16, db_index=True)
    user = models.ForeignKey(WebUser, null=True, blank=True, on_delete=models.CASCADE, related_name="otps")
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    created_at = models.DateTimeField(default=timezone.now, db_index=True)
    expires_at = models.DateTimeField(db_index=True)
    consumed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["purpose", "phone", "-created_at"], name="webotp_purpose_phone_idx"),
        ]

    @staticmethod
    def generate_code() -> str:
        return f"{secrets.randbelow(900_000) + 100_000}"

    @staticmethod
    def hash_code(purpose: str, phone: str, code: str) -> str:
        return sha256(f"{purpose}:{phone}:{code}")

    def check_code(self, code: str) -> bool:
        return secrets.compare_digest(self.code_hash, self.hash_code(self.purpose, self.phone, code))


class WebSession(models.Model):
    """یک ورود در یک مرورگر. خود توکن فقط در کوکی کاربر است؛ این‌جا هش آن نگه داشته می‌شود."""

    user = models.ForeignKey(WebUser, on_delete=models.CASCADE, related_name="sessions")
    key_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(default=timezone.now)
    last_used_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField(db_index=True)
    ip = models.CharField(max_length=64, blank=True)
    user_agent = models.CharField(max_length=200, blank=True)

    @classmethod
    def issue(cls, user: WebUser, lifetime, ip: str, user_agent: str) -> tuple["WebSession", str]:
        raw = secrets.token_urlsafe(32)
        now = timezone.now()
        session = cls.objects.create(
            user=user, key_hash=sha256(raw), created_at=now, last_used_at=now, expires_at=now + lifetime,
            ip=ip[:64], user_agent=user_agent[:200],
        )
        return session, raw


class WebDevice(models.Model):
    """دستگاه‌هایی که کاربر از وب به آن‌ها وصل شده (فهرست «دستگاه‌های شما» در هر مرورگری که وارد شود)."""

    user = models.ForeignKey(WebUser, on_delete=models.CASCADE, related_name="devices")
    peer_id = models.CharField(max_length=32)
    name = models.CharField(max_length=128, blank=True)
    platform = models.CharField(max_length=32, blank=True)
    favorite = models.BooleanField(default=False)
    last_connected_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-last_connected_at"]
        constraints = [models.UniqueConstraint(fields=["user", "peer_id"], name="webdevice_user_peer")]


class Direction(models.TextChoices):
    OUT = "out", "کنترل دستگاه دیگر"
    IN = "in", "اشتراک صفحه"


class WebConnection(models.Model):
    """گزارش اتصال‌های کاربر وب برای پشتیبانی (چه وقت، به کدام کد، در کدام جهت)."""

    user = models.ForeignKey(WebUser, on_delete=models.CASCADE, related_name="connections")
    direction = models.CharField(max_length=3, choices=Direction.choices)
    peer_id = models.CharField(max_length=32, blank=True)
    peer_name = models.CharField(max_length=128, blank=True)
    started_at = models.DateTimeField(default=timezone.now, db_index=True)
    last_ping_at = models.DateTimeField(null=True, blank=True)
    ended_at = models.DateTimeField(null=True, blank=True)
    ip = models.CharField(max_length=64, blank=True)

    class Meta:
        ordering = ["-started_at"]


class DeletedWebIdentity(models.Model):
    """ثبت شماره/ایمیل حساب‌های پاک‌شده تا ۱۴ روز اجازهٔ ثبت‌نام مجدد با همان شماره/ایمیل داده نشود."""

    phone = models.CharField("موبایل", max_length=16, blank=True, db_index=True)
    email = models.CharField("ایمیل", max_length=254, blank=True, db_index=True)
    deleted_at = models.DateTimeField("زمان حذف", default=timezone.now)
    blocked_until = models.DateTimeField("ممنوعیت تا", db_index=True)

    class Meta:
        ordering = ["-deleted_at"]
        verbose_name = "شناسهٔ حذف‌شدهٔ وب"
        verbose_name_plural = "شناسه‌های حذف‌شدهٔ وب"
