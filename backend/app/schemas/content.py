from typing import Literal
from pydantic import Field, field_validator
from app.schemas.auth import Input

Priority = Literal["low", "medium", "high"]
Status = Literal["NOT_STARTED", "LEARNING", "REVISION_NEEDED", "MASTERED"]


def safe_url(value: str) -> str:
    from urllib.parse import urlsplit

    parsed = urlsplit(value)
    if parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password:
        raise ValueError("Only HTTP/HTTPS URLs without embedded credentials are allowed")
    return value


class PillarInput(Input):
    title: str = Field(min_length=1, max_length=200)
    color: str = Field(default="#818CF8", pattern=r"^#[0-9a-fA-F]{6}$")
    icon: str = Field(default="Layers", max_length=40)
    priority: Priority = "medium"
    weekly_target: int = Field(default=120, ge=0, le=10080)
    position: int = Field(default=0, ge=0)
    archived: bool = False
    is_dsa: bool = False
    remarks: str = Field(default="", max_length=100000)


class RoadmapInput(Input):
    pillar_id: str
    external_id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=100000)
    objectives: list[str] = Field(default_factory=list, max_length=100)
    prerequisites: list[str] = Field(default_factory=list, max_length=100)
    estimated_minutes: int = Field(default=0, ge=0, le=1000000)
    source: str = Field(default="", max_length=2000)


class WeekInput(Input):
    roadmap_id: str
    external_id: str = Field(min_length=1, max_length=200)
    number: int = Field(ge=1, le=1000)
    title: str = Field(min_length=1, max_length=300)


class DayInput(Input):
    week_id: str
    external_id: str = Field(min_length=1, max_length=200)
    number: int = Field(ge=1, le=1000)
    title: str = Field(min_length=1, max_length=300)


class TopicInput(Input):
    day_id: str
    external_id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=100000)
    estimated_minutes: int = Field(default=45, ge=1, le=1440)
    priority: Priority = "medium"
    difficulty: Priority = "medium"
    exercise: str = Field(default="", max_length=100000)


class TopicPatch(Input):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    description: str | None = Field(default=None, max_length=100000)
    exercise: str | None = Field(default=None, max_length=100000)
    remarks: str | None = Field(default=None, max_length=100000)
    status: Status | None = None
    bookmarked: bool | None = None
    archived: bool | None = None
    estimated_minutes: int | None = Field(default=None, ge=1, le=1440)
    priority: Priority | None = None
    difficulty: Priority | None = None


class ResourceInput(Input):
    pillar_id: str
    topic_id: str | None = None
    title: str = Field(min_length=1, max_length=300)
    url: str = Field(max_length=4000)
    type: Literal["documentation", "video", "article", "book", "course", "exercise", "repository"] = (
        "documentation"
    )
    estimated_minutes: int = Field(default=0, ge=0, le=100000)
    remarks: str = Field(default="", max_length=100000)
    bookmarked: bool = False
    completed: bool = False
    _url = field_validator("url")(safe_url)


class ResourcePatch(Input):
    completed: bool | None = None
    bookmarked: bool | None = None
    remarks: str | None = Field(default=None, max_length=100000)


class NoteInput(Input):
    title: str = Field(min_length=1, max_length=300)
    body: str = Field(default="", max_length=200000)
    pinned: bool = False
    target_type: Literal["pillar", "topic", "session", "question", "practical", "plan"] | None = None
    target_id: str | None = None


class Confirmation(Input):
    confirmation: Literal["DELETE"]
