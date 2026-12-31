import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models

import ai.models


class Migration(migrations.Migration):
    initial = True

    dependencies = [
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.CreateModel(
            name="AISettings",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("enabled", models.BooleanField(default=True, verbose_name="فعال بودن سرویس هوش مصنوعی")),
                ("provider_name", models.CharField(default="Paasta Cloud", max_length=80, verbose_name="نام سرویس‌دهنده")),
                (
                    "provider_base_url",
                    models.CharField(
                        default="https://console.paasta.cloud/api/ai/v1",
                        max_length=300,
                        verbose_name="آدرس پایه API سرویس‌دهنده",
                    ),
                ),
                ("provider_api_key_enc", models.TextField(blank=True, default="", verbose_name="کلید رمزنگاری‌شده سرویس‌دهنده")),
                ("provider_api_key_hint", models.CharField(blank=True, default="", max_length=48, verbose_name="پیش‌نمایش ماسک‌شده کلید")),
                ("models_catalog", models.JSONField(default=ai.models.default_models_catalog, verbose_name="فهرست و ترتیب اولویت مدل‌ها")),
                ("audio_model_chain", models.JSONField(default=ai.models.default_audio_chain, verbose_name="زنجیره مدل‌های تبدیل صوت به متن")),
                ("temperature", models.FloatField(default=0.25, verbose_name="دمای پاسخ (Temperature)")),
                ("max_tokens", models.PositiveIntegerField(default=2048, verbose_name="حداکثر توکن پاسخ")),
                ("max_history_messages", models.PositiveSmallIntegerField(default=12, verbose_name="حداکثر پیام‌های تاریخچه")),
                ("max_kb_docs", models.PositiveSmallIntegerField(default=4, verbose_name="حداکثر مقالات دانشنامه در هر پاسخ")),
                ("strict_guardrails", models.BooleanField(default=True, verbose_name="گارد امنیتی سخت‌گیرانه (ضدافشا و ضدتزریق)")),
                (
                    "block_external_access",
                    models.BooleanField(
                        default=True,
                        verbose_name="مسدودسازی کامل اتصال به سایت/سرور خارجی (فقط دانشنامه آفلاین)",
                    ),
                ),
                ("custom_system_prompt", models.TextField(blank=True, default="", verbose_name="دستورالعمل تکمیلی پرامپت (اختیاری)")),
                ("extra_forbidden_terms", models.JSONField(blank=True, default=list, verbose_name="عبارات ممنوعه اضافی ضدافشا")),
                (
                    "fallback_error_message",
                    models.TextField(
                        default="پاسخ‌گویی هوشمند در این لحظه موقتاً در دسترس نیست. لطفاً چند ثانیه دیگر دوباره تلاش کنید یا از طریق پیام‌رسان بله (https://ble.ir/asandesk_bot) با پشتیبانی آسان‌دسک در ارتباط باشید.",
                        verbose_name="پیام خطای عمومی به کاربر",
                    ),
                ),
                ("support_link", models.CharField(default="https://ble.ir/asandesk_bot", max_length=300, verbose_name="لینک پشتیبانی انسانی")),
                ("global_daily_budget_toman", models.PositiveIntegerField(default=500000, verbose_name="سقف بودجه روزانه کل سیستم (تومان)")),
                ("global_rate_limit_per_ip_min", models.PositiveIntegerField(default=12, verbose_name="سقف درخواست هر IP در دقیقه")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="آخرین ویرایش")),
            ],
            options={
                "verbose_name": "تنظیمات هوش مصنوعی",
                "verbose_name_plural": "تنظیمات هوش مصنوعی",
            },
        ),
        migrations.CreateModel(
            name="AIKnowledgeArticle",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("slug", models.CharField(max_length=80, unique=True, verbose_name="شناسه یکتا")),
                ("title", models.CharField(max_length=200, verbose_name="عنوان مقاله")),
                (
                    "category",
                    models.CharField(
                        choices=[
                            ("general", "معرفی و کلیات"),
                            ("desktop", "نرم‌افزار دسکتاپ"),
                            ("web", "نسخه وب"),
                            ("website", "وب‌سایت و دانلود"),
                            ("security", "امنیت و دسترسی دائمی"),
                            ("troubleshooting", "عیب‌یابی و خطاها"),
                            ("faq", "سوالات متداول و تعرفه‌ها"),
                        ],
                        default="general",
                        max_length=24,
                        verbose_name="دسته‌بندی",
                    ),
                ),
                ("tags", models.JSONField(blank=True, default=list, verbose_name="برچسب‌ها و کلیدواژه‌ها")),
                ("content", models.TextField(verbose_name="متن مقاله (Markdown)")),
                ("always_include", models.BooleanField(default=False, verbose_name="همیشه در متن زمینه قرار گیرد")),
                ("enabled", models.BooleanField(default=True, verbose_name="فعال")),
                ("sort_order", models.PositiveIntegerField(default=100, verbose_name="ترتیب نمایش")),
                ("is_core", models.BooleanField(default=False, verbose_name="مقاله پایه (غیرقابل حذف)")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="ایجاد")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="به‌روزرسانی")),
            ],
            options={
                "verbose_name": "مقاله دانشنامه",
                "verbose_name_plural": "مقالات دانشنامه",
                "ordering": ["-always_include", "sort_order", "id"],
            },
        ),
        migrations.CreateModel(
            name="AIApiKey",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=120, verbose_name="نام کلید")),
                ("description", models.CharField(blank=True, default="", max_length=300, verbose_name="توضیحات")),
                ("key_prefix", models.CharField(max_length=24, verbose_name="پیشوند کلید")),
                ("key_hash", models.CharField(db_index=True, max_length=64, unique=True, verbose_name="هش SHA-256 کلید")),
                ("signing_secret_enc", models.TextField(blank=True, default="", verbose_name="کلید امضای HMAC (رمزنگاری‌شده)")),
                ("require_hmac", models.BooleanField(default=True, verbose_name="الزام امضای HMAC-SHA256 روی هر درخواست")),
                ("allow_browser_direct", models.BooleanField(default=False, verbose_name="اجازه فراخوانی مستقیم از مرورگر (ناامن - توصیه نمی‌شود)")),
                ("allowed_origins", models.JSONField(blank=True, default=list, verbose_name="دامنه‌های مجاز (Origins)")),
                ("allowed_ips", models.JSONField(blank=True, default=list, verbose_name="آی‌پی‌های مجاز سرور هاست (IP/CIDR)")),
                ("allow_vision", models.BooleanField(default=True, verbose_name="اجازه ارسال تصویر/اسکرین‌شات")),
                ("allow_audio", models.BooleanField(default=False, verbose_name="اجازه ارسال پیام صوتی")),
                ("rate_limit_per_ip_min", models.PositiveIntegerField(default=12, verbose_name="سقف درخواست هر بازدیدکننده در دقیقه")),
                ("daily_request_limit", models.PositiveIntegerField(default=2000, verbose_name="سقف کل درخواست روزانه این کلید")),
                ("daily_budget_toman", models.PositiveIntegerField(default=200000, verbose_name="سقف بودجه روزانه این کلید (تومان)")),
                ("active", models.BooleanField(default=True, verbose_name="فعال")),
                ("total_requests", models.BigIntegerField(default=0, verbose_name="تعداد کل درخواست‌ها")),
                ("total_tokens", models.BigIntegerField(default=0, verbose_name="مجموع توکن مصرفی")),
                ("total_cost_toman", models.BigIntegerField(default=0, verbose_name="مجموع هزینه تخمینی (تومان)")),
                ("last_used_at", models.DateTimeField(blank=True, null=True, verbose_name="آخرین استفاده")),
                ("last_used_ip", models.CharField(blank=True, default="", max_length=64, verbose_name="آخرین IP استفاده‌کننده")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="تاریخ ساخت")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="آخرین تغییر")),
                (
                    "created_by",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="ai_api_keys",
                        to=settings.AUTH_USER_MODEL,
                    ),
                ),
            ],
            options={
                "verbose_name": "کلید API هوش مصنوعی",
                "verbose_name_plural": "کلیدهای API هوش مصنوعی",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="AIChatLog",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("source", models.CharField(db_index=True, default="api", max_length=24, verbose_name="منبع")),
                ("session_id", models.CharField(blank=True, default="", max_length=80, verbose_name="شناسه نشست")),
                ("client_ip_hash", models.CharField(blank=True, default="", max_length=24, verbose_name="هش IP بازدیدکننده")),
                ("origin", models.CharField(blank=True, default="", max_length=200, verbose_name="مبدأ (Origin)")),
                ("user_question", models.TextField(blank=True, default="", verbose_name="پرسش کاربر")),
                ("reply_preview", models.TextField(blank=True, default="", verbose_name="خلاصه پاسخ")),
                ("model_id", models.CharField(blank=True, default="", max_length=120, verbose_name="مدل پاسخ‌گو")),
                ("model_name", models.CharField(blank=True, default="", max_length=120, verbose_name="نام مدل")),
                ("used_fallback", models.BooleanField(default=False, verbose_name="استفاده از مدل پشتیبان")),
                ("attempt_index", models.PositiveSmallIntegerField(default=1, verbose_name="شماره تلاش")),
                ("latency_ms", models.PositiveIntegerField(default=0, verbose_name="زمان پاسخ (میلی‌ثانیه)")),
                ("prompt_tokens", models.PositiveIntegerField(default=0, verbose_name="توکن ورودی")),
                ("completion_tokens", models.PositiveIntegerField(default=0, verbose_name="توکن خروجی")),
                ("total_tokens", models.PositiveIntegerField(default=0, verbose_name="کل توکن")),
                ("cost_toman", models.PositiveIntegerField(default=0, verbose_name="هزینه (تومان)")),
                ("has_image", models.BooleanField(default=False, verbose_name="دارای تصویر")),
                ("has_audio", models.BooleanField(default=False, verbose_name="دارای صوت")),
                ("retrieved_doc_ids", models.JSONField(blank=True, default=list, verbose_name="مقالات بازیابی‌شده")),
                ("security_flags", models.JSONField(blank=True, default=list, verbose_name="پرچم‌های امنیتی")),
                ("leak_blocked", models.BooleanField(default=False, verbose_name="ضدافشا فعال شد")),
                (
                    "status",
                    models.CharField(
                        choices=[
                            ("ok", "موفق"),
                            ("error", "خطا"),
                            ("blocked", "مسدود امنیتی"),
                            ("rate_limited", "محدودیت نرخ"),
                            ("budget_exceeded", "اتمام بودجه"),
                        ],
                        db_index=True,
                        default="ok",
                        max_length=24,
                        verbose_name="وضعیت",
                    ),
                ),
                ("error_code", models.CharField(blank=True, default="", max_length=64, verbose_name="کد خطا")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="زمان")),
                (
                    "api_key",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="logs",
                        to="ai.aiapikey",
                    ),
                ),
            ],
            options={
                "verbose_name": "گزارش گفت‌وگوی هوش مصنوعی",
                "verbose_name_plural": "گزارش‌های گفت‌وگوی هوش مصنوعی",
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["created_at", "status"], name="ai_log_created_status_idx"),
                    models.Index(fields=["api_key", "created_at"], name="ai_log_key_created_idx"),
                ],
            },
        ),
    ]
