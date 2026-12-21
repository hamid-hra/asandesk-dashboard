import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    initial = True

    dependencies = []

    operations = [
        migrations.CreateModel(
            name="AdCampaign",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("slot_id", models.CharField(db_index=True, max_length=16, verbose_name="جایگاه")),
                ("title", models.CharField(blank=True, default="", max_length=200, verbose_name="عنوان کمپین")),
                ("subtitle", models.TextField(blank=True, default="", verbose_name="زیرعنوان")),
                ("target_url", models.CharField(blank=True, default="", max_length=500, verbose_name="لینک مقصد")),
                ("tone", models.CharField(default="emerald", max_length=16, verbose_name="تم رنگی")),
                ("status", models.CharField(default="active", max_length=16, verbose_name="وضعیت")),
                ("start_jalali", models.CharField(blank=True, default="", max_length=16, verbose_name="تاریخ شروع")),
                ("end_jalali", models.CharField(blank=True, default="", max_length=16, verbose_name="تاریخ پایان")),
                ("start_date", models.DateField(blank=True, null=True, verbose_name="شروع میلادی")),
                ("end_date", models.DateField(blank=True, null=True, verbose_name="پایان میلادی")),
                ("created_at", models.DateTimeField(auto_now_add=True, verbose_name="ایجاد")),
                ("ended_at", models.DateTimeField(blank=True, null=True, verbose_name="پایان")),
            ],
            options={
                "verbose_name": "کمپین تبلیغاتی",
                "verbose_name_plural": "کمپین‌های تبلیغاتی",
                "ordering": ["-created_at"],
            },
        ),
        migrations.CreateModel(
            name="AdSlot",
            fields=[
                ("slot_id", models.CharField(max_length=16, primary_key=True, serialize=False, verbose_name="شناسهٔ جایگاه")),
                ("enabled", models.BooleanField(default=False, verbose_name="فعال")),
                ("has_banner", models.BooleanField(default=False, verbose_name="دارای بنر")),
                ("title", models.CharField(blank=True, default="", max_length=200, verbose_name="عنوان")),
                ("subtitle", models.TextField(blank=True, default="", verbose_name="زیرعنوان")),
                ("cta_text", models.CharField(blank=True, default="", max_length=80, verbose_name="متن دکمه")),
                ("target_url", models.CharField(blank=True, default="", max_length=500, verbose_name="لینک مقصد")),
                ("open_in_new_tab", models.BooleanField(default=True, verbose_name="باز شدن در تب جدید")),
                ("image_data_url", models.TextField(blank=True, default="", verbose_name="تصویر آپلودشده")),
                ("image_url", models.CharField(blank=True, default="", max_length=500, verbose_name="لینک تصویر")),
                ("tone", models.CharField(default="emerald", max_length=16, verbose_name="تم رنگی")),
                ("dismissible", models.BooleanField(default=True, verbose_name="قابل بستن")),
                ("start_jalali", models.CharField(blank=True, default="", max_length=16, verbose_name="تاریخ شروع (شمسی)")),
                ("end_jalali", models.CharField(blank=True, default="", max_length=16, verbose_name="تاریخ پایان (شمسی)")),
                ("start_date", models.DateField(blank=True, null=True, verbose_name="تاریخ شروع")),
                ("end_date", models.DateField(blank=True, null=True, verbose_name="تاریخ پایان")),
                ("platforms", models.JSONField(blank=True, default=list, verbose_name="پلتفرم‌ها")),
                ("languages", models.JSONField(blank=True, default=list, verbose_name="زبان‌ها")),
                ("updated_at", models.DateTimeField(auto_now=True, verbose_name="به‌روزرسانی")),
            ],
            options={
                "verbose_name": "جایگاه تبلیغ",
                "verbose_name_plural": "جایگاه‌های تبلیغ",
                "ordering": ["slot_id"],
            },
        ),
        migrations.CreateModel(
            name="AdEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("slot_id", models.CharField(db_index=True, max_length=16, verbose_name="جایگاه")),
                ("event_type", models.CharField(db_index=True, max_length=16, verbose_name="نوع رویداد")),
                ("client_hash", models.CharField(db_index=True, max_length=64, verbose_name="شناسهٔ ناشناس کاربر")),
                ("view_seconds", models.FloatField(default=0.0, verbose_name="زمان توجه (ثانیه)")),
                ("platform", models.CharField(default="web", max_length=24, verbose_name="پلتفرم")),
                ("lang", models.CharField(default="fa", max_length=8, verbose_name="زبان")),
                ("theme", models.CharField(default="light", max_length=16, verbose_name="تم")),
                ("client_version", models.CharField(blank=True, default="", max_length=32, verbose_name="نسخهٔ کلاینت")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="زمان ثبت")),
                (
                    "campaign",
                    models.ForeignKey(
                        blank=True,
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        related_name="events",
                        to="ads.adcampaign",
                    ),
                ),
            ],
            options={
                "verbose_name": "رویداد تبلیغ",
                "verbose_name_plural": "رویدادهای تبلیغ",
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["slot_id", "created_at"], name="ads_adevent_slot_id_7d0b9d_idx"),
                    models.Index(fields=["event_type", "created_at"], name="ads_adevent_event_t_5a753e_idx"),
                ],
            },
        ),
    ]
