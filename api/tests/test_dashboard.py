"""대시보드 API (DB는 가짜)."""

from datetime import UTC, datetime
from uuid import uuid4

from conftest import auth_header, make_token

from skapi.db import user_connection

COUNTS = {
    "series": 2,
    "characters": 3,
    "episodes": 4,
    "checked": 2,
    "in_progress": 1,
    "open_issues": 5,
    "resolved_issues": 1,
    "false_positive_issues": 0,
}


class FakeConn:
    def __init__(self, recent):
        self.recent = recent
        self.args: list = []

    async def fetchrow(self, sql, *args):
        return COUNTS

    async def fetch(self, sql, *args):
        self.args.append(args)
        return self.recent


def test_dashboard(app, client):
    ep = {
        "id": uuid4(),
        "series_id": uuid4(),
        "series_title": "테스트를 해보자",
        "number": 1,
        "title": None,
        "status": "done",
        "updated_at": datetime(2026, 12, 3, 5, 0, tzinfo=UTC),
        "issues": 5,
        "open_issues": 4,
    }
    conn = FakeConn([ep])

    async def fake():
        yield conn

    app.dependency_overrides[user_connection] = fake
    res = client.get("/v1/dashboard", headers=auth_header(make_token()))

    assert res.status_code == 200
    body = res.json()
    assert body["counts"] == COUNTS
    (recent,) = body["recent_episodes"]
    assert recent["series_title"] == "테스트를 해보자"
    assert recent["open_issues"] == 4
    assert conn.args == [(6,)]  # 최근 6개


def test_dashboard_needs_login(client):
    assert client.get("/v1/dashboard").status_code == 401
