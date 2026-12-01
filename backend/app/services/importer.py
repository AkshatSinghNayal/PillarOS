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
    uid,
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
    roadmap_ext_ids = list({c.roadmap.id for c in document.curricula})
    existing_by_ext = (
        {
            r.external_id: r
            for r in db.scalars(
                select(Roadmap).where(
                    Roadmap.user_id == user.id, Roadmap.external_id.in_(roadmap_ext_ids)
                )
            )
        }
        if roadmap_ext_ids
        else {}
    )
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
        existing = existing_by_ext.get(c.roadmap.id)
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

    user_pillars = list(db.scalars(select(Pillar).where(Pillar.user_id == user.id)))
    pillars_by_id = {p.id: p for p in user_pillars}
    pillars_by_title = {}
    for p in user_pillars:
        pillars_by_title.setdefault(p.title, p)

    roadmap_ext_ids = list({c.roadmap.id for c in document.curricula})
    roadmaps_by_ext = (
        {
            r.external_id: r
            for r in db.scalars(
                select(Roadmap).where(
                    Roadmap.user_id == user.id, Roadmap.external_id.in_(roadmap_ext_ids)
                )
            )
        }
        if roadmap_ext_ids
        else {}
    )

    active_roadmap_ids = [r.id for r in roadmaps_by_ext.values()] if mode != "skip" else []
    weeks_by_num = {}
    weeks_by_ext = {}
    days_by_num = {}
    days_by_ext = {}
    topics_by_ext = {}
    resources_by_topic_url = {}
    assessments_by_week = {}
    questions_by_ext = {}
    tasks_by_ext = {}

    if active_roadmap_ids:
        for w in db.scalars(
            select(Week).where(Week.user_id == user.id, Week.roadmap_id.in_(active_roadmap_ids))
        ):
            weeks_by_num[(w.roadmap_id, w.number)] = w
            weeks_by_ext[(w.roadmap_id, w.external_id)] = w
        for d in db.scalars(
            select(Day)
            .join(Week, Day.week_id == Week.id)
            .where(Day.user_id == user.id, Week.roadmap_id.in_(active_roadmap_ids))
        ):
            days_by_num[(d.week_id, d.number)] = d
            days_by_ext[(d.week_id, d.external_id)] = d
        for t in db.scalars(
            select(Topic).where(Topic.user_id == user.id, Topic.roadmap_id.in_(active_roadmap_ids))
        ):
            topics_by_ext[(t.roadmap_id, t.external_id)] = t
        for r in db.scalars(
            select(Resource)
            .join(Topic, Resource.topic_id == Topic.id)
            .where(Resource.user_id == user.id, Topic.roadmap_id.in_(active_roadmap_ids))
        ):
            resources_by_topic_url[(r.topic_id, r.url)] = r
        for a in db.scalars(
            select(Assessment)
            .join(Week, Assessment.week_id == Week.id)
            .where(Assessment.user_id == user.id, Week.roadmap_id.in_(active_roadmap_ids))
        ):
            assessments_by_week[a.week_id] = a
        for q in db.scalars(
            select(Question)
            .join(Assessment, Question.assessment_id == Assessment.id)
            .join(Week, Assessment.week_id == Week.id)
            .where(Question.user_id == user.id, Week.roadmap_id.in_(active_roadmap_ids))
        ):
            questions_by_ext[(q.assessment_id, q.external_id)] = q
        for pt in db.scalars(
            select(PracticalTask)
            .join(Assessment, PracticalTask.assessment_id == Assessment.id)
            .join(Week, Assessment.week_id == Week.id)
            .where(PracticalTask.user_id == user.id, Week.roadmap_id.in_(active_roadmap_ids))
        ):
            tasks_by_ext[(pt.assessment_id, pt.external_id)] = pt

    new_pillars = []
    new_roadmaps = []
    new_weeks = []
    new_days = []
    new_topics = []
    new_resources = []
    new_assessments = []
    new_questions = []
    new_tasks = []

    for c in document.curricula:
        spec = c.roadmap
        existing = roadmaps_by_ext.get(spec.id)
        if existing and mode == "skip":
            skipped += 1
            continue
        pillar = destination or (
            pillars_by_id.get(existing.pillar_id)
            if existing
            else pillars_by_title.get(c.pillar.title)
        )
        if pillar is None:
            pillar = Pillar(
                id=uid(),
                user_id=user.id,
                title=c.pillar.title,
                color=c.pillar.color,
                is_dsa="data structures" in c.pillar.title.lower() or c.pillar.title.lower() == "dsa",
            )
            new_pillars.append(pillar)
            pillars_by_id[pillar.id] = pillar
            pillars_by_title.setdefault(pillar.title, pillar)

        roadmap_values = dict(
            spec.model_dump(exclude={"weeks", "id"}), external_id=spec.id, pillar_id=pillar.id
        )
        if existing is None:
            roadmap = Roadmap(id=uid(), user_id=user.id, **roadmap_values)
            new_roadmaps.append(roadmap)
            roadmaps_by_ext[spec.id] = roadmap
        else:
            roadmap = existing
            if mode == "update":
                apply(roadmap, roadmap_values)

        for ws in spec.weeks:
            # CSV and Markdown may derive different stable IDs; week/day numbers are also canonical.
            week = weeks_by_num.get((roadmap.id, ws.number))
            if week is not None:
                if mode == "update":
                    week.title = ws.title
            else:
                week = weeks_by_ext.get((roadmap.id, ws.id))
                week_values = {
                    "roadmap_id": roadmap.id,
                    "external_id": ws.id,
                    "number": ws.number,
                    "title": ws.title,
                }
                if week is None:
                    week = Week(id=uid(), user_id=user.id, **week_values)
                    new_weeks.append(week)
                    weeks_by_num[(roadmap.id, ws.number)] = week
                    weeks_by_ext[(roadmap.id, ws.id)] = week
                elif mode == "update":
                    apply(week, week_values)

            for ds in ws.days:
                day = days_by_num.get((week.id, ds.number))
                if day is not None:
                    if mode == "update":
                        day.title = ds.title
                else:
                    day = days_by_ext.get((week.id, ds.id))
                    day_values = {
                        "week_id": week.id,
                        "external_id": ds.id,
                        "number": ds.number,
                        "title": ds.title,
                    }
                    if day is None:
                        day = Day(id=uid(), user_id=user.id, **day_values)
                        new_days.append(day)
                        days_by_num[(week.id, ds.number)] = day
                        days_by_ext[(week.id, ds.id)] = day
                    elif mode == "update":
                        apply(day, day_values)

                for ts in ds.topics:
                    topic = topics_by_ext.get((roadmap.id, ts.id))
                    topic_values = dict(
                        ts.model_dump(exclude={"id", "resources"}),
                        external_id=ts.id,
                        day_id=day.id,
                        roadmap_id=roadmap.id,
                    )
                    created = topic is None
                    if created:
                        topic = Topic(id=uid(), user_id=user.id, **topic_values)
                        new_topics.append(topic)
                        topics_by_ext[(roadmap.id, ts.id)] = topic
                    elif mode == "update":
                        apply(topic, topic_values)
                    created_topics += int(created)
                    updated_topics += int(not created and mode == "update")

                    for resource in ts.resources:
                        res = resources_by_topic_url.get((topic.id, resource.url))
                        res_values = dict(resource.model_dump(), pillar_id=pillar.id, topic_id=topic.id)
                        if res is None:
                            res = Resource(id=uid(), user_id=user.id, **res_values)
                            new_resources.append(res)
                            resources_by_topic_url[(topic.id, resource.url)] = res
                        elif mode == "update":
                            apply(res, res_values)

            if ws.assessment:
                a = ws.assessment
                assessment = assessments_by_week.get(week.id)
                assessment_values = {
                    "week_id": week.id,
                    "title": f"Week {ws.number}: {ws.title}",
                    "passing_percentage": a.passing_percentage,
                    "objectives": a.objectives,
                }
                if assessment is None:
                    assessment = Assessment(id=uid(), user_id=user.id, **assessment_values)
                    new_assessments.append(assessment)
                    assessments_by_week[week.id] = assessment
                elif mode == "update":
                    apply(assessment, assessment_values)

                for q in a.questions:
                    question = questions_by_ext.get((assessment.id, q.id))
                    question_values = {
                        "assessment_id": assessment.id,
                        "external_id": q.id,
                        "question": q.question,
                        "max_marks": q.max_marks,
                    }
                    if question is None:
                        question = Question(id=uid(), user_id=user.id, **question_values)
                        new_questions.append(question)
                        questions_by_ext[(assessment.id, q.id)] = question
                    elif mode == "update":
                        apply(question, question_values)

                for task in a.practical_tasks:
                    ident = task.id or slug(task.title)
                    pt = tasks_by_ext.get((assessment.id, ident))
                    task_values = dict(
                        task.model_dump(exclude={"id"}), assessment_id=assessment.id, external_id=ident
                    )
                    if pt is None:
                        pt = PracticalTask(id=uid(), user_id=user.id, **task_values)
                        new_tasks.append(pt)
                        tasks_by_ext[(assessment.id, ident)] = pt
                    elif mode == "update":
                        apply(pt, task_values)

    for batch in (
        new_pillars,
        new_roadmaps,
        new_weeks,
        new_days,
        new_topics,
        new_resources,
        new_assessments,
        new_questions,
        new_tasks,
    ):
        if batch:
            db.add_all(batch)
            db.flush()

    summary.update(created_topics=created_topics, updated_topics=updated_topics, skipped_roadmaps=skipped)
    db.add(ImportBatch(user_id=user.id, filename=filename[:300], mode=mode, summary=summary))
    db.flush()
    return summary
