from alembic import context
from app.core.config import settings
from app.db.session import Base, make_engine
from app.models import entities  # noqa: F401

config = context.config
target_metadata = Base.metadata
if context.is_offline_mode():
    url = settings().migration_database_url or settings().database_url
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
elif config.attributes.get("connection") is not None:
    context.configure(
        connection=config.attributes["connection"], target_metadata=target_metadata, compare_type=True
    )
    with context.begin_transaction():
        context.run_migrations()
else:
    url = settings().migration_database_url or settings().database_url
    with make_engine(url).connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
