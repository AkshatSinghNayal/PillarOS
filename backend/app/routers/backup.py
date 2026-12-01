import hashlib
import json
import math
from datetime import date, datetime, timezone
from uuid import UUID, uuid5
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session
from app.core.security import current_user, aware
from app.db.session import get_db
from app.models import entities as m
from app.models.entities import User, now
from app.schemas.auth import Profile
from app.schemas.content import safe_url
from app.routers.analytics import Preferences
from app.services.common import rows, serialize
from app.services.importer import check_depth

router = APIRouter(tags=["backup"])
MODELS = [
    m.Pillar,
    m.Roadmap,
    m.Week,
    m.Day,
    m.Topic,
    m.Resource,
    m.DailyPlan,
    m.StudySession,
    m.SessionTopic,
    m.FocusInterval,
    m.Note,
    m.Assessment,
    m.Question,
    m.PracticalTask,
    m.Attempt,
    m.Answer,
    m.PracticalAttempt,
    m.RevisionItem,
    m.RevisionEvent,
    m.ImportBatch,
]
# References must be restored in dependency order.
MODELS.remove(m.Note)
MODELS.append(m.Note)
BY_TABLE = {model.__tablename__: model for model in MODELS}
MAX_BACKUP = 10 * 1024 * 1024


def collect(db, user):
    tables = {}
    for model in MODELS:
        if model is m.SessionTopic:
            session_ids = [s.id for s in rows(db, m.StudySession, user)]
            records = list(db.scalars(select(model).where(model.session_id.in_(session_ids))))
        else:
            records = rows(db, model, user)
        values = []
        for record in records:
            value = serialize(record)
            value.pop("user_id", None)
            if model is m.FocusInterval and not value["ended_at"]:
                value["ended_at"] = now()
            if model is m.StudySession and value["status"] == "IN_PROGRESS":
                value["status"] = "PAUSED"
            values.append(value)
        tables[model.__tablename__] = values
    profile = {k: getattr(user, k) for k in Profile.model_fields}
    preferences = dict(user.preferences)
    pillar_ids = {p["id"] for p in tables["pillars"]}
    roadmap_ids = {r["id"] for r in tables["roadmaps"]}
    topic_ids = {t["id"] for t in tables["topics"]}
    preferences["templates"] = [
        dict(
            t,
            sessions=[
                s
                for s in t["sessions"]
                if s["pillar_id"] in pillar_ids
                and (not s.get("roadmap_id") or s["roadmap_id"] in roadmap_ids)
                and set(s.get("topic_ids", [])) <= topic_ids
            ],
        )
        for t in preferences.get("templates", [])
    ]
    return {
        "format": "pillaros-backup",
        "version": 1,
        "exported_at": now(),
        "profile": profile,
        "preferences": preferences,
        "tables": tables,
    }


@router.get("/exports/backup")
def backup(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return JSONResponse(
        jsonable_encoder(collect(db, user)),
        headers={"Content-Disposition": 'attachment; filename="pillaros-backup-v1.json"'},
    )


def validate_backup(content):
    if len(content) > MAX_BACKUP:
        raise HTTPException(413, "Backup limit is 10 MiB")
    try:
        document = json.loads(content)
        check_depth(document)
        if document.get("format") != "pillaros-backup" or document.get("version") != 1:
            raise ValueError("Unsupported backup format or version")
        Profile.model_validate(document["profile"])
        Preferences.model_validate(document["preferences"])
        tables = document["tables"]
        if set(tables) != set(BY_TABLE):
            raise ValueError("Backup collections do not match version 1")
        ids = {}
        total = 0
        for name, model in BY_TABLE.items():
            records = tables[name]
            if not isinstance(records, list):
                raise ValueError(f"{name} must be a list")
            total += len(records)
            if total > 100000:
                raise ValueError("Backup contains too many records")
            ids[name] = set()
            columns = {c.key: c for c in inspect(model).columns if c.key != "user_id"}
            for record in records:
                if not isinstance(record, dict) or set(record) != set(columns):
                    raise ValueError(f"Invalid fields in {name}")
                for key, column in columns.items():
                    value = record[key]
                    if value is None:
                        if not column.nullable:
                            raise ValueError(f"{name}.{key} may not be null")
                        continue
                    kind = column.type.python_type
                    if kind is datetime:
                        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
                        if parsed.tzinfo is None:
                            raise ValueError("Backup timestamps must have a UTC offset")
                        record[key] = parsed
                    elif kind is date:
                        record[key] = date.fromisoformat(value)
                    elif kind is float:
                        if (
                            isinstance(value, bool)
                            or not isinstance(value, (float, int))
                            or not math.isfinite(value)
                        ):
                            raise ValueError(f"Invalid number at {name}.{key}")
                    elif kind is not dict and not isinstance(value, kind):
                        raise ValueError(f"Invalid type at {name}.{key}")
                    if kind is str and column.type.length and len(value) > column.type.length:
                        raise ValueError(f"Text too long at {name}.{key}")
                if "id" in record:
                    UUID(record["id"])
                    if record["id"] in ids[name]:
                        raise ValueError(f"Duplicate IDs in {name}")
                    ids[name].add(record["id"])
                if "priority" in record and record["priority"] not in ("low", "medium", "high"):
                    raise ValueError("Invalid priority")
                if "estimated_minutes" in record and not 0 <= record["estimated_minutes"] <= 1000000:
                    raise ValueError("Invalid estimated duration")
                if "title" in record and not record["title"].strip():
                    raise ValueError("Titles cannot be empty")
                if "external_id" in record and not record["external_id"].strip():
                    raise ValueError("Stable IDs cannot be empty")
                if model in (m.Week, m.Day) and not 1 <= record["number"] <= 1000:
                    raise ValueError("Invalid week or day number")
                if model is m.Pillar and not 0 <= record["weekly_target"] <= 10080:
                    raise ValueError("Invalid weekly target")
                if model in (m.Assessment, m.Attempt) and not 1 <= record["passing_percentage"] <= 100:
                    raise ValueError("Invalid passing threshold")
                if model is m.Resource:
                    safe_url(record["url"])
                if model is m.PracticalAttempt and record["repository_url"]:
                    safe_url(record["repository_url"])
                if model is m.Topic and record["status"] not in (
                    "NOT_STARTED",
                    "LEARNING",
                    "MASTERED",
                    "REVISION_NEEDED",
                ):
                    raise ValueError("Invalid topic status")
                if model is m.StudySession:
                    from app.schemas.planner import SessionInput

                    SessionInput.model_validate(
                        {k: v for k, v in record.items() if k in SessionInput.model_fields}
                    )
                    if (
                        record["status"] not in ("PLANNED", "PAUSED", "COMPLETED", "SKIPPED", "RESCHEDULED")
                        or not 0 <= record["manual_seconds"] <= 43200
                    ):
                        raise ValueError("Invalid study session state")
                if model is m.FocusInterval and (
                    not record["ended_at"]
                    or record["ended_at"] < record["started_at"]
                    or record["ended_at"] > now()
                ):
                    raise ValueError("Focus intervals must be closed, ordered, and in the past")
                if model is m.Answer and (record["rating"] not in (0, 1, 2) or record["max_marks"] <= 0):
                    raise ValueError("Invalid assessment answer")
                if model is m.Attempt and record["status"] not in ("ANSWERING", "EVALUATING", "SUBMITTED"):
                    raise ValueError("Invalid assessment state")
                if model is m.RevisionItem and (
                    record["stage"] < 0
                    or record["review_count"] < 0
                    or bool(record["topic_id"]) == bool(record["question_id"])
                ):
                    raise ValueError("Invalid revision record")
                if model in (m.PracticalAttempt, m.PracticalTask, m.Question) and record["max_marks"] <= 0:
                    raise ValueError("Maximum marks must be positive")
                if model is m.PracticalAttempt and not 0 <= record["earned_marks"] <= record["max_marks"]:
                    raise ValueError("Practical marks exceed maximum")
        for name, model in BY_TABLE.items():
            for record in tables[name]:
                for column in inspect(model).columns:
                    for fk in column.foreign_keys:
                        target = fk.column.table.name
                        if target == "users" or record[column.key] is None:
                            continue
                        if record[column.key] not in ids[target]:
                            raise ValueError(f"Dangling reference at {name}.{column.key}")
        for template in Preferences.model_validate(document["preferences"]).templates:
            for session in template.sessions:
                if (
                    session.pillar_id not in ids["pillars"]
                    or (session.roadmap_id and session.roadmap_id not in ids["roadmaps"])
                    or not set(session.topic_ids) <= ids["topics"]
                ):
                    raise ValueError("Schedule template contains dangling references")
        return document
    except (ValueError, KeyError, TypeError, AttributeError, RecursionError) as exc:
        raise HTTPException(422, f"Invalid backup: {exc}") from exc


@router.post("/exports/restore/preview")
async def preview_restore(file: UploadFile = File(...), user: User = Depends(current_user)):
    document = validate_backup(await file.read(MAX_BACKUP + 1))
    return {
        "version": 1,
        "counts": {name: len(values) for name, values in document["tables"].items()},
        "message": "Existing records are preserved. Active timers restore as paused. No credentials are included.",
    }


@router.post("/exports/restore")
async def restore(
    file: UploadFile = File(...),
    restore_preferences: bool = Form(False),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    content = await file.read(MAX_BACKUP + 1)
    document = validate_backup(content)
    checksum = hashlib.sha256(content).hexdigest()
    if db.scalar(
        select(m.RestoreBatch).where(m.RestoreBatch.user_id == user.id, m.RestoreBatch.checksum == checksum)
    ):
        return {"created": 0, "message": "This backup was already restored"}
    mapping = {}
    created = skipped = 0
    for name, model in BY_TABLE.items():
        for source in document["tables"][name]:
            value = dict(source)
            old_id = value.get("id")
            if old_id:
                own_original = db.scalar(select(model).where(model.id == old_id, model.user_id == user.id))
                value["id"] = old_id if own_original else str(uuid5(UUID(user.id), name + ":" + old_id))
            for column in inspect(model).columns:
                for fk in column.foreign_keys:
                    target = fk.column.table.name
                    if target != "users" and value[column.key] is not None:
                        value[column.key] = mapping[(target, value[column.key])]
            if model is m.Note and value["target_id"]:
                target_names = {
                    "pillar": "pillars",
                    "topic": "topics",
                    "session": "study_sessions",
                    "question": "assessment_questions",
                    "practical": "practical_tasks",
                    "plan": "daily_plans",
                }
                value["target_id"] = mapping.get((target_names.get(value["target_type"]), value["target_id"]))
                if not value["target_id"]:
                    value["target_type"] = None
            existing = (
                db.get(model, value["id"])
                if old_id
                else db.get(model, (value["session_id"], value["topic_id"]))
            )
            if not existing and model is not m.SessionTopic:
                # Resolve natural-key conflicts before inserting dependent rows.
                natural = {
                    m.Roadmap: ["external_id"],
                    m.Week: ["roadmap_id", "number"],
                    m.Day: ["week_id", "number"],
                    m.Topic: ["roadmap_id", "external_id"],
                    m.Assessment: ["week_id"],
                    m.Question: ["assessment_id", "external_id"],
                    m.PracticalTask: ["assessment_id", "external_id"],
                    m.DailyPlan: ["date"],
                }.get(model)
                if model is m.RevisionItem:
                    natural = ["topic_id"] if value["topic_id"] else ["question_id"]
                if natural:
                    existing = db.scalar(
                        select(model).where(
                            model.user_id == user.id, *(getattr(model, key) == value[key] for key in natural)
                        )
                    )
            if existing:
                skipped += 1
                if old_id:
                    mapping[(name, old_id)] = existing.id
                continue
            if model is not m.SessionTopic:
                value["user_id"] = user.id
            db.add(model(**value))
            db.flush()
            created += 1
            if old_id:
                mapping[(name, old_id)] = value["id"]
    if restore_preferences:
        profile = Profile.model_validate(document["profile"])
        for key, value in profile.model_dump().items():
            setattr(user, key, value)
        prefs = Preferences.model_validate(document["preferences"]).model_dump(mode="json")
        for template in prefs["templates"]:
            for session in template["sessions"]:
                session["pillar_id"] = mapping[("pillars", session["pillar_id"])]
                if session["roadmap_id"]:
                    session["roadmap_id"] = mapping[("roadmaps", session["roadmap_id"])]
                session["topic_ids"] = [mapping[("topics", t)] for t in session["topic_ids"]]
        user.preferences = prefs
    db.add(m.RestoreBatch(user_id=user.id, checksum=checksum))
    return {"created": created, "skipped": skipped, "message": "Backup restored; existing records preserved"}
