"""Explicit, guarded first-deploy initialization using server-held credentials."""

from pathlib import Path

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import Settings, settings
from app.db.session import expected_table_names, make_engine
from app.models import entities  # noqa: F401

BACKEND = Path(__file__).resolve().parents[2]
BOOTSTRAP_LOCK = 71813240745821


def initialize_empty_database(configuration: Settings | None = None) -> str:
    config = configuration or settings()
    if not config.pillaros_initialize_empty_database:
        return "disabled"

    target_schema = Settings.validate_database_schema(config.database_schema)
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
    engine = make_engine(url, schema=target_schema)
    try:
        with engine.connect() as connection:
            # A direct connection keeps this session lock across migration transactions.
            connection.execute(text("SELECT pg_advisory_lock(:key)"), {"key": BOOTSTRAP_LOCK})
            connection.commit()
            try:
                schema_tables = set(
                    connection.scalars(
                        text("""
                            SELECT c.relname
                            FROM pg_class c
                            JOIN pg_namespace n ON n.oid = c.relnamespace
                            WHERE n.nspname = :schema
                              AND c.relkind IN ('r', 'p', 'v', 'm', 'S', 'f')
                              AND NOT EXISTS (
                                  SELECT 1 FROM pg_depend d
                                  WHERE d.classid = 'pg_class'::regclass
                                    AND d.objid = c.oid AND d.deptype = 'e'
                              )
                        """),
                        {"schema": target_schema},
                    )
                )
                if "alembic_version" in schema_tables:
                    versions = set(
                        connection.scalars(text(f'SELECT version_num FROM "{target_schema}"."alembic_version"'))
                    )
                    if versions == heads and expected_table_names() <= schema_tables:
                        return "already_initialized"
                    raise RuntimeError(
                        f"Existing migration history in schema '{target_schema}' requires a reviewed manual Alembic upgrade"
                    )
                if schema_tables:
                    raise RuntimeError(
                        f"Refusing to initialize non-empty schema '{target_schema}'. "
                        "Use an empty schema or apply reviewed migrations manually."
                    )
                connection.commit()
                # The exact inspected connection is reused; no credentials leave the server.
                alembic.attributes["connection"] = connection
                alembic.attributes["database_schema"] = target_schema
                command.upgrade(alembic, "head")
                connection.commit()
                return "initialized"
            finally:
                connection.rollback()
                connection.execute(text("SELECT pg_advisory_unlock(:key)"), {"key": BOOTSTRAP_LOCK})
                connection.commit()
    finally:
        engine.dispose()
