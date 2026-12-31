import re

from django.conf import settings
from django.core.validators import MinValueValidator, RegexValidator
from django.db import models

# سه یا چهار بخش عددی (آسان‌دسک 1.4.9.4 چهاربخشی است) و پسوند پیش‌انتشار اختیاری
VERSION_RE = re.compile(r"^\d+\.\d+\.\d+(\.\d+)?(-[a-z]+\.?\d*)?$", re.IGNORECASE)
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
SHA256_VALIDATOR = RegexValidator(
    regex=r"^[0-9a-fA-F]{64}$",
    message="SHA-256 باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) باشد.",
)


# AsanDesk channel on Bale; the app shows it under "Contact us" (support.bale_url in update.json)
DEFAULT_BALE_URL = "https://ble.ir/join/AqZGNkLToJ"


class Channel(models.TextChoices):
    STABLE = "stable", "پایدار"
    BETA = "beta", "بتا"


class Platform(models.TextChoices):
    WINDOWS = "Windows", "Windows (.exe)"
    WINDOWS_MSI = "WindowsMSI", "Windows (.msi)"
    LINUX = "Linux", "Linux (.deb)"
    LINUX_APPIMAGE = "LinuxAppImage", "Linux (AppImage)"
    MACOS = "macOS", "macOS"
    ANDROID = "Android", "Android (.apk)"


PLATFORM_EXTENSIONS = {
    ".exe": Platform.WINDOWS,
    ".msi": Platform.WINDOWS_MSI,
    ".dmg": Platform.MACOS,
    ".pkg": Platform.MACOS,
    ".deb": Platform.LINUX,
    ".rpm": Platform.LINUX,
    ".appimage": Platform.LINUX_APPIMAGE,
    ".apk": Platform.ANDROID,
}


def version_key(version: str):
    """کلید مرتب‌سازی: 2.5.0 > 2.5.0-beta.3 > 2.5.0-beta.2 > 2.4.1"""
    core, _, pre = version.partition("-")
    nums = tuple(int(x) for x in core.split("."))
    if not pre:
        return nums, 1, "", 0
    m = re.match(r"([a-z]+)\.?(\d*)", pre, re.IGNORECASE)
    tag, n = (m.group(1).lower(), int(m.group(2) or 0)) if m else (pre, 0)
    return nums, 0, tag, n


class Release(models.Model):
    version = models.CharField("نسخه", max_length=32, unique=True)
    channel = models.CharField("کانال", max_length=8, choices=Channel.choices, default=Channel.STABLE)
    published_on = models.DateField("تاریخ انتشار")
    platforms = models.JSONField("پلتفرم‌ها", default=list)
    notes = models.TextField("توضیحات تغییرات")
    mandatory = models.BooleanField("اجباری", default=False)
    rollout = models.PositiveSmallIntegerField("انتشار تدریجی (٪)", default=100)
    downloads = models.PositiveIntegerField("دانلود", default=0)
    # فیلدهای فایل update.json که اپلیکیشن می‌خواند (mandatory همان force_update است)
    build = models.PositiveIntegerField("شمارهٔ بیلد", default=0)
    # حداقل نسخه مجاز؛ کلاینت‌های قدیمی‌تر از این نسخه تا زمان به‌روزرسانی مسدود می‌شوند
    min_version = models.CharField("حداقل نسخه مجاز", max_length=32, blank=True, default="")
    # توضیح برای کاربر که چرا به‌روزرسانی به نسخه جدید بهتر است
    why_update = models.TextField("دلیل به‌روزرسانی", blank=True, default="")
    message = models.CharField("پیام به کاربران", max_length=500, blank=True)
    # متن روی چیپ نارنجی (حالت تعمیر) در اپلیکیشن؛ خالی یعنی متن پیش‌فرض «سرویس در حال تعمیر است»
    notice_title = models.CharField("عنوان اعلان", max_length=60, blank=True)
    maintenance = models.BooleanField("حالت تعمیر", default=False)
    enabled = models.BooleanField("فعال", default=True)
    # بخش support در update.json: کانالی که اپلیکیشن در «ارتباط با ما» نشان می‌دهد
    bale_url = models.CharField("لینک کانال بله", max_length=200, blank=True, default=DEFAULT_BALE_URL)
    bale_id = models.CharField("آیدی بله", max_length=64, blank=True)
    # هش SHA-256 و حجم فایل نصب برای بررسی یکپارچگی در کلاینت (>= 1.5.5)
    sha256_windows = models.CharField("SHA-256 ویندوز (EXE)", max_length=64, blank=True, default="", validators=[SHA256_VALIDATOR])
    sha256_windows_msi = models.CharField("SHA-256 ویندوز (MSI)", max_length=64, blank=True, default="", validators=[SHA256_VALIDATOR])
    sha256_linux = models.CharField("SHA-256 لینوکس (DEB)", max_length=64, blank=True, default="", validators=[SHA256_VALIDATOR])
    sha256_linux_appimage = models.CharField("SHA-256 لینوکس (AppImage)", max_length=64, blank=True, default="", validators=[SHA256_VALIDATOR])
    sha256_android = models.CharField("SHA-256 اندروید (APK)", max_length=64, blank=True, default="", validators=[SHA256_VALIDATOR])
    size_windows = models.PositiveBigIntegerField("حجم فایل ویندوز EXE (بایت)", null=True, blank=True, validators=[MinValueValidator(1)])
    size_windows_msi = models.PositiveBigIntegerField("حجم فایل ویندوز MSI (بایت)", null=True, blank=True, validators=[MinValueValidator(1)])
    size_linux = models.PositiveBigIntegerField("حجم فایل لینوکس DEB (بایت)", null=True, blank=True, validators=[MinValueValidator(1)])
    size_linux_appimage = models.PositiveBigIntegerField("حجم فایل لینوکس AppImage (بایت)", null=True, blank=True, validators=[MinValueValidator(1)])
    size_android = models.PositiveBigIntegerField("حجم فایل اندروید APK (بایت)", null=True, blank=True, validators=[MinValueValidator(1)])
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-published_on", "-created_at"]
        verbose_name = "نسخه"
        verbose_name_plural = "نسخه‌ها"

    def clean(self):
        super().clean()
        for field in ("sha256_windows", "sha256_windows_msi", "sha256_linux", "sha256_linux_appimage", "sha256_android"):
            val = getattr(self, field, "")
            if val:
                setattr(self, field, val.strip().lower())

    def __str__(self):
        return self.version

    @property
    def notes_list(self):
        return [line.strip() for line in self.notes.splitlines() if line.strip()]


def asset_upload_to(instance, filename):
    return f"files/{instance.release.version}/{filename}"


class ReleaseAsset(models.Model):
    release = models.ForeignKey(Release, on_delete=models.CASCADE, related_name="assets")
    platform = models.CharField(max_length=24, choices=Platform.choices)
    file = models.FileField(upload_to=asset_upload_to, max_length=255)
    size = models.BigIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True)
    # لینکی که مالک داده و داشبورد فایل را از آن گرفته؛ در update.json همین لینک می‌آید
    source_url = models.URLField(max_length=500, blank=True)

    class Meta:
        unique_together = [("release", "platform")]
        ordering = ["platform"]


class DownloadEvent(models.Model):
    release = models.ForeignKey(Release, on_delete=models.CASCADE, related_name="download_events")
    platform = models.CharField(max_length=16)
    ts = models.DateTimeField(auto_now_add=True, db_index=True)
