from datetime import date, timedelta
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.core.security import current_user
from app.db.session import get_db
from app.models.entities import (
    User,
    Pillar,
    Roadmap,
    Week,
    Day,
    Topic,
    StudySession,
    SessionTopic,
    DailyPlan,
    FocusInterval,
    RevisionItem,
    now,
)
from pydantic import Field
from app.schemas.auth import Input
from app.schemas.planner import SessionInput, SessionAction, SuggestionInput, PlanInput, SessionOrder
from app.services.common import owned, rows, serialize, apply
from app.services.time_tracking import local_date, lock_user, session_seconds, dsa_usage, activity

router = APIRouter(tags=["planner and focus"])


def session_data(db, session):
    return dict(
        serialize(session),
        actual_seconds=round(session_seconds(db, session)),
        topic_ids=list(
            db.scalars(select(SessionTopic.topic_id).where(SessionTopic.session_id == session.id))
        ),
    )


def check_links(data, db, user):
    pillar = owned(db, Pillar, data.pillar_id, user)
    if pillar.archived:
        raise HTTPException(422, "Choose an active pillar")
    if data.roadmap_id and owned(db, Roadmap, data.roadmap_id, user).pillar_id != pillar.id:
        raise HTTPException(422, "Roadmap must belong to this pillar")
    for ident in data.topic_ids:
        topic = owned(db, Topic, ident, user)
        roadmap = owned(db, Roadmap, topic.roadmap_id, user)
        if roadmap.pillar_id != pillar.id or (data.roadmap_id and roadmap.id != data.roadmap_id):
            raise HTTPException(422, "Linked topics must belong to the selected pillar and roadmap")


def overlap_warnings(db, user, session):
    start = sum(int(n) * factor for n, factor in zip(session.start_time.split(":"), (60, 1)))
    result = []
    for other in rows(db, StudySession, user, StudySession.date == session.date):
        if other.id == session.id or other.status in ("SKIPPED", "RESCHEDULED"):
            continue
        other_start = sum(int(n) * factor for n, factor in zip(other.start_time.split(":"), (60, 1)))
        if start < other_start + other.planned_minutes and other_start < start + session.planned_minutes:
            result.append(f"Overlaps with {other.title} at {other.start_time}")
    return result


@router.get("/sessions")
def sessions(
    start: date | None = None,
    end: date | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    start = start or local_date(user)
    end = end or start
    if end < start or (end - start).days > 366:
        raise HTTPException(422, "Choose a date range of at most 366 days")
    result = rows(db, StudySession, user, StudySession.date >= start, StudySession.date <= end)
    return [session_data(db, s) for s in sorted(result, key=lambda s: (s.date, s.position, s.start_time))]


@router.post("/sessions", status_code=201)
def create_session(data: SessionInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_links(data, db, user)
    row = StudySession(user_id=user.id, **data.model_dump(exclude={"topic_ids"}))
    db.add(row)
    db.flush()
    for ident in data.topic_ids:
        db.add(SessionTopic(session_id=row.id, topic_id=ident))
    db.flush()
    return dict(session_data(db, row), warnings=overlap_warnings(db, user, row))


@router.post("/sessions/reorder")
def reorder(data: SessionOrder, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for position, ident in enumerate(data.ids):
        owned(db, StudySession, ident, user).position = position
    return {"ok": True}


@router.put("/sessions/{ident}")
def edit_session(
    ident: str, data: SessionInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    lock_user(db, user)
    row = owned(db, StudySession, ident, user, lock=True)
    if row.status in ("IN_PROGRESS", "COMPLETED"):
        raise HTTPException(409, "Pause an active session; completed sessions are immutable")
    if row.date != data.date and session_seconds(db, row) > 0:
        raise HTTPException(
            409, "A session with recorded time cannot move to another date. Schedule a new follow-up session."
        )
    check_links(data, db, user)
    apply(row, data.model_dump(exclude={"topic_ids"}))
    db.execute(delete(SessionTopic).where(SessionTopic.session_id == row.id))
    for tid in data.topic_ids:
        db.add(SessionTopic(session_id=row.id, topic_id=tid))
    db.flush()
    return dict(session_data(db, row), warnings=overlap_warnings(db, user, row))


@router.delete("/sessions/{ident}")
def delete_session(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    lock_user(db, user)
    row = owned(db, StudySession, ident, user, lock=True)
    if row.status == "IN_PROGRESS" or session_seconds(db, row) > 0:
        raise HTTPException(
            409, "Sessions with recorded study time are retained. Skip or complete them instead."
        )
    db.delete(row)
    return {"ok": True}


@router.get("/focus")
def focus(user: User = Depends(current_user), db: Session = Depends(get_db)):
    interval = db.scalar(
        select(FocusInterval).where(FocusInterval.user_id == user.id, FocusInterval.ended_at.is_(None))
    )
    session = (
        db.get(StudySession, interval.session_id)
        if interval
        else db.scalar(
            select(StudySession)
            .where(StudySession.user_id == user.id, StudySession.status == "PAUSED")
            .order_by(StudySession.updated_at.desc())
        )
    )
    consumed = dsa_usage(db, user)
    return {
        "session": session_data(db, session) if session else None,
        "active_since": interval.started_at if interval else None,
        "server_now": now(),
        "dsa": {
            "budget": user.dsa_budget,
            "consumed": round(consumed, 2),
            "remaining": round(max(0, user.dsa_budget - consumed), 2),
        },
    }


@router.post("/sessions/{ident}/action")
def session_action(
    ident: str, data: SessionAction, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    lock_user(db, user)
    row = owned(db, StudySession, ident, user, lock=True)
    active = db.scalar(
        select(FocusInterval)
        .where(FocusInterval.user_id == user.id, FocusInterval.ended_at.is_(None))
        .with_for_update()
    )
    if row.status == "COMPLETED":
        if data.action == "complete":
            return session_data(db, row)
        raise HTTPException(409, "Completed sessions are immutable")
    if data.action in ("start", "resume"):
        if active:
            if active.session_id == row.id:
                row.budget_override = row.budget_override or data.budget_override
                return session_data(db, row)
            raise HTTPException(409, "Pause or finish the other active timer first")
        if row.date != local_date(user):
            raise HTTPException(409, "Reschedule this session to today before starting")
        pillar = owned(db, Pillar, row.pillar_id, user)
        if pillar.is_dsa and dsa_usage(db, user) >= user.dsa_budget and not data.budget_override:
            raise HTTPException(409, "Daily DSA budget reached. Choose an explicit override to continue.")
        row.budget_override = row.budget_override or data.budget_override
        db.add(FocusInterval(user_id=user.id, session_id=row.id, started_at=now()))
        row.status = "IN_PROGRESS"
    elif data.action == "pause":
        if active and active.session_id == row.id:
            active.ended_at = now()
        elif row.status != "PAUSED":
            raise HTTPException(409, "This timer is not running")
        row.status = "PAUSED"
    elif data.action in ("complete", "skip"):
        if active and active.session_id == row.id:
            active.ended_at = now()
        row.status = "COMPLETED" if data.action == "complete" else "SKIPPED"
        if data.action == "complete":
            row.completed_at = now()
            if data.manual_minutes:
                db.flush()
                if session_seconds(db, row) > 0:
                    raise HTTPException(409, "Manual time cannot replace or add to recorded focus intervals")
                row.manual_seconds = data.manual_minutes * 60
            if data.topic_status:
                ids = db.scalars(select(SessionTopic.topic_id).where(SessionTopic.session_id == row.id))
                for tid in ids:
                    topic = owned(db, Topic, tid, user)
                    topic.status = data.topic_status
                    topic.last_studied_at = now()
                    topic.mastered_at = now() if data.topic_status == "MASTERED" else None
                    if data.topic_status == "REVISION_NEEDED":
                        from app.services.revisions import add_revision

                        add_revision(db, user, topic_id=tid)
    db.flush()
    return session_data(db, row)


@router.get("/plans/{day}")
def get_plan(day: date, user: User = Depends(current_user), db: Session = Depends(get_db)):
    plan = db.scalar(select(DailyPlan).where(DailyPlan.user_id == user.id, DailyPlan.date == day))
    return serialize(plan) if plan else {"date": day, "remarks": ""}


@router.put("/plans/{day}")
def save_plan(day: date, data: PlanInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    plan = db.scalar(select(DailyPlan).where(DailyPlan.user_id == user.id, DailyPlan.date == day))
    if not plan:
        plan = DailyPlan(user_id=user.id, date=day)
        db.add(plan)
    plan.remarks = data.remarks
    db.flush()
    return serialize(plan)


@router.post("/plans/suggest")
def suggest(data: SuggestionInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    selected = [owned(db, Pillar, ident, user) for ident in set(data.pillar_ids)]
    pillar_map = {p.id: p for p in selected if not p.archived}
    roadmaps = {r.id: r for r in rows(db, Roadmap, user) if r.pillar_id in pillar_map}
    weeks = {w.id: w for w in rows(db, Week, user) if w.roadmap_id in roadmaps}
    days = {d.id: d for d in rows(db, Day, user) if d.week_id in weeks}
    due = {r.topic_id for r in rows(db, RevisionItem, user) if r.active and r.next_due <= data.date}
    topics = [
        t
        for t in rows(db, Topic, user)
        if t.roadmap_id in roadmaps
        and not t.archived
        and (t.status != "MASTERED" or (data.include_revisions and t.id in due))
    ]
    already = set(
        db.scalars(
            select(SessionTopic.topic_id)
            .join(StudySession)
            .where(
                StudySession.user_id == user.id,
                StudySession.date == data.date,
                StudySession.status != "SKIPPED",
            )
        )
    )
    topics = [t for t in topics if t.id not in already]
    priority = {"high": 0, "medium": 1, "low": 2}
    _, _, by_day_pillar = activity(db, user)
    week_start = data.date - timedelta(days=data.date.weekday())
    actual = {
        p.id: sum(
            v
            for (d, pid), v in by_day_pillar.items()
            if pid == p.id and week_start.isoformat() <= d <= (week_start + timedelta(days=6)).isoformat()
        )
        for p in selected
    }
    topics.sort(
        key=lambda t: (
            0 if data.include_revisions and t.id in due else 1,
            priority[pillar_map[roadmaps[t.roadmap_id].pillar_id].priority],
            actual[roadmaps[t.roadmap_id].pillar_id]
            / max(1, pillar_map[roadmaps[t.roadmap_id].pillar_id].weekly_target),
            weeks[days[t.day_id].week_id].number,
            priority[t.priority],
            t.external_id,
        )
    )
    h, m = map(int, data.start_time.split(":"))
    cursor = h * 60 + m
    remaining = min(data.available_minutes, 1440 - cursor)
    dsa_pillars = {p.id for p in rows(db, Pillar, user) if p.is_dsa}
    day_sessions = [
        s
        for s in rows(db, StudySession, user)
        if s.date == data.date and s.status not in ("SKIPPED", "RESCHEDULED")
    ]
    dsa_consumed = sum(
        v for (d, p), v in by_day_pillar.items() if d == data.date.isoformat() and p in dsa_pillars
    )
    dsa_allocated = sum(
        s.planned_minutes for s in day_sessions if s.pillar_id in dsa_pillars and s.status != "COMPLETED"
    )
    dsa_limit = min(data.max_dsa_minutes, max(0, user.dsa_budget - dsa_consumed - dsa_allocated))
    blocked = sorted(
        (
            int(s.start_time[:2]) * 60 + int(s.start_time[3:]),
            int(s.start_time[:2]) * 60 + int(s.start_time[3:]) + s.planned_minutes,
        )
        for s in day_sessions
    )
    deadline = cursor + remaining
    dsa = 0
    suggestions = []
    for topic in topics:
        pillar = pillar_map[roadmaps[topic.roadmap_id].pillar_id]
        duration = topic.estimated_minutes
        if duration > remaining or (pillar.is_dsa and dsa + duration > dsa_limit):
            continue
        for block_start, block_end in blocked:
            if cursor < block_end and cursor + duration > block_start:
                cursor = block_end + data.break_minutes
        remaining = max(0, deadline - cursor)
        if duration > remaining:
            continue
        suggestions.append(
            {
                "title": ("Revise: " if topic.id in due else "") + topic.title,
                "pillar_id": pillar.id,
                "roadmap_id": topic.roadmap_id,
                "topic_ids": [topic.id],
                "date": data.date,
                "start_time": f"{cursor // 60:02}:{cursor % 60:02}",
                "planned_minutes": duration,
                "priority": topic.priority,
                "position": len(suggestions),
            }
        )
        dsa += duration if pillar.is_dsa else 0
        cursor += duration + data.break_minutes
        remaining -= duration + data.break_minutes
    return {
        "sessions": suggestions,
        "unused_minutes": max(0, remaining),
        "message": "Review and edit these suggestions before saving."
        if suggestions
        else "No pending topics fit. Import a roadmap, select more pillars, or increase available time.",
    }


class SessionBatch(Input):
    sessions: list[SessionInput] = Field(min_length=1, max_length=50)


@router.post("/sessions/batch", status_code=201)
def create_sessions(data: SessionBatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for draft in data.sessions:
        check_links(draft, db, user)
    # The dependency commits only after every row has been validated and created.
    return [create_session(draft, user, db) for draft in data.sessions]


@router.patch("/sessions/{ident}/remarks")
def session_remarks(
    ident: str, data: PlanInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    session = owned(db, StudySession, ident, user)
    session.remarks = data.remarks
    db.flush()
    return session_data(db, session)
