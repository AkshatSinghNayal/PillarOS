import csv
import io
import json
import re
import yaml
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import select
from app.models.entities import (
    Pillar,
    Roadmap,
    Week,
    Day,
    Topic,
    Resource,
    Assessment,
    Question,
    PracticalTask,
    ImportBatch,
)
from app.schemas.imports import ImportDocument
from app.services.common import owned, apply

MAX_BYTES = 2 * 1024 * 1024


def slug(value):
    return re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")[:150] or "untitled"


def check_depth(value, depth=0):
    if depth > 20:
        raise ValueError("Maximum import nesting depth is 20")
    if isinstance(value, dict):
        for item in value.values():
            check_depth(item, depth + 1)
    elif isinstance(value, list):
        for item in value:
            check_depth(item, depth + 1)


def parse_csv(content):
    reader = csv.DictReader(io.StringIO(content))
    headers = set(reader.fieldnames or [])
    questions = "question_id" in headers
    required = {
        "pillar_id",
        "roadmap_id",
        "week_number",
        *(
            ["question_id", "question", "max_marks"]
            if questions
            else ["week_title", "day_number", "day_title", "topic_id", "topic_title"]
        ),
    }
    if not required <= headers:
        raise ValueError(f"CSV missing columns: {', '.join(sorted(required - headers))}")
    groups = {}
    for line, row in enumerate(reader, 2):
        try:
            key = row["roadmap_id"]
            c = groups.setdefault(
                key,
                {
                    "pillar": {"id": row["pillar_id"], "title": row["pillar_id"].replace("-", " ").title()},
                    "roadmap": {"id": key, "title": key.replace("-", " ").title(), "weeks": []},
                },
            )
            weeks = c["roadmap"]["weeks"]
            number = int(row["week_number"])
            week = next((w for w in weeks if w["number"] == number), None)
            if week is None:
                week = {
                    "id": f"week-{number}",
                    "number": number,
                    "title": row.get("week_title") or f"Week {number}",
                    "days": [],
                }
                weeks.append(week)
            if questions:
                assessment = week.setdefault("assessment", {"questions": []})
                assessment["questions"].append(
                    {
                        "id": row["question_id"],
                        "question": row["question"],
                        "max_marks": float(row["max_marks"] or 2),
                    }
                )
                continue
            day_number = int(row["day_number"])
            day = next((d for d in week["days"] if d["number"] == day_number), None)
            if day is None:
                day = {
                    "id": f"week-{number}-day-{day_number}",
                    "number": day_number,
                    "title": row["day_title"],
                    "topics": [],
                }
                week["days"].append(day)
            topic = {
                "id": row["topic_id"],
                "title": row["topic_title"],
                "description": row.get("topic_description") or "",
                "estimated_minutes": int(row.get("estimated_minutes") or 45),
                "priority": row.get("priority") or "medium",
                "exercise": row.get("exercise") or "",
                "resources": [],
            }
            if row.get("resource_url"):
                topic["resources"].append(
                    {"title": row.get("resource_title") or row["resource_url"], "url": row["resource_url"]}
                )
            day["topics"].append(topic)
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError(f"CSV line {line}: {exc}") from exc
    return {"schema_version": 1, "curricula": list(groups.values())}


def parse_markdown(content):
    meta = {}
    if content.startswith("---\n"):
        parts = content.split("---", 2)
        if len(parts) != 3:
            raise ValueError("Unclosed Markdown frontmatter")
        # Disallow YAML anchors/aliases; metadata is a small flat mapping.
        if "&" in parts[1] or "*" in parts[1] or len(parts[1]) > 4000:
            raise ValueError("Frontmatter must be a flat mapping without YAML aliases")
        meta = yaml.safe_load(parts[1]) or {}
        if not isinstance(meta, dict) or any(not isinstance(v, (str, int, bool)) for v in meta.values()):
            raise ValueError("Frontmatter values must be scalars")
        content = parts[2]
    title = None
    weeks = []
    week = day = topic = None
    section = None
    for number, raw in enumerate(content.splitlines(), 1):
        line = raw.strip()
        if not line:
            continue
        if line.startswith("# "):
            if title:
                raise ValueError(f"Markdown line {number}: only one pillar heading is allowed")
            title = line[2:]
        elif match := re.fullmatch(r"## Week (\d+)\s*[—–-]\s*(.+)", line):
            n = int(match[1])
            week = {"id": f"week-{n}", "number": n, "title": match[2], "days": []}
            weeks.append(week)
            day = topic = section = None
        elif match := re.fullmatch(r"### Day (\d+)\s*[—–-]\s*(.+)", line):
            if not week:
                raise ValueError(f"Markdown line {number}: day must follow a week")
            n = int(match[1])
            day = {"id": f"{week['id']}-day-{n}", "number": n, "title": match[2], "topics": []}
            week["days"].append(day)
            topic = section = None
        elif line in ("#### Resources", "#### Assessment"):
            section = line[5:]
        elif match := re.fullmatch(r"- \[[ xX]\] (.+)", line):
            if not day:
                raise ValueError(f"Markdown line {number}: task must follow a day")
            topic = {"id": f"{day['id']}-{slug(match[1])}", "title": match[1], "resources": []}
            day["topics"].append(topic)
            section = None
        elif section == "Resources" and (match := re.fullmatch(r"- \[(.+)\]\((.+)\)", line)):
            if not topic:
                raise ValueError(f"Markdown line {number}: resource must follow a topic")
            topic["resources"].append({"title": match[1], "url": match[2]})
        elif section == "Assessment" and (match := re.fullmatch(r"\d+\. (.+)", line)):
            if not week:
                raise ValueError(f"Markdown line {number}: assessment must follow a week")
            questions = week.setdefault("assessment", {"questions": []})["questions"]
            questions.append({"id": f"{week['id']}-q{len(questions) + 1}", "question": match[1]})
        else:
            raise ValueError(f"Markdown line {number}: unsupported grammar: {line[:80]}")
    if not title:
        raise ValueError("Markdown requires a # Pillar title")
    return {
        "schema_version": 1,
        "curricula": [
            {
                "pillar": {
                    "id": meta.get("pillar_id", slug(title)),
                    "title": title,
                    "color": meta.get("color", "#818CF8"),
                },
                "roadmap": {
                    "id": meta.get("roadmap_id", slug(title)),
                    "title": meta.get("title", title + " roadmap"),
                    "weeks": weeks,
                },
            }
        ],
    }


def parse_document(filename, content: bytes) -> ImportDocument:
    if len(content) > MAX_BYTES:
        raise HTTPException(413, "Import limit is 2 MiB")
    try:
        decoded = content.decode("utf-8-sig")
        extension = filename.rsplit(".", 1)[-1].lower()
        if extension == "json":
            value = json.loads(decoded)
            check_depth(value)
            if "curricula" not in value:
                value = {
                    "schema_version": value.get("schema_version", 1),
                    "curricula": [{"pillar": value["pillar"], "roadmap": value["roadmap"]}],
                }
        elif extension == "csv":
            value = parse_csv(decoded)
        elif extension in ("md", "markdown"):
            value = parse_markdown(decoded)
        else:
            raise ValueError("Choose a .json, .csv or .md file")
        return ImportDocument.model_validate(value)
    except (ValueError, KeyError, TypeError, RecursionError, yaml.YAMLError, ValidationError) as exc:
        if isinstance(exc, ValidationError):
            details = [{"location": ".".join(map(str, e["loc"])), "message": e["msg"]} for e in exc.errors()]
        else:
            details = [{"location": "file", "message": str(exc)}]
        raise HTTPException(422, details) from exc


def preview(db, user, document):
    summary = {
        "pillars": len({c.pillar.id for c in document.curricula}),
        "roadmaps": len(document.curricula),
        "weeks": 0,
        "days": 0,
        "topics": 0,
        "questions": 0,
        "practical_tasks": 0,
        "conflicts": [],
    }
    for c in document.curricula:
        existing = db.scalar(
            select(Roadmap).where(Roadmap.user_id == user.id, Roadmap.external_id == c.roadmap.id)
        )
        if existing:
            summary["conflicts"].append(
                {"roadmap": c.roadmap.id, "title": existing.title, "existing_id": existing.id}
            )
        for w in c.roadmap.weeks:
            summary["weeks"] += 1
            summary["days"] += len(w.days)
            summary["topics"] += sum(len(d.topics) for d in w.days)
            if w.assessment:
                summary["questions"] += len(w.assessment.questions)
                summary["practical_tasks"] += len(w.assessment.practical_tasks)
    return summary


def persist(db, user, document, filename, mode, pillar_id=None):
    summary = preview(db, user, document)
    if mode == "create" and summary["conflicts"]:
        raise HTTPException(409, "Roadmap IDs already exist. Choose merge, update, or skip.")
    if pillar_id and len(document.curricula) != 1:
        raise HTTPException(422, "Select a pillar only for a single-curriculum import")
    destination = owned(db, Pillar, pillar_id, user) if pillar_id else None
    created_topics = updated_topics = skipped = 0

    def upsert(model, conditions, values):
        row = db.scalar(select(model).where(model.user_id == user.id, *conditions))
        created = row is None
        if created:
            row = model(user_id=user.id, **values)
            db.add(row)
            db.flush()
        elif mode == "update":
            apply(row, values)
        return row, created

    for c in document.curricula:
        spec = c.roadmap
        existing = db.scalar(
            select(Roadmap).where(Roadmap.user_id == user.id, Roadmap.external_id == spec.id)
        )
        if existing and mode == "skip":
            skipped += 1
            continue
        pillar = destination or (
            db.get(Pillar, existing.pillar_id)
            if existing
            else db.scalar(select(Pillar).where(Pillar.user_id == user.id, Pillar.title == c.pillar.title))
        )
        if pillar is None:
            pillar = Pillar(
                user_id=user.id,
                title=c.pillar.title,
                color=c.pillar.color,
                is_dsa="data structures" in c.pillar.title.lower() or c.pillar.title.lower() == "dsa",
            )
            db.add(pillar)
            db.flush()
        roadmap, _ = upsert(
            Roadmap,
            [Roadmap.external_id == spec.id],
            dict(spec.model_dump(exclude={"weeks", "id"}), external_id=spec.id, pillar_id=pillar.id),
        )
        for ws in spec.weeks:
            # CSV and Markdown may derive different stable IDs; week/day numbers are also canonical.
            week = db.scalar(
                select(Week).where(
                    Week.user_id == user.id, Week.roadmap_id == roadmap.id, Week.number == ws.number
                )
            )
            if week is None:
                week, _ = upsert(
                    Week,
                    [Week.roadmap_id == roadmap.id, Week.external_id == ws.id],
                    {"roadmap_id": roadmap.id, "external_id": ws.id, "number": ws.number, "title": ws.title},
                )
            elif mode == "update":
                week.title = ws.title
            for ds in ws.days:
                day = db.scalar(
                    select(Day).where(Day.user_id == user.id, Day.week_id == week.id, Day.number == ds.number)
                )
                if day is None:
                    day, _ = upsert(
                        Day,
                        [Day.week_id == week.id, Day.external_id == ds.id],
                        {"week_id": week.id, "external_id": ds.id, "number": ds.number, "title": ds.title},
                    )
                elif mode == "update":
                    day.title = ds.title
                for ts in ds.topics:
                    topic, created = upsert(
                        Topic,
                        [Topic.roadmap_id == roadmap.id, Topic.external_id == ts.id],
                        dict(
                            ts.model_dump(exclude={"id", "resources"}),
                            external_id=ts.id,
                            day_id=day.id,
                            roadmap_id=roadmap.id,
                        ),
                    )
                    created_topics += int(created)
                    updated_topics += int(not created and mode == "update")
                    for resource in ts.resources:
                        upsert(
                            Resource,
                            [Resource.topic_id == topic.id, Resource.url == resource.url],
                            dict(resource.model_dump(), pillar_id=pillar.id, topic_id=topic.id),
                        )
            if ws.assessment:
                a = ws.assessment
                assessment, _ = upsert(
                    Assessment,
                    [Assessment.week_id == week.id],
                    {
                        "week_id": week.id,
                        "title": f"Week {ws.number}: {ws.title}",
                        "passing_percentage": a.passing_percentage,
                        "objectives": a.objectives,
                    },
                )
                for q in a.questions:
                    upsert(
                        Question,
                        [Question.assessment_id == assessment.id, Question.external_id == q.id],
                        {
                            "assessment_id": assessment.id,
                            "external_id": q.id,
                            "question": q.question,
                            "max_marks": q.max_marks,
                        },
                    )
                for task in a.practical_tasks:
                    ident = task.id or slug(task.title)
                    upsert(
                        PracticalTask,
                        [PracticalTask.assessment_id == assessment.id, PracticalTask.external_id == ident],
                        dict(task.model_dump(exclude={"id"}), assessment_id=assessment.id, external_id=ident),
                    )
    summary.update(created_topics=created_topics, updated_topics=updated_topics, skipped_roadmaps=skipped)
    db.add(ImportBatch(user_id=user.id, filename=filename[:300], mode=mode, summary=summary))
    db.flush()
    return summary
