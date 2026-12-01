from sqlalchemy import delete
from app.models.entities import Roadmap, Week, Topic, Assessment, Question, PracticalTask, StudySession, Note
from app.services.common import rows


def delete_linked_notes(db, user, *, pillar_id=None, roadmap_id=None):
    """Clean polymorphic note targets before the database cascades curriculum rows."""
    roadmap_ids = {
        r.id
        for r in rows(db, Roadmap, user)
        if (pillar_id and r.pillar_id == pillar_id) or r.id == roadmap_id
    }
    week_ids = {w.id for w in rows(db, Week, user) if w.roadmap_id in roadmap_ids}
    assessment_ids = {a.id for a in rows(db, Assessment, user) if a.week_id in week_ids}
    targets = {
        "pillar": {pillar_id} if pillar_id else set(),
        "topic": {t.id for t in rows(db, Topic, user) if t.roadmap_id in roadmap_ids},
        "question": {q.id for q in rows(db, Question, user) if q.assessment_id in assessment_ids},
        "practical": {p.id for p in rows(db, PracticalTask, user) if p.assessment_id in assessment_ids},
        "session": {s.id for s in rows(db, StudySession, user) if pillar_id and s.pillar_id == pillar_id},
    }
    for kind, ids in targets.items():
        if ids:
            db.execute(
                delete(Note).where(Note.user_id == user.id, Note.target_type == kind, Note.target_id.in_(ids))
            )
