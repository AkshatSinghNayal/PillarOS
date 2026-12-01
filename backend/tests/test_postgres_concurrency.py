"""Multi-connection checks that require the explicitly selected disposable PostgreSQL database."""

import os
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from conftest import Client
from test_workflows import make_session

pytestmark = pytest.mark.skipif(
    not os.environ.get("PILLAROS_TEST_POSTGRES_URL"), reason="Requires disposable PostgreSQL"
)


def race(client, requests):
    barrier = Barrier(len(requests))

    def send(request):
        path, body = request
        with Client(client.app) as connection:
            connection.cookies.update(client.cookies)
            barrier.wait(timeout=10)
            response = connection.post(path, json=body)
            return response.status_code, response.json()

    with ThreadPoolExecutor(max_workers=len(requests)) as pool:
        return list(pool.map(send, requests))


def test_concurrent_focus_starts_serialize(client, curriculum):
    first = make_session(client, curriculum)
    second = make_session(client, curriculum, start_time="10:00")
    results = race(
        client, [(f"/api/v1/sessions/{s['id']}/action", {"action": "start"}) for s in (first, second)]
    )
    assert sorted(status for status, _ in results) == [200, 409]
    assert client.get("/api/v1/focus").json()["active_since"] is not None


def test_concurrent_completion_is_idempotent(client, curriculum):
    session = make_session(client, curriculum)
    request = (
        f"/api/v1/sessions/{session['id']}/action",
        {"action": "complete", "topic_status": "MASTERED", "manual_minutes": 30, "confirm_manual_time": True},
    )
    assert [status for status, _ in race(client, [request, request])] == [200, 200]
    dashboard = client.get("/api/v1/dashboard").json()
    assert dashboard["today_minutes"] == 30 and dashboard["progress"]["mastered"] == 1


def test_refresh_rotation_allows_only_one_use(client, account):
    results = race(client, [("/api/v1/auth/refresh", {}), ("/api/v1/auth/refresh", {})])
    assert sorted(status for status, _ in results) == [200, 401]
