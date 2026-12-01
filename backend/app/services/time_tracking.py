from collections import defaultdict
from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo
from sqlalchemy import select
from app.models.entities import User, FocusInterval, StudySession, Pillar, now
from app.core.security import aware
from app.services.common import rows


def local_date(user):
    return now().astimezone(ZoneInfo(user.timezone)).date()


def lock_user(db, user):
    db.scalar(select(User).where(User.id == user.id).with_for_update())


def session_seconds(db, session):
    intervals = db.scalars(
        select(FocusInterval).where(
            FocusInterval.session_id == session.id, FocusInterval.user_id == session.user_id
        )
    )
    return session.manual_seconds + sum(
        max(0, ((aware(i.ended_at) if i.ended_at else now()) - aware(i.started_at)).total_seconds())
        for i in intervals
    )


def activity(db, user):
    """Split each interval at local midnights, including DST and open intervals."""
    zone = ZoneInfo(user.timezone)
    by_day = defaultdict(float)
    by_pillar = defaultdict(float)
    by_day_pillar = defaultdict(float)
    sessions = {s.id: s for s in rows(db, StudySession, user)}
    for interval in rows(db, FocusInterval, user):
        session = sessions.get(interval.session_id)
        if not session:
            continue
        cursor = aware(interval.started_at)
        end = aware(interval.ended_at) if interval.ended_at else now()
        while cursor < end:
            day = cursor.astimezone(zone).date()
            boundary = datetime.combine(day + timedelta(days=1), time.min, zone).astimezone(timezone.utc)
            stop = min(boundary, end)
            minutes = (stop - cursor).total_seconds() / 60
            by_day[day.isoformat()] += minutes
            by_pillar[session.pillar_id] += minutes
            by_day_pillar[(day.isoformat(), session.pillar_id)] += minutes
            cursor = stop
    for session in sessions.values():
        if session.manual_seconds:
            minutes = session.manual_seconds / 60
            day = session.date.isoformat()
            by_day[day] += minutes
            by_pillar[session.pillar_id] += minutes
            by_day_pillar[(day, session.pillar_id)] += minutes
    return by_day, by_pillar, by_day_pillar


def dsa_usage(db, user):
    pillars = {p.id for p in rows(db, Pillar, user) if p.is_dsa}
    _, _, by_day_pillar = activity(db, user)
    today = local_date(user).isoformat()
    return sum(v for (d, p), v in by_day_pillar.items() if d == today and p in pillars)
