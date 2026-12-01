import hashlib
import secrets
import time
from collections import defaultdict, deque
from datetime import timedelta, timezone
from threading import Lock
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import settings
from app.db.session import get_db
from app.models.entities import User, RefreshToken, now

hasher = PasswordHasher()
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))
rate_records: dict[str, deque] = defaultdict(deque)
rate_lock = Lock()


def rate_limit(request: Request):
    key = request.client.host if request.client else "unknown"
    with rate_lock:
        timestamp = time.monotonic()
        # Bound memory as well as request frequency.
        for stale in [k for k, v in rate_records.items() if not v or v[-1] < timestamp - 900]:
            del rate_records[stale]
        record = rate_records[key]
        while record and record[0] < timestamp - 900:
            record.popleft()
        if len(record) >= 30:
            raise HTTPException(429, "Too many authentication attempts; try again in 15 minutes")
        record.append(timestamp)


def aware(value):
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def digest(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def verify_password(value: str, hashed: str) -> bool:
    try:
        return hasher.verify(hashed, value)
    except VerificationError:
        return False


def check_origin(request: Request):
    if request.method in ("GET", "HEAD", "OPTIONS"):
        return
    origin = request.headers.get("origin")
    if origin and origin != settings().frontend_url:
        raise HTTPException(403, "Untrusted request origin")
    if request.cookies.get("access") or request.cookies.get("refresh"):
        cookie = request.cookies.get("csrf", "")
        header = request.headers.get("x-csrf-token", "")
        if not cookie or not secrets.compare_digest(cookie, header):
            raise HTTPException(403, "CSRF token missing or invalid")


def current_user(request: Request, db: Session = Depends(get_db)) -> User:
    token = request.cookies.get("access")
    try:
        payload = jwt.decode(
            token or "",
            settings().jwt_secret,
            algorithms=["HS256"],
            options={"require": ["sub", "exp", "iat", "type", "sid"]},
            audience="pillaros",
            issuer="pillaros",
        )
        if payload["type"] != "access":
            raise ValueError()
        session = db.scalar(
            select(RefreshToken).where(
                RefreshToken.id == payload["sid"],
                RefreshToken.user_id == payload["sub"],
                RefreshToken.revoked.is_(False),
            )
        )
        if not session or aware(session.expires_at) <= now():
            raise ValueError()
        user = db.get(User, payload["sub"])
        if not user:
            raise ValueError()
        return user
    except (jwt.PyJWTError, ValueError, TypeError):
        raise HTTPException(401, "Authentication required")


def set_auth(response: Response, db: Session, user: User, session: RefreshToken | None = None):
    raw = secrets.token_urlsafe(48)
    expires = now() + timedelta(days=settings().jwt_refresh_token_expire_days)
    if session is None:
        session = RefreshToken(user_id=user.id, token_hash=digest(raw), expires_at=expires)
        db.add(session)
    else:
        session.token_hash = digest(raw)
        session.expires_at = expires
    db.flush()
    access_seconds = settings().jwt_access_token_expire_minutes * 60
    payload = {
        "sub": user.id,
        "sid": session.id,
        "iat": now(),
        "exp": now() + timedelta(seconds=access_seconds),
        "type": "access",
        "aud": "pillaros",
        "iss": "pillaros",
    }
    secure = settings().app_env == "production"
    options = {"secure": secure, "samesite": "lax", "path": "/"}
    response.set_cookie(
        "access",
        jwt.encode(payload, settings().jwt_secret, algorithm="HS256"),
        httponly=True,
        max_age=access_seconds,
        **options,
    )
    response.set_cookie(
        "refresh", raw, httponly=True, max_age=settings().jwt_refresh_token_expire_days * 86400, **options
    )
    response.set_cookie(
        "csrf",
        secrets.token_urlsafe(32),
        httponly=False,
        max_age=settings().jwt_refresh_token_expire_days * 86400,
        **options,
    )


def clear_auth(response: Response):
    for key in ("access", "refresh", "csrf"):
        response.delete_cookie(key, path="/", secure=settings().app_env == "production", samesite="lax")
