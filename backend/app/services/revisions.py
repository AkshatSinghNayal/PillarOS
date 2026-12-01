from datetime import timedelta
from fastapi import HTTPException
from sqlalchemy import select
from app.models.entities import Topic, Question, RevisionItem
from app.services.common import owned
from app.services.time_tracking import local_date

DEFAULT_INTERVALS = [1, 3, 7, 15, 30]


def intervals(user):
    return user.preferences.get("revision_intervals", DEFAULT_INTERVALS)


def add_revision(db, user, topic_id=None, question_id=None):
    if bool(topic_id) == bool(question_id):
        raise HTTPException(422, "Choose exactly one topic or question")
    target = owned(db, Topic if topic_id else Question, topic_id or question_id, user)
    condition = RevisionItem.topic_id == topic_id if topic_id else RevisionItem.question_id == question_id
    row = db.scalar(select(RevisionItem).where(RevisionItem.user_id == user.id, condition))
    if row:
        if not row.active:
            row.active = True
            row.stage = 0
            row.next_due = local_date(user) + timedelta(days=intervals(user)[0])
        return row
    if topic_id:
        target.status = "REVISION_NEEDED"
        target.mastered_at = None
    row = RevisionItem(
        user_id=user.id,
        topic_id=topic_id,
        question_id=question_id,
        next_due=local_date(user) + timedelta(days=intervals(user)[0]),
    )
    db.add(row)
    db.flush()
    return row


def next_stage(stage, feedback, maximum):
    if feedback == "Forgot":
        return 0
    if feedback == "Difficult":
        return min(stage, maximum)
    return min(stage + (2 if feedback == "Easy" else 1), maximum)
