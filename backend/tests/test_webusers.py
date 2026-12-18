import json

import pytest
from django.core.cache import cache
from django.test import Client

from accounts.models import Role, User
from webusers.models import WEB_ID_MAX, WEB_ID_MIN, WebUser

H = {"HTTP_X_ASAN_WEB": "1"}
SIGNUP = {"identifier": "Hamid@Example.com", "password": "sabz-kooh-2026", "display_name": "حمید رضایی"}


@pytest.fixture(autouse=True)
def _fresh_throttle():
    cache.clear()
    yield
    cache.clear()


def post(c, url, body=None, **extra):
    return c.post(url, json.dumps(body or {}), content_type="application/json", **{**H, **extra})


@pytest.fixture
def web(db):
    c = Client()
    assert post(c, "/api/web/auth/register", SIGNUP).status_code == 200
    return c


def test_signup_stores_a_hash_and_gives_a_web_code(web):
    u = WebUser.objects.get()
    assert (u.email, u.phone, u.display_name) == ("hamid@example.com", None, "حمید رضایی")
    assert SIGNUP["password"] not in u.password and u.check_password(SIGNUP["password"])
    assert WEB_ID_MIN <= int(u.web_id) <= WEB_ID_MAX
    me = web.get("/api/web/me").json()["user"]
    assert me["web_id"] == u.web_id and me["name"] == "حمید رضایی"


def test_signup_with_a_phone_and_no_display_name(db):
    c = Client()
    r = post(c, "/api/web/auth/register", {"identifier": "۰۹۱۲ ۱۲۳ ۴۵۶۷", "password": SIGNUP["password"]})
    assert r.status_code == 200
    u = WebUser.objects.get()
    assert (u.email, u.phone, u.display_name) == (None, "09121234567", "")
    assert r.json()["user"]["name"] == "09121234567"
    # نام نمایشی را بعدا خودش می‌گذارد
    me = c.patch("/api/web/me", json.dumps({"display_name": " حمید  "}), content_type="application/json", **H).json()
    assert me["user"]["name"] == "حمید" and WebUser.objects.get().display_name == "حمید"


def test_signup_rejects_duplicates_and_bad_fields(web):
    r = post(Client(), "/api/web/auth/register", {**SIGNUP, "identifier": "HAMID@example.com"})
    assert r.status_code == 400 and set(r.json()["fields"]) == {"identifier"}
    r = post(Client(), "/api/web/auth/register", {"identifier": "hamid_r", "password": "1", "display_name": "<b>"})
    assert r.status_code == 400 and set(r.json()["fields"]) == {"identifier", "password", "display_name"}
    assert WebUser.objects.count() == 1


@pytest.mark.parametrize("ident", ["HAMID@example.com", "hamid@example.com "])
def test_login_with_email(web, ident):
    c = Client()
    assert post(c, "/api/web/auth/login", {"identifier": ident, "password": SIGNUP["password"]}).status_code == 200
    assert c.get("/api/web/me").status_code == 200
    assert post(Client(), "/api/web/auth/login", {"identifier": ident, "password": "wrong"}).status_code == 400


@pytest.mark.parametrize("ident", ["09121234567", "+98 912 123 4567", "۹۱۲۱۲۳۴۵۶۷"])
def test_login_with_phone(db, ident):
    post(Client(), "/api/web/auth/register", {"identifier": "09121234567", "password": SIGNUP["password"]})
    c = Client()
    assert post(c, "/api/web/auth/login", {"identifier": ident, "password": SIGNUP["password"]}).status_code == 200
    assert post(Client(), "/api/web/auth/login", {"identifier": "hamid_r", "password": SIGNUP["password"]}).status_code == 400


def test_writes_need_the_web_header(db):
    r = Client().post("/api/web/auth/register", json.dumps(SIGNUP), content_type="application/json")
    assert r.status_code == 403 and not WebUser.objects.exists()


def test_blocking_ends_sessions_and_login(web, db):
    owner = User.objects.create_user(username="owner", password="x-pass-12345", role=Role.OWNER)
    panel = Client()
    panel.force_login(owner)
    u = WebUser.objects.get()
    rows = panel.get("/api/webusers").json()["rows"]
    assert [r["web_id"] for r in rows] == [u.web_id]
    assert panel.post(f"/api/webusers/{u.pk}/block", {"blocked": True}, content_type="application/json").status_code == 200
    assert web.get("/api/web/me").status_code == 401
    r = post(Client(), "/api/web/auth/login", {"identifier": "hamid@example.com", "password": SIGNUP["password"]})
    assert r.status_code == 403 and r.json()["code"] == "blocked"


def test_web_session_opens_nothing_in_the_panel(web):
    assert web.get("/api/webusers").status_code in (401, 403)
    assert web.get("/api/clients").status_code in (401, 403)


def test_peer_key_and_devices(web):
    key = web.get("/api/web/me/peer-key", **H).json()
    assert len(key["seed"]) == 44 and key["pk"] == WebUser.objects.get().sign_pk
    post(web, "/api/web/devices", {"peer_id": "123 456 789", "name": "office-pc", "platform": "Windows"})
    post(web, "/api/web/devices", {"peer_id": "123456789"})
    devices = web.get("/api/web/devices").json()["devices"]
    assert [(d["peer_id"], d["name"]) for d in devices] == [("123456789", "office-pc")]


def test_web_user_reports_like_a_client_and_shows_as_web(web):
    from clients.models import Client as Device

    key = web.get("/api/web/me/peer-key", **H).json()
    body = {"id": key["web_id"], "uuid": key["uuid"]}
    rsp = Client().post("/api/heartbeat", json.dumps(body), content_type="application/json").json()
    assert rsp["blocked"] is False and rsp.get("sysinfo") is True
    Client().post("/api/sysinfo", json.dumps({**body, "hostname": "حمید رضایی", "username": "hamid_r",
                                               "os": "AsanDesk Web · Chrome 130 · Windows", "version": "1.5.0.0"}),
                  content_type="application/json")
    device = Device.objects.get(rd_id=key["web_id"])
    assert (device.platform, device.version, device.hostname) == ("Web", "1.5.0.0", "حمید رضایی")


@pytest.mark.django_db(transaction=True)
def test_existing_accounts_keep_their_name_and_login():
    from django.db import connection
    from django.db.migrations.executor import MigrationExecutor

    executor = MigrationExecutor(connection)
    executor.migrate([("webusers", "0001_initial")])
    old = executor.loader.project_state([("webusers", "0001_initial")]).apps.get_model("webusers", "WebUser")
    old.objects.create(first_name="حمید", last_name="رضایی", username="hamid_r", email="hamid@example.com",
                       phone="09121234567", password="x", web_id="3000000001", peer_uuid="u", sign_seed="s", sign_pk="p")
    executor = MigrationExecutor(connection)
    executor.migrate(executor.loader.graph.leaf_nodes())
    u = WebUser.objects.get()
    assert (u.display_name, u.email, u.phone, u.web_id) == ("حمید رضایی", "hamid@example.com", "09121234567", "3000000001")


def test_bale_phone_formatting():
    from webusers.bale import bale_phone_number

    assert bale_phone_number("09387776228") == "989387776228"
    assert bale_phone_number("+98 938 777 6228") == "989387776228"
    assert bale_phone_number("۰۹۳۸۷۷۷۶۲۲۸") == "989387776228"
    assert bale_phone_number("invalid") is None


def test_multistep_register_with_bale_otp(db, monkeypatch):
    sent = []
    monkeypatch.setattr("webusers.bale.send_bale_otp", lambda phone, otp: sent.append((phone, otp)))

    c = Client()
    # مرحله ۱: ایمیل یا موبایل
    r1 = post(c, "/api/web/auth/check-identifier", {"identifier": "09387776228"})
    assert r1.status_code == 200 and r1.json()["kind"] == "phone" and r1.json()["value"] == "09387776228"
    # مرحله ۲: رمز عبور
    r2 = post(c, "/api/web/auth/check-password", {"identifier": "09387776228", "password": SIGNUP["password"]})
    assert r2.status_code == 200
    # مرحله ۳: ارسال کد بله و ثبت‌نام تاییدشده
    r_otp = post(c, "/api/web/auth/otp/send", {"purpose": "register", "phone": "09387776228"})
    assert r_otp.status_code == 200 and len(sent) == 1
    code = sent[0][1]
    r_reg = post(c, "/api/web/auth/register", {
        "identifier": "09387776228", "password": SIGNUP["password"], "display_name": "سجاد", "otp_code": code,
    })
    assert r_reg.status_code == 200
    me = r_reg.json()["user"]
    assert me["bale_verified"] is True and me["trial_remaining"] is None and me["trial_expired"] is False


def test_unverified_trial_expires_after_15m_active_session_and_unlocks_on_bale_verify(db, monkeypatch):
    from datetime import timedelta
    from django.utils import timezone
    from webusers.models import WebConnection

    sent = []
    monkeypatch.setattr("webusers.bale.send_bale_otp", lambda phone, otp: sent.append((phone, otp)))

    c = Client()
    r = post(c, "/api/web/auth/register", {"identifier": "user@example.com", "password": SIGNUP["password"], "skip_bale": True})
    assert r.status_code == 200
    me = r.json()["user"]
    # سهمیه ۱۵ دقیقه (۹۰۰ ثانیه) است و در حالت بیکار کم نمی‌شود
    assert me["bale_verified"] is False and me["trial_expired"] is False and me["trial_remaining"] == 900
    assert c.get("/api/web/me/peer-key", **H).status_code == 200

    # شروع و پایان یک اتصال فعال ۱۵ دقیقه‌ای سهمیه را تمام می‌کند
    rc = post(c, "/api/web/connections", {"direction": "out", "peer_id": "123456789"})
    assert rc.status_code == 200
    conn_id = rc.json()["id"]
    WebConnection.objects.filter(pk=conn_id).update(started_at=timezone.now() - timedelta(minutes=16))
    rp = post(c, f"/api/web/connections/{conn_id}/ping")
    assert rp.status_code == 200 and rp.json()["trial_expired"] is True and rp.json()["trial_remaining"] == 0

    me2 = c.get("/api/web/me").json()["user"]
    assert me2["trial_expired"] is True and me2["trial_remaining"] == 0
    assert c.get("/api/web/me/peer").status_code == 403
    assert c.get("/api/web/me/peer-key", **H).status_code == 403
    assert post(c, "/api/web/connections", {"direction": "out", "peer_id": "123456789"}).status_code == 403

    # احراز هویت بله داخل برنامه دسترسی را فورا باز می‌کند
    r_send = post(c, "/api/web/verify/bale/send", {"phone": "09387776228"})
    assert r_send.status_code == 200 and len(sent) == 1
    r_conf = post(c, "/api/web/verify/bale/confirm", {"phone": "09387776228", "code": sent[0][1]})
    assert r_conf.status_code == 200 and r_conf.json()["user"]["bale_verified"] is True
    assert c.get("/api/web/me/peer-key", **H).status_code == 200


def test_phone_cannot_be_changed_for_bale_verify_and_delete_blocks_for_14_days(db, monkeypatch):
    sent = []
    monkeypatch.setattr("webusers.bale.send_bale_otp", lambda phone, otp: sent.append((phone, otp)))

    c = Client()
    assert post(c, "/api/web/auth/register", {"identifier": "09228393096", "password": SIGNUP["password"], "skip_bale": True}).status_code == 200
    # تلاش برای تغییر شماره هنگام احراز هویت باید رد شود
    r_diff = post(c, "/api/web/verify/bale/send", {"phone": "09387776228"})
    assert r_diff.status_code == 400 and len(sent) == 0

    # پاک کردن حساب کاربری با تایید رمز عبور
    assert post(c, "/api/web/me/delete", {"password": "wrong"}).status_code == 400
    r_del = post(c, "/api/web/me/delete", {"password": SIGNUP["password"]})
    assert r_del.status_code == 200 and r_del.json()["cooldown_days"] == 14
    assert not WebUser.objects.exists()

    # تا ۱۴ روز ثبت‌نام مجدد با همان شماره مسدود است
    r_chk = post(Client(), "/api/web/auth/check-identifier", {"identifier": "09228393096"})
    assert r_chk.status_code == 403 and r_chk.json()["code"] == "delete_cooldown"
    r_reg = post(Client(), "/api/web/auth/register", {"identifier": "09228393096", "password": SIGNUP["password"], "skip_bale": True})
    assert r_reg.status_code == 403 and r_reg.json()["code"] == "delete_cooldown"


def test_login_with_bale_otp_and_forgot_password(db, monkeypatch):
    sent = []
    monkeypatch.setattr("webusers.bale.send_bale_otp", lambda phone, otp: sent.append((phone, otp)))

    post(Client(), "/api/web/auth/register", {"identifier": "09387776228", "password": SIGNUP["password"], "skip_bale": True})

    # ورود با کد یک‌بارمصرف بله
    c = Client()
    assert post(c, "/api/web/auth/otp/send", {"purpose": "login", "identifier": "09387776228"}).status_code == 200
    r_login = post(c, "/api/web/auth/login-otp", {"identifier": "09387776228", "code": sent[-1][1]})
    assert r_login.status_code == 200 and r_login.json()["user"]["bale_verified"] is True
    assert c.get("/api/web/me").status_code == 200

    # فراموشی رمز عبور با بله
    assert post(Client(), "/api/web/auth/otp/send", {"purpose": "reset", "identifier": "09387776228"}).status_code == 200
    r_reset = post(Client(), "/api/web/auth/reset-password", {
        "identifier": "09387776228", "code": sent[-1][1], "password": "new-strong-password-2026",
    })
    assert r_reset.status_code == 200
    # نشست قبلی باطل شده و با رمز جدید می‌توان وارد شد
    assert c.get("/api/web/me").status_code == 401
    assert post(Client(), "/api/web/auth/login", {"identifier": "09387776228", "password": "new-strong-password-2026"}).status_code == 200

