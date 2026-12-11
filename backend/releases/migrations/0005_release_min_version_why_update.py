from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("releases", "0004_release_notice_title"),
    ]

    operations = [
        migrations.AddField(
            model_name="release",
            name="min_version",
            field=models.CharField(blank=True, default="", max_length=32, verbose_name="حداقل نسخه مجاز"),
        ),
        migrations.AddField(
            model_name="release",
            name="why_update",
            field=models.TextField(blank=True, default="", verbose_name="دلیل به‌روزرسانی"),
        ),
    ]
