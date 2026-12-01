"""Explicit, guarded first-deploy initialization using server-held credentials."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import Settings, settings
from app.db.session import Base, make_engine
from app.models import entities  # noqa: F401

BACKEND = Path(__file__).resolve().parents[2]
BOOTSTRAP_LOCK = 71813240745821


def initialize_empty_database(configuration: Settings | None = None) -> str:
    config = configuration or settings()
    if not config.pillaros_initialize_empty_database:
        return "disabled"

    url = config.migration_database_url or config.database_url
    parsed = make_url(url)
    if parsed.get_backend_name() != "postgresql":
        raise RuntimeError("First-deploy initialization requires PostgreSQL")
    if parsed.database in {"postgres", "template0", "template1"}:
        raise RuntimeError("First-deploy initialization requires a dedicated application database")
    if parsed.host and "-pooler." in parsed.host:
        raise RuntimeError("Set MIGRATION_DATABASE_URL to a direct PostgreSQL endpoint")

    alembic = Config(str(BACKEND / "alembic.ini"))
    alembic.set_main_option("script_location", str(BACKEND / "alembic"))
    heads = set(ScriptDirectory.from_config(alembic).get_heads())
    engine = make_engine(url)
    try:
        with engine.connect() as connection:
            # A direct connection keeps this session lock across migration transactions.
            connection.execute(text("SELECT pg_advisory_lock(:key)"), {"key": BOOTSTRAP_LOCK})
            connection.commit()
            try:
                if connection.scalar(text("SELECT current_schema()")) != "public":
                    raise RuntimeError("First-deploy initialization requires the public schema")
                objects = connection.execute(text("""
                    SELECT n.nspname, c.relname
                    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                    WHERE n.nspname NOT LIKE 'pg_%'
                      AND n.nspname <> 'information_schema'
                      AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
                      AND NOT EXISTS (
                          SELECT 1 FROM pg_depend d
                          WHERE d.classid = 'pg_class'::regclass
                            AND d.objid = c.oid AND d.deptype = 'e'
                      )
                """)).all()
                public_tables = {name for schema, name in objects if schema == "public"}
                if "alembic_version" in public_tables:
                    versions = set(connection.scalars(text("SELECT version_num FROM public.alembic_version")))
                    if versions == heads and set(Base.metadata.tables) <= public_tables:
                        return "already_initialized"
                    raise RuntimeError("Existing migration history requires a reviewed manual Alembic upgrade")
                if objects:
                    raise RuntimeError(
                        "Refusing to initialize a non-empty database. Use a dedicated empty database "
                        "or apply reviewed migrations manually."
                    )
                connection.commit()
                # The exact inspected connection is reused; no credentials leave the server.
                alembic.attributes["connection"] = connection
                command.upgrade(alembic, "head")
                connection.commit()
                return "initialized"
            finally:
                connection.rollback()
                connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": BOOTSTRAP_LOCK})
                connection.commit()
    finally:
        engine.dispose()
