from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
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
    Resource,
    Note,
    StudySession,
    Question,
    PracticalTask,
    DailyPlan,
    now,
)
from app.schemas.content import (
    PillarInput,
    RoadmapInput,
    WeekInput,
    DayInput,
    TopicInput,
    TopicPatch,
    ResourceInput,
    ResourcePatch,
    NoteInput,
    Confirmation,
)
from app.services.common import owned, rows, serialize, apply
from app.services.deletion import delete_linked_notes
from app.services.progress import topic_summary, active_topics, current_weeks

router = APIRouter(tags=["curriculum"])


@router.get("/pillars")
def pillars(user: User = Depends(current_user), db: Session = Depends(get_db)):
    topics = active_topics(db, user)
    roadmaps = rows(db, Roadmap, user)
    active_weeks = current_weeks(db, user)
    return [
        dict(
            serialize(p),
            active_week=active_weeks.get(p.id),
            progress=topic_summary(
                [t for t in topics if t.roadmap_id in {r.id for r in roadmaps if r.pillar_id == p.id}]
            ),
        )
        for p in sorted(rows(db, Pillar, user), key=lambda p: (p.position, p.created_at))
    ]


@router.post("/pillars", status_code=201)
def create_pillar(data: PillarInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    row = Pillar(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.patch("/pillars/{ident}")
def update_pillar(
    ident: str, data: PillarInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    return serialize(apply(owned(db, Pillar, ident, user), data.model_dump()))


@router.delete("/pillars/{ident}")
def delete_pillar(
    ident: str, data: Confirmation, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    pillar = owned(db, Pillar, ident, user)
    delete_linked_notes(db, user, pillar_id=ident)
    db.delete(pillar)
    return {"ok": True}


@router.get("/roadmaps")
def roadmaps(
    pillar_id: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    topics = active_topics(db, user)
    data = rows(db, Roadmap, user, *([Roadmap.pillar_id == pillar_id] if pillar_id else []))
    return [
        dict(serialize(r), progress=topic_summary([t for t in topics if t.roadmap_id == r.id]))
        for r in data[offset : offset + limit]
    ]


@router.post("/roadmaps", status_code=201)
def create_roadmap(data: RoadmapInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(db, Pillar, data.pillar_id, user)
    row = Roadmap(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.patch("/roadmaps/{ident}")
def update_roadmap(
    ident: str, data: RoadmapInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    owned(db, Pillar, data.pillar_id, user)
    return serialize(apply(owned(db, Roadmap, ident, user), data.model_dump()))


@router.delete("/roadmaps/{ident}")
def delete_roadmap(
    ident: str, data: Confirmation, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    roadmap = owned(db, Roadmap, ident, user)
    delete_linked_notes(db, user, roadmap_id=ident)
    db.delete(roadmap)
    return {"ok": True}


@router.get("/roadmaps/{ident}")
def roadmap_detail(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    roadmap = owned(db, Roadmap, ident, user)
    topics = rows(db, Topic, user, Topic.roadmap_id == ident)
    weeks = sorted(rows(db, Week, user, Week.roadmap_id == ident), key=lambda w: w.number)
    days = rows(db, Day, user, Day.week_id.in_([w.id for w in weeks]))
    resources = rows(db, Resource, user, Resource.topic_id.in_([t.id for t in topics]))
    return dict(
        serialize(roadmap),
        progress=topic_summary(topics),
        weeks=[
            dict(
                serialize(w),
                progress=topic_summary(
                    [t for t in topics if t.day_id in {d.id for d in days if d.week_id == w.id}]
                ),
                days=[
                    dict(
                        serialize(d),
                        progress=topic_summary([t for t in topics if t.day_id == d.id]),
                        topics=[
                            dict(
                                serialize(t),
                                resources=[serialize(r) for r in resources if r.topic_id == t.id],
                            )
                            for t in topics
                            if t.day_id == d.id
                        ],
                    )
                    for d in sorted(days, key=lambda d: d.number)
                    if d.week_id == w.id
                ],
            )
            for w in weeks
        ],
    )


@router.post("/weeks", status_code=201)
def create_week(data: WeekInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(db, Roadmap, data.roadmap_id, user)
    row = Week(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.post("/days", status_code=201)
def create_day(data: DayInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(db, Week, data.week_id, user)
    row = Day(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.get("/topics")
def topics(
    roadmap_id: str | None = None,
    q: str = "",
    status: str | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=2000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = select(Topic).where(Topic.user_id == user.id, Topic.archived.is_(False))
    if roadmap_id:
        query = query.where(Topic.roadmap_id == roadmap_id)
    if q:
        query = query.where(Topic.title.ilike(f"%{q[:200]}%"))
    if status:
        query = query.where(Topic.status == status)
    return [serialize(t) for t in db.scalars(query.order_by(Topic.created_at).offset(offset).limit(limit))]


@router.post("/topics", status_code=201)
def create_topic(data: TopicInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    day = owned(db, Day, data.day_id, user)
    week = owned(db, Week, day.week_id, user)
    row = Topic(user_id=user.id, roadmap_id=week.roadmap_id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.patch("/topics/{ident}")
def update_topic(
    ident: str, data: TopicPatch, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    row = owned(db, Topic, ident, user)
    apply(row, data.model_dump(exclude_unset=True))
    if data.status:
        row.last_studied_at = now()
        row.mastered_at = now() if data.status == "MASTERED" else None
    return serialize(row)


@router.get("/resources")
def resources(
    pillar_id: str | None = None,
    type: str | None = None,
    completed: bool | None = None,
    q: str = "",
    offset: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=1000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = select(Resource).where(Resource.user_id == user.id)
    if pillar_id:
        query = query.where(Resource.pillar_id == pillar_id)
    if type:
        query = query.where(Resource.type == type)
    if completed is not None:
        query = query.where(Resource.completed == completed)
    if q:
        query = query.where(Resource.title.ilike(f"%{q[:200]}%"))
    return [serialize(r) for r in db.scalars(query.offset(offset).limit(limit))]


@router.post("/resources", status_code=201)
def create_resource(data: ResourceInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    owned(db, Pillar, data.pillar_id, user)
    if data.topic_id:
        topic = owned(db, Topic, data.topic_id, user)
        roadmap = owned(db, Roadmap, topic.roadmap_id, user)
        if roadmap.pillar_id != data.pillar_id:
            from fastapi import HTTPException

            raise HTTPException(422, "Topic must belong to the selected pillar")
    row = Resource(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.patch("/resources/{ident}")
def update_resource(
    ident: str, data: ResourcePatch, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    return serialize(apply(owned(db, Resource, ident, user), data.model_dump(exclude_unset=True)))


@router.delete("/resources/{ident}")
def delete_resource(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(owned(db, Resource, ident, user))
    return {"ok": True}


@router.get("/notes")
def notes(
    q: str = "",
    offset: int = Query(0, ge=0),
    limit: int = Query(200, ge=1, le=1000),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    query = select(Note).where(Note.user_id == user.id)
    if q:
        query = query.where(Note.title.ilike(f"%{q[:200]}%") | Note.body.ilike(f"%{q[:200]}%"))
    return [
        serialize(r)
        for r in db.scalars(
            query.order_by(Note.pinned.desc(), Note.updated_at.desc()).offset(offset).limit(limit)
        )
    ]


def check_note_target(data, db, user):
    models = {
        "pillar": Pillar,
        "topic": Topic,
        "session": StudySession,
        "question": Question,
        "practical": PracticalTask,
        "plan": DailyPlan,
    }
    if bool(data.target_type) != bool(data.target_id):
        from fastapi import HTTPException

        raise HTTPException(422, "Provide both target type and ID")
    if data.target_type:
        owned(db, models[data.target_type], data.target_id, user)


@router.post("/notes", status_code=201)
def create_note(data: NoteInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    check_note_target(data, db, user)
    row = Note(user_id=user.id, **data.model_dump())
    db.add(row)
    db.flush()
    return serialize(row)


@router.put("/notes/{ident}")
def update_note(
    ident: str, data: NoteInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    check_note_target(data, db, user)
    row = apply(owned(db, Note, ident, user), data.model_dump())
    db.flush()
    return serialize(row)


@router.delete("/notes/{ident}")
def delete_note(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.delete(owned(db, Note, ident, user))
    return {"ok": True}


@router.put("/weeks/{ident}")
def update_week(
    ident: str, data: WeekInput, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    from fastapi import HTTPException

    week = owned(db, Week, ident, user)
    if data.roadmap_id != week.roadmap_id:
        raise HTTPException(422, "A week cannot move between roadmaps")
    return serialize(apply(week, data.model_dump()))


@router.put("/days/{ident}")
def update_day(ident: str, data: DayInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    from fastapi import HTTPException

    day = owned(db, Day, ident, user)
    if data.week_id != day.week_id:
        raise HTTPException(422, "A day cannot move between weeks")
    return serialize(apply(day, data.model_dump()))


@router.get("/exports/roadmaps/{ident}")
def export_roadmap(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    from app.models.entities import Assessment, Question, PracticalTask
    from app.services.importer import slug

    roadmap = owned(db, Roadmap, ident, user)
    pillar = owned(db, Pillar, roadmap.pillar_id, user)
    tree = roadmap_detail(ident, user, db)
    weeks = []
    for week in tree["weeks"]:
        days = []
        for day in week["days"]:
            topics = []
            for topic in day["topics"]:
                if topic["archived"]:
                    continue
                item = {
                    k: topic[k]
                    for k in (
                        "title",
                        "description",
                        "estimated_minutes",
                        "priority",
                        "difficulty",
                        "exercise",
                    )
                }
                item["id"] = topic["external_id"]
                item["resources"] = [{k: r[k] for k in ("title", "url", "type")} for r in topic["resources"]]
                topics.append(item)
            days.append(
                {"id": day["external_id"], "number": day["number"], "title": day["title"], "topics": topics}
            )
        value = {"id": week["external_id"], "number": week["number"], "title": week["title"], "days": days}
        assessment = db.scalar(
            select(Assessment).where(Assessment.user_id == user.id, Assessment.week_id == week["id"])
        )
        if assessment:
            value["assessment"] = {
                "passing_percentage": assessment.passing_percentage,
                "objectives": assessment.objectives,
                "questions": [
                    {"id": q.external_id, "question": q.question, "max_marks": q.max_marks}
                    for q in rows(db, Question, user, Question.assessment_id == assessment.id)
                ],
                "practical_tasks": [
                    dict(
                        {
                            k: getattr(t, k)
                            for k in ("title", "description", "acceptance_criteria", "rubric", "max_marks")
                        },
                        id=t.external_id,
                    )
                    for t in rows(db, PracticalTask, user, PracticalTask.assessment_id == assessment.id)
                ],
            }
        weeks.append(value)
    return {
        "schema_version": 1,
        "pillar": {"id": slug(pillar.title), "title": pillar.title, "color": pillar.color},
        "roadmap": {
            "id": roadmap.external_id,
            **{
                k: getattr(roadmap, k)
                for k in (
                    "title",
                    "description",
                    "estimated_minutes",
                    "objectives",
                    "prerequisites",
                    "source",
                )
            },
            "weeks": weeks,
        },
    }
