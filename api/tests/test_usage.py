"""사용량 API (/v1/me/stats). DB는 가짜."""

from contextlib import asynccontextmanager
from datetime import date, datetime, timedelta

import asyncpg
from conftest import auth_header, make_token

from skapi.db import user_connection
from skapi.routers.usage import KST, STATS_DAYS, fill_days, month_range


class StatsConn:
    """/v1/me/stats가 보내는 쿼리마다 다른 결과를 돌려준다."""

    def __init__(self, storage=0, daily=(), issues=(), month=None, log_missing=False):
        self.storage, self.daily, self.issues = storage, list(daily), list(issues)
        self.month = month or {"checks": 0, "ms": 0}
        self.log_missing = log_missing
        self.queries: list[str] = []

    @asynccontextmanager
    async def _tx(self):
        yield

    def transaction(self):
        return self._tx()

    async def fetchrow(self, sql, *args):
        self.queries.append(sql)
        if "check_log" in sql:
            if self.log_missing:
                raise asyncpg.UndefinedTableError('relation "public.check_log" does not exist')
            return self.month
        if "sum(duration_ms)" in sql:  # 기록 테이블이 없을 때 회차 기준 추정
            return {"checks": 1, "ms": 40_000}
        return {"storage_bytes": self.storage}

    async def fetch(self, sql, *args):
        self.queries.append(sql)
        return self.daily if "analysis_finished_at" in sql else self.issues


def _use(app, conn):
    async def fake():
        yield conn

    app.dependency_overrides[user_connection] = fake


def test_stats_month_plan_and_charts(app, client):
    today = datetime.now(KST).date()
    conn = StatsConn(
        storage=4_200_000,
        daily=[{"day": today, "n": 2}, {"day": today - timedelta(days=3), "n": 1}],
        issues=[{"review": "open", "n": 5}, {"review": "resolved", "n": 2}],
        month={"checks": 3, "ms": 120_500},
    )
    _use(app, conn)

    res = client.get("/v1/me/stats", headers=auth_header(make_token()))

    assert res.status_code == 200
    body = res.json()
    assert body["plan"]["name"] == "무료 베타"
    assert body["plan"]["check_minutes_per_month"] == 60
    assert body["plan"]["enforced"] is False
    assert body["month"]["checks"] == 3
    assert body["month"]["check_seconds"] == 120.5
    assert body["month"]["exact"] is True
    assert body["month"]["start"] == today.replace(day=1).isoformat()
    assert body["storage_bytes"] == 4_200_000
    days = body["daily_checks"]
    assert len(days) == STATS_DAYS and days[-1] == {"date": today.isoformat(), "count": 2}
    assert sum(d["count"] for d in days) == 3
    assert body["issues"] == {"open": 5, "resolved": 2, "false_positive": 0}


def test_month_falls_back_when_check_log_missing(app, client):
    _use(app, StatsConn(log_missing=True))
    body = client.get("/v1/me/stats", headers=auth_header(make_token())).json()
    assert body["month"]["exact"] is False
    assert body["month"]["check_seconds"] == 40.0


def test_month_range_handles_year_end():
    assert month_range(date(2026, 12, 3)) == (date(2026, 12, 1), date(2027, 1, 1))
    assert month_range(date(2027, 2, 28)) == (date(2027, 2, 1), date(2027, 3, 1))


def test_fill_days_zero_fills():
    today = date(2026, 12, 3)
    days = fill_days([{"day": today, "n": 4}], today, days=3)
    assert [(d.date, d.count) for d in days] == [(date(2026, 12, 1), 0), (date(2026, 12, 2), 0), (today, 4)]


def test_stats_requires_login(client):
    assert client.get("/v1/me/stats").status_code == 401
