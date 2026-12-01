from typing import Literal
from pydantic import Field, field_validator, model_validator
from app.schemas.auth import Input
from app.schemas.content import Priority, safe_url


class ResourceSpec(Input):
    title: str = Field(min_length=1, max_length=300)
    url: str = Field(max_length=4000)
    type: Literal["documentation", "video", "article", "book", "course", "exercise", "repository"] = (
        "documentation"
    )
    _url = field_validator("url")(safe_url)


class TopicSpec(Input):
    id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=100000)
    estimated_minutes: int = Field(default=45, ge=1, le=1440)
    priority: Priority = "medium"
    difficulty: Priority = "medium"
    exercise: str = Field(default="", max_length=100000)
    resources: list[ResourceSpec] = Field(default_factory=list, max_length=100)


class DaySpec(Input):
    id: str = Field(min_length=1, max_length=200)
    number: int = Field(ge=1, le=1000)
    title: str = Field(min_length=1, max_length=300)
    topics: list[TopicSpec] = Field(default_factory=list, max_length=2000)


class QuestionSpec(Input):
    id: str = Field(min_length=1, max_length=200)
    question: str = Field(min_length=1, max_length=20000)
    max_marks: float = Field(default=2, gt=0, le=1000, allow_inf_nan=False)


class TaskSpec(Input):
    id: str | None = Field(default=None, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=100000)
    acceptance_criteria: list[str] = Field(default_factory=list, max_length=100)
    rubric: list[dict] = Field(default_factory=list, max_length=100)
    max_marks: float = Field(default=100, gt=0, le=10000, allow_inf_nan=False)


class AssessmentSpec(Input):
    passing_percentage: int = Field(default=80, ge=1, le=100)
    objectives: str = Field(default="", max_length=10000)
    questions: list[QuestionSpec] = Field(default_factory=list, max_length=1000)
    practical_tasks: list[TaskSpec] = Field(default_factory=list, max_length=100)


class WeekSpec(Input):
    id: str = Field(min_length=1, max_length=200)
    number: int = Field(ge=1, le=1000)
    title: str = Field(min_length=1, max_length=300)
    days: list[DaySpec] = Field(default_factory=list, max_length=100)
    assessment: AssessmentSpec | None = None


class RoadmapSpec(Input):
    id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=300)
    description: str = Field(default="", max_length=100000)
    estimated_minutes: int = Field(default=0, ge=0, le=1000000)
    objectives: list[str] = Field(default_factory=list, max_length=100)
    prerequisites: list[str] = Field(default_factory=list, max_length=100)
    source: str = Field(default="", max_length=2000)
    weeks: list[WeekSpec] = Field(min_length=1, max_length=1000)


class PillarSpec(Input):
    id: str = Field(min_length=1, max_length=200)
    title: str = Field(min_length=1, max_length=200)
    color: str = Field(default="#818CF8", pattern=r"^#[0-9a-fA-F]{6}$")


class Curriculum(Input):
    pillar: PillarSpec
    roadmap: RoadmapSpec


class ImportDocument(Input):
    schema_version: Literal[1] = 1
    curricula: list[Curriculum] = Field(min_length=1, max_length=50)

    @model_validator(mode="after")
    def unique_ids(self):
        def unique(values, location):
            if len(values) != len(set(values)):
                raise ValueError(f"Duplicate stable IDs or numbers at {location}")

        unique([c.roadmap.id for c in self.curricula], "roadmaps")
        total_topics = total_questions = 0
        for c in self.curricula:
            r = c.roadmap
            unique([w.id for w in r.weeks], f"{r.id}.weeks")
            unique([w.number for w in r.weeks], f"{r.id}.week_numbers")
            unique([t.id for w in r.weeks for d in w.days for t in d.topics], f"{r.id}.topics")
            for w in r.weeks:
                unique([d.id for d in w.days], f"{w.id}.days")
                unique([d.number for d in w.days], f"{w.id}.day_numbers")
                total_topics += sum(len(d.topics) for d in w.days)
                if w.assessment:
                    unique([q.id for q in w.assessment.questions], f"{w.id}.questions")
                    unique([t.id or t.title for t in w.assessment.practical_tasks], f"{w.id}.practical_tasks")
                    total_questions += len(w.assessment.questions)
        if total_topics > 20000 or total_questions > 10000:
            raise ValueError("Import exceeds 20,000 topics or 10,000 questions")
        return self
