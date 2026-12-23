from django.db import models

SLOT_IDS = ("slot-1", "slot-2", "slot-3", "slot-4", "slot-5")
TONES = ("emerald", "sky", "amber", "violet")
PLATFORMS = ("web", "windows", "linux", "macos")
LANGUAGES = ("fa", "en")

SLOT_META = {
    "slot-1": {"order_fa": "جایگاه ۱", "name": "بنر اصلی", "size": "1200×120 px"},
    "slot-2": {"order_fa": "جایگاه ۲", "name": "کارت کنار کد", "size": "300×140 px"},
    "slot-3": {"order_fa": "جایگاه ۳", "name": "پنل کناری", "size": "300×160 px"},
    "slot-4": {"order_fa": "جایگاه ۴", "name": "نوار پایین Sticky", "size": "1200×56 px"},
    "slot-5": {"order_fa": "جایگاه ۵", "name": "پاپ‌آپ مودال", "size": "520×320 px"},
}


class AdSlot(models.Model):
    """تنظیمات فعلی هر جایگاه تبلیغاتی (slot-1 تا slot-5)."""

    slot_id = models.CharField("شناسهٔ جایگاه", max_length=16, primary_key=True)
    enabled = models.BooleanField("فعال", default=False)
    has_banner = models.BooleanField("دارای بنر", default=False)
    title = models.CharField("عنوان", max_length=200, blank=True, default="")
    subtitle = models.TextField("زیرعنوان", blank=True, default="")
    cta_text = models.CharField("متن دکمه", max_length=80, blank=True, default="")
    target_url = models.CharField("لینک مقصد", max_length=500, blank=True, default="")
    open_in_new_tab = models.BooleanField("باز شدن در تب جدید", default=True)
    image_data_url = models.TextField("تصویر آپلودشده", blank=True, default="")
    image_url = models.CharField("لینک تصویر", max_length=500, blank=True, default="")
    tone = models.CharField("تم رنگی", max_length=16, default="emerald")
    dismissible = models.BooleanField("قابل بستن", default=True)
    start_jalali = models.CharField("تاریخ شروع (شمسی)", max_length=16, blank=True, default="")
    end_jalali = models.CharField("تاریخ پایان (شمسی)", max_length=16, blank=True, default="")
    start_date = models.DateField("تاریخ شروع", null=True, blank=True)
    end_date = models.DateField("تاریخ پایان", null=True, blank=True)
    platforms = models.JSONField("پلتفرم‌ها", default=list, blank=True)
    languages = models.JSONField("زبان‌ها", default=list, blank=True)
    updated_at = models.DateTimeField("به‌روزرسانی", auto_now=True)

    class Meta:
        verbose_name = "جایگاه تبلیغ"
        verbose_name_plural = "جایگاه‌های تبلیغ"
        ordering = ["slot_id"]

    def __str__(self) -> str:
        return f"{self.slot_id}: {self.title or 'خالی'}"


class AdCampaign(models.Model):
    """تاریخچهٔ کمپین‌های اجراشده روی هر جایگاه برای جدول مقایسه در آنالیز."""

    slot_id = models.CharField("جایگاه", max_length=16, db_index=True)
    title = models.CharField("عنوان کمپین", max_length=200, blank=True, default="")
    subtitle = models.TextField("زیرعنوان", blank=True, default="")
    target_url = models.CharField("لینک مقصد", max_length=500, blank=True, default="")
    tone = models.CharField("تم رنگی", max_length=16, default="emerald")
    status = models.CharField("وضعیت", max_length=16, default="active")  # active | scheduled | ended
    start_jalali = models.CharField("تاریخ شروع", max_length=16, blank=True, default="")
    end_jalali = models.CharField("تاریخ پایان", max_length=16, blank=True, default="")
    start_date = models.DateField("شروع میلادی", null=True, blank=True)
    end_date = models.DateField("پایان میلادی", null=True, blank=True)
    created_at = models.DateTimeField("ایجاد", auto_now_add=True)
    ended_at = models.DateTimeField("پایان", null=True, blank=True)

    class Meta:
        verbose_name = "کمپین تبلیغاتی"
        verbose_name_plural = "کمپین‌های تبلیغاتی"
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"[{self.slot_id}] {self.title or self.pk} ({self.status})"


class AdEvent(models.Model):
    """رویداد واقعی نمایش، کلیک یا بستن تبلیغ گزارش‌شده از کلاینت وب."""

    slot_id = models.CharField("جایگاه", max_length=16, db_index=True)
    campaign = models.ForeignKey(
        AdCampaign, null=True, blank=True, on_delete=models.SET_NULL, related_name="events"
    )
    event_type = models.CharField("نوع رویداد", max_length=16, db_index=True)  # impression | click | dismiss
    client_hash = models.CharField("شناسهٔ ناشناس کاربر", max_length=64, db_index=True)
    view_seconds = models.FloatField("زمان توجه (ثانیه)", default=0.0)
    platform = models.CharField("پلتفرم", max_length=24, default="web")
    lang = models.CharField("زبان", max_length=8, default="fa")
    theme = models.CharField("تم", max_length=16, default="light")
    client_version = models.CharField("نسخهٔ کلاینت", max_length=32, blank=True, default="")
    created_at = models.DateTimeField("زمان ثبت", auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "رویداد تبلیغ"
        verbose_name_plural = "رویدادهای تبلیغ"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["slot_id", "created_at"]),
            models.Index(fields=["event_type", "created_at"]),
            models.Index(fields=["slot_id", "event_type", "client_hash", "created_at"]),
        ]


class AdBlockedEvent(models.Model):
    """رویدادهای تکراری یا مشکوک به تقلب که توسط سیستم ضدتقلب تبلیغات مسدود شده‌اند."""

    slot_id = models.CharField("جایگاه", max_length=16, db_index=True)
    event_type = models.CharField("نوع رویداد", max_length=16, db_index=True)  # impression | click | dismiss
    reason = models.CharField("دلیل مسدودسازی", max_length=32, db_index=True)
    client_hash = models.CharField("شناسهٔ کاربر", max_length=64, blank=True, default="")
    ip_hash = models.CharField("هش IP", max_length=64, blank=True, default="", db_index=True)
    created_at = models.DateTimeField("زمان ثبت", auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "رویداد مسدودشده تبلیغ"
        verbose_name_plural = "رویدادهای مسدودشده تبلیغ"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["slot_id", "created_at"]),
            models.Index(fields=["reason", "created_at"]),
        ]
