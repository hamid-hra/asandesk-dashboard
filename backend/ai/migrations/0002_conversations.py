import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("ai", "0001_initial"),
    ]

    operations = [
        migrations.CreateModel(
            name="AIConversation",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("phone", models.CharField(db_index=True, max_length=24, unique=True, verbose_name="شماره موبایل")),
                ("visitor_name", models.CharField(max_length=120, verbose_name="نام کاربر")),
                ("session_token", models.CharField(db_index=True, max_length=64, unique=True, verbose_name="توکن همگام‌سازی نشست")),
                (
                    "status",
                    models.CharField(
                        choices=[("open", "جدید / باز"), ("closed", "بررسی‌شده")],
                        db_index=True,
                        default="open",
                        max_length=16,
                        verbose_name="وضعیت",
                    ),
                ),
                ("last_page", models.CharField(blank=True, default="", max_length=200, verbose_name="آخرین صفحه")),
                ("last_origin", models.CharField(blank=True, default="", max_length=200, verbose_name="دامنه")),
                ("last_message_preview", models.CharField(blank=True, default="", max_length=240, verbose_name="آخرین پیام")),
                ("message_count", models.PositiveIntegerField(default=0, verbose_name="تعداد پیام‌ها")),
                ("total_cost_toman", models.BigIntegerField(default=0, verbose_name="هزینه کل (تومان)")),
                ("has_security_flag", models.BooleanField(default=False, verbose_name="هشدار امنیتی داشته")),
                ("admin_note", models.TextField(blank=True, default="", verbose_name="یادداشت داخلی پشتیبانی")),
                ("last_message_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="آخرین پیام در")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="شروع گفت‌وگو")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="به‌روزرسانی")),
                (
                    "api_key",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="conversations",
                        to="ai.aiapikey",
                    ),
                ),
            ],
            options={
                "verbose_name": "گفت‌وگوی چت سایت",
                "verbose_name_plural": "گفت‌وگوهای چت سایت",
                "ordering": ["-last_message_at"],
                "indexes": [
                    models.Index(fields=["status", "last_message_at"], name="ai_conv_status_last_idx"),
                ],
            },
        ),
        migrations.CreateModel(
            name="AIConversationMessage",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "role",
                    models.CharField(
                        choices=[("user", "کاربر"), ("assistant", "هوش مصنوعی"), ("staff", "پشتیبان")],
                        db_index=True,
                        max_length=16,
                        verbose_name="فرستنده",
                    ),
                ),
                ("text", models.TextField(verbose_name="متن پیام")),
                ("model_name", models.CharField(blank=True, default="", max_length=120, verbose_name="مدل پاسخ‌گو")),
                ("cost_toman", models.PositiveIntegerField(default=0, verbose_name="هزینه (تومان)")),
                ("latency_ms", models.PositiveIntegerField(default=0, verbose_name="زمان پاسخ (ms)")),
                ("security_flags", models.JSONField(blank=True, default=list, verbose_name="پرچم‌های امنیتی")),
                ("leak_blocked", models.BooleanField(default=False, verbose_name="ضدافشا فعال شد")),
                ("staff_name", models.CharField(blank=True, default="", max_length=120, verbose_name="نام پشتیبان")),
                ("page", models.CharField(blank=True, default="", max_length=200, verbose_name="صفحه")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="زمان ارسال")),
                (
                    "conversation",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="messages",
                        to="ai.aiconversation",
                    ),
                ),
            ],
            options={
                "verbose_name": "پیام چت سایت",
                "verbose_name_plural": "پیام‌های چت سایت",
                "ordering": ["created_at", "id"],
                "indexes": [
                    models.Index(fields=["conversation", "created_at"], name="ai_cmsg_conv_created_idx"),
                ],
            },
        ),
    ]
