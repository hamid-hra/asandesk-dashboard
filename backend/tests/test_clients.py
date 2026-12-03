import json
from datetime import timedelta

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from accounts.models import Role, User
from clients.models import Account, Client, ConnSession, Ticket, TicketStatus


@pytest.fixture(autouse=True)
def isolate(tmp_path, settings):
    settings.RELEASES_ROOT = tmp_path
    settings.MEDIA_ROOT = tmp_path


def panel(role=Role.ADMIN):
    user, _ = User.objects.get_or_create(username=f"p-{role}", defaults={"role": role})
    c = APIClient()
    c.force_authenticate(user)
    return c


def app_post(path, body, token=None, raw=False):
    """مثل کلاینت آسان‌دسک: بدنه JSON، گاهی بدون Content-Type."""
    headers = {"HTTP_AUTHORIZATION": f"Bearer {token}"} if token else {}
    return APIClient().generic("POST", path, json.dumps(body), content_type="text/plain" if raw else "application/json", **headers)


DEV = {"id": "482913557", "uuid": "dXVpZC0x"}


def register(dev=DEV, **sysinfo):
    info = {"hostname": "DESKTOP-7H2KQ", "os": "windows / Windows 11 Pro - 22631", "version": "1.4.9",
            "username": "ali", "cpu": "i7, 8/4 cores", "memory": "16GB", **dev, **sysinfo}
    return app_post("/api/sysinfo", info)


# ---------- API اپلیکیشن ----------

@pytest.mark.django_db
def test_heartbeat_registers_device_and_requests_sysinfo():
    r = app_post("/api/heartbeat", {**DEV, "ver": 1004009, "modified_at": 0})
    assert r.status_code == 200 and r.json()["sysinfo"] is True
    c = Client.objects.get(rd_id=DEV["id"])
    assert c.online and c.uuid_hash

    r = register()
    assert r.status_code == 200 and r.content == b"SYSINFO_UPDATED"
    c.refresh_from_db()
    assert c.platform == "Windows" and c.version == "1.4.9" and c.hostname == "DESKTOP-7H2KQ"
    assert "sysinfo" not in app_post("/api/heartbeat", DEV).json()


@pytest.mark.django_db
def test_frequent_heartbeat_can_leave_presence_and_sessions_untouched(
    settings, monkeypatch, django_assert_num_queries
):
    settings.CLIENT_OFFLINE_AFTER_SECONDS = 60
    now = timezone.now()
    monkeypatch.setattr(timezone, "now", lambda: now)
    app_post("/api/heartbeat", DEV)
    client = Client.objects.get(rd_id=DEV["id"])
    first_seen = client.last_seen

    now += timedelta(seconds=15)
    with django_assert_num_queries(1):
        response = app_post("/api/heartbeat", DEV)
    assert response.status_code == 200
    client.refresh_from_db()
    assert client.last_seen == first_seen
    assert client.online

    now += timedelta(seconds=15)
    assert app_post("/api/heartbeat", DEV).status_code == 200
    client.refresh_from_db()
    assert client.last_seen == now


@pytest.mark.django_db
def test_ip_stored_only_with_location_permission():
    ip = {"HTTP_X_REAL_IP": "5.6.7.8"}

    def post(path, body):
        return APIClient().post(path, body, format="json", **ip)

    # دستگاه تازه: تا sysinfo اجازه ندهد IP ثبت نمی‌شود
    post("/api/heartbeat", DEV)
    c = Client.objects.get(rd_id=DEV["id"])
    assert c.ip == ""
    post("/api/sysinfo", {**DEV, "hostname": "h", "loc": False})
    post("/api/heartbeat", DEV)
    c.refresh_from_db()
    assert c.ip == "" and not c.share_location
    # روشن: ثبت می‌شود
    post("/api/sysinfo", {**DEV, "hostname": "h", "loc": True})
    c.refresh_from_db()
    assert c.ip == "5.6.7.8"
    # دوباره خاموش: پاک می‌شود و heartbeat هم دوباره ثبتش نمی‌کند
    post("/api/sysinfo", {**DEV, "hostname": "h", "loc": False})
    post("/api/heartbeat", DEV)
    c.refresh_from_db()
    assert c.ip == ""


@pytest.mark.django_db
def test_uuid_mismatch_is_rejected_until_reset():
    register()
    assert app_post("/api/heartbeat", {"id": DEV["id"], "uuid": "other"}).status_code == 401
    assert register(dev={"id": DEV["id"], "uuid": "other"}).content == b"ID_NOT_FOUND"
    Client.objects.filter(rd_id=DEV["id"]).update(uuid_hash="")
    assert app_post("/api/heartbeat", {"id": DEV["id"], "uuid": "other"}).status_code == 200


@pytest.mark.django_db
def test_conn_audit_lifecycle_and_heartbeat_close():
    register()
    register(dev={"id": "130557204", "uuid": "b"}, hostname="MAC")
    app_post("/api/audit/conn", {**DEV, "conn_id": 7, "session_id": 99, "ip": "5.1.2.3", "action": "new"})
    app_post("/api/audit/conn", {**DEV, "conn_id": 7, "session_id": 99, "peer": ["130557204", "MAC"], "type": 0})
    s = ConnSession.objects.get()
    assert s.peer_id == "130557204" and s.authorized_at and s.ended_at is None and s.ip == "5.1.2.3"

    # هنوز در conns → باز می‌ماند؛ بعد از حذف از conns بسته می‌شود
    ConnSession.objects.update(started_at=timezone.now() - timedelta(minutes=5),
                               authorized_at=timezone.now() - timedelta(minutes=5))
    app_post("/api/heartbeat", {**DEV, "conns": [7]})
    assert ConnSession.objects.get().ended_at is None
    app_post("/api/heartbeat", DEV)
    assert ConnSession.objects.get().ended_at is not None

    # مدت اتصال برای هر دو طرف شمرده می‌شود
    rows = {r["id"]: r for r in panel().get("/api/clients").json()["results"]}
    assert rows["482913557"]["mins_30d"] == 5 and rows["130557204"]["sessions_30d"] == 1
    d = panel(Role.VIEWER).get("/api/clients/130557204").json()
    assert d["sessions"][0]["outgoing"] is True and d["sessions"][0]["peer"] == "482913557"
    assert round(sum(d["daily"])) == 5


@pytest.mark.django_db
def test_blocked_client_gets_disconnect():
    register()
    Client.objects.update(blocked=True)
    assert app_post("/api/heartbeat", {**DEV, "conns": [3, 4]}).json()["disconnect"] == [3, 4]


@pytest.mark.django_db
def test_heartbeat_always_says_whether_the_device_is_blocked():
    # the app removes the server info only on blocked=true and restores it only on an explicit false
    assert app_post("/api/heartbeat", {**DEV, "modified_at": 0}).json()["blocked"] is False
    Client.objects.update(blocked=True)
    assert app_post("/api/heartbeat", DEV).json()["blocked"] is True
    # a wrong uuid gets no "blocked" field at all, so it can never lift a block on the device
    r = app_post("/api/heartbeat", {**DEV, "uuid": "other"})
    assert r.status_code == 401 and "blocked" not in r.json()


@pytest.mark.django_db
def test_block_wipe_is_confirmed_by_the_device_and_reset_on_unblock():
    register()
    admin = panel()
    assert admin.post(f"/api/clients/{DEV['id']}/block", {"blocked": True}, format="json").json()["blocked"]
    d = admin.get(f"/api/clients/{DEV['id']}").json()
    assert d["blocked"] is True and d["revoked_at"] is None  # waiting for the device

    # an ordinary heartbeat does not confirm anything; the blocked device's check does
    app_post("/api/heartbeat", DEV)
    assert admin.get(f"/api/clients/{DEV['id']}").json()["revoked_at"] is None
    assert app_post("/api/heartbeat", {**DEV, "revoked": True}).json()["blocked"] is True
    first = admin.get(f"/api/clients/{DEV['id']}").json()["revoked_at"]
    assert first
    app_post("/api/heartbeat", {**DEV, "revoked": True})
    assert admin.get(f"/api/clients/{DEV['id']}").json()["revoked_at"] == first

    # unblocking tells the device (blocked=false) and clears the confirmation
    assert admin.post(f"/api/clients/{DEV['id']}/block", {"blocked": False}, format="json").json()["blocked"] is False
    assert app_post("/api/heartbeat", {**DEV, "revoked": True}).json()["blocked"] is False
    d = admin.get(f"/api/clients/{DEV['id']}").json()
    assert d["blocked"] is False and d["revoked_at"] is None


@pytest.mark.django_db
def test_a_device_that_says_revoked_while_not_blocked_is_not_marked():
    register()
    app_post("/api/heartbeat", {**DEV, "revoked": True})
    assert Client.objects.get().revoked_at is None


@pytest.mark.django_db
def test_login_current_user_and_forced_logout():
    acc = Account(email="sara@example.com", name="سارا", plan="pro")
    acc.set_password("pass-12345")
    acc.save()
    register()
    bad = app_post("/api/login", {"username": "sara@example.com", "password": "nope", **DEV}, raw=True)
    assert "error" in bad.json()
    r = app_post("/api/login", {"username": "SARA@example.com", "password": "pass-12345", **DEV, "type": "account"}, raw=True)
    body = r.json()
    assert body["type"] == "access_token" and body["user"]["display_name"] == "سارا"
    token = body["access_token"]
    assert app_post("/api/currentUser", DEV, token=token).status_code == 200
    assert Client.objects.get().account == acc

    row = panel().get("/api/clients?filter=logged").json()["results"]
    assert row[0]["logged"] and row[0]["plan"] == "pro" and row[0]["display"] == "سارا"

    assert panel(Role.VIEWER).post(f"/api/clients/{DEV['id']}/logout").status_code == 403
    assert panel().post(f"/api/clients/{DEV['id']}/logout").status_code == 204
    assert app_post("/api/currentUser", DEV, token=token).status_code == 401
    assert Client.objects.get().account is None


@pytest.mark.django_db
def test_blocked_device_cannot_send_feedback_but_panel_stats_work():
    register()
    admin = panel()
    assert admin.post(f"/api/clients/{DEV['id']}/block", {"blocked": True}, format="json").json()["blocked"]
    assert feedback().status_code == 403
    stats = admin.get("/api/clients/stats").json()
    assert stats["total"] == 1 and stats["online"] == 1 and stats["platforms"][0][0] == "Windows"


@pytest.mark.django_db
def test_no_reply_or_message_channel_to_the_user_exists():
    register()
    assert feedback().status_code == 201
    t = Ticket.objects.get()
    admin = panel()
    # the panel cannot write to the user and the app has no ticket list or reply
    assert admin.post(f"/api/tickets/{t.pk}/reply", {"text": "x"}, format="json").status_code == 404
    assert admin.post(f"/api/clients/{DEV['id']}/message", {"subject": "s", "text": "x"}, format="json").status_code == 404
    for path in ("/api/client/tickets/list", "/api/client/tickets/new", f"/api/client/tickets/{t.pk}/reply"):
        assert app_post(path, {**DEV, "subject": "s", "text": "t"}).status_code == 404
    assert t.messages.count() == 1


@pytest.mark.django_db
def test_feedback_has_two_states_and_contacts_come_first():
    register()
    feedback(contact="")
    feedback(contact="09121234567", message="شماره دارم، لطفاً تماس بگیرید")
    admin = panel()
    rows = admin.get("/api/tickets").json()
    assert [bool(r["contact"]) for r in rows] == [True, False]  # the one with a number is on top
    assert admin.get("/api/tickets?contact=1").json()[0]["contact"] == "09121234567"
    assert len(admin.get("/api/tickets?contact=1").json()) == 1
    assert admin.get("/api/tickets?q=0912").json()[0]["contact"] == "09121234567"

    st = admin.get("/api/tickets/stats").json()
    assert st == {"open": 2, "closed": 0, "open_with_contact": 1, "last_7d": 2}

    t = Ticket.objects.get(contact="09121234567")
    assert admin.patch(f"/api/tickets/{t.pk}", {"status": "closed"}, format="json").json()["status"] == "closed"
    assert admin.patch(f"/api/tickets/{t.pk}", {"status": "pending"}, format="json").status_code == 400
    assert admin.patch(f"/api/tickets/{t.pk}", {"status": "bogus"}, format="json").status_code == 400
    st = admin.get("/api/tickets/stats").json()
    assert st["open"] == 1 and st["closed"] == 1 and st["open_with_contact"] == 0
    assert admin.get("/api/monitoring/status").json()["open_tickets"] == 1


@pytest.mark.django_db
def test_release_stats_use_client_versions():
    from releases.models import Release
    Release.objects.create(version="1.4.9", published_on=timezone.localdate(), notes="x", platforms=["Windows"])
    register()
    register(dev={"id": "2", "uuid": "b"}, version="1.4.8")
    s = panel().get("/api/releases/stats").json()
    assert s["users_on_current"] == 50.0
    assert {d["version"] for d in s["distribution"]} == {"1.4.9", "1.4.8"}
    rows = {r["id"]: r for r in panel().get("/api/clients").json()["results"]}
    assert rows["2"]["version_old"] and not rows[DEV["id"]]["version_old"]


@pytest.mark.django_db
def test_heartbeat_touch_throttled_to_interval(settings):
    settings.CLIENT_TOUCH_INTERVAL_SECONDS = 300
    register()
    c = Client.objects.get(rd_id=DEV["id"])
    old = timezone.now() - timedelta(seconds=120)
    Client.objects.filter(pk=c.pk).update(last_seen=old, ip="1.2.3.4")

    # در بازه زیر ۵ دقیقه و بدون تغییر IP، last_seen نباید دوباره نوشته شود
    r = APIClient().generic(
        "POST", "/api/heartbeat", json.dumps(DEV), content_type="application/json", HTTP_X_REAL_IP="1.2.3.4"
    )
    assert r.status_code == 200
    c.refresh_from_db()
    assert c.last_seen == old

    # پس از گذشت ۵ دقیقه، heartbeat بعدی last_seen را به‌روز می‌کند
    older = timezone.now() - timedelta(seconds=310)
    Client.objects.filter(pk=c.pk).update(last_seen=older)
    r = APIClient().generic(
        "POST", "/api/heartbeat", json.dumps(DEV), content_type="application/json", HTTP_X_REAL_IP="1.2.3.4"
    )
    assert r.status_code == 200
    c.refresh_from_db()
    assert c.last_seen > older


@pytest.mark.django_db
def test_clients_filter_and_sort_paths():
    register()
    register(dev={"id": "222", "uuid": "b"}, hostname="SECOND")
    app_post("/api/client/tickets/new", {**DEV, "subject": "کمک", "text": "متن"})
    admin = panel()
    t_rows = admin.get("/api/clients?filter=tickets&sort=tickets").json()["results"]
    assert [r["id"] for r in t_rows] == [DEV["id"]]
    assert t_rows[0]["tickets_open"] == 1
    assert admin.get("/api/clients?sort=mins").json()["count"] == 2
