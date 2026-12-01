import json
from datetime import datetime, timedelta, timezone, date
from pathlib import Path
import jwt
from app.core.config import settings
from app.models.entities import FocusInterval
from conftest import register, Client


def payload(client, c, **extra):
    return {
        "pillar_id": c["pillar_id"],
        "roadmap_id": c["roadmap_id"],
        "topic_ids": [c["topic"]["id"]],
        "title": "Processes",
        "date": client.get("/api/v1/dashboard").json()["today"],
        "start_time": "09:00",
        "planned_minutes": 45,
        **extra,
    }


def make_session(client, c, **extra):
    r = client.post("/api/v1/sessions", json=payload(client, c, **extra))
    assert r.status_code == 201, r.text
    return r.json()


def test_auth_refresh_revoke(client, account):
    assert "password_hash" not in account
    old = client.cookies.get("refresh")
    assert client.get("/api/v1/users/me").status_code == 200
    assert client.post("/api/v1/auth/refresh").status_code == 200
    assert client.cookies.get("refresh") != old
    assert client.post("/api/v1/auth/logout").status_code == 200
    assert client.get("/api/v1/users/me").status_code == 401


def test_expiry_refresh_replay(client, account):
    token = jwt.decode(
        client.cookies.get("access"), settings().jwt_secret, algorithms=["HS256"], audience="pillaros"
    )
    token["exp"] = datetime.now(timezone.utc) - timedelta(minutes=1)
    client.cookies.set(
        "access",
        jwt.encode(token, settings().jwt_secret, algorithm="HS256"),
        domain="testserver.local",
        path="/",
    )
    assert client.get("/api/v1/users/me").status_code == 401
    old = client.cookies.get("refresh")
    assert client.post("/api/v1/auth/refresh").status_code == 200
    client.cookies.set("refresh", old, domain="testserver.local", path="/")
    assert client.post("/api/v1/auth/refresh").status_code == 401


def test_csrf_and_origin(client, account):
    assert (
        client.post("/api/v1/pillars", json={"title": "OS"}, headers={"x-csrf-token": "wrong"}).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/pillars", json={"title": "OS"}, headers={"origin": "https://evil.example"}
        ).status_code
        == 403
    )


def test_cross_user_isolation(client, curriculum):
    with Client(client.app) as other:
        register(other, "other@example.com")
        assert other.get("/api/v1/roadmaps/" + curriculum["roadmap_id"]).status_code == 404
        assert (
            other.patch(
                "/api/v1/topics/" + curriculum["topic"]["id"], json={"status": "MASTERED"}
            ).status_code
            == 404
        )
        assert other.post("/api/v1/sessions", json=payload(client, curriculum)).status_code == 404
        assert (
            other.post("/api/v1/revisions", json={"topic_id": curriculum["topic"]["id"]}).status_code == 404
        )
        assert other.get("/api/v1/pillars").json() == []


def test_manual_hierarchy_and_mastery(client, account):
    p = client.post("/api/v1/pillars", json={"title": "Python"}).json()
    r = client.post(
        "/api/v1/roadmaps", json={"pillar_id": p["id"], "external_id": "py", "title": "Python"}
    ).json()
    w = client.post(
        "/api/v1/weeks", json={"roadmap_id": r["id"], "external_id": "w1", "number": 1, "title": "Core"}
    ).json()
    d = client.post(
        "/api/v1/days", json={"week_id": w["id"], "external_id": "d1", "number": 1, "title": "Objects"}
    ).json()
    t = client.post(
        "/api/v1/topics", json={"day_id": d["id"], "external_id": "objects", "title": "Object model"}
    ).json()
    assert client.patch("/api/v1/topics/" + t["id"], json={"status": "MASTERED"}).status_code == 200
    assert client.get("/api/v1/pillars").json()[0]["progress"]["percentage"] == 100
    client.patch("/api/v1/topics/" + t["id"], json={"archived": True})
    assert client.get("/api/v1/dashboard").json()["progress"]["total"] == 0


def test_import_duplicate_preserves_progress(client, curriculum):
    tid = curriculum["topic"]["id"]
    client.patch("/api/v1/topics/" + tid, json={"status": "MASTERED", "remarks": "My explanation"})
    assert (
        client.post(
            "/api/v1/imports/confirm",
            files={"file": ("roadmap.json", curriculum["content"])},
            data={"mode": "create"},
        ).status_code
        == 409
    )
    value = json.loads(curriculum["content"])
    value["roadmap"]["weeks"][0]["days"][0]["topics"][0]["title"] = "Updated lifecycle"
    r = client.post(
        "/api/v1/imports/confirm",
        files={"file": ("roadmap.json", json.dumps(value))},
        data={"mode": "update"},
    )
    assert r.status_code == 200, r.text
    topics = client.get("/api/v1/topics").json()
    assert len(topics) == 2
    t = next(t for t in topics if t["id"] == tid)
    assert (t["title"], t["status"], t["remarks"]) == ("Updated lifecycle", "MASTERED", "My explanation")


def test_csv_markdown_and_atomic_invalid_import(client, account):
    examples = Path(__file__).parents[2] / "examples"
    for name in ["roadmap.csv", "assessment.csv", "roadmap.md"]:
        r = client.post(
            "/api/v1/imports/confirm",
            files={"file": (name, (examples / name).read_bytes())},
            data={"mode": "merge"},
        )
        assert r.status_code == 200, r.text
    before = len(client.get("/api/v1/topics").json())
    value = json.loads((examples / "roadmap.json").read_text())
    value["roadmap"]["weeks"][0]["days"][0]["topics"][0]["resources"][0]["url"] = "javascript:alert(1)"
    assert (
        client.post("/api/v1/imports/confirm", files={"file": ("bad.json", json.dumps(value))}).status_code
        == 422
    )
    assert len(client.get("/api/v1/topics").json()) == before


def test_import_limits_and_ids(client, curriculum):
    assert (
        client.post(
            "/api/v1/imports/preview", files={"file": ("big.json", b" " * (2 * 1024 * 1024 + 1))}
        ).status_code
        == 413
    )
    v = json.loads(curriculum["content"])
    topics = v["roadmap"]["weeks"][0]["days"][0]["topics"]
    topics.append(topics[0])
    assert (
        client.post("/api/v1/imports/preview", files={"file": ("duplicate.json", json.dumps(v))}).status_code
        == 422
    )


def test_overlap_completion_idempotency(client, curriculum):
    a = make_session(client, curriculum)
    b = make_session(client, curriculum, start_time="09:15")
    assert b["warnings"]
    path = f"/api/v1/sessions/{a['id']}/action"
    r = client.post(
        path,
        json={
            "action": "complete",
            "topic_status": "MASTERED",
            "manual_minutes": 30,
            "confirm_manual_time": True,
        },
    )
    assert r.status_code == 200, r.text
    assert r.json()["actual_seconds"] == 1800
    client.post(path, json={"action": "complete", "manual_minutes": 30, "confirm_manual_time": True})
    stats = client.get("/api/v1/dashboard").json()
    assert stats["today_minutes"] == 30 and stats["progress"]["mastered"] == 1
    assert client.delete(f"/api/v1/sessions/{a['id']}").status_code == 409


def test_planned_time_not_actual(client, curriculum):
    a = make_session(client, curriculum)
    client.post(f"/api/v1/sessions/{a['id']}/action", json={"action": "complete"})
    stats = client.get("/api/v1/dashboard").json()
    assert stats["today_minutes"] == 0 and stats["progress"]["mastered"] == 0


def test_focus_pause_resume_and_one_timer(client, curriculum, db):
    a, b = make_session(client, curriculum), make_session(client, curriculum, start_time="10:00")
    path = f"/api/v1/sessions/{a['id']}/action"
    assert client.post(path, json={"action": "start"}).status_code == 200
    assert client.post(f"/api/v1/sessions/{b['id']}/action", json={"action": "start"}).status_code == 409
    with db() as s:
        i = s.query(FocusInterval).filter(FocusInterval.ended_at.is_(None)).one()
        i.started_at = datetime.now(timezone.utc) - timedelta(minutes=10)
        s.commit()
    assert client.get("/api/v1/focus").json()["session"]["id"] == a["id"]
    paused = client.post(path, json={"action": "pause"}).json()
    assert 599 <= paused["actual_seconds"] <= 602
    assert client.get("/api/v1/focus").json()["active_since"] is None
    assert client.post(path, json={"action": "resume"}).status_code == 200
    assert client.post(path, json={"action": "complete"}).status_code == 200
    with db() as s:
        assert s.query(FocusInterval).count() == 2
        assert s.query(FocusInterval).filter(FocusInterval.ended_at.is_(None)).count() == 0


def test_dsa_budget_override(client, curriculum):
    p = client.get("/api/v1/pillars").json()[0]
    values = {
        k: p[k]
        for k in (
            "title",
            "color",
            "icon",
            "priority",
            "weekly_target",
            "position",
            "archived",
            "is_dsa",
            "remarks",
        )
    }
    values["is_dsa"] = True
    client.patch("/api/v1/pillars/" + p["id"], json=values)
    a = make_session(client, curriculum)
    client.post(
        f"/api/v1/sessions/{a['id']}/action",
        json={"action": "complete", "manual_minutes": 45, "confirm_manual_time": True},
    )
    b = make_session(client, curriculum, start_time="10:00")
    path = f"/api/v1/sessions/{b['id']}/action"
    assert client.post(path, json={"action": "start"}).status_code == 409
    r = client.post(path, json={"action": "start", "budget_override": True})
    assert r.status_code == 200 and r.json()["budget_override"]


def test_assessment_score_history_revisions(client, curriculum):
    assessment = client.get("/api/v1/assessments").json()[0]
    attempt = client.post(f"/api/v1/assessments/{assessment['id']}/attempts", json={}).json()
    aid = attempt["id"]
    a, b = attempt["answers"]
    assert client.patch(f"/api/v1/attempts/{aid}/answers/{a['id']}", json={"rating": 2}).status_code == 409
    client.patch(
        f"/api/v1/attempts/{aid}/answers/{a['id']}",
        json={"body": "A program is passive; a process executes it."},
    )
    client.post(f"/api/v1/attempts/{aid}/evaluate")
    for answer in (a, b):
        client.patch(f"/api/v1/attempts/{aid}/answers/{answer['id']}", json={"rating": 2})
    r = client.post(f"/api/v1/attempts/{aid}/submit", json={"revise_weak": True}).json()
    assert r["summary"]["earned"] == 2 and r["summary"]["maximum"] == 6
    assert r["summary"]["percentage"] == 33.33 and not r["summary"]["passed"]
    assert len(client.get("/api/v1/revisions").json()) == 1
    assert (
        client.patch(f"/api/v1/attempts/{aid}/answers/{a['id']}", json={"body": "changed"}).status_code == 409
    )
    retry = client.post(f"/api/v1/assessments/{assessment['id']}/attempts", json={"weak_from": aid}).json()
    assert len(retry["answers"]) == 1
    assert (
        client.get(f"/api/v1/attempts/{aid}").json()["answers"][0]["body"]
        == "A program is passive; a process executes it."
    )


def test_fifty_questions(client, curriculum):
    v = json.loads(curriculum["content"])
    v["roadmap"]["id"] = "fifty-question-roadmap"
    v["roadmap"]["weeks"][0]["assessment"]["questions"] = [
        {"id": f"q{i}", "question": f"Question {i}?", "max_marks": 2} for i in range(50)
    ]
    r = client.post("/api/v1/imports/confirm", files={"file": ("50.json", json.dumps(v))})
    assert r.status_code == 200, r.text
    a = next(a for a in client.get("/api/v1/assessments").json() if a["question_count"] == 50)
    attempt = client.post(f"/api/v1/assessments/{a['id']}/attempts", json={}).json()
    assert len(attempt["answers"]) == 50
    client.post(f"/api/v1/attempts/{attempt['id']}/evaluate")
    r = client.post(f"/api/v1/attempts/{attempt['id']}/submit", json={}).json()
    assert r["summary"]["maximum"] == 100 and r["summary"]["earned"] == 0


def test_revision_schedule_and_dedup(client, curriculum):
    body = {"topic_id": curriculum["topic"]["id"]}
    a = client.post("/api/v1/revisions", json=body).json()
    assert client.post("/api/v1/revisions", json=body).json()["id"] == a["id"]
    path = f"/api/v1/revisions/{a['id']}/review"
    assert client.post(path, json={"feedback": "Good"}).json()["stage"] == 1
    assert client.post(path, json={"feedback": "Difficult"}).json()["stage"] == 1
    easy = client.post(path, json={"feedback": "Easy"}).json()
    today = date.fromisoformat(client.get("/api/v1/dashboard").json()["today"])
    assert easy["stage"] == 3 and date.fromisoformat(easy["next_due"]) == today + timedelta(days=15)
    assert client.post(path, json={"feedback": "Forgot"}).json()["stage"] == 0
    assert len(client.get(f"/api/v1/revisions/{a['id']}/history").json()) == 4


def test_timezone_midnight_split(client, curriculum, db):
    a = make_session(client, curriculum)
    with db() as s:
        s.add(
            FocusInterval(
                user_id=a["user_id"],
                session_id=a["id"],
                started_at=datetime(2026, 11, 1, 18, 0, tzinfo=timezone.utc),
                ended_at=datetime(2026, 11, 1, 19, 0, tzinfo=timezone.utc),
            )
        )
        s.commit()
    stats = client.get("/api/v1/analytics?start=2026-11-01&end=2026-11-02").json()
    assert [d["actual"] for d in stats["daily"]] == [30, 30]
    assert stats["total_minutes"] == 60


def test_schedule_deterministic(client, curriculum):
    body = {
        "date": client.get("/api/v1/dashboard").json()["today"],
        "pillar_ids": [curriculum["pillar_id"]],
        "available_minutes": 60,
        "break_minutes": 10,
    }
    r = client.post("/api/v1/plans/suggest", json=body)
    assert r.status_code == 200, r.text
    assert r.json() == client.post("/api/v1/plans/suggest", json=body).json()
    assert sum(s["planned_minutes"] for s in r.json()["sessions"]) <= 60


def test_backup_restore_idempotent_private(client, curriculum):
    make_session(client, curriculum)
    note = client.post("/api/v1/notes", json={"title": "Important", "body": "## Personal notes"}).json()
    backup = client.get("/api/v1/exports/backup").content
    assert "refresh_tokens" not in json.loads(backup)["tables"] and "password_hash" not in backup.decode()
    assert (
        client.post("/api/v1/exports/restore/preview", files={"file": ("backup.json", backup)}).status_code
        == 200
    )
    with Client(client.app) as other:
        register(other, "restore@example.com")
        r = other.post("/api/v1/exports/restore", files={"file": ("backup.json", backup)})
        assert r.status_code == 200, r.text
        assert r.json()["created"] > 0 and len(other.get("/api/v1/topics").json()) == 2
        assert other.get("/api/v1/notes").json()[0]["id"] != note["id"]
        assert (
            other.post("/api/v1/exports/restore", files={"file": ("backup.json", backup)}).json()["created"]
            == 0
        )
    assert client.get("/api/v1/notes").json()[0]["id"] == note["id"]


def test_password_change_revokes(client, account):
    old = client.cookies.get("access")
    assert (
        client.post(
            "/api/v1/users/password",
            json={"current_password": "a-strong-password-123", "new_password": "new-strong-password-456"},
        ).status_code
        == 200
    )
    with Client(client.app) as stale:
        stale.cookies.set("access", old)
        assert stale.get("/api/v1/users/me").status_code == 401


def test_resources_and_note_target_safety(client, curriculum):
    assert (
        client.post(
            "/api/v1/resources",
            json={"pillar_id": curriculum["pillar_id"], "title": "Unsafe", "url": "javascript:alert(1)"},
        ).status_code
        == 422
    )
    assert (
        client.post(
            "/api/v1/notes", json={"title": "Bad target", "target_type": "topic", "target_id": "missing"}
        ).status_code
        == 404
    )


def test_batch_schedule_is_atomic(client, curriculum):
    valid = payload(client, curriculum)
    invalid = dict(valid, pillar_id="unknown-pillar")
    response = client.post("/api/v1/sessions/batch", json={"sessions": [valid, invalid]})
    assert response.status_code == 404
    assert client.get("/api/v1/sessions").json() == []
    response = client.post(
        "/api/v1/sessions/batch", json={"sessions": [valid, dict(valid, start_time="10:00")]}
    )
    assert response.status_code == 201 and len(response.json()) == 2


def test_canonical_export_round_trip(client, curriculum):
    exported = client.get("/api/v1/exports/roadmaps/" + curriculum["roadmap_id"])
    assert exported.status_code == 200
    from app.services.importer import parse_document

    canonical = parse_document("export.json", exported.content)
    assert len(canonical.curricula[0].roadmap.weeks[0].assessment.questions) == 2
    assert canonical.curricula[0].roadmap.weeks[0].days[0].topics[0].id == "os-process-lifecycle"
    assert client.get("/api/v1/imports/examples/roadmap.json").status_code == 200


def test_invalid_backup_never_writes_partial_records(client, curriculum):
    content = client.get("/api/v1/exports/backup").json()
    before = len(client.get("/api/v1/topics").json())
    content["tables"]["topics"][0]["day_id"] = "missing-id"
    response = client.post("/api/v1/exports/restore", files={"file": ("invalid.json", json.dumps(content))})
    assert response.status_code == 422
    assert len(client.get("/api/v1/topics").json()) == before


def test_practical_scores_are_separate_and_bounded(client, curriculum):
    a = client.get("/api/v1/assessments").json()[0]
    attempt = client.post(f"/api/v1/assessments/{a['id']}/attempts", json={}).json()
    task = attempt["practicals"][0]
    endpoint = f"/api/v1/attempts/{attempt['id']}/practicals/{task['id']}"
    assert client.put(endpoint, json={"earned_marks": 101}).status_code == 422
    assert (
        client.put(
            endpoint,
            json={
                "earned_marks": 75,
                "completed": True,
                "repository_url": "https://github.com/example/simulator",
                "notes": "Tested FCFS",
            },
        ).status_code
        == 200
    )
    client.post(f"/api/v1/attempts/{attempt['id']}/evaluate")
    result = client.post(f"/api/v1/attempts/{attempt['id']}/submit", json={}).json()["summary"]
    assert result["earned"] == 0 and result["maximum"] == 6
    assert result["practical_earned"] == 75 and result["practical_maximum"] == 100


def test_focus_notes_can_save_during_timer(client, curriculum):
    session = make_session(client, curriculum)
    client.post(f"/api/v1/sessions/{session['id']}/action", json={"action": "start"})
    response = client.patch(
        f"/api/v1/sessions/{session['id']}/remarks", json={"remarks": "## A useful observation"}
    )
    assert response.status_code == 200 and response.json()["remarks"] == "## A useful observation"


def test_profile_timezone_validation_and_account_delete(client, account):
    response = client.patch(
        "/api/v1/users/me", json={"display_name": "Student", "timezone": "Invalid/Timezone"}
    )
    assert response.status_code == 422
    assert (
        client.request(
            "DELETE", "/api/v1/users/me", json={"password": "wrong", "confirmation": "DELETE MY ACCOUNT"}
        ).status_code
        == 400
    )


def test_invalid_token_type_and_signature(client, account):
    token = jwt.decode(
        client.cookies.get("access"), settings().jwt_secret, algorithms=["HS256"], audience="pillaros"
    )
    for signing_secret, token_type in [
        (settings().jwt_secret, "refresh"),
        ("a-different-signing-secret-over-32-characters", "access"),
    ]:
        token["type"] = token_type
        client.cookies.set(
            "access",
            jwt.encode(token, signing_secret, algorithm="HS256"),
            domain="testserver.local",
            path="/",
        )
        assert client.get("/api/v1/users/me").status_code == 401


def test_database_enforces_one_open_interval(client, curriculum, db):
    import pytest
    from sqlalchemy.exc import IntegrityError

    a = make_session(client, curriculum)
    b = make_session(client, curriculum, start_time="10:00")
    with db() as session:
        session.add(FocusInterval(user_id=a["user_id"], session_id=a["id"]))
        session.commit()
        session.add(FocusInterval(user_id=a["user_id"], session_id=b["id"]))
        with pytest.raises(IntegrityError):
            session.commit()


def test_cross_user_attempt_and_resource_isolation(client, curriculum):
    assessment = client.get("/api/v1/assessments").json()[0]
    attempt = client.post(f"/api/v1/assessments/{assessment['id']}/attempts", json={}).json()
    resource = client.get("/api/v1/resources").json()[0]
    with Client(client.app) as other:
        register(other, "private@example.com")
        assert other.get("/api/v1/attempts/" + attempt["id"]).status_code == 404
        assert (
            other.patch(
                f"/api/v1/attempts/{attempt['id']}/answers/{attempt['answers'][0]['id']}",
                json={"body": "No access"},
            ).status_code
            == 404
        )
        assert other.patch("/api/v1/resources/" + resource["id"], json={"completed": True}).status_code == 404


def test_import_merge_skip_and_history_snapshot(client, curriculum):
    assessment = client.get("/api/v1/assessments").json()[0]
    attempt = client.post(f"/api/v1/assessments/{assessment['id']}/attempts", json={}).json()
    original = attempt["answers"][0]["prompt"]
    document = json.loads(curriculum["content"])
    document["roadmap"]["weeks"][0]["assessment"]["questions"][0]["question"] = "A different question?"
    for mode in ("merge", "skip"):
        r = client.post(
            "/api/v1/imports/confirm",
            files={"file": ("roadmap.json", json.dumps(document))},
            data={"mode": mode},
        )
        assert r.status_code == 200
    assert client.get("/api/v1/topics").json()[0]["title"] == curriculum["topic"]["title"]
    client.post(
        "/api/v1/imports/confirm",
        files={"file": ("roadmap.json", json.dumps(document))},
        data={"mode": "update"},
    )
    assert client.get("/api/v1/attempts/" + attempt["id"]).json()["answers"][0]["prompt"] == original


def test_timezone_dst_split_uses_elapsed_seconds(client, curriculum, db):
    from app.models.entities import User

    a = make_session(client, curriculum)
    with db() as session:
        user = session.get(User, a["user_id"])
        user.timezone = "America/New_York"
        # 01:30 EDT to 01:30 EST is a real hour across the autumn fold.
        session.add(
            FocusInterval(
                user_id=a["user_id"],
                session_id=a["id"],
                started_at=datetime(2026, 11, 1, 5, 30, tzinfo=timezone.utc),
                ended_at=datetime(2026, 11, 1, 6, 30, tzinfo=timezone.utc),
            )
        )
        session.commit()
    result = client.get("/api/v1/analytics?start=2026-11-01&end=2026-11-01").json()
    assert result["today"] and result["total_minutes"] == 60


def test_deleting_curriculum_cleans_linked_notes(client, curriculum):
    client.post(
        "/api/v1/notes",
        json={
            "title": "Linked note",
            "body": "Process explanation",
            "target_type": "topic",
            "target_id": curriculum["topic"]["id"],
        },
    )
    client.post("/api/v1/notes", json={"title": "Standalone", "body": "Retain me"})
    response = client.request(
        "DELETE", "/api/v1/roadmaps/" + curriculum["roadmap_id"], json={"confirmation": "DELETE"}
    )
    assert response.status_code == 200
    notes = client.get("/api/v1/notes").json()
    assert len(notes) == 1 and notes[0]["title"] == "Standalone"


def test_plan_suggestions_leave_existing_time_blocks_clear(client, curriculum):
    make_session(client, curriculum, start_time="09:00")
    body = {
        "date": client.get("/api/v1/dashboard").json()["today"],
        "pillar_ids": [curriculum["pillar_id"]],
        "start_time": "09:00",
        "available_minutes": 120,
        "break_minutes": 10,
    }
    result = client.post("/api/v1/plans/suggest", json=body)
    assert result.status_code == 200
    assert result.json()["sessions"][0]["start_time"] == "09:55"


def test_active_week_is_derived_from_pending_topics(client, curriculum):
    pillar = client.get("/api/v1/pillars").json()[0]
    assert pillar["active_week"]["number"] == 1
    for topic in client.get("/api/v1/topics").json():
        client.patch("/api/v1/topics/" + topic["id"], json={"status": "MASTERED"})
    assert client.get("/api/v1/dashboard").json()["pillars"][0]["active_week"] is None


def test_large_multi_pillar_import_and_backup_restore(client, account):
    document = {
        "schema_version": 1,
        "curricula": [
            {
                "pillar": {"id": f"pillar-{p}", "title": f"Pillar {p}", "color": "#818CF8"},
                "roadmap": {
                    "id": f"roadmap-{p}",
                    "title": f"Roadmap {p}",
                    "weeks": [
                        {
                            "id": f"p{p}-w{w}",
                            "number": w,
                            "title": f"Week {w}",
                            "days": [
                                {
                                    "id": f"p{p}-w{w}-d{d}",
                                    "number": d,
                                    "title": f"Day {d}",
                                    "topics": [
                                        {
                                            "id": f"p{p}-w{w}-d{d}-t1",
                                            "title": f"Topic {p}-{w}-{d}",
                                            "estimated_minutes": 60,
                                            "resources": [
                                                {
                                                    "title": "Reference",
                                                    "url": f"https://example.com/{p}/{w}/{d}",
                                                    "type": "documentation",
                                                }
                                            ],
                                        }
                                    ],
                                }
                                for d in range(1, 7)
                            ],
                            "assessment": {
                                "passing_percentage": 80,
                                "questions": [
                                    {
                                        "id": f"p{p}-w{w}-q{q}",
                                        "question": f"Question {p}.{w}.{q}?",
                                        "max_marks": 2,
                                    }
                                    for q in range(1, 51)
                                ],
                                "practical_tasks": [
                                    {
                                        "id": f"p{p}-w{w}-task",
                                        "title": f"Task {p}.{w}",
                                        "max_marks": 100,
                                        "rubric": [{"category": "Design", "max_marks": 100}],
                                    }
                                ],
                            },
                        }
                        for w in range(1, 9)
                    ],
                },
            }
            for p in range(1, 6)
        ],
    }
    payload = json.dumps(document).encode("utf-8")

    preview_res = client.post(
        "/api/v1/imports/preview",
        files={"file": ("multi-pillar.json", payload, "application/json")},
    )
    assert preview_res.status_code == 200, preview_res.text
    assert preview_res.json()["summary"] == {
        "pillars": 5,
        "roadmaps": 5,
        "weeks": 40,
        "days": 240,
        "topics": 240,
        "questions": 2000,
        "practical_tasks": 40,
        "conflicts": [],
    }

    create_res = client.post(
        "/api/v1/imports/confirm",
        files={"file": ("multi-pillar.json", payload, "application/json")},
        data={"mode": "create"},
    )
    assert create_res.status_code == 200, create_res.text
    assert create_res.json()["created_topics"] == 240

    merge_res = client.post(
        "/api/v1/imports/confirm",
        files={"file": ("multi-pillar.json", payload, "application/json")},
        data={"mode": "merge"},
    )
    assert merge_res.status_code == 200, merge_res.text
    assert merge_res.json()["created_topics"] == 0 and merge_res.json()["updated_topics"] == 0

    update_res = client.post(
        "/api/v1/imports/confirm",
        files={"file": ("multi-pillar.json", payload, "application/json")},
        data={"mode": "update"},
    )
    assert update_res.status_code == 200, update_res.text
    assert update_res.json()["updated_topics"] == 240

    skip_res = client.post(
        "/api/v1/imports/confirm",
        files={"file": ("multi-pillar.json", payload, "application/json")},
        data={"mode": "skip"},
    )
    assert skip_res.status_code == 200, skip_res.text
    assert skip_res.json()["skipped_roadmaps"] == 5

    backup = client.get("/api/v1/exports/backup")
    assert backup.status_code == 200, backup.text
    with Client(client.app) as other:
        register(other, "bulk-restore@example.com")
        restore_res = other.post(
            "/api/v1/exports/restore",
            files={"file": ("backup.json", backup.content, "application/json")},
        )
        assert restore_res.status_code == 200, restore_res.text
        assert restore_res.json()["created"] > 2000
        assert len(other.get("/api/v1/topics?limit=1000").json()) == 240
        assert (
            other.post(
                "/api/v1/exports/restore",
                files={"file": ("backup.json", backup.content, "application/json")},
            ).json()["created"]
            == 0
        )
