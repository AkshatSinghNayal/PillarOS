from datetime import date
from typing import Literal
from pydantic import Field, model_validator
from app.schemas.auth import Input
from app.schemas.content import Priority, Status


class SessionInput(Input):
    pillar_id: str
    roadmap_id: str | None = None
    topic_ids: list[str] = Field(default_factory=list, max_length=100)
    title: str = Field(min_length=1, max_length=300)
    date: date
    start_time: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    planned_minutes: int = Field(ge=1, le=720)
    priority: Priority = "medium"
    remarks: str = Field(default="", max_length=100000)
    position: int = Field(default=0, ge=0)

    @model_validator(mode="after")
    def within_day(self):
        h, m = map(int, self.start_time.split(":"))
        if h * 60 + m + self.planned_minutes > 1440:
            raise ValueError("A planned session must finish within its selected day")
        if len(self.topic_ids) != len(set(self.topic_ids)):
            raise ValueError("Linked topic IDs must be unique")
        return self


class SessionAction(Input):
    action: Literal["start", "pause", "resume", "complete", "skip"]
    topic_status: Status | None = None
    manual_minutes: int = Field(default=0, ge=0, le=720)
    confirm_manual_time: bool = False
    budget_override: bool = False

    @model_validator(mode="after")
    def manual_confirm(self):
        if self.manual_minutes and (not self.confirm_manual_time or self.action != "complete"):
            raise ValueError("Manual time requires explicit confirmation when completing")
        if self.topic_status and self.action != "complete":
            raise ValueError("Topic status may only be selected on completion")
        return self


class SuggestionInput(Input):
    date: date
    start_time: str = Field(default="09:00", pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    available_minutes: int = Field(default=240, ge=15, le=720)
    pillar_ids: list[str] = Field(min_length=1, max_length=100)
    max_dsa_minutes: int = Field(default=45, ge=0, le=480)
    break_minutes: int = Field(default=10, ge=0, le=60)
    include_revisions: bool = True


class PlanInput(Input):
    remarks: str = Field(default="", max_length=100000)


class SessionOrder(Input):
    ids: list[str] = Field(max_length=100)
