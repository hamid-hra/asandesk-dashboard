"""Signature of update.json (so a hacked CDN account cannot feed the apps a fake notice or download link).

The app reads https://update.asandesk.ir/update.json and, when it has a signing key built in, also
update.json.sig: a detached Ed25519 signature over the exact bytes of update.json. Without a valid
signature the app ignores the file. The private key is created here on first use and never leaves the
secrets volume; the public key is shown in the panel and goes into the app (src/asandesk.rs, UPDATE_SIGNING_KEYS).
"""

import base64
import os
from pathlib import Path

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from django.conf import settings


def key_path() -> Path:
    return Path(settings.SECRETS_DIR) / "update_signing_key"


def _decode_private_key(raw_b64: str) -> Ed25519PrivateKey:
    """Decode a base64 Ed25519 private key (32-byte raw seed or 64-byte PyNaCl seed+pubkey)."""
    raw = base64.b64decode(raw_b64.strip(), validate=True)
    if len(raw) == 32:
        return Ed25519PrivateKey.from_private_bytes(raw)
    if len(raw) == 64:
        key = Ed25519PrivateKey.from_private_bytes(raw[:32])
        derived_pub = key.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        if derived_pub != raw[32:]:
            raise ValueError("64-byte Ed25519 key public half does not match seed")
        return key
    raise ValueError(f"Expected 32 or 64 raw key bytes, got {len(raw)}")


def _configured_env_key() -> str:
    return (getattr(settings, "UPDATE_SIGNING_PRIVATE_KEY", "") or "").strip()


def _load() -> Ed25519PrivateKey:
    env_key = _configured_env_key()
    if env_key:
        return _decode_private_key(env_key)

    path = key_path()
    try:
        return _decode_private_key(path.read_text())
    except (OSError, ValueError):
        pass
    key = Ed25519PrivateKey.generate()
    seed = key.private_bytes(
        serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption()
    )
    path.parent.mkdir(parents=True, exist_ok=True)
    # owner-only from the first byte
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write(base64.b64encode(seed).decode() + "\n")
    return key


def public_key_b64() -> str:
    raw = _load().public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
    return base64.b64encode(raw).decode()


def signing_status() -> dict:
    """Public signing status + 32-byte raw Ed25519 public key in standard base64 (never exposes private key)."""
    source = "env" if _configured_env_key() else "file"
    try:
        pub = public_key_b64()
        return {"configured": True, "source": source, "public_key": pub}
    except (OSError, ValueError):
        return {"configured": False, "source": source, "public_key": ""}


def seed_b64() -> str:
    """The private seed, for the owner's offline backup (management command only)."""
    return base64.b64encode(
        _load().private_bytes(serialization.Encoding.Raw, serialization.PrivateFormat.Raw, serialization.NoEncryption())
    ).decode()


def sign_b64(data: bytes) -> str:
    return base64.b64encode(_load().sign(data)).decode()
