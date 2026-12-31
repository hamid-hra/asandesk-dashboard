"""رمزنگاری امن کلیدهای سرویس‌دهنده و تولید/تأیید کلیدهای API اختصاصی آسان‌دسک.

- کلید سرویس‌دهنده (Paasta / OpenAI-compatible) و Signing Secret با Fernet (AES-128-CBC + HMAC-SHA256)
  در دیتابیس رمزنگاری می‌شوند و هرگز به صورت متن ساده به مرورگر برگردانده نمی‌شوند.
- کلید API کلاینت (adk_live_...) هرگز در دیتابیس ذخیره نمی‌شود؛ فقط هش SHA-256 آن ذخیره می‌گردد
  و متن اصلی فقط یک‌بار هنگام ساخت یا چرخش نمایش داده می‌شود.
"""

import base64
import hashlib
import hmac
import secrets

from cryptography.fernet import Fernet, InvalidToken
from django.conf import settings

KEY_PREFIX = "adk_live_"
SECRET_PREFIX = "adk_sec_"


def _fernet() -> Fernet:
    raw = f"asandesk-ai-fernet-v1:{settings.SECRET_KEY}".encode("utf-8")
    digest = hashlib.sha256(raw).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plaintext: str) -> str:
    val = (plaintext or "").strip()
    if not val:
        return ""
    return _fernet().encrypt(val.encode("utf-8")).decode("ascii")


def decrypt_secret(ciphertext: str) -> str:
    val = (ciphertext or "").strip()
    if not val:
        return ""
    try:
        return _fernet().decrypt(val.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError, TypeError):
        return ""


def mask_secret(plaintext: str) -> str:
    val = (plaintext or "").strip()
    if not val:
        return ""
    if len(val) <= 10:
        return val[:2] + "•••" + val[-2:]
    return f"{val[:8]}••••••{val[-4:]}"


def hash_api_key(raw_key: str) -> str:
    return hashlib.sha256((raw_key or "").strip().encode("utf-8")).hexdigest()


def generate_api_key() -> tuple[str, str, str]:
    """(plaintext_key, key_prefix, key_hash)"""
    token = secrets.token_urlsafe(32)
    full = f"{KEY_PREFIX}{token}"
    prefix = full[:16]
    return full, prefix, hash_api_key(full)


def generate_signing_secret() -> str:
    return f"{SECRET_PREFIX}{secrets.token_urlsafe(32)}"


def compute_hmac_signature(signing_secret: str, timestamp: str, raw_body: bytes) -> str:
    msg = timestamp.encode("utf-8") + b"." + raw_body
    return hmac.new(signing_secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


def verify_hmac_signature(signing_secret: str, timestamp: str, raw_body: bytes, provided_sig: str) -> bool:
    if not signing_secret or not timestamp or not provided_sig:
        return False
    expected = compute_hmac_signature(signing_secret, timestamp, raw_body)
    return hmac.compare_digest(expected, provided_sig.strip().lower())
