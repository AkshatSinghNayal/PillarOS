from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.security import current_user
from app.db.session import get_db
from app.models.entities import (
    User,
    Week,
    Assessment,
    Question,
    PracticalTask,
    Attempt,
    Answer,
    PracticalAttempt,
    now,
)
from app.schemas.auth import Input
from app.schemas.content import safe_url
from app.schemas.imports import AssessmentSpec
from app.services.common import owned, rows, serialize
from app.services.revisions import add_revision

router = APIRouter(tags=["assessments"])


class CreateAssessment(AssessmentSpec):
    week_id: str
    title: str = Field(min_length=1, max_length=300)


class StartAttempt(Input):
    weak_from: str | None = None


class AnswerInput(Input):
    body: str | None = Field(default=None, max_length=100000)
    rating: Literal[0, 1, 2] | None = None
    bookmarked: bool | None = None
    skipped: bool | None = None
    remarks: str | None = Field(default=None, max_length=100000)


class PracticalInput(Input):
    earned_marks: float = Field(ge=0, allow_inf_nan=False)
    repository_url: str = Field(default="", max_length=4000)
    notes: str = Field(default="", max_length=100000)
    completed: bool = False

    @field_validator("repository_url")
    @classmethod
    def url(cls, value):
        return safe_url(value) if value else value


class SubmitInput(Input):
    revise_weak: bool = True
    remarks: str = Field(default="", max_length=100000)


def result(db, attempt):
    answers = list(db.scalars(select(Answer).where(Answer.attempt_id == attempt.id)))
    practicals = list(db.scalars(select(PracticalAttempt).where(PracticalAttempt.attempt_id == attempt.id)))
    maximum = sum(a.max_marks for a in answers)
    earned = sum(a.max_marks * a.rating / 2 for a in answers if a.body.strip() and not a.skipped)
    percentage = round(earned / maximum * 100, 2) if maximum else 0
    attempted = [a for a in answers if a.body.strip() and not a.skipped]
    return dict(
        serialize(attempt),
        answers=[serialize(a) for a in answers],
        practicals=[serialize(p) for p in practicals],
        summary={
            "total": len(answers),
            "attempted": len(attempted),
            "correct": sum(a.rating == 2 for a in attempted),
            "partial": sum(a.rating == 1 for a in attempted),
            "incorrect": len(answers) - sum(a.rating > 0 for a in attempted),
            "earned": earned,
            "maximum": maximum,
            "percentage": percentage,
            "passed": percentage >= attempt.passing_percentage,
            "practical_earned": sum(p.earned_marks for p in practicals if p.completed),
            "practical_maximum": sum(p.max_marks for p in practicals),
        },
    )


@router.get("/assessments")
def assessments(user: User = Depends(current_user), db: Session = Depends(get_db)):
    attempts = rows(db, Attempt, user)
    questions = rows(db, Question, user)
    tasks = rows(db, PracticalTask, user)
    return [
        dict(
            serialize(a),
            question_count=sum(q.assessment_id == a.id for q in questions),
            practical_count=sum(t.assessment_id == a.id for t in tasks),
            attempts=[
                {k: v for k, v in result(db, t).items() if k not in ("answers", "practicals")}
                for t in sorted(attempts, key=lambda t: t.started_at, reverse=True)
                if t.assessment_id == a.id
            ],
        )
        for a in rows(db, Assessment, user)
    ]


@router.post("/assessments", status_code=201)
def create_assessment(
    data: CreateAssessment, user: User = Depends(current_user), db: Session = Depends(get_db)
):
    owned(db, Week, data.week_id, user)
    assessment = Assessment(
        user_id=user.id,
        week_id=data.week_id,
        title=data.title,
        objectives=data.objectives,
        passing_percentage=data.passing_percentage,
    )
    db.add(assessment)
    db.flush()
    for q in data.questions:
        db.add(
            Question(
                user_id=user.id,
                assessment_id=assessment.id,
                external_id=q.id,
                question=q.question,
                max_marks=q.max_marks,
            )
        )
    for i, p in enumerate(data.practical_tasks):
        db.add(
            PracticalTask(
                user_id=user.id,
                assessment_id=assessment.id,
                external_id=p.id or f"task-{i}",
                **p.model_dump(exclude={"id"}),
            )
        )
    db.flush()
    return serialize(assessment)


@router.post("/assessments/{ident}/attempts", status_code=201)
def start(ident: str, data: StartAttempt, user: User = Depends(current_user), db: Session = Depends(get_db)):
    assessment = owned(db, Assessment, ident, user)
    questions = rows(db, Question, user, Question.assessment_id == ident)
    if data.weak_from:
        previous = owned(db, Attempt, data.weak_from, user)
        if previous.assessment_id != ident or previous.status != "SUBMITTED":
            raise HTTPException(422, "Choose a submitted attempt of this assessment")
        weak = {
            a.question_id
            for a in rows(db, Answer, user, Answer.attempt_id == previous.id)
            if a.rating < 2 or not a.body.strip() or a.skipped
        }
        questions = [q for q in questions if q.id in weak]
        if not questions:
            raise HTTPException(422, "No incorrect or partial questions remain in the current curriculum")
    if not questions and not rows(db, PracticalTask, user, PracticalTask.assessment_id == ident):
        raise HTTPException(422, "This assessment has no questions or practical tasks")
    attempt = Attempt(user_id=user.id, assessment_id=ident, passing_percentage=assessment.passing_percentage)
    db.add(attempt)
    db.flush()
    for q in questions:
        db.add(
            Answer(
                user_id=user.id,
                attempt_id=attempt.id,
                question_id=q.id,
                prompt=q.question,
                max_marks=q.max_marks,
            )
        )
    for task in rows(db, PracticalTask, user, PracticalTask.assessment_id == ident):
        db.add(
            PracticalAttempt(
                user_id=user.id,
                attempt_id=attempt.id,
                task_id=task.id,
                title=task.title,
                description=task.description,
                acceptance_criteria=task.acceptance_criteria,
                rubric=task.rubric,
                max_marks=task.max_marks,
            )
        )
    db.flush()
    return result(db, attempt)


@router.get("/attempts/{ident}")
def get_attempt(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return result(db, owned(db, Attempt, ident, user))


@router.patch("/attempts/{ident}/answers/{answer_id}")
def save_answer(
    ident: str,
    answer_id: str,
    data: AnswerInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    attempt = owned(db, Attempt, ident, user, lock=True)
    answer = owned(db, Answer, answer_id, user)
    if answer.attempt_id != attempt.id:
        raise HTTPException(404, "Answer not found")
    if attempt.status == "SUBMITTED":
        raise HTTPException(409, "Submitted attempts are immutable; start a retake")
    if data.rating is not None and attempt.status != "EVALUATING":
        raise HTTPException(409, "Finish independent answering before self-evaluation")
    for key, value in data.model_dump(exclude_none=True).items():
        setattr(answer, key, value)
    return serialize(answer)


@router.post("/attempts/{ident}/evaluate")
def evaluate(ident: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    attempt = owned(db, Attempt, ident, user, lock=True)
    if attempt.status == "SUBMITTED":
        raise HTTPException(409, "Already submitted")
    attempt.status = "EVALUATING"
    return {"status": attempt.status}


@router.put("/attempts/{ident}/practicals/{practical_id}")
def save_practical(
    ident: str,
    practical_id: str,
    data: PracticalInput,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    attempt = owned(db, Attempt, ident, user, lock=True)
    task = owned(db, PracticalAttempt, practical_id, user)
    if task.attempt_id != attempt.id:
        raise HTTPException(404, "Task not found")
    if attempt.status == "SUBMITTED":
        raise HTTPException(409, "Submitted attempts are immutable")
    if data.earned_marks > task.max_marks:
        raise HTTPException(422, "Marks exceed the maximum")
    for key, value in data.model_dump().items():
        setattr(task, key, value)
    return serialize(task)


@router.post("/attempts/{ident}/submit")
def submit(ident: str, data: SubmitInput, user: User = Depends(current_user), db: Session = Depends(get_db)):
    attempt = owned(db, Attempt, ident, user, lock=True)
    if attempt.status == "SUBMITTED":
        return result(db, attempt)
    if attempt.status != "EVALUATING":
        raise HTTPException(409, "Complete independent answering and self-evaluation first")
    attempt.status = "SUBMITTED"
    attempt.submitted_at = now()
    attempt.remarks = data.remarks
    for answer in rows(db, Answer, user, Answer.attempt_id == ident):
        if not answer.body.strip() or answer.skipped:
            answer.rating = 0
        if data.revise_weak and answer.rating < 2 and answer.question_id:
            add_revision(db, user, question_id=answer.question_id)
    db.flush()
    return result(db, attempt)
