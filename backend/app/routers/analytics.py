import csv
import io
import json
from collections import Counter
from datetime import date, timedelta, timezone
from zoneinfo import ZoneInfo
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from pydantic import Field, model_validator
from sqlalchemy.orm import Session
from app.core.security import current_user, aware
from app.db.session import get_db
from app.models.entities import (
    User,
    Pillar,
    Roadmap,
    Topic,
    StudySession,
    Assessment,
    Attempt,
    RevisionItem,
    RevisionEvent,
)
from app.schemas.auth import Input
from app.schemas.planner import SessionInput
from app.services.common import rows, serialize
from app.services.progress import topic_summary, active_topics, current_weeks
from app.services.time_tracking import activity, local_date
from app.routers.assessments import result

router = APIRouter(tags=["analytics and preferences"])
WIDGETS = ["stats", "activity", "pillars", "weekly", "distribution", "assessments", "revisions"]


class Template(Input):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=100)
    sessions: list[SessionInput] = Field(max_length=50)


class Preferences(Input):
    dashboard_order: list[
        Literal["stats", "activity", "pillars", "weekly", "distribution", "assessments", "revisions"]
    ] = Field(default_factory=lambda: WIDGETS[:], max_length=7)
    hidden_widgets: list[
        Literal["stats", "activity", "pillars", "weekly", "distribution", "assessments", "revisions"]
    ] = Field(default_factory=list, max_length=7)
    revision_intervals: list[int] = Field(
        default_factory=lambda: [1, 3, 7, 15, 30], min_length=1, max_length=10
    )
    templates: list[Template] = Field(default_factory=list, max_length=20)
    onboarding_complete: bool = False

    @model_validator(mode="after")
    def validate_values(self):
        if len(set(self.dashboard_order)) != len(self.dashboard_order):
            raise ValueError("Dashboard widgets may not repeat")
        if any(i < 1 or i > 365 for i in self.revision_intervals) or self.revision_intervals != sorted(
            set(self.revision_intervals)
        ):
            raise ValueError("Revision intervals must increase, between 1 and 365 days")
        if len(self.model_dump_json()) > 100000:
            raise ValueError("Preferences exceed 100 KB")
        return self


@router.put("/preferences")
def preferences(data: Preferences, user: User = Depends(current_user), db: Session = Depends(get_db)):
    from app.routers.planner import check_links

    for template in data.templates:
        for session in template.sessions:
            check_links(session, db, user)
    user.preferences = data.model_dump(mode="json")
    return user.preferences


@router.get("/dashboard")
@router.get("/analytics")
def analytics(
    start: date | None = None,
    end: date | None = None,
    pillar_id: str | None = None,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    today = local_date(user)
    start = start or today - timedelta(days=27)
    end = end or today
    if end < start or (end - start).days > 730:
        raise HTTPException(422, "Select at most 730 days")
    pillars = rows(db, Pillar, user)
    roadmaps = rows(db, Roadmap, user)
    roadmap_ids = {r.id for r in roadmaps if not pillar_id or r.pillar_id == pillar_id}
    topics = [t for t in active_topics(db, user) if t.roadmap_id in roadmap_ids]
    active_weeks = current_weeks(db, user)
    by_day, by_pillar, by_day_pillar = activity(db, user)
    if pillar_id:
        by_day = {
            d: sum(v for (day, p), v in by_day_pillar.items() if d == day and p == pillar_id) for d in by_day
        }
    sessions = [s for s in rows(db, StudySession, user) if (not pillar_id or s.pillar_id == pillar_id)]
    selected = [s for s in sessions if start <= s.date <= end]
    revisions = [r for r in rows(db, RevisionItem, user) if r.active]
    if pillar_id:
        topic_ids = {t.id for t in topics}
        from app.models.entities import Question, Week

        week_ids = {w.id for w in rows(db, Week, user) if w.roadmap_id in roadmap_ids}
        assessment_ids = {a.id for a in rows(db, Assessment, user) if a.week_id in week_ids}
        question_ids = {q.id for q in rows(db, Question, user) if q.assessment_id in assessment_ids}
        revisions = [r for r in revisions if r.topic_id in topic_ids or r.question_id in question_ids]
    else:
        assessment_ids = {a.id for a in rows(db, Assessment, user)}
    attempts = [a for a in rows(db, Attempt, user) if a.assessment_id in assessment_ids]
    scores = [
        dict(
            id=a.id,
            date=aware(a.submitted_at).astimezone(ZoneInfo(user.timezone)).date(),
            **result(db, a)["summary"],
        )
        for a in sorted(attempts, key=lambda a: a.started_at)
        if a.status == "SUBMITTED"
        and a.submitted_at
        and start
        <= a.submitted_at.replace(tzinfo=timezone.utc).astimezone(ZoneInfo(user.timezone)).date()
        <= end
    ]
    submitted_ids = {a.assessment_id for a in attempts if a.status == "SUBMITTED"}
    week_start = today - timedelta(days=today.weekday())
    daily = [
        {
            "date": (start + timedelta(days=i)).isoformat(),
            "actual": round(by_day.get((start + timedelta(days=i)).isoformat(), 0), 2),
            "planned": sum(
                s.planned_minutes
                for s in selected
                if s.date == start + timedelta(days=i) and s.status != "SKIPPED"
            ),
        }
        for i in range((end - start).days + 1)
    ]
    all_revision_ids = {
        r.id
        for r in rows(db, RevisionItem, user)
        if not pillar_id or r.topic_id in topic_ids or r.question_id in question_ids
    }
    events = [
        e
        for e in rows(db, RevisionEvent, user)
        if e.revision_id in all_revision_ids
        and start <= aware(e.created_at).astimezone(ZoneInfo(user.timezone)).date() <= end
    ]
    return {
        "today": today,
        "start": start,
        "end": end,
        "progress": topic_summary(topics),
        "today_minutes": round(by_day.get(today.isoformat(), 0), 2),
        "total_minutes": round(
            sum(v for d, v in by_day.items() if start.isoformat() <= d <= end.isoformat()), 2
        ),
        "lifetime_minutes": round(sum(by_day.values()), 2),
        "weekly_minutes": round(
            sum(
                v
                for d, v in by_day.items()
                if week_start.isoformat() <= d <= (week_start + timedelta(days=6)).isoformat()
            ),
            2,
        ),
        "daily_target": user.daily_target,
        "weekly_target": user.weekly_target,
        "due_revisions": sum(r.next_due <= today for r in revisions),
        "overdue_revisions": sum(r.next_due < today for r in revisions),
        "pending_assessments": len(assessment_ids - submitted_ids),
        "planned_minutes": sum(s.planned_minutes for s in selected if s.status != "SKIPPED"),
        "completed_sessions": sum(s.status == "COMPLETED" for s in selected),
        "session_count": len(selected),
        "daily": daily,
        "pillars": [
            dict(
                serialize(p),
                active_week=active_weeks.get(p.id),
                minutes=round(
                    sum(
                        v
                        for (d, pid), v in by_day_pillar.items()
                        if pid == p.id and start.isoformat() <= d <= end.isoformat()
                    ),
                    2,
                ),
                progress=topic_summary(
                    [t for t in topics if t.roadmap_id in {r.id for r in roadmaps if r.pillar_id == p.id}]
                ),
            )
            for p in pillars
            if not p.archived and (not pillar_id or p.id == pillar_id)
        ],
        "scores": scores,
        "revision_workload": [
            {
                "date": (today + timedelta(days=i)).isoformat(),
                "count": sum(r.next_due == today + timedelta(days=i) for r in revisions),
            }
            for i in range(14)
        ],
        "revision_success_rate": round(
            sum(e.feedback in ("Good", "Easy") for e in events) / len(events) * 100, 1
        )
        if events
        else None,
    }


@router.get("/exports/study.csv")
def export_study(user: User = Depends(current_user), db: Session = Depends(get_db)):
    by_day, _, _ = activity(db, user)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["date", "actual_focused_minutes"])
    writer.writerows((day, round(minutes, 2)) for day, minutes in sorted(by_day.items()))
    return Response(
        output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="pillaros-study.csv"'},
    )
