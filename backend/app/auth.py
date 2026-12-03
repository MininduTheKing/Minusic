"""Lightweight password hashing (PBKDF2) and HMAC-SHA256 session tokens for Minusic."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import time
from typing import Any


def _load_secret_key() -> bytes:
    env_secret = os.getenv("MINUSIC_AUTH_SECRET", "").strip()
    if env_secret:
        return env_secret.encode("utf-8")
    key_file = Path(__file__).resolve().parent.parent / "data" / ".secret_key"
    if key_file.exists():
        return key_file.read_bytes()
    key_file.parent.mkdir(parents=True, exist_ok=True)
    generated = secrets.token_hex(32).encode("utf-8")
    key_file.write_bytes(generated)
    return generated


_SECRET_KEY = _load_secret_key()
_TOKEN_TTL_SECONDS = 30 * 24 * 3600  # 30 days


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        salt, expected_hex = stored.split("$", 1)
    except ValueError:
        return False
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return hmac.compare_digest(dk.hex(), expected_hex)


def create_token(user_id: str, username: str) -> str:
    payload = {
        "uid": user_id,
        "usr": username,
        "exp": int(time.time()) + _TOKEN_TTL_SECONDS,
    }
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_SECRET_KEY, payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def create_admin_token(username: str) -> str:
    payload = {
        "uid": "admin",
        "usr": username,
        "role": "admin",
        "exp": int(time.time()) + 24 * 3600,
    }
    payload_b64 = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    sig = hmac.new(_SECRET_KEY, payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def verify_admin_credentials(username: str, password: str) -> tuple[bool, str]:
    expected_user = os.getenv("MINUSIC_ADMIN_USERNAME", "admin").strip() or "admin"
    expected_pass = os.getenv("MINUSIC_ADMIN_PASSWORD", "")
    if not expected_pass:
        return False, "Admin credentials are not configured (set MINUSIC_ADMIN_PASSWORD)."
    user_ok = hmac.compare_digest(username.strip(), expected_user)
    pass_ok = hmac.compare_digest(password, expected_pass)
    if not (user_ok and pass_ok):
        return False, "Invalid admin username or password."
    return True, ""


def verify_admin_token(token: str) -> dict[str, Any] | None:
    data = verify_token(token)
    if not data or data.get("role") != "admin":
        return None
    return data


def verify_token(token: str) -> dict[str, Any] | None:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(_SECRET_KEY, payload_b64.encode("ascii"), hashlib.sha256).digest()
        expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
        if not hmac.compare_digest(sig_b64, expected_b64):
            return None
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if int(data.get("exp", 0)) < int(time.time()):
            return None
        return data
    except Exception:
        return None
