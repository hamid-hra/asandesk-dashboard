from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("clients", "0009_connfailure"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="connsession",
            index=models.Index(
                condition=models.Q(("ended_at__isnull", True)),
                fields=["client", "started_at"],
                name="connsession_open_client_idx",
            ),
        ),
    ]
