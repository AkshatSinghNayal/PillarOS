from alembic import context
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import Settings, settings
from app.db.session import PILLAROS_SCHEMA, make_engine, metadata_for_schema
from app.models import entities  # noqa: F401

config = context.config
READONLY_COMMANDS = {"check", "current", "heads", "branches", "history", "show"}


def _is_readonly_command() -> bool:
    cmd_opts = getattr(config, "cmd_opts", None)
    cmd = getattr(cmd_opts, "cmd", None)
    if isinstance(cmd, (tuple, list)) and cmd and getattr(cmd[0], "__name__", None) in READONLY_COMMANDS:
        return True
    env_ctx = context.get_context().environment_context
    return "revision_context" in getattr(env_ctx, "context_opts", {})


def _configure_and_run_online(connection, target_schema: str) -> None:
    if connection.dialect.name == "sqlite":
        connection = connection.execution_options(schema_translate_map={PILLAROS_SCHEMA: None})
        context.configure(
            connection=connection,
            target_metadata=metadata_for_schema(None),
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()
        return

    validated_schema = Settings.validate_database_schema(target_schema)
    if validated_schema != PILLAROS_SCHEMA:
        connection = connection.execution_options(schema_translate_map={PILLAROS_SCHEMA: validated_schema})

    def include_name(name, type_, parent_names):
        if type_ == "schema":
            return name == validated_schema
        return True

    context.configure(
        connection=connection,
        target_metadata=metadata_for_schema(validated_schema),
        compare_type=True,
        include_schemas=True,
        version_table_schema=validated_schema,
        include_name=include_name,
    )
    with context.begin_transaction():
        if not _is_readonly_command():
            exists = connection.scalar(
                text("SELECT 1 FROM pg_namespace WHERE nspname = :schema"),
                {"schema": validated_schema},
            )
            if not exists:
                connection.execute(text(f'CREATE SCHEMA "{validated_schema}"'))
        context.run_migrations()


target_schema = config.attributes.get("database_schema") or settings().database_schema

if context.is_offline_mode():
    url = settings().migration_database_url or settings().database_url
    if make_url(url).get_backend_name() == "sqlite":
        context.configure(url=url, target_metadata=metadata_for_schema(None), literal_binds=True)
    else:
        validated_schema = Settings.validate_database_schema(target_schema)
        context.configure(
            url=url,
            target_metadata=metadata_for_schema(validated_schema),
            literal_binds=True,
            include_schemas=True,
            version_table_schema=validated_schema,
            include_name=lambda name, type_, _parent: type_ != "schema" or name == validated_schema,
        )
    with context.begin_transaction():
        context.run_migrations()
elif config.attributes.get("connection") is not None:
    _configure_and_run_online(config.attributes["connection"], target_schema)
else:
    url = settings().migration_database_url or settings().database_url
    engine = make_engine(url, schema=target_schema)
    try:
        with engine.connect() as connection:
            _configure_and_run_online(connection, target_schema)
    finally:
        engine.dispose()
