from collections import Counter
from app.models.entities import Topic, Roadmap, Pillar
from app.services.common import rows


def topic_summary(topics):
    topics = [t for t in topics if not t.archived]
    counts = Counter(t.status for t in topics)
    return {
        "total": len(topics),
        "mastered": counts["MASTERED"],
        "learning": counts["LEARNING"],
        "revision_needed": counts["REVISION_NEEDED"],
        "not_started": counts["NOT_STARTED"],
        "percentage": round(counts["MASTERED"] / len(topics) * 100, 1) if topics else 0,
    }


def active_topics(db, user):
    active_pillars = {p.id for p in rows(db, Pillar, user) if not p.archived}
    active_roadmaps = {r.id for r in rows(db, Roadmap, user) if r.pillar_id in active_pillars}
    return [t for t in rows(db, Topic, user) if t.roadmap_id in active_roadmaps and not t.archived]


def current_weeks(db, user):
    """Earliest week containing active, unmastered topics for each pillar."""
    from app.models.entities import Week, Day

    roadmaps = {r.id: r for r in rows(db, Roadmap, user)}
    weeks = {w.id: w for w in rows(db, Week, user)}
    days = {d.id: d for d in rows(db, Day, user)}
    result = {}
    for topic in active_topics(db, user):
        if topic.status == "MASTERED":
            continue
        week = weeks[days[topic.day_id].week_id]
        pillar = roadmaps[topic.roadmap_id].pillar_id
        previous = result.get(pillar)
        if previous is None or week.number < previous["number"]:
            result[pillar] = {
                "id": week.id,
                "number": week.number,
                "title": week.title,
                "roadmap_id": week.roadmap_id,
            }
    return result
