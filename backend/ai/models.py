"""مدل‌های دیتابیس بخش هوش مصنوعی و پشتیبانی هوشمند آسان‌دسک."""

from django.conf import settings
from django.db import models

from .crypto import decrypt_secret, encrypt_secret, mask_secret
from .defaults import (
    DEFAULT_AUDIO_MODEL_CHAIN,
    DEFAULT_BASE_URL,
    DEFAULT_FALLBACK_ERROR,
    DEFAULT_MODELS,
    DEFAULT_SUPPORT_LINK,
)


def default_models_catalog():
    return [dict(m) for m in DEFAULT_MODELS]


def default_audio_chain():
    return list(DEFAULT_AUDIO_MODEL_CHAIN)


class AISettings(models.Model):
    """تنظیمات کلی هوش مصنوعی (تک‌رکوردی با pk=1)."""

    enabled = models.BooleanField("فعال بودن سرویس هوش مصنوعی", default=True)
    provider_name = models.CharField("نام سرویس‌دهنده", max_length=80, default="Paasta Cloud")
    provider_base_url = models.CharField("آدرس پایه API سرویس‌دهنده", max_length=300, default=DEFAULT_BASE_URL)
    provider_api_key_enc = models.TextField("کلید رمزنگاری‌شده سرویس‌دهنده", blank=True, default="")
    provider_api_key_hint = models.CharField("پیش‌نمایش ماسک‌شده کلید", max_length=48, blank=True, default="")

    models_catalog = models.JSONField("فهرست و ترتیب اولویت مدل‌ها", default=default_models_catalog)
    audio_model_chain = models.JSONField("زنجیره مدل‌های تبدیل صوت به متن", default=default_audio_chain)

    temperature = models.FloatField("دمای پاسخ (Temperature)", default=0.25)
    max_tokens = models.PositiveIntegerField("حداکثر توکن پاسخ", default=2048)
    max_history_messages = models.PositiveSmallIntegerField("حداکثر پیام‌های تاریخچه", default=12)
    max_kb_docs = models.PositiveSmallIntegerField("حداکثر مقالات دانشنامه در هر پاسخ", default=4)

    strict_guardrails = models.BooleanField("گارد امنیتی سخت‌گیرانه (ضدافشا و ضدتزریق)", default=True)
    block_external_access = models.BooleanField(
        "مسدودسازی کامل اتصال به سایت/سرور خارجی (فقط دانشنامه آفلاین)",
        default=True,
    )
    custom_system_prompt = models.TextField("دستورالعمل تکمیلی پرامپت (اختیاری)", blank=True, default="")
    extra_forbidden_terms = models.JSONField("عبارات ممنوعه اضافی ضدافشا", default=list, blank=True)
    fallback_error_message = models.TextField("پیام خطای عمومی به کاربر", default=DEFAULT_FALLBACK_ERROR)
    support_link = models.CharField("لینک پشتیبانی انسانی", max_length=300, default=DEFAULT_SUPPORT_LINK)

    global_daily_budget_toman = models.PositiveIntegerField("سقف بودجه روزانه کل سیستم (تومان)", default=500000)
    global_rate_limit_per_ip_min = models.PositiveIntegerField("سقف درخواست هر IP در دقیقه", default=12)
    updated_at = models.DateTimeField("آخرین ویرایش", auto_now=True)

    class Meta:
        verbose_name = "تنظیمات هوش مصنوعی"
        verbose_name_plural = "تنظیمات هوش مصنوعی"

    @classmethod
    def load(cls) -> "AISettings":
        obj, _ = cls.objects.get_or_create(pk=1)
        if not obj.models_catalog:
            obj.models_catalog = default_models_catalog()
            obj.save(update_fields=["models_catalog"])
        if not obj.audio_model_chain:
            obj.audio_model_chain = default_audio_chain()
            obj.save(update_fields=["audio_model_chain"])
        return obj

    def set_provider_api_key(self, plaintext: str) -> None:
        clean = (plaintext or "").strip()
        if not clean:
            self.provider_api_key_enc = ""
            self.provider_api_key_hint = ""
        else:
            self.provider_api_key_enc = encrypt_secret(clean)
            self.provider_api_key_hint = mask_secret(clean)

    def get_provider_api_key(self) -> str:
        from_db = decrypt_secret(self.provider_api_key_enc)
        if from_db:
            return from_db
        return (getattr(settings, "AI_PROVIDER_API_KEY", "") or "").strip()

    def effective_base_url(self) -> str:
        url = (self.provider_base_url or "").strip()
        if url:
            return url
        return (getattr(settings, "AI_PROVIDER_BASE_URL", "") or DEFAULT_BASE_URL).strip()

    def has_api_key(self) -> bool:
        return bool(self.get_provider_api_key())

    def active_model_chain(self) -> list[dict]:
        catalog = self.models_catalog if isinstance(self.models_catalog, list) else default_models_catalog()
        enabled = [m for m in catalog if isinstance(m, dict) and m.get("id") and m.get("enabled", True)]
        return sorted(enabled, key=lambda m: int(m.get("priority", 999)))


class AIKnowledgeArticle(models.Model):
    """مقالات دانشنامه رسمی آسان‌دسک برای بازیابی هوشمند (RAG آفلاین بدون اتصال به سایت)."""

    class Category(models.TextChoices):
        GENERAL = "general", "معرفی و کلیات"
        DESKTOP = "desktop", "نرم‌افزار دسکتاپ"
        WEB = "web", "نسخه وب"
        WEBSITE = "website", "وب‌سایت و دانلود"
        SECURITY = "security", "امنیت و دسترسی دائمی"
        TROUBLESHOOTING = "troubleshooting", "عیب‌یابی و خطاها"
        FAQ = "faq", "سوالات متداول و تعرفه‌ها"

    slug = models.CharField("شناسه یکتا", max_length=80, unique=True)
    title = models.CharField("عنوان مقاله", max_length=200)
    category = models.CharField("دسته‌بندی", max_length=24, choices=Category.choices, default=Category.GENERAL)
    tags = models.JSONField("برچسب‌ها و کلیدواژه‌ها", default=list, blank=True)
    content = models.TextField("متن مقاله (Markdown)")
    always_include = models.BooleanField("همیشه در متن زمینه قرار گیرد", default=False)
    enabled = models.BooleanField("فعال", default=True)
    sort_order = models.PositiveIntegerField("ترتیب نمایش", default=100)
    is_core = models.BooleanField("مقاله پایه (غیرقابل حذف)", default=False)
    created_at = models.DateTimeField("ایجاد", auto_now_add=True)
    updated_at = models.DateTimeField("به‌روزرسانی", auto_now=True)

    class Meta:
        verbose_name = "مقاله دانشنامه"
        verbose_name_plural = "مقالات دانشنامه"
        ordering = ["-always_include", "sort_order", "id"]

    def __str__(self) -> str:
        return self.title


class AIApiKey(models.Model):
    """کلید API صادرشده توسط سامانه آسان‌دسک برای اتصال امن وب‌سایت، نسخه وب یا بات‌ها."""

    name = models.CharField("نام کلید", max_length=120)
    description = models.CharField("توضیحات", max_length=300, blank=True, default="")
    key_prefix = models.CharField("پیشوند کلید", max_length=24)
    key_hash = models.CharField("هش SHA-256 کلید", max_length=64, unique=True, db_index=True)

    signing_secret_enc = models.TextField("کلید امضای HMAC (رمزنگاری‌شده)", blank=True, default="")
    require_hmac = models.BooleanField("الزام امضای HMAC-SHA256 روی هر درخواست", default=True)
    allow_browser_direct = models.BooleanField("اجازه فراخوانی مستقیم از مرورگر (ناامن - توصیه نمی‌شود)", default=False)

    allowed_origins = models.JSONField("دامنه‌های مجاز (Origins)", default=list, blank=True)
    allowed_ips = models.JSONField("آی‌پی‌های مجاز سرور هاست (IP/CIDR)", default=list, blank=True)

    allow_vision = models.BooleanField("اجازه ارسال تصویر/اسکرین‌شات", default=True)
    allow_audio = models.BooleanField("اجازه ارسال پیام صوتی", default=False)

    rate_limit_per_ip_min = models.PositiveIntegerField("سقف درخواست هر بازدیدکننده در دقیقه", default=12)
    daily_request_limit = models.PositiveIntegerField("سقف کل درخواست روزانه این کلید", default=2000)
    daily_budget_toman = models.PositiveIntegerField("سقف بودجه روزانه این کلید (تومان)", default=200000)

    active = models.BooleanField("فعال", default=True)
    total_requests = models.BigIntegerField("تعداد کل درخواست‌ها", default=0)
    total_tokens = models.BigIntegerField("مجموع توکن مصرفی", default=0)
    total_cost_toman = models.BigIntegerField("مجموع هزینه تخمینی (تومان)", default=0)
    last_used_at = models.DateTimeField("آخرین استفاده", null=True, blank=True)
    last_used_ip = models.CharField("آخرین IP استفاده‌کننده", max_length=64, blank=True, default="")

    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ai_api_keys",
    )
    created_at = models.DateTimeField("تاریخ ساخت", auto_now_add=True)
    updated_at = models.DateTimeField("آخرین تغییر", auto_now=True)

    class Meta:
        verbose_name = "کلید API هوش مصنوعی"
        verbose_name_plural = "کلیدهای API هوش مصنوعی"
        ordering = ["-created_at"]

    def set_signing_secret(self, plaintext: str) -> None:
        self.signing_secret_enc = encrypt_secret(plaintext)

    def get_signing_secret(self) -> str:
        return decrypt_secret(self.signing_secret_enc)

    def __str__(self) -> str:
        return f"{self.name} ({self.key_prefix}…)"


class AIChatLog(models.Model):
    """گزارش مصرف، هزینه، خطاها و تلاش‌های امنیتی ثبت‌شده در چت هوشمند."""

    class Status(models.TextChoices):
        OK = "ok", "موفق"
        ERROR = "error", "خطا"
        BLOCKED = "blocked", "مسدود امنیتی"
        RATE_LIMITED = "rate_limited", "محدودیت نرخ"
        BUDGET_EXCEEDED = "budget_exceeded", "اتمام بودجه"

    api_key = models.ForeignKey(
        AIApiKey,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="logs",
    )
    source = models.CharField("منبع", max_length=24, default="api", db_index=True)  # api | playground
    session_id = models.CharField("شناسه نشست", max_length=80, blank=True, default="")
    client_ip_hash = models.CharField("هش IP بازدیدکننده", max_length=24, blank=True, default="")
    origin = models.CharField("مبدأ (Origin)", max_length=200, blank=True, default="")

    user_question = models.TextField("پرسش کاربر", blank=True, default="")
    reply_preview = models.TextField("خلاصه پاسخ", blank=True, default="")
    model_id = models.CharField("مدل پاسخ‌گو", max_length=120, blank=True, default="")
    model_name = models.CharField("نام مدل", max_length=120, blank=True, default="")
    used_fallback = models.BooleanField("استفاده از مدل پشتیبان", default=False)
    attempt_index = models.PositiveSmallIntegerField("شماره تلاش", default=1)

    latency_ms = models.PositiveIntegerField("زمان پاسخ (میلی‌ثانیه)", default=0)
    prompt_tokens = models.PositiveIntegerField("توکن ورودی", default=0)
    completion_tokens = models.PositiveIntegerField("توکن خروجی", default=0)
    total_tokens = models.PositiveIntegerField("کل توکن", default=0)
    cost_toman = models.PositiveIntegerField("هزینه (تومان)", default=0)

    has_image = models.BooleanField("دارای تصویر", default=False)
    has_audio = models.BooleanField("دارای صوت", default=False)
    retrieved_doc_ids = models.JSONField("مقالات بازیابی‌شده", default=list, blank=True)
    security_flags = models.JSONField("پرچم‌های امنیتی", default=list, blank=True)
    leak_blocked = models.BooleanField("ضدافشا فعال شد", default=False)

    status = models.CharField("وضعیت", max_length=24, choices=Status.choices, default=Status.OK, db_index=True)
    error_code = models.CharField("کد خطا", max_length=64, blank=True, default="")
    created_at = models.DateTimeField("زمان", auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "گزارش گفت‌وگوی هوش مصنوعی"
        verbose_name_plural = "گزارش‌های گفت‌وگوی هوش مصنوعی"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["created_at", "status"], name="ai_log_created_status_idx"),
            models.Index(fields=["api_key", "created_at"], name="ai_log_key_created_idx"),
        ]


class AIConversation(models.Model):
    """گفت‌وگوی ماندگار هر کاربر وب‌سایت بر اساس شماره موبایل و نام (همگام‌سازی‌شده بین بازدیدها)."""

    class Status(models.TextChoices):
        OPEN = "open", "جدید / باز"
        CLOSED = "closed", "بررسی‌شده"

    phone = models.CharField("شماره موبایل", max_length=24, unique=True, db_index=True)
    visitor_name = models.CharField("نام کاربر", max_length=120)
    session_token = models.CharField("توکن همگام‌سازی نشست", max_length=64, unique=True, db_index=True)
    api_key = models.ForeignKey(
        AIApiKey,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="conversations",
    )
    status = models.CharField("وضعیت", max_length=16, choices=Status.choices, default=Status.OPEN, db_index=True)
    last_page = models.CharField("آخرین صفحه", max_length=200, blank=True, default="")
    last_origin = models.CharField("دامنه", max_length=200, blank=True, default="")
    last_message_preview = models.CharField("آخرین پیام", max_length=240, blank=True, default="")
    message_count = models.PositiveIntegerField("تعداد پیام‌ها", default=0)
    total_cost_toman = models.BigIntegerField("هزینه کل (تومان)", default=0)
    has_security_flag = models.BooleanField("هشدار امنیتی داشته", default=False)
    admin_note = models.TextField("یادداشت داخلی پشتیبانی", blank=True, default="")
    last_message_at = models.DateTimeField("آخرین پیام در", auto_now_add=True, db_index=True)
    created_at = models.DateTimeField("شروع گفت‌وگو", auto_now_add=True)
    updated_at = models.DateTimeField("به‌روزرسانی", auto_now=True)

    class Meta:
        verbose_name = "گفت‌وگوی چت سایت"
        verbose_name_plural = "گفت‌وگوهای چت سایت"
        ordering = ["-last_message_at"]
        indexes = [
            models.Index(fields=["status", "last_message_at"], name="ai_conv_status_last_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.visitor_name} ({self.phone})"


class AIConversationMessage(models.Model):
    """پیام‌های ذخیره شده در گفت‌وگوی ماندگار هر کاربر سایت (کاربر، هوش مصنوعی، یا پاسخ پشتیبان انسانی)."""

    class Role(models.TextChoices):
        USER = "user", "کاربر"
        ASSISTANT = "assistant", "هوش مصنوعی"
        STAFF = "staff", "پشتیبان"

    conversation = models.ForeignKey(
        AIConversation,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    role = models.CharField("فرستنده", max_length=16, choices=Role.choices, db_index=True)
    text = models.TextField("متن پیام")
    model_name = models.CharField("مدل پاسخ‌گو", max_length=120, blank=True, default="")
    cost_toman = models.PositiveIntegerField("هزینه (تومان)", default=0)
    latency_ms = models.PositiveIntegerField("زمان پاسخ (ms)", default=0)
    security_flags = models.JSONField("پرچم‌های امنیتی", default=list, blank=True)
    leak_blocked = models.BooleanField("ضدافشا فعال شد", default=False)
    staff_name = models.CharField("نام پشتیبان", max_length=120, blank=True, default="")
    page = models.CharField("صفحه", max_length=200, blank=True, default="")
    created_at = models.DateTimeField("زمان ارسال", auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "پیام چت سایت"
        verbose_name_plural = "پیام‌های چت سایت"
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["conversation", "created_at"], name="ai_cmsg_conv_created_idx"),
        ]
