from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Role, User
from clients.models import Account, Client
from releases.models import Release

WIN = "windows / Windows 11 Pro - 22631"
LINUX = "linux / Ubuntu 22.04"


@pytest.fixture(autouse=True)
def isolate(tmp_path, settings):
    settings.RELEASES_ROOT = tmp_path
    settings.MEDIA_ROOT = tmp_path


def panel(role=Role.ADMIN, perms=None):
    user, _ = User.objects.get_or_create(username=f"c-{role}", defaults={"role": role, "perms": perms or {}})
    c = APIClient()
    c.force_authenticate(user)
    return c


def device(rd_id, os, version, first_days_ago=1, seen_days_ago=0, account=None):
    now = timezone.now()
    return Client.objects.create(
        rd_id=rd_id, os=os, version=version, account=account,
        first_seen=now - timedelta(days=first_days_ago), last_seen=now - timedelta(days=seen_days_ago),
    )


@pytest.mark.django_db
def test_charts_count_installs_by_platform_and_version():
    Release.objects.create(version="1.4.9.9", published_on=timezone.localdate(), notes="x", platforms=["Windows"])
    acc = Account.objects.create(email="a@b.c")
    device("1", WIN, "1.4.9.9", account=acc)
    device("2", WIN, "1.4.9.8")
    device("3", WIN, "1.4.9.8", seen_days_ago=45)  # an install that has not been seen for a while
    device("4", LINUX, "1.4.9.9", first_days_ago=60)
    device("5", LINUX, "")

    body = panel().get("/api/clients/charts").json()
    t = body["totals"]
    assert (t["installs"], t["active_30d"], t["new_30d"], t["logged"]) == (5, 4, 4, 1)  # device 4 was installed 60 days ago, so it is not new
    assert body["latest"] == "1.4.9.9"
    # latest = 2 of the 4 active devices; the headline share counts every install (2 of 5)
    assert t["on_latest"] == 2 and t["on_latest_share_active"] == 50.0
    assert t["on_latest_all"] == 2 and t["on_latest_share"] == 40.0

    plats = {p["platform"]: p for p in body["platforms"]}
    assert plats["Windows"]["installs"] == 3 and plats["Windows"]["active_30d"] == 2
    assert plats["Linux"]["installs"] == 2 and plats["Linux"]["new_30d"] == 1
    assert [p["platform"] for p in body["platforms"]] == ["Windows", "Linux"]  # most installs first
    assert plats["Windows"]["share"] == 60.0

    vers = {v["version"]: v for v in body["versions"]}
    assert vers["1.4.9.8"]["installs"] == 2 and vers["1.4.9.8"]["platforms"] == {"Windows": 2} and vers["1.4.9.8"]["old"] is True
    assert vers["1.4.9.9"]["platforms"] == {"Windows": 1, "Linux": 1} and vers["1.4.9.9"]["latest"] is True
    assert vers[""]["installs"] == 1  # a device that has not reported its version
    # the device seen 45 days ago counts as an install but not as active
    assert vers["1.4.9.8"]["active_30d"] == 1 and vers["1.4.9.8"]["platforms_active"] == {"Windows": 1}


@pytest.mark.django_db
def test_daily_series_has_one_entry_per_day_and_a_running_total():
    device("1", WIN, "1", first_days_ago=200)  # installed long before the window
    device("2", WIN, "1", first_days_ago=3)
    device("3", LINUX, "1", first_days_ago=3)
    device("4", WIN, "1", first_days_ago=0)

    daily = panel().get("/api/clients/charts").json()["daily"]
    assert len(daily) == 90 and daily[-1]["date"] == timezone.localdate().isoformat()
    assert daily[0]["total"] == 1  # the old install is counted from the first day
    assert daily[-1]["total"] == 4 and sum(d["new"] for d in daily) == 3
    three_days_ago = next(d for d in daily if d["new"] == 2)
    assert three_days_ago["platforms"] == {"Windows": 1, "Linux": 1}


@pytest.mark.django_db
def test_charts_without_any_client_or_release():
    body = panel().get("/api/clients/charts").json()
    assert body["totals"]["installs"] == 0 and body["totals"]["on_latest_share"] is None
    assert body["platforms"] == [] and body["versions"] == [] and len(body["daily"]) == 90


@pytest.mark.django_db
def test_charts_follow_the_clients_permission():
    assert panel(Role.VIEWER).get("/api/clients/charts").status_code == 200
    assert panel(Role.CUSTOM, {"clients": "none", "server": "edit"}).get("/api/clients/charts").status_code == 403
    assert APIClient().get("/api/clients/charts").status_code == 403


@pytest.mark.django_db
def test_legacy_devices_count_in_the_latest_version_share_and_the_per_platform_totals():
    """دستگاه‌های قدیمی (فقط از hbbs) نصب‌اند و به‌روز نیستند: در مخرج «روی آخرین نسخه» می‌آیند."""
    Release.objects.create(version="1.5.0", published_on=timezone.localdate(), notes="x", platforms=["Windows"])
    device("1", WIN, "1.5.0")
    now = timezone.now()
    for i in range(8):
        Client.objects.create(rd_id=f"61{i:07d}", legacy=True, first_seen=now - timedelta(days=100))
    body = panel().get("/api/clients/charts").json()
    t = body["totals"]
    assert (t["installs"], t["legacy"], t["on_latest_all"], t["active_30d"], t["on_latest"]) == (9, 8, 1, 1, 1)
    assert t["on_latest_share"] == 11.1  # ۱ از ۹ دستگاه
    assert t["on_latest_share_active"] == 100.0  # ۱ از ۱ فعال
    last = body["daily"][-1]
    assert last["platform_totals"]["Windows"] == 1 and last["platform_totals"]["نامشخص"] == 8
    assert last["total"] == 9


@pytest.mark.django_db
def test_version_upgrade_tracking_in_stats_charts_and_list():
    import json
    from django.test import Client as HttpClient
    from clients.models import ClientUpdate

    Release.objects.create(version="1.5.5", published_on=timezone.localdate(), notes="x", platforms=["Windows"])
    http = HttpClient()

    # ۱) نصب جدید روی ۱.۵.۵: آپدیت محسوب نمی‌شود
    http.post("/api/heartbeat", json.dumps({"id": "100000001", "uuid": "u-fresh"}), content_type="application/json")
    http.post("/api/sysinfo", json.dumps({"id": "100000001", "uuid": "u-fresh", "os": WIN, "version": "1.5.5"}), content_type="application/json")
    assert ClientUpdate.objects.count() == 0

    # ۲) نصب قدیمی روی ۱.۵.۰ و سپس آپدیت به ۱.۵.۵: آپدیت ثبت می‌شود
    http.post("/api/heartbeat", json.dumps({"id": "100000002", "uuid": "u-up"}), content_type="application/json")
    http.post("/api/sysinfo", json.dumps({"id": "100000002", "uuid": "u-up", "os": WIN, "version": "1.5.0"}), content_type="application/json")
    assert ClientUpdate.objects.count() == 0
    http.post("/api/sysinfo", json.dumps({"id": "100000002", "uuid": "u-up", "os": WIN, "version": "1.5.5"}), content_type="application/json")
    assert ClientUpdate.objects.count() == 1
    upd = ClientUpdate.objects.get()
    assert (upd.from_version, upd.to_version) == ("1.5.0", "1.5.5")
    # ارسال تکراری همان نسخه آپدیت جدید نمی‌سازد
    http.post("/api/sysinfo", json.dumps({"id": "100000002", "uuid": "u-up", "os": WIN, "version": "1.5.5"}), content_type="application/json")
    assert ClientUpdate.objects.count() == 1

    # ۳) دستگاه legacy که به ۱.۵.۵ آپدیت می‌کند
    Client.objects.create(rd_id="100000003", legacy=True)
    http.post("/api/heartbeat", json.dumps({"id": "100000003", "uuid": "u-leg"}), content_type="application/json")
    http.post("/api/sysinfo", json.dumps({"id": "100000003", "uuid": "u-leg", "os": LINUX, "version": "1.5.5"}), content_type="application/json")
    assert ClientUpdate.objects.filter(client__rd_id="100000003", from_version="legacy", to_version="1.5.5").exists()

    p = panel()
    st = p.get("/api/clients/stats").json()
    assert st["latest_version"] == "1.5.5"
    assert st["on_latest"] == 3
    assert st["updated_to_latest"] == 2
    assert st["updates_7d"] == 2

    ch = p.get("/api/clients/charts").json()
    assert ch["totals"]["updated_to_latest"] == 2
    assert ch["totals"]["updates_30d"] == 2
    assert ch["daily"][-1]["updates"] == 2
    assert ch["daily"][-1]["updates_to_latest"] == 2
    assert ch["daily"][-1]["update_platforms"] == {"Windows": 1, "Linux": 1}

    filtered = p.get("/api/clients?updated=1").json()
    assert {r["id"] for r in filtered["results"]} == {"100000002", "100000003"}

    # ۴) فیلتر بازهٔ تاریخ یکپارچه (میلادی و شمسی)
    today = timezone.localdate()
    f7 = (today - timedelta(days=6)).isoformat()
    t0 = today.isoformat()
    st_r = p.get(f"/api/clients/stats?from={f7}&to={t0}").json()
    assert st_r["range"]["days"] == 7 and st_r["fresh_on_latest"] == 1 and st_r["updated_to_latest"] == 2
    ch_r = p.get(f"/api/clients/charts?from={f7}&to={t0}").json()
    assert len(ch_r["daily"]) == 7 and ch_r["range"]["days"] == 7


