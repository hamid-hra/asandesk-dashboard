import os
import re

from django.conf import settings
from rest_framework import serializers

from .links import is_trusted_support_url, is_trusted_url
from .models import DEFAULT_BALE_URL, PLATFORM_EXTENSIONS, SHA256_RE, VERSION_RE, Channel, Platform, Release, ReleaseAsset
from .services import parse_jalali, to_jalali, update_warnings

VT_FILE_RE = re.compile(r"virustotal\.com/(?:gui/)?file/([0-9a-f]{64})(?:[/?#]|$)", re.IGNORECASE)


class AssetSerializer(serializers.ModelSerializer):
    filename = serializers.SerializerMethodField()

    class Meta:
        model = ReleaseAsset
        fields = ("platform", "filename", "size", "sha256", "source_url")

    def get_filename(self, obj):
        return os.path.basename(obj.file.name)


class ReleaseSerializer(serializers.ModelSerializer):
    notes = serializers.ListField(source="notes_list", read_only=True)
    date = serializers.SerializerMethodField()
    assets = AssetSerializer(many=True, read_only=True)
    update_warnings = serializers.SerializerMethodField()
    devices = serializers.SerializerMethodField()

    class Meta:
        model = Release
        fields = ("id", "version", "channel", "date", "published_on", "platforms", "notes", "mandatory",
                  "rollout", "downloads", "devices", "build", "min_version", "why_update", "message",
                  "notice_title", "maintenance", "enabled",
                  "bale_url", "bale_id",
                  "sha256_windows", "sha256_windows_msi", "sha256_linux", "sha256_linux_appimage", "sha256_android",
                  "size_windows", "size_windows_msi", "size_linux", "size_linux_appimage", "size_android",
                  "update_warnings", "assets", "created_at")

    def get_devices(self, obj):
        """کلاینت‌های فعال ۳۰ روز اخیر روی این نسخه (فهرست، شمارش را یک‌جا در context می‌دهد)."""
        from clients.stats import devices_by_version  # clients.stats itself imports releases

        devices = self.context.get("devices")
        if devices is None:
            devices = devices_by_version()
        return devices.get(obj.version, 0)

    def get_date(self, obj):
        return to_jalali(obj.published_on)

    def get_update_warnings(self, obj):
        return update_warnings(obj)


def clean_bale_url(v: str) -> str:
    v = v.strip()
    if v and not is_trusted_support_url(v):
        raise serializers.ValidationError("لینک کانال بله باید با https و روی ble.ir باشد.")
    return v


def clean_bale_id(v: str) -> str:
    # an ID has no spaces (the app removes them as well)
    return "".join(v.split())


def clean_notes(v: str) -> str:
    lines = [x.strip() for x in v.splitlines() if x.strip()]
    if not lines:
        raise serializers.ValidationError("توضیحات تغییرات را وارد کنید.")
    return "\n".join(lines)


def clean_min_version(v: str) -> str:
    from .services import CLIENT_VERSION_RE

    v = v.strip()
    if v and not CLIENT_VERSION_RE.match(v):
        raise serializers.ValidationError("حداقل نسخه مجاز باید سه یا چهاربخشی عددی باشد (مثال: 1.5.5).")
    return v


def clean_why_update(v: str) -> str:
    return v.strip()[:2000]


def clean_sha256(v: str) -> str:
    v = (v or "").strip()
    if not v:
        return ""
    m = VT_FILE_RE.search(v)
    if m:
        return m.group(1).lower()
    v_low = v.lower()
    if not SHA256_RE.fullmatch(v_low):
        raise serializers.ValidationError("SHA-256 باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) یا لینک معتبر VirusTotal باشد.")
    return v_low


class ReleaseUpdateSerializer(serializers.Serializer):
    """ویرایش فیلدهای update.json بعد از انتشار (پیام، حالت تعمیر، فعال بودن، …)."""

    build = serializers.IntegerField(min_value=0, max_value=2**31 - 1, required=False)
    min_version = serializers.CharField(max_length=32, allow_blank=True, required=False)
    why_update = serializers.CharField(max_length=2000, allow_blank=True, required=False)
    mandatory = serializers.BooleanField(required=False)
    message = serializers.CharField(max_length=500, allow_blank=True, required=False)
    notice_title = serializers.CharField(max_length=60, allow_blank=True, required=False)
    maintenance = serializers.BooleanField(required=False)
    enabled = serializers.BooleanField(required=False)
    notes = serializers.CharField(required=False)
    bale_url = serializers.CharField(max_length=200, allow_blank=True, required=False)
    bale_id = serializers.CharField(max_length=64, allow_blank=True, required=False)
    sha256_windows = serializers.CharField(max_length=256, allow_blank=True, required=False)
    sha256_windows_msi = serializers.CharField(max_length=256, allow_blank=True, required=False)
    sha256_linux = serializers.CharField(max_length=256, allow_blank=True, required=False)
    sha256_linux_appimage = serializers.CharField(max_length=256, allow_blank=True, required=False)
    sha256_android = serializers.CharField(max_length=256, allow_blank=True, required=False)
    size_windows = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True)
    size_windows_msi = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True)
    size_linux = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True)
    size_linux_appimage = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True)
    size_android = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True)

    def validate_notes(self, v):
        return clean_notes(v)

    def validate_min_version(self, v):
        return clean_min_version(v)

    def validate_why_update(self, v):
        return clean_why_update(v)

    def validate_bale_url(self, v):
        return clean_bale_url(v)

    def validate_bale_id(self, v):
        return clean_bale_id(v)

    def validate_sha256_windows(self, v):
        return clean_sha256(v)

    def validate_sha256_windows_msi(self, v):
        return clean_sha256(v)

    def validate_sha256_linux(self, v):
        return clean_sha256(v)

    def validate_sha256_linux_appimage(self, v):
        return clean_sha256(v)

    def validate_sha256_android(self, v):
        return clean_sha256(v)

    def validate_message(self, v):
        return v.strip()

    def validate_notice_title(self, v):
        # یک خط: عنوان روی چیپ اپلیکیشن می‌نشیند
        return " ".join(v.split())


def platform_for(filename: str):
    name = filename.lower()
    for ext, platform in PLATFORM_EXTENSIONS.items():
        if name.endswith(ext):
            return platform
    return None


class ReleaseCreateSerializer(serializers.Serializer):
    """اعتبارسنجی فرم «انتشار نسخه جدید» — همان پیام‌های طرح."""

    version = serializers.CharField(max_length=32, allow_blank=True)
    date = serializers.CharField(max_length=20)
    channel = serializers.ChoiceField(choices=Channel.choices)
    platforms = serializers.ListField(child=serializers.ChoiceField(choices=Platform.choices), allow_empty=True)
    notes = serializers.CharField(allow_blank=True)
    mandatory = serializers.BooleanField(default=False)
    rollout = serializers.ChoiceField(choices=[10, 25, 50, 100], default=100)
    files = serializers.ListField(child=serializers.FileField(), required=False, default=list)
    # فیلدهای update.json
    build = serializers.IntegerField(min_value=0, max_value=2**31 - 1, required=False, default=0)
    min_version = serializers.CharField(max_length=32, allow_blank=True, required=False, default="")
    why_update = serializers.CharField(max_length=2000, allow_blank=True, required=False, default="")
    message = serializers.CharField(max_length=500, allow_blank=True, required=False, default="")
    notice_title = serializers.CharField(max_length=60, allow_blank=True, required=False, default="")
    maintenance = serializers.BooleanField(default=False)
    enabled = serializers.BooleanField(default=True)
    bale_url = serializers.CharField(max_length=200, allow_blank=True, required=False, default=DEFAULT_BALE_URL)
    bale_id = serializers.CharField(max_length=64, allow_blank=True, required=False, default="")
    sha256_windows = serializers.CharField(max_length=256, allow_blank=True, required=False, default="")
    sha256_windows_msi = serializers.CharField(max_length=256, allow_blank=True, required=False, default="")
    sha256_linux = serializers.CharField(max_length=256, allow_blank=True, required=False, default="")
    sha256_linux_appimage = serializers.CharField(max_length=256, allow_blank=True, required=False, default="")
    sha256_android = serializers.CharField(max_length=256, allow_blank=True, required=False, default="")
    size_windows = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True, default=None)
    size_windows_msi = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True, default=None)
    size_linux = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True, default=None)
    size_linux_appimage = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True, default=None)
    size_android = serializers.IntegerField(min_value=1, max_value=2**63 - 1, required=False, allow_null=True, default=None)
    # {"Windows": "https://…/AsanDesk-1.4.9.4-x86_64-install.exe"}؛ داشبورد فایل را از لینک می‌گیرد
    links = serializers.DictField(child=serializers.CharField(allow_blank=True), required=False, default=dict)

    def validate_bale_url(self, v):
        return clean_bale_url(v)

    def validate_bale_id(self, v):
        return clean_bale_id(v)

    def validate_sha256_windows(self, v):
        return clean_sha256(v)

    def validate_sha256_windows_msi(self, v):
        return clean_sha256(v)

    def validate_sha256_linux(self, v):
        return clean_sha256(v)

    def validate_sha256_linux_appimage(self, v):
        return clean_sha256(v)

    def validate_sha256_android(self, v):
        return clean_sha256(v)

    def validate_version(self, v):
        v = v.strip()
        if not VERSION_RE.match(v):
            raise serializers.ValidationError("شماره نسخه معتبر نیست (مثال: 2.5.0 یا 2.5.0-beta.3)")
        if Release.objects.filter(version=v).exists():
            raise serializers.ValidationError("این شماره نسخه قبلاً منتشر شده است.")
        return v

    def validate_date(self, v):
        try:
            return parse_jalali(v)
        except ValueError:
            raise serializers.ValidationError("تاریخ انتشار معتبر نیست (مثال: ۱۴۰۵/۰۷/۰۹)")

    def validate_platforms(self, v):
        if not v:
            raise serializers.ValidationError("حداقل یک پلتفرم انتخاب کنید.")
        return list(dict.fromkeys(v))

    def validate_notes(self, v):
        return clean_notes(v)

    def validate_min_version(self, v):
        return clean_min_version(v)

    def validate_why_update(self, v):
        return clean_why_update(v)

    def validate_message(self, v):
        return v.strip()

    def validate_notice_title(self, v):
        # یک خط: عنوان روی چیپ اپلیکیشن می‌نشیند
        return " ".join(v.split())

    def validate(self, attrs):
        links = {}
        for platform, url in attrs.get("links", {}).items():
            url = url.strip()
            if not url:
                continue
            if platform not in Platform.values:
                raise serializers.ValidationError({"links": f"پلتفرم {platform} شناخته نشد."})
            if platform not in attrs["platforms"]:
                raise serializers.ValidationError({"links": f"برای {platform} لینک دادید ولی این پلتفرم انتخاب نشده."})
            if not is_trusted_url(url):
                raise serializers.ValidationError({
                    "links": f"لینک {platform} باید با https شروع شود و روی {settings.RELEASE_LINK_DOMAIN} "
                             "یا زیردامنه‌هایش باشد؛ اپلیکیشن لینک‌های دیگر را نمی‌پذیرد."
                })
            links[platform] = url
        attrs["links"] = links
        seen = {}
        for f in attrs.get("files", []):
            platform = platform_for(f.name)
            if platform is None:
                raise serializers.ValidationError({"files": f"نوع فایل {f.name} پشتیبانی نمی‌شود (exe، msi، dmg، pkg، deb، rpm، AppImage یا apk)."})
            if f.size > settings.RELEASE_MAX_FILE_SIZE:
                raise serializers.ValidationError({"files": f"حجم فایل {f.name} بیشتر از حد مجاز است."})
            if platform not in attrs["platforms"]:
                raise serializers.ValidationError({"files": f"فایل {f.name} برای {platform} است ولی این پلتفرم انتخاب نشده."})
            if platform in seen:
                raise serializers.ValidationError({"files": f"برای {platform} فقط یک فایل می‌توانید بارگذاری کنید."})
            seen[platform] = f
        for platform in links:
            if platform in seen:
                raise serializers.ValidationError({"links": f"برای {platform} هم فایل بارگذاری کردید و هم لینک دادید؛ یکی را بردارید."})
        attrs["files_by_platform"] = seen
        return attrs
