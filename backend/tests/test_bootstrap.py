import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from conftest import Client
from sqlalchemy import inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.core.security import rate_records
from app.db.bootstrap import initialize_empty_database
from app.db.session import expected_table_names, get_db, make_engine
from app.main import app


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

    def unexpected_connection(*args, **kwargs):
        raise AssertionError("Disabled initialization must not access a database")

    monkeypatch.setattr(bootstrap, "make_engine", unexpected_connection)
    config = Settings(_env_file=None, jwt_secret="isolated-bootstrap-test-secret-at-least-32-characters")
    assert initialize_empty_database(config) == "disabled"


@pytest.mark.parametrize(
    "url",
    [
        "sqlite://",
        "postgresql://test:test@localhost/postgres",
        "postgresql://test:test@ep-test-pooler.example.invalid/pillaros_test",
    ],
)
def test_rejects_unsafe_initialization_targets_without_connecting(url, monkeypatch):
    from app.db import bootstrap

    def unexpected_connection(*args, **kwargs):
        raise AssertionError("Invalid initialization target must not connect")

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
            tables = set(inspect(connection).get_table_names(schema="pillaros"))
            assert expected_table_names() | {"alembic_version"} <= tables
            assert connection.scalar(text("SELECT version_num FROM pillaros.alembic_version")) == "81906db262cb"
            assert inspect(connection).get_table_names(schema="public") == []
    finally:
        engine.dispose()


def test_initializes_isolated_schema_preserving_public_project_and_runtime_isolation(empty_postgres_database):
    engine = make_engine(empty_postgres_database)
    try:
        with engine.begin() as connection:
            connection.execute(
                text("CREATE TABLE public.users (id integer primary key, email text unique not null, note text not null)")
            )
            connection.execute(
                text("INSERT INTO public.users (id, email, note) VALUES (1, 'other@project.test', 'preserve-me')")
            )
            connection.execute(
                text("CREATE TABLE public.alembic_version (version_num varchar(32) primary key)")
            )
            connection.execute(
                text("INSERT INTO public.alembic_version (version_num) VALUES ('other_project_rev_001')")
            )
            connection.execute(text("CREATE TABLE public.unrelated_data (value integer)"))
            connection.execute(text("INSERT INTO public.unrelated_data VALUES (42)"))

        config = configuration(empty_postgres_database)
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: initialize_empty_database(config), range(2)))
        assert sorted(results) == ["already_initialized", "initialized"]

        with engine.connect() as connection:
            # PillarOS tables and version history live strictly inside pillaros schema.
            pillaros_tables = set(inspect(connection).get_table_names(schema="pillaros"))
            assert expected_table_names() | {"alembic_version"} <= pillaros_tables
            assert (
                connection.scalar(text("SELECT version_num FROM pillaros.alembic_version")) == "81906db262cb"
            )

            # Alembic check must pass against the shared DB without complaining about public.* tables.
            alembic_cfg = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
            alembic_cfg.set_main_option(
                "script_location", str(Path(__file__).resolve().parents[1] / "alembic")
            )
            alembic_cfg.attributes["connection"] = connection
            alembic_cfg.attributes["database_schema"] = "pillaros"
            command.check(alembic_cfg)

        # Exercise normal PillarOS API writes while connection search_path defaults to public.
        factory = sessionmaker(bind=engine, expire_on_commit=False)

        def override_db():
            with factory() as session:
                try:
                    yield session
                    session.commit()
                except Exception:
                    session.rollback()
                    raise

        app.dependency_overrides[get_db] = override_db
        rate_records.clear()
        try:
            with Client(app) as client:
                reg = client.post(
                    "/api/v1/auth/register",
                    json={
                        "email": "student@example.com",
                        "password": "a-strong-password-123",
                        "display_name": "Student",
                    },
                )
                assert reg.status_code == 201, reg.text
                pillar = client.post("/api/v1/pillars", json={"title": "Systems", "weekly_target": 180})
                assert pillar.status_code == 201, pillar.text
                session_resp = client.post(
                    "/api/v1/sessions",
                    json={
                        "pillar_id": pillar.json()["id"],
                        "title": "PostgreSQL Isolation",
                        "date": "2026-12-02",
                        "start_time": "09:00",
                        "planned_minutes": 45,
                    },
                )
                assert session_resp.status_code == 201, session_resp.text
                start = client.post(
                    f"/api/v1/sessions/{session_resp.json()['id']}/action",
                    json={"action": "start"},
                )
                assert start.status_code == 200, start.text
        finally:
            app.dependency_overrides.clear()

        with engine.connect() as connection:
            assert connection.scalar(text("SELECT count(*) FROM pillaros.users")) == 1
            assert connection.scalar(text("SELECT email FROM pillaros.users")) == "student@example.com"
            assert connection.scalar(text("SELECT count(*) FROM pillaros.pillars")) == 1
            # Existing project's public.* tables, constraints, data, and alembic_version are untouched.
            assert set(inspect(connection).get_table_names(schema="public")) == {
                "users",
                "alembic_version",
                "unrelated_data",
            }
            assert connection.execute(text("SELECT id, email, note FROM public.users")).all() == [
                (1, "other@project.test", "preserve-me")
            ]
            assert (
                connection.scalar(text("SELECT version_num FROM public.alembic_version"))
                == "other_project_rev_001"
            )
            assert connection.scalar(text("SELECT value FROM public.unrelated_data")) == 42
    finally:
        engine.dispose()


def test_refuses_nonempty_target_schema_without_changing_existing_data(empty_postgres_database):
    engine = make_engine(empty_postgres_database)
    try:
        with engine.begin() as connection:
            connection.execute(text("CREATE SCHEMA pillaros"))
            connection.execute(text("CREATE TABLE pillaros.unrelated_data (value integer)"))
            connection.execute(text("INSERT INTO pillaros.unrelated_data VALUES (42)"))
            connection.execute(text("CREATE TABLE public.keep_me (value integer)"))
            connection.execute(text("INSERT INTO public.keep_me VALUES (99)"))
        with pytest.raises(RuntimeError, match="non-empty schema"):
            initialize_empty_database(configuration(empty_postgres_database))
        with engine.connect() as connection:
            assert inspect(connection).get_table_names(schema="pillaros") == ["unrelated_data"]
            assert connection.scalar(text("SELECT value FROM pillaros.unrelated_data")) == 42
            assert inspect(connection).get_table_names(schema="public") == ["keep_me"]
            assert connection.scalar(text("SELECT value FROM public.keep_me")) == 99
    finally:
        engine.dispose()


def test_refuses_partial_or_divergent_pillaros_history(empty_postgres_database):
    engine = make_engine(empty_postgres_database)
    try:
        with engine.begin() as connection:
            connection.execute(text("CREATE SCHEMA pillaros"))
            connection.execute(
                text("CREATE TABLE pillaros.alembic_version (version_num varchar(32) primary key)")
            )
            connection.execute(
                text("INSERT INTO pillaros.alembic_version (version_num) VALUES ('unknown_revision')")
            )
        with pytest.raises(RuntimeError, match="Existing migration history in schema 'pillaros'"):
            initialize_empty_database(configuration(empty_postgres_database))
        with engine.connect() as connection:
            assert (
                connection.scalar(text("SELECT version_num FROM pillaros.alembic_version"))
                == "unknown_revision"
            )
    finally:
        engine.dispose()


def test_supports_custom_non_public_schema(empty_postgres_database):
    config = configuration(empty_postgres_database, database_schema="pillaros_custom")
    assert initialize_empty_database(config) == "initialized"
    assert initialize_empty_database(config) == "already_initialized"
    engine = make_engine(empty_postgres_database, schema="pillaros_custom")
    try:
        with engine.connect() as connection:
            tables = set(inspect(connection).get_table_names(schema="pillaros_custom"))
            assert expected_table_names() | {"alembic_version"} <= tables
            assert (
                connection.scalar(text("SELECT version_num FROM pillaros_custom.alembic_version"))
                == "81906db262cb"
            )
            assert inspect(connection).get_table_names(schema="pillaros") == []
    finally:
        engine.dispose()
