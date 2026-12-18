import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("webusers", "0003_bale_verification_and_otp"),
    ]

    operations = [
        migrations.AddField(
            model_name="webuser",
            name="trial_used_seconds",
            field=models.PositiveIntegerField(default=0, verbose_name="مصرف اتصال بدون احراز هویت (ثانیه)"),
        ),
        migrations.AddField(
            model_name="webconnection",
            name="last_ping_at",
            field=models.DateTimeField(blank=True, null=True),
        ),
        migrations.CreateModel(
            name="DeletedWebIdentity",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("phone", models.CharField(blank=True, db_index=True, max_length=16, verbose_name="موبایل")),
                ("email", models.CharField(blank=True, db_index=True, max_length=254, verbose_name="ایمیل")),
                ("deleted_at", models.DateTimeField(default=django.utils.timezone.now, verbose_name="زمان حذف")),
                ("blocked_until", models.DateTimeField(db_index=True, verbose_name="ممنوعیت تا")),
            ],
            options={
                "verbose_name": "شناسهٔ حذف‌شدهٔ وب",
                "verbose_name_plural": "شناسه‌های حذف‌شدهٔ وب",
                "ordering": ["-deleted_at"],
            },
        ),
    ]
