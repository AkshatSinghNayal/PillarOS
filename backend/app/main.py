from contextlib import asynccontextmanager
import logging

from fastapi import FastAPI, Depends
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from app.core.config import settings
from app.core.body_limit import BodyLimitMiddleware
from app.core.security import check_origin
from app.db.session import get_db
from app.db.bootstrap import initialize_empty_database
from app.routers import auth, content, imports, planner, assessments, revisions, analytics, backup

@asynccontextmanager
async def lifespan(app):
    result = initialize_empty_database()
    if result != "disabled":
        logging.getLogger("uvicorn.error").info("PillarOS first-deploy initialization: %s", result)
    yield


app = FastAPI(title="PillarOS", version="0.1.0", dependencies=[Depends(check_origin)], lifespan=lifespan)
app.add_middleware(BodyLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings().frontend_url],
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-CSRF-Token"],
)
for router in (
    auth.router,
    content.router,
    imports.router,
    planner.router,
    assessments.router,
    revisions.router,
    analytics.router,
    backup.router,
):
    app.include_router(router, prefix="/api/v1")


@app.exception_handler(IntegrityError)
async def integrity_error(request, exc):
    return JSONResponse(
        status_code=409,
        content={"detail": "This action conflicts with existing data. Refresh and try again."},
    )


@app.middleware("http")
async def security_headers(request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/api/v1/health")
def health():
    return {"status": "ok", "service": "pillaros"}


@app.get("/api/v1/health/database")
def database_health(db: Session = Depends(get_db)):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}
