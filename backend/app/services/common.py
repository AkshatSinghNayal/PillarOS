from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session
from app.models.entities import User


def owned(db: Session, model, ident: str, user: User, lock: bool = False):
    query = select(model).where(model.id == ident, model.user_id == user.id)
    row = db.scalar(query.with_for_update() if lock else query)
    if row is None:
        raise HTTPException(404, "Record not found")
    return row


def rows(db: Session, model, user: User, *filters):
    return list(db.scalars(select(model).where(model.user_id == user.id, *filters)))


def serialize(row):
    values = {
        column.key: getattr(row, column.key)
        for column in inspect(type(row)).columns
        if column.key not in ("password_hash", "token_hash")
    }
    return {
        key: value.replace(tzinfo=timezone.utc)
        if isinstance(value, datetime) and value.tzinfo is None
        else value
        for key, value in values.items()
    }


def apply(row, data):
    for key, value in data.items():
        if value is not None:
            setattr(row, key, value)
    return row
