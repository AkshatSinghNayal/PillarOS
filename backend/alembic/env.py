from alembic import context
from app.core.config import settings
from app.db.session import Base, make_engine
from app.models import entities  # noqa: F401

config = context.config
target_metadata = Base.metadata
url = settings().migration_database_url or settings().database_url
if context.is_offline_mode():
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    with make_engine(url).connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()
