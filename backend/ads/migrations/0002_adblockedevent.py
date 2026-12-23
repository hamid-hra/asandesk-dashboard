from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("ads", "0001_initial"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="adevent",
            index=models.Index(
                fields=["slot_id", "event_type", "client_hash", "created_at"],
                name="ads_adevent_slot_ev_cli_idx",
            ),
        ),
        migrations.CreateModel(
            name="AdBlockedEvent",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("slot_id", models.CharField(db_index=True, max_length=16, verbose_name="جایگاه")),
                ("event_type", models.CharField(db_index=True, max_length=16, verbose_name="نوع رویداد")),
                ("reason", models.CharField(db_index=True, max_length=32, verbose_name="دلیل مسدودسازی")),
                ("client_hash", models.CharField(blank=True, default="", max_length=64, verbose_name="شناسهٔ کاربر")),
                ("ip_hash", models.CharField(blank=True, db_index=True, default="", max_length=64, verbose_name="هش IP")),
                ("created_at", models.DateTimeField(auto_now_add=True, db_index=True, verbose_name="زمان ثبت")),
            ],
            options={
                "verbose_name": "رویداد مسدودشده تبلیغ",
                "verbose_name_plural": "رویدادهای مسدودشده تبلیغ",
                "ordering": ["-created_at"],
                "indexes": [
                    models.Index(fields=["slot_id", "created_at"], name="ads_adblock_slot_id_c9a1d2_idx"),
                    models.Index(fields=["reason", "created_at"], name="ads_adblock_reason_8e2f41_idx"),
                ],
            },
        ),
    ]
