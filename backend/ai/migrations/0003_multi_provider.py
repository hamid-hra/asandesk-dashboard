from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("ai", "0002_conversations"),
    ]

    operations = [
        migrations.AddField(
            model_name="aisettings",
            name="active_provider",
            field=models.CharField(default="paasta", max_length=32, verbose_name="سرویس‌دهنده فعال"),
        ),
        migrations.AddField(
            model_name="aisettings",
            name="provider_profiles",
            field=models.JSONField(
                blank=True,
                default=dict,
                verbose_name="پروفایل سرویس‌دهنده‌ها (کلید رمزنگاری‌شده و مدل‌های مجزا)",
            ),
        ),
    ]
