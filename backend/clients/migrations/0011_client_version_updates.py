import django.db.models.deletion
import django.utils.timezone
from django.db import migrations, models


def backfill_initial_version(apps, schema_editor):
    Client = apps.get_model("clients", "Client")
    # کلاینت‌های فعلی که نسخه دارند: نسخهٔ فعلی‌شان را به‌عنوان نسخهٔ اولیه ثبت می‌کنیم
    # تا فقط به‌روزرسانی‌های بعدی به‌عنوان آپدیت ثبت شوند
    Client.objects.exclude(version="").filter(initial_version="").update(initial_version=models.F("version"))


class Migration(migrations.Migration):

    dependencies = [
        ("clients", "0010_connsession_open_idx"),
    ]

    operations = [
        migrations.AddField(
            model_name="client",
            name="initial_version",
            field=models.CharField(blank=True, editable=False, max_length=32, verbose_name="نسخهٔ اولیه"),
        ),
        migrations.AddField(
            model_name="client",
            name="version_updated_at",
            field=models.DateTimeField(blank=True, db_index=True, null=True, verbose_name="زمان آخرین به‌روزرسانی"),
        ),
        migrations.CreateModel(
            name="ClientUpdate",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("from_version", models.CharField(blank=True, max_length=32, verbose_name="از نسخه")),
                ("to_version", models.CharField(db_index=True, max_length=32, verbose_name="به نسخه")),
                ("updated_at", models.DateTimeField(db_index=True, default=django.utils.timezone.now, verbose_name="زمان به‌روزرسانی")),
                ("client", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="version_updates", to="clients.client")),
            ],
            options={
                "verbose_name": "به‌روزرسانی کلاینت",
                "verbose_name_plural": "به‌روزرسانی‌های کلاینت",
                "ordering": ["-updated_at"],
                "indexes": [models.Index(fields=["to_version", "updated_at"], name="clientupd_ver_at_idx")],
            },
        ),
        migrations.RunPython(backfill_initial_version, migrations.RunPython.noop),
    ]
