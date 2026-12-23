"""安全工具：密码哈希（bcrypt）、JWT 签发/校验、key 对称加解密。"""

import datetime

import bcrypt
import jwt
from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC

from .config import get_settings


def _get_fernet(secret: str) -> Fernet:
    """由 secret 派生 Fernet 密钥（32 字节，URL-safe base64）。"""
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=32,
        salt=b"deepseek-chat-key-salt",
        iterations=100_000,
    )
    import base64

    raw = kdf.derive(secret.encode("utf-8"))
    return Fernet(base64.urlsafe_b64encode(raw))


def hash_password(password: str) -> str:
    """返回 bcrypt 哈希（str）。"""
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed: str) -> bool:
    """校验明文密码与存储哈希是否匹配。"""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: int) -> str:
    """签发 JWT（HS256），含 user_id 与过期时间。"""
    settings = get_settings()
    now = datetime.datetime.now(datetime.timezone.utc)
    payload = {
        "sub": str(user_id),
        "exp": now + datetime.timedelta(minutes=settings.jwt_expire_minutes),
        "iat": now,
    }
    return jwt.encode(payload, settings.secret_key, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> int | None:
    """校验 JWT，返回 user_id；无效/过期返回 None。"""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token, settings.secret_key, algorithms=[settings.jwt_algorithm]
        )
        return int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        return None


def encrypt_key(plain: str, secret: str) -> str:
    """用对称加密（Fernet，由 secret 派生密钥）加密 API key。"""
    f = _get_fernet(secret)
    return f.encrypt(plain.encode("utf-8")).decode("utf-8")


def decrypt_key(encrypted: str, secret: str) -> str:
    """解密 API key；失败（密钥不匹配/损坏）抛异常，由调用方处理。"""
    f = _get_fernet(secret)
    try:
        return f.decrypt(encrypted.encode("utf-8")).decode("utf-8")
    except Exception:
        raise ValueError("API key 解密失败")
