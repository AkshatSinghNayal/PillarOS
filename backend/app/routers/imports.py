from typing import Literal
from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.orm import Session
from app.core.security import current_user
from app.db.session import get_db
from app.models.entities import User, ImportBatch
from app.services.common import rows, serialize
from app.services.importer import parse_document, persist, preview, MAX_BYTES

router = APIRouter(tags=["imports"])


@router.post("/imports/preview")
async def import_preview(
    file: UploadFile = File(...), user: User = Depends(current_user), db: Session = Depends(get_db)
):
    document = parse_document(file.filename or "", await file.read(MAX_BYTES + 1))
    return {"summary": preview(db, user, document), "document": document.model_dump()}


@router.post("/imports/confirm")
async def import_confirm(
    file: UploadFile = File(...),
    mode: Literal["create", "merge", "update", "skip"] = Form("create"),
    pillar_id: str | None = Form(None),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
):
    document = parse_document(file.filename or "", await file.read(MAX_BYTES + 1))
    return persist(db, user, document, file.filename or "import", mode, pillar_id)


@router.get("/imports")
def history(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return [
        serialize(r)
        for r in sorted(rows(db, ImportBatch, user), key=lambda b: b.created_at, reverse=True)[:100]
    ]


@router.get("/imports/examples/{filename}")
def sample(filename: str, user: User = Depends(current_user)):
    from pathlib import Path
    from fastapi.responses import FileResponse
    from fastapi import HTTPException

    if filename not in ("roadmap.json", "roadmap.csv", "assessment.csv", "roadmap.md"):
        raise HTTPException(404, "Sample not found")
    return FileResponse(Path(__file__).resolve().parents[3] / "examples" / filename, filename=filename)
