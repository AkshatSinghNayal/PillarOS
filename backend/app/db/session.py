from sqlalchemy import create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from app.core.config import settings


class Base(DeclarativeBase):
    pass


def make_engine(url: str):
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    parsed = make_url(url)
    if parsed.host and parsed.host.endswith(".neon.tech"):
        if parsed.query.get("sslmode") not in ("require", "verify-ca", "verify-full"):
            url = parsed.update_query_dict({"sslmode": "require"})
    sqlite = str(url).startswith("sqlite")
    engine = create_engine(
        url,
        pool_pre_ping=True,
        **(
            {"connect_args": {"check_same_thread": False}}
            if sqlite
            else {
                "pool_size": 5,
                "max_overflow": 2,
                "pool_timeout": 15,
                "connect_args": {"prepare_threshold": None},
            }
        ),
    )
    if sqlite:

        @event.listens_for(engine, "connect")
        def foreign_keys(conn, _):
            conn.execute("PRAGMA foreign_keys=ON")

    return engine


engine = make_engine(settings().database_url)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
