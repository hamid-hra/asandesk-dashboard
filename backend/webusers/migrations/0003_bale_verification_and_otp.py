import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("webusers", "0002_display_name_login_by_email_or_phone"),
    ]

    operations = [
        migrations.AddField(
            model_name="webuser",
            name="bale_verified",
            field=models.BooleanField(default=False, verbose_name="احراز هویت بله"),
        ),
        migrations.AddField(
            model_name="webuser",
            name="bale_verified_at",
            field=models.DateTimeField(blank=True, null=True, verbose_name="زمان احراز هویت بله"),
        ),
        migrations.AddField(
            model_name="webuser",
            name="trial_started_at",
            field=models.DateTimeField(blank=True, null=True, verbose_name="شروع مهلت بدون احراز هویت"),
        ),
        migrations.CreateModel(
            name="WebOtp",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("purpose", models.CharField(choices=[("register", "ثبت‌نام"), ("login", "ورود"), ("reset", "بازیابی رمز"), ("verify", "احراز هویت")], db_index=True, max_length=16)),
                ("phone", models.CharField(db_index=True, max_length=16)),
                ("code_hash", models.CharField(max_length=64)),
                ("attempts", models.PositiveSmallIntegerField(default=0)),
                ("created_at", models.DateTimeField(db_index=True, default=django.utils.timezone.now)),
                ("expires_at", models.DateTimeField(db_index=True)),
                ("consumed_at", models.DateTimeField(blank=True, null=True)),
                ("user", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.CASCADE, related_name="otps", to="webusers.webuser")),
            ],
            options={
                "ordering": ["-created_at"],
                "indexes": [models.Index(fields=["purpose", "phone", "-created_at"], name="webotp_purpose_phone_idx")],
            },
        ),
    ]
