from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("webusers", "0004_trial_session_and_delete_cooldown"),
    ]

    operations = [
        migrations.AlterField(
            model_name="webotp",
            name="purpose",
            field=models.CharField(
                choices=[
                    ("register", "ثبت‌نام"),
                    ("login", "ورود"),
                    ("reset", "بازیابی رمز"),
                    ("verify", "احراز هویت"),
                    ("delete", "حذف حساب"),
                ],
                db_index=True,
                max_length=16,
            ),
        ),
    ]
