import os
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.db.bootstrap import initialize_empty_database
from app.db.session import make_engine


def configuration(url="postgresql://test:test@localhost/pillaros_test", **overrides):
    return Settings(
        _env_file=None,
        jwt_secret="isolated-bootstrap-test-secret-at-least-32-characters",
        database_url=url,
        migration_database_url=url,
        pillaros_initialize_empty_database=True,
        **overrides,
    )


def test_initialization_is_disabled_by_default(monkeypatch):
    from app.db import bootstrap

    def unexpected_connection(*args):
        raise AssertionError("Disabled initialization must not access a database")

    monkeypatch.setattr(bootstrap, "make_engine", unexpected_connection)
    config = Settings(_env_file=None, jwt_secret="isolated-bootstrap-test-secret-at-least-32-characters")
    assert initialize_empty_database(config) == "disabled"


@pytest.mark.parametrize("url", [
    "sqlite://",
    "postgresql://test:test@localhost/postgres",
    "postgresql://test:test@ep-test-pooler.example.invalid/pillaros_test",
])
def test_rejects_unsafe_initialization_targets_without_connecting(url, monkeypatch):
    from app.db import bootstrap

    def unexpected_connection(*args):
        raise AssertionError("Invalid initialization target must be rejected before connecting")

    monkeypatch.setattr(bootstrap, "make_engine", unexpected_connection)
    with pytest.raises(RuntimeError):
        initialize_empty_database(configuration(url))


@pytest.fixture
def empty_postgres_database():
    url = os.environ.get("PILLAROS_TEST_POSTGRES_URL")
    if not url:
        pytest.skip("Requires disposable PostgreSQL")
    parsed = make_url(url)
    if parsed.database != "pillaros_test":
        raise RuntimeError("Bootstrap tests require the dedicated pillarOS test server")
    name = "pillaros_bootstrap_" + uuid4().hex
    control = make_engine(url)
    with control.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
        connection.execute(text(f'CREATE DATABASE "{name}"'))
    test_url = parsed.set(database=name).render_as_string(hide_password=False)
    try:
        yield test_url
    finally:
        # Only the unique database created by this fixture is ever removed.
        with control.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
            connection.execute(text(f'DROP DATABASE "{name}"'))
        control.dispose()


def test_initializes_empty_postgres_and_serializes_repeated_starts(empty_postgres_database):
    config = configuration(empty_postgres_database)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: initialize_empty_database(config), range(2)))
    assert sorted(results) == ["already_initialized", "initialized"]
    engine = make_engine(empty_postgres_database)
    try:
        with engine.connect() as connection:
            assert {"users", "refresh_tokens", "alembic_version"} <= set(inspect(connection).get_table_names())
            assert connection.scalar(text("SELECT version_num FROM alembic_version")) == "81906db262cb"
    finally:
        engine.dispose()


def test_refuses_nonempty_database_without_changing_existing_data(empty_postgres_database):
    engine = make_engine(empty_postgres_database)
    try:
        with engine.begin() as connection:
            connection.execute(text("CREATE TABLE unrelated_data (value integer)"))
            connection.execute(text("INSERT INTO unrelated_data VALUES (42)"))
        with pytest.raises(RuntimeError, match="non-empty database"):
            initialize_empty_database(configuration(empty_postgres_database))
        with engine.connect() as connection:
            assert inspect(connection).get_table_names() == ["unrelated_data"]
            assert connection.scalar(text("SELECT value FROM unrelated_data")) == 42
    finally:
        engine.dispose()
