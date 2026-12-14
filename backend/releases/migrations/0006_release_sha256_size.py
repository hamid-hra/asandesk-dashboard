import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("releases", "0005_release_min_version_why_update"),
    ]

    operations = [
        migrations.AddField(
            model_name="release",
            name="sha256_windows",
            field=models.CharField(
                blank=True,
                default="",
                max_length=64,
                validators=[
                    django.core.validators.RegexValidator(
                        message="SHA-256 باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) باشد.",
                        regex="^[0-9a-fA-F]{64}$",
                    )
                ],
                verbose_name="SHA-256 ویندوز",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="sha256_linux",
            field=models.CharField(
                blank=True,
                default="",
                max_length=64,
                validators=[
                    django.core.validators.RegexValidator(
                        message="SHA-256 باید دقیقاً ۶۴ کاراکتر هگزادسیمال (0-9 و a-f) باشد.",
                        regex="^[0-9a-fA-F]{64}$",
                    )
                ],
                verbose_name="SHA-256 لینوکس",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="size_windows",
            field=models.PositiveBigIntegerField(
                blank=True,
                null=True,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="حجم فایل ویندوز (بایت)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="size_linux",
            field=models.PositiveBigIntegerField(
                blank=True,
                null=True,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="حجم فایل لینوکس (بایت)",
            ),
        ),
    ]
