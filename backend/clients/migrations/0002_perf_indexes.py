import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("clients", "0001_initial"),
    ]

    operations = [
        migrations.AlterField(
            model_name="client",
            name="first_seen",
            field=models.DateTimeField(
                db_index=True, default=django.utils.timezone.now, verbose_name="اولین تماس"
            ),
        ),
        migrations.AlterField(
            model_name="client",
            name="last_seen",
            field=models.DateTimeField(
                blank=True, db_index=True, null=True, verbose_name="آخرین تماس"
            ),
        ),
        migrations.AddIndex(
            model_name="connsession",
            index=models.Index(
                condition=models.Q(("ended_at__isnull", True)),
                fields=["client", "started_at"],
                name="connsession_open_client_idx",
            ),
        ),
    ]
