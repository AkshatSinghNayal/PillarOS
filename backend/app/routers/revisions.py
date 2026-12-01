from datetime import timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field
from sqlalchemy.orm import Session
from app.core.security import current_user
from app.db.session import get_db
from app.models.entities import User, RevisionItem, RevisionEvent, Topic, Question, now
from app.schemas.auth import Input
from app.services.common import owned, rows, serialize
from app.services.revisions import add_revision, intervals, next_stage
from app.services.time_tracking import local_date

router = APIRouter(tags=["revisions"])


class RevisionInput(Input):
    topic_id: str | None = None
    question_id: str | None = None


class ReviewInput(Input):
    feedback: Literal["Forgot", "Difficult", "Good", "Easy"]
    remarks: str = Field(default="", max_length=100000)
    retire: bool = False


@router.get("/revisions")
def revisions(user: User = Depends(current_user), db: Session = Depends(get_db)):
    result = []
    for row in sorted(rows(db, RevisionItem, user), key=lambda r: (not r.active, r.next_due)):
        target = owned(db, Topic if row.topic_id else Question, row.topic_id or row.question_id, user)
        result.append(
            dict(
                serialize(row),
                title=target.title if row.topic_id else target.question,
                days_until=(row.next_due - local_date(user)).days,
            )
        )
    return result


@router.post("/revisions", status_code=201)
def create_revision(data: RevisionInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return serialize(add_revision(db, user, data.topic_id, data.question_id))


@router.post("/revisions/{ident}/review")
def review(ident: str, data: ReviewInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = owned(db, RevisionItem, ident, user, lock=True)
    schedule = intervals(user)
    if not row.active:
        raise HTTPException(409, "This revision is retired. Add it to revision again first.")
    maximum = len(schedule) - 1
    if data.retire and row.stage < maximum:
        raise HTTPException(422, "Finish the final stage before retiring a revision")
    row.stage = next_stage(row.stage, data.feedback, maximum)
    row.next_due = local_date(user) + timedelta(days=schedule[row.stage])
    row.last_reviewed_at = now()
    row.review_count += 1
    row.difficulty = data.feedback
    row.remarks = data.remarks
    row.active = not data.retire
    db.add(
        RevisionEvent(
            user_id=user.id,
            revision_id=row.id,
            feedback=data.feedback,
            stage=row.stage,
            next_due=row.next_due,
        )
    )
    return serialize(row)


@router.get("/revisions/{ident}/history")
def history(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(db, RevisionItem, ident, user)
    return [serialize(r) for r in rows(db, RevisionEvent, user, RevisionEvent.revision_id == ident)]
