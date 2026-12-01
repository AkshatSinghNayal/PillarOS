from datetime import date, datetime, timezone
from uuid import uuid4
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column
from app.db.session import Base


def uid() -> str:
    return str(uuid4())


def now() -> datetime:
    return datetime.now(timezone.utc)


class Identity:
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)


class Owned(Identity):
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)


class User(Identity, Base):
    __tablename__ = "users"
    email: Mapped[str] = mapped_column(String(254), unique=True)
    display_name: Mapped[str] = mapped_column(String(100))
    password_hash: Mapped[str] = mapped_column(Text)
    timezone: Mapped[str] = mapped_column(String(64), default="Asia/Kolkata")
    theme: Mapped[str] = mapped_column(String(10), default="dark")
    accent: Mapped[str] = mapped_column(String(7), default="#818CF8")
    daily_target: Mapped[int] = mapped_column(Integer, default=240)
    weekly_target: Mapped[int] = mapped_column(Integer, default=1200)
    dsa_budget: Mapped[int] = mapped_column(Integer, default=45)
    preferences: Mapped[dict] = mapped_column(JSON, default=dict)


class RefreshToken(Owned, Base):
    __tablename__ = "refresh_tokens"
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class Pillar(Owned, Base):
    __tablename__ = "pillars"
    title: Mapped[str] = mapped_column(String(200))
    color: Mapped[str] = mapped_column(String(7), default="#818CF8")
    icon: Mapped[str] = mapped_column(String(40), default="Layers")
    priority: Mapped[str] = mapped_column(String(10), default="medium")
    weekly_target: Mapped[int] = mapped_column(Integer, default=120)
    position: Mapped[int] = mapped_column(Integer, default=0)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    is_dsa: Mapped[bool] = mapped_column(Boolean, default=False)
    remarks: Mapped[str] = mapped_column(Text, default="")


class Roadmap(Owned, Base):
    __tablename__ = "roadmaps"
    __table_args__ = (UniqueConstraint("user_id", "external_id"),)
    pillar_id: Mapped[str] = mapped_column(ForeignKey("pillars.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    schema_version: Mapped[int] = mapped_column(Integer, default=1)
    objectives: Mapped[list] = mapped_column(JSON, default=list)
    prerequisites: Mapped[list] = mapped_column(JSON, default=list)
    source: Mapped[str] = mapped_column(Text, default="")
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=0)


class Week(Owned, Base):
    __tablename__ = "roadmap_weeks"
    __table_args__ = (UniqueConstraint("roadmap_id", "external_id"), UniqueConstraint("roadmap_id", "number"))
    roadmap_id: Mapped[str] = mapped_column(ForeignKey("roadmaps.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(200))
    number: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(300))


class Day(Owned, Base):
    __tablename__ = "roadmap_days"
    __table_args__ = (UniqueConstraint("week_id", "external_id"), UniqueConstraint("week_id", "number"))
    week_id: Mapped[str] = mapped_column(ForeignKey("roadmap_weeks.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(200))
    number: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(300))


class Topic(Owned, Base):
    __tablename__ = "topics"
    __table_args__ = (
        UniqueConstraint("roadmap_id", "external_id"),
        CheckConstraint("status IN ('NOT_STARTED','LEARNING','REVISION_NEEDED','MASTERED')"),
    )
    day_id: Mapped[str] = mapped_column(ForeignKey("roadmap_days.id", ondelete="CASCADE"), index=True)
    roadmap_id: Mapped[str] = mapped_column(ForeignKey("roadmaps.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=45)
    priority: Mapped[str] = mapped_column(String(10), default="medium")
    difficulty: Mapped[str] = mapped_column(String(10), default="medium")
    exercise: Mapped[str] = mapped_column(Text, default="")
    remarks: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="NOT_STARTED")
    bookmarked: Mapped[bool] = mapped_column(Boolean, default=False)
    archived: Mapped[bool] = mapped_column(Boolean, default=False)
    last_studied_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    mastered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Resource(Owned, Base):
    __tablename__ = "resources"
    pillar_id: Mapped[str] = mapped_column(ForeignKey("pillars.id", ondelete="CASCADE"), index=True)
    topic_id: Mapped[str | None] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(300))
    url: Mapped[str] = mapped_column(Text)
    type: Mapped[str] = mapped_column(String(40), default="documentation")
    estimated_minutes: Mapped[int] = mapped_column(Integer, default=0)
    remarks: Mapped[str] = mapped_column(Text, default="")
    bookmarked: Mapped[bool] = mapped_column(Boolean, default=False)
    completed: Mapped[bool] = mapped_column(Boolean, default=False)


class Note(Owned, Base):
    __tablename__ = "notes"
    title: Mapped[str] = mapped_column(String(300))
    body: Mapped[str] = mapped_column(Text, default="")
    pinned: Mapped[bool] = mapped_column(Boolean, default=False)
    target_type: Mapped[str | None] = mapped_column(String(40))
    target_id: Mapped[str | None] = mapped_column(String(36))


class DailyPlan(Owned, Base):
    __tablename__ = "daily_plans"
    __table_args__ = (UniqueConstraint("user_id", "date"),)
    date: Mapped[date] = mapped_column(Date)
    remarks: Mapped[str] = mapped_column(Text, default="")


class StudySession(Owned, Base):
    __tablename__ = "study_sessions"
    __table_args__ = (
        CheckConstraint("status IN ('PLANNED','IN_PROGRESS','PAUSED','COMPLETED','SKIPPED','RESCHEDULED')"),
    )
    pillar_id: Mapped[str] = mapped_column(ForeignKey("pillars.id", ondelete="CASCADE"), index=True)
    roadmap_id: Mapped[str | None] = mapped_column(ForeignKey("roadmaps.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(300))
    date: Mapped[date] = mapped_column(Date, index=True)
    start_time: Mapped[str] = mapped_column(String(5))
    planned_minutes: Mapped[int] = mapped_column(Integer)
    manual_seconds: Mapped[int] = mapped_column(Integer, default=0)
    priority: Mapped[str] = mapped_column(String(10), default="medium")
    remarks: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(20), default="PLANNED")
    position: Mapped[int] = mapped_column(Integer, default=0)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    budget_override: Mapped[bool] = mapped_column(Boolean, default=False)


class SessionTopic(Base):
    __tablename__ = "session_topics"
    session_id: Mapped[str] = mapped_column(
        ForeignKey("study_sessions.id", ondelete="CASCADE"), primary_key=True
    )
    topic_id: Mapped[str] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"), primary_key=True)


class FocusInterval(Owned, Base):
    __tablename__ = "focus_intervals"
    session_id: Mapped[str] = mapped_column(ForeignKey("study_sessions.id", ondelete="CASCADE"), index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    ended_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (
        Index(
            "one_active_focus_per_user",
            "user_id",
            unique=True,
            postgresql_where=text("ended_at IS NULL"),
            sqlite_where=text("ended_at IS NULL"),
        ),
    )


class Assessment(Owned, Base):
    __tablename__ = "assessments"
    week_id: Mapped[str] = mapped_column(ForeignKey("roadmap_weeks.id", ondelete="CASCADE"), unique=True)
    title: Mapped[str] = mapped_column(String(300))
    objectives: Mapped[str] = mapped_column(Text, default="")
    passing_percentage: Mapped[int] = mapped_column(Integer, default=80)


class Question(Owned, Base):
    __tablename__ = "assessment_questions"
    __table_args__ = (UniqueConstraint("assessment_id", "external_id"),)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"), index=True)
    external_id: Mapped[str] = mapped_column(String(200))
    question: Mapped[str] = mapped_column(Text)
    max_marks: Mapped[float] = mapped_column(Float, default=2)
    remarks: Mapped[str] = mapped_column(Text, default="")
    topic_id: Mapped[str | None] = mapped_column(ForeignKey("topics.id", ondelete="SET NULL"))


class PracticalTask(Owned, Base):
    __tablename__ = "practical_tasks"
    __table_args__ = (UniqueConstraint("assessment_id", "external_id"),)
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"))
    external_id: Mapped[str] = mapped_column(String(200))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    acceptance_criteria: Mapped[list] = mapped_column(JSON, default=list)
    rubric: Mapped[list] = mapped_column(JSON, default=list)
    max_marks: Mapped[float] = mapped_column(Float, default=100)


class Attempt(Owned, Base):
    __tablename__ = "assessment_attempts"
    assessment_id: Mapped[str] = mapped_column(ForeignKey("assessments.id", ondelete="CASCADE"), index=True)
    status: Mapped[str] = mapped_column(String(20), default="ANSWERING")
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    passing_percentage: Mapped[int] = mapped_column(Integer, default=80)
    remarks: Mapped[str] = mapped_column(Text, default="")


class Answer(Owned, Base):
    __tablename__ = "assessment_answers"
    __table_args__ = (
        UniqueConstraint("attempt_id", "question_id"),
        CheckConstraint("rating >= 0 AND rating <= 2"),
    )
    attempt_id: Mapped[str] = mapped_column(
        ForeignKey("assessment_attempts.id", ondelete="CASCADE"), index=True
    )
    question_id: Mapped[str | None] = mapped_column(
        ForeignKey("assessment_questions.id", ondelete="SET NULL")
    )
    prompt: Mapped[str] = mapped_column(Text)
    max_marks: Mapped[float] = mapped_column(Float)
    body: Mapped[str] = mapped_column(Text, default="")
    rating: Mapped[int] = mapped_column(Integer, default=0)
    bookmarked: Mapped[bool] = mapped_column(Boolean, default=False)
    skipped: Mapped[bool] = mapped_column(Boolean, default=False)
    remarks: Mapped[str] = mapped_column(Text, default="")


class PracticalAttempt(Owned, Base):
    __tablename__ = "practical_attempts"
    attempt_id: Mapped[str] = mapped_column(ForeignKey("assessment_attempts.id", ondelete="CASCADE"))
    task_id: Mapped[str | None] = mapped_column(ForeignKey("practical_tasks.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(300))
    description: Mapped[str] = mapped_column(Text, default="")
    acceptance_criteria: Mapped[list] = mapped_column(JSON, default=list)
    rubric: Mapped[list] = mapped_column(JSON, default=list)
    max_marks: Mapped[float] = mapped_column(Float)
    earned_marks: Mapped[float] = mapped_column(Float, default=0)
    repository_url: Mapped[str] = mapped_column(Text, default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    completed: Mapped[bool] = mapped_column(Boolean, default=False)


class RevisionItem(Owned, Base):
    __tablename__ = "revision_items"
    __table_args__ = (
        UniqueConstraint("user_id", "topic_id"),
        UniqueConstraint("user_id", "question_id"),
        CheckConstraint(
            "(topic_id IS NOT NULL AND question_id IS NULL) OR (topic_id IS NULL AND question_id IS NOT NULL)"
        ),
    )
    topic_id: Mapped[str | None] = mapped_column(ForeignKey("topics.id", ondelete="CASCADE"))
    question_id: Mapped[str | None] = mapped_column(ForeignKey("assessment_questions.id", ondelete="CASCADE"))
    stage: Mapped[int] = mapped_column(Integer, default=0)
    next_due: Mapped[date] = mapped_column(Date, index=True)
    last_reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    review_count: Mapped[int] = mapped_column(Integer, default=0)
    difficulty: Mapped[str] = mapped_column(String(20), default="Difficult")
    remarks: Mapped[str] = mapped_column(Text, default="")
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class RevisionEvent(Owned, Base):
    __tablename__ = "revision_events"
    revision_id: Mapped[str] = mapped_column(ForeignKey("revision_items.id", ondelete="CASCADE"), index=True)
    feedback: Mapped[str] = mapped_column(String(20))
    stage: Mapped[int] = mapped_column(Integer)
    next_due: Mapped[date] = mapped_column(Date)


class ImportBatch(Owned, Base):
    __tablename__ = "import_batches"
    filename: Mapped[str] = mapped_column(String(300))
    mode: Mapped[str] = mapped_column(String(20))
    summary: Mapped[dict] = mapped_column(JSON)


class RestoreBatch(Owned, Base):
    __tablename__ = "restore_batches"
    checksum: Mapped[str] = mapped_column(String(64))
    __table_args__ = (UniqueConstraint("user_id", "checksum"),)
