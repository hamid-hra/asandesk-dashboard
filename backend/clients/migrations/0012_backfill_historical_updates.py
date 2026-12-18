from datetime import datetime, time

from django.db import migrations
from django.utils import timezone


def backfill_historical_updates(apps, schema_editor):
    """دستگاه‌هایی که تاریخ اولین تماس آن‌ها (first_seen) پیش از تاریخ انتشار نسخهٔ فعلی‌شان است
    قطعاً از نسخهٔ قبلی به‌روزرسانی شده‌اند (نه نصب تازه). این مایگریشن آپدیت‌های پیش از 1.18.0 را ثبت می‌کند.
    """
    Client = apps.get_model("clients", "Client")
    ClientUpdate = apps.get_model("clients", "ClientUpdate")
    Release = apps.get_model("releases", "Release")

    releases = {r.version: r.published_on for r in Release.objects.filter(channel="stable")}
    if not releases:
        return

    now = timezone.now()
    existing_pairs = set(ClientUpdate.objects.values_list("client_id", "to_version"))
    to_create = []
    to_update_clients = []

    for ver, pub_date in releases.items():
        if not pub_date:
            continue
        pub_start = timezone.make_aware(datetime.combine(pub_date, time.min))
        qs = Client.objects.filter(version=ver, first_seen__lt=pub_start).only("pk", "sysinfo_at", "last_seen", "version_updated_at")
        for c in qs.iterator(chunk_size=1000):
            if (c.pk, ver) in existing_pairs:
                continue
            at = c.sysinfo_at or c.last_seen or now
            to_create.append(ClientUpdate(client_id=c.pk, from_version="", to_version=ver, updated_at=at))
            if not c.version_updated_at or at > c.version_updated_at:
                c.version_updated_at = at
                to_update_clients.append(c)

    if to_create:
        ClientUpdate.objects.bulk_create(to_create, batch_size=1000)
    if to_update_clients:
        Client.objects.bulk_update(to_update_clients, ["version_updated_at"], batch_size=1000)


class Migration(migrations.Migration):

    dependencies = [
        ("clients", "0011_client_version_updates"),
        ("releases", "0006_release_sha256_size"),
    ]

    operations = [
        migrations.RunPython(backfill_historical_updates, migrations.RunPython.noop),
    ]
