from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.security import (
    current_user,
    set_auth,
    clear_auth,
    hasher,
    verify_password,
    DUMMY_HASH,
    rate_limit,
    digest,
    aware,
)
from app.db.session import get_db
from app.models.entities import User, RefreshToken, now
from app.schemas.auth import Register, Login, Profile, PasswordChange, DeleteAccount

router = APIRouter(tags=["authentication"])


def public(user: User):
    return {
        key: getattr(user, key)
        for key in (
            "id",
            "email",
            "display_name",
            "timezone",
            "theme",
            "accent",
            "daily_target",
            "weekly_target",
            "dsa_budget",
            "preferences",
            "created_at",
        )
    }


@router.post("/auth/register", status_code=201, dependencies=[Depends(rate_limit)])
def register(data: Register, response: Response, db: Session = Depends(get_db)):
    if db.scalar(select(User).where(User.email == data.email.lower())):
        raise HTTPException(409, "Unable to create account with these details")
    user = User(
        email=data.email.lower(),
        display_name=data.display_name,
        password_hash=hasher.hash(data.password),
        timezone=data.timezone,
    )
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "Unable to create account with these details")
    set_auth(response, db, user)
    return public(user)


@router.post("/auth/login", dependencies=[Depends(rate_limit)])
def login(data: Login, response: Response, db: Session = Depends(get_db)):
    user = db.scalar(select(User).where(User.email == data.email.lower()))
    valid = verify_password(data.password, user.password_hash if user else DUMMY_HASH)
    if not user or not valid:
        raise HTTPException(401, "Invalid email or password")
    set_auth(response, db, user)
    return public(user)


@router.post("/auth/refresh", dependencies=[Depends(rate_limit)])
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    session = db.scalar(
        select(RefreshToken)
        .where(
            RefreshToken.token_hash == digest(request.cookies.get("refresh", "")),
            RefreshToken.revoked.is_(False),
        )
        .with_for_update()
    )
    if not session or aware(session.expires_at) <= now():
        raise HTTPException(401, "Session expired; please sign in")
    user = db.get(User, session.user_id)
    set_auth(response, db, user, session)
    return public(user)


@router.post("/auth/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    session = db.scalar(
        select(RefreshToken).where(RefreshToken.token_hash == digest(request.cookies.get("refresh", "")))
    )
    if session:
        session.revoked = True
    clear_auth(response)
    return {"ok": True}


@router.get("/users/me")
def me(user: User = Depends(current_user)):
    return public(user)


@router.patch("/users/me")
def profile(data: Profile, user: User = Depends(current_user)):
    for key, value in data.model_dump().items():
        setattr(user, key, value)
    return public(user)


@router.post("/users/password")
def password(
    data: PasswordChange,
    response: Response,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Current password is incorrect")
    user.password_hash = hasher.hash(data.new_password)
    db.execute(update(RefreshToken).where(RefreshToken.user_id == user.id).values(revoked=True))
    set_auth(response, db, user)
    return {"ok": True}


@router.delete("/users/me")
def delete_account(
    data: DeleteAccount, response: Response, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(400, "Password is incorrect")
    db.delete(user)
    clear_auth(response)
    return {"ok": True}
