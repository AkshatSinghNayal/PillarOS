import os

os.environ["JWT_SECRET"] = "isolated-tests-only-secret-at-least-32-characters"
os.environ["DATABASE_URL"] = "sqlite://"
os.environ["APP_ENV"] = "test"
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker
from sqlalchemy import text
from sqlalchemy.engine import make_url
from uuid import uuid4
from app.main import app
from app.db.session import Base, make_engine, get_db
from app.core.security import rate_records


class Client(TestClient):
    def request(self, method, url, **kwargs):
        headers = kwargs.pop("headers", None) or {}
        if self.cookies.get("csrf") and "x-csrf-token" not in headers:
            headers["x-csrf-token"] = self.cookies.get("csrf")
        return super().request(method, url, headers=headers, **kwargs)


@pytest.fixture
def db(tmp_path):
    postgres = os.environ.get("PILLAROS_TEST_POSTGRES_URL")
    control = None
    schema = None
    if postgres:
        parsed = make_url(postgres)
        if parsed.database != "pillaros_test":
            raise RuntimeError("PostgreSQL tests require a dedicated database named pillaros_test")
        schema = "pillaros_test_" + uuid4().hex
        control = make_engine(postgres)
        with control.begin() as connection:
            connection.execute(text(f'CREATE SCHEMA "{schema}"'))
        url = parsed.update_query_dict({"options": f"-csearch_path={schema}"})
        engine = make_engine(url.render_as_string(hide_password=False))
    else:
        engine = make_engine(f"sqlite:///{tmp_path}/test.db")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    def override():
        with factory() as session:
            try:
                yield session
                session.commit()
            except Exception:
                session.rollback()
                raise

    app.dependency_overrides[get_db] = override
    rate_records.clear()
    yield factory
    app.dependency_overrides.clear()
    engine.dispose()
    if control is not None:
        with control.begin() as connection:
            connection.execute(text(f'DROP SCHEMA "{schema}" CASCADE'))
        control.dispose()


@pytest.fixture
def client(db):
    with Client(app) as client:
        yield client


def register(client, email="student@example.com"):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "a-strong-password-123", "display_name": "Student"},
    )
    assert r.status_code == 201, r.text
    return r.json()


@pytest.fixture
def account(client):
    return register(client)


@pytest.fixture
def curriculum(client, account):
    from pathlib import Path

    content = (Path(__file__).parents[2] / "examples/roadmap.json").read_bytes()
    r = client.post(
        "/api/v1/imports/confirm", files={"file": ("roadmap.json", content)}, data={"mode": "create"}
    )
    assert r.status_code == 200, r.text
    roadmap = client.get("/api/v1/roadmaps").json()[0]
    tree = client.get("/api/v1/roadmaps/" + roadmap["id"]).json()
    return {
        "pillar_id": roadmap["pillar_id"],
        "roadmap_id": roadmap["id"],
        "topic": tree["weeks"][0]["days"][0]["topics"][0],
        "week_id": tree["weeks"][0]["id"],
        "content": content,
    }
