from sqlalchemy import MetaData, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from app.core.config import settings

PILLAROS_SCHEMA = "pillaros"
NAMING_CONVENTION = {"ix": "ix_%(table_name)s_%(column_0_N_name)s"}


class Base(DeclarativeBase):
    metadata = MetaData(schema=PILLAROS_SCHEMA, naming_convention=NAMING_CONVENTION)


def expected_table_names() -> set[str]:
    """Return unprefixed table names defined in PillarOS ORM metadata."""
    return {table.name for table in Base.metadata.tables.values()}


def metadata_for_schema(target_schema: str | None) -> MetaData:
    """Return ORM metadata bound to the target schema (or None for SQLite)."""
    if target_schema == Base.metadata.schema:
        return Base.metadata
    cloned = MetaData(schema=target_schema, naming_convention=NAMING_CONVENTION)
    for table in Base.metadata.tables.values():
        table.to_metadata(cloned, schema=target_schema)
    return cloned


def make_engine(url: str, schema: str | None = None):
    if url.startswith("postgres://"):
        url = url.replace("postgres://", "postgresql+psycopg://", 1)
    elif url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    parsed = make_url(url)
    if parsed.host and parsed.host.endswith(".neon.tech"):
        if parsed.query.get("sslmode") not in ("require", "verify-ca", "verify-full"):
            url = parsed.update_query_dict({"sslmode": "require"})
    sqlite = str(url).startswith("sqlite")
    execution_options: dict[str, object] = {}
    if sqlite:
        execution_options["schema_translate_map"] = {PILLAROS_SCHEMA: None}
    elif schema and schema != PILLAROS_SCHEMA:
        execution_options["schema_translate_map"] = {PILLAROS_SCHEMA: schema}

    engine = create_engine(
        url,
        pool_pre_ping=True,
        **(
            {"execution_options": execution_options}
            if execution_options
            else {}
        ),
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


engine = make_engine(settings().database_url, schema=settings().database_schema)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as db:
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
