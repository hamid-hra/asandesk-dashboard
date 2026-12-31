import django.core.validators
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("releases", "0006_release_sha256_size"),
    ]

    operations = [
        migrations.AddField(
            model_name="release",
            name="sha256_windows_msi",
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
                verbose_name="SHA-256 ویندوز (MSI)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="sha256_linux_appimage",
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
                verbose_name="SHA-256 لینوکس (AppImage)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="sha256_android",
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
                verbose_name="SHA-256 اندروید (APK)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="size_windows_msi",
            field=models.PositiveBigIntegerField(
                blank=True,
                null=True,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="حجم فایل ویندوز MSI (بایت)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="size_linux_appimage",
            field=models.PositiveBigIntegerField(
                blank=True,
                null=True,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="حجم فایل لینوکس AppImage (بایت)",
            ),
        ),
        migrations.AddField(
            model_name="release",
            name="size_android",
            field=models.PositiveBigIntegerField(
                blank=True,
                null=True,
                validators=[django.core.validators.MinValueValidator(1)],
                verbose_name="حجم فایل اندروید APK (بایت)",
            ),
        ),
        migrations.AlterField(
            model_name="releaseasset",
            name="platform",
            field=models.CharField(
                choices=[
                    ("Windows", "Windows (.exe)"),
                    ("WindowsMSI", "Windows (.msi)"),
                    ("Linux", "Linux (.deb)"),
                    ("LinuxAppImage", "Linux (AppImage)"),
                    ("macOS", "macOS"),
                    ("Android", "Android (.apk)"),
                ],
                max_length=24,
            ),
        ),
    ]
