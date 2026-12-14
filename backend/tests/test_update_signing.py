"""update.json is signed with a key that stays on the server."""

import base64
import hashlib
import json

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from django.utils import timezone
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from rest_framework.test import APIClient

from accounts.models import Role, User
from releases import signing
from releases.models import Platform, Release, ReleaseAsset
from releases.services import render_update_manifest_bytes, update_manifest


@pytest.fixture(autouse=True)
def isolate(tmp_path, settings):
    settings.RELEASES_ROOT = tmp_path
    settings.MEDIA_ROOT = tmp_path
    settings.SECRETS_DIR = tmp_path / "secrets"


def panel(role=Role.ADMIN):
    user, _ = User.objects.get_or_create(username=f"p-{role}", defaults={"role": role})
    c = APIClient()
    c.force_authenticate(user)
    return c


@pytest.fixture
def release(db):
    return Release.objects.create(version="1.5.0", published_on=timezone.localdate(), notes="x", platforms=["Windows"])


@pytest.mark.django_db
def test_signature_matches_the_exact_bytes_of_update_json(release):
    c = panel()
    body = c.get("/api/releases/1.5.0/update.json").content
    sig = base64.b64decode(c.get("/api/releases/1.5.0/update.json.sig").content.strip(), validate=True)
    key = Ed25519PublicKey.from_public_bytes(base64.b64decode(c.get("/api/releases/update-key").json()["public_key"]))
    key.verify(sig, body)  # raises when wrong
    assert json.loads(body)["version"] == "1.5.0"
    with pytest.raises(InvalidSignature):
        key.verify(sig, body.replace(b"1.5.0", b"9.9.9"))  # a changed file does not verify


@pytest.mark.django_db
def test_the_key_is_created_once_kept_private_and_reused(release, settings):
    first = signing.public_key_b64()
    assert signing.public_key_b64() == first
    path = signing.key_path()
    assert path.exists() and len(base64.b64decode(path.read_text().strip())) == 32
    # the private seed is not exposed through the API
    c = panel()
    seed = path.read_text().strip()
    for url in ("/api/releases/update-key", "/api/releases/1.5.0/update.json.sig", "/api/releases/1.5.0/update.json"):
        assert seed not in c.get(url).content.decode()


@pytest.mark.django_db
def test_anonymous_cannot_read_the_signature(release):
    assert APIClient().get("/api/releases/1.5.0/update.json.sig").status_code == 403


@pytest.mark.django_db
def test_sha256_and_size_field_validation_and_normalization(release):
    c = panel()
    win_hex_upper = "A" * 64
    lin_hex_mixed = "0123456789abcdef" * 2 + "0123456789ABCDEF" * 2

    # Valid uppercase/mixed hex normalized to lowercase + positive BigInt sizes
    res = c.patch(
        "/api/releases/1.5.0",
        {
            "sha256_windows": f"  {win_hex_upper}  ",
            "sha256_linux": lin_hex_mixed,
            "size_windows": 26500000,
            "size_linux": 5_000_000_000,
        },
        format="json",
    )
    assert res.status_code == 200, res.content
    body = res.json()
    assert body["sha256_windows"] == "a" * 64
    assert body["sha256_linux"] == lin_hex_mixed.lower()
    assert body["size_windows"] == 26500000
    assert body["size_linux"] == 5_000_000_000

    # Invalid sha256 values rejected
    for bad_hex in ("abc", "a" * 63, "a" * 65, "g" * 64, "a" * 32 + " " + "a" * 31):
        r = c.patch("/api/releases/1.5.0", {"sha256_windows": bad_hex}, format="json")
        assert r.status_code == 400 and "sha256_windows" in r.json()

    # Non-positive sizes rejected
    for bad_size in (0, -1, -999999):
        r = c.patch("/api/releases/1.5.0", {"size_windows": bad_size}, format="json")
        assert r.status_code == 400 and "size_windows" in r.json()

    # Blank / null clears fields and omits sha256 & size from update.json
    r = c.patch(
        "/api/releases/1.5.0",
        {"sha256_windows": "", "sha256_linux": "", "size_windows": None, "size_linux": None},
        format="json",
    )
    assert r.status_code == 200
    manifest = json.loads(c.get("/api/releases/1.5.0/update.json").content)
    assert "sha256" not in manifest
    assert "size" not in manifest


@pytest.mark.django_db
def test_update_json_backward_compatible_with_1_5_0_and_includes_sha256_size(release):
    c = panel()
    win_url = "https://update.asandesk.ir/releases/1.5.0/AsanDesk-1.5.0-x86_64-install.exe"
    lin_url = "https://update.asandesk.ir/releases/1.5.0/asandesk-1.5.0.deb"
    asset_win_hash = hashlib.sha256(b"win-bin").hexdigest()
    asset_lin_hash = hashlib.sha256(b"lin-bin").hexdigest()

    ReleaseAsset.objects.create(
        release=release,
        platform=Platform.WINDOWS,
        file=SimpleUploadedFile("AsanDesk-1.5.0-x86_64-install.exe", b"win-bin"),
        size=7,
        sha256=asset_win_hash,
        source_url=win_url,
    )
    ReleaseAsset.objects.create(
        release=release,
        platform=Platform.LINUX,
        file=SimpleUploadedFile("asandesk-1.5.0.deb", b"lin-bin"),
        size=7,
        sha256=asset_lin_hash,
        source_url=lin_url,
    )

    # Asset fallback populates sha256 and size while preserving legacy URL strings
    manifest = json.loads(c.get("/api/releases/1.5.0/update.json").content)
    assert manifest["download_url"] == win_url
    assert manifest["downloads"] == {"windows": win_url, "linux": lin_url}
    assert manifest["sha256"] == {"windows": asset_win_hash, "linux": asset_lin_hash}
    assert manifest["size"] == {"windows": 7, "linux": 7}

    # Explicit Release fields override asset values
    override_win_hash = "b" * 64
    c.patch(
        "/api/releases/1.5.0",
        {"sha256_windows": override_win_hash, "size_windows": 26500000, "min_version": "1.5.0", "why_update": "امنیت بیشتر"},
        format="json",
    )
    raw_bytes = c.get("/api/releases/1.5.0/update.json").content
    manifest2 = json.loads(raw_bytes)
    assert manifest2["download_url"] == win_url
    assert manifest2["downloads"] == {"windows": win_url, "linux": lin_url}
    assert manifest2["sha256"] == {"windows": override_win_hash, "linux": asset_lin_hash}
    assert manifest2["size"] == {"windows": 26500000, "linux": 7}
    assert manifest2["min_version"] == "1.5.0"
    assert manifest2["why_update"] == "امنیت بیشتر"

    # Canonical helper matches endpoint bytes identically
    release.refresh_from_db()
    assert render_update_manifest_bytes(update_manifest(release)) == raw_bytes


@pytest.mark.django_db
def test_env_private_key_32_and_64_bytes_and_never_exposed(release, settings):
    c = panel()
    seed = bytes(range(1, 33))
    priv = Ed25519PrivateKey.from_private_bytes(seed)
    pub = priv.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    expected_pub_b64 = base64.b64encode(pub).decode()

    # 32-byte raw seed via UPDATE_SIGNING_PRIVATE_KEY
    seed_b64 = base64.b64encode(seed).decode()
    settings.UPDATE_SIGNING_PRIVATE_KEY = seed_b64
    key_info = c.get("/api/releases/update-key").json()
    assert key_info == {"configured": True, "source": "env", "public_key": expected_pub_b64}

    body = c.get("/api/releases/1.5.0/update.json").content
    sig_b64 = c.get("/api/releases/1.5.0/update.json.sig").content.decode().strip()
    Ed25519PublicKey.from_public_bytes(pub).verify(base64.b64decode(sig_b64, validate=True), body)
    assert seed_b64 not in c.get("/api/releases/update-key").content.decode()

    # 64-byte PyNaCl secret key (seed || pub) produces identical pubkey and signature
    nacl_b64 = base64.b64encode(seed + pub).decode()
    settings.UPDATE_SIGNING_PRIVATE_KEY = nacl_b64
    assert c.get("/api/releases/update-key").json()["public_key"] == expected_pub_b64
    assert c.get("/api/releases/1.5.0/update.json.sig").content.decode().strip() == sig_b64

    # Invalid env key reports configured=False and 503 on .sig without leaking the key
    settings.UPDATE_SIGNING_PRIVATE_KEY = "not-valid-base64!!!"
    bad_info = c.get("/api/releases/update-key").json()
    assert bad_info == {"configured": False, "source": "env", "public_key": ""}
    assert c.get("/api/releases/1.5.0/update.json.sig").status_code == 503


@pytest.mark.django_db
def test_warnings_when_force_update_or_min_version_lacks_sha256_or_signing_key(release, settings):
    c = panel()
    r = c.patch("/api/releases/1.5.0", {"mandatory": True}, format="json")
    assert r.status_code == 200
    warnings = r.json()["update_warnings"]
    assert any("SHA-256" in w for w in warnings)

    # Misconfigured signing key adds Ed25519 warning
    settings.UPDATE_SIGNING_PRIVATE_KEY = "invalid-key"
    r2 = c.get("/api/releases/1.5.0")
    warnings2 = r2.json()["update_warnings"]
    assert any("Ed25519" in w for w in warnings2)


@pytest.mark.django_db
def test_deterministic_cross_verify_fixture(release, settings):
    """Verify deterministic Ed25519 signing over exact UTF-8 update.json bytes."""
    seed = bytes(range(1, 33))
    settings.UPDATE_SIGNING_PRIVATE_KEY = base64.b64encode(seed).decode()
    c = panel()
    c.patch(
        "/api/releases/1.5.0",
        {
            "build": 1550,
            "min_version": "1.5.0",
            "mandatory": True,
            "why_update": "رفع مشکلات امنیتی",
            "sha256_windows": "1" * 64,
            "sha256_linux": "2" * 64,
            "size_windows": 26500000,
            "size_linux": 22100000,
        },
        format="json",
    )
    pub_b64 = c.get("/api/releases/update-key").json()["public_key"]
    manifest_bytes = c.get("/api/releases/1.5.0/update.json").content
    sig_b64 = c.get("/api/releases/1.5.0/update.json.sig").content.decode().strip()

    pub_raw = base64.b64decode(pub_b64, validate=True)
    sig_raw = base64.b64decode(sig_b64, validate=True)
    assert len(pub_raw) == 32
    assert len(sig_raw) == 64
    Ed25519PublicKey.from_public_bytes(pub_raw).verify(sig_raw, manifest_bytes)
