"""검사 요청 API와 분석 워커(Cloud Run Job) 깨우기. DB와 Google API는 가짜."""

import asyncio
from uuid import uuid4

import asyncpg
import httpx
import pytest
from conftest import SETTINGS, auth_header, make_token

from skapi import worker_trigger
from skapi.config import get_settings
from skapi.db import user_connection
from skapi.worker_trigger import job_path, reset_debounce, start_worker


@pytest.fixture(autouse=True)
def _fresh_debounce():
    reset_debounce()
    yield
    reset_debounce()


class FakeConn:
    def __init__(self, value=True, error: Exception | None = None):
        self.value = value
        self.error = error
        self.calls: list[tuple] = []

    async def fetchval(self, sql, *args):
        self.calls.append((sql, args))
        if self.error:
            raise self.error
        return self.value


def _use(app, conn):
    async def fake():
        yield conn

    app.dependency_overrides[user_connection] = fake


def _with_worker(app, monkeypatch, result=True):
    """WORKER_JOB이 설정된 배포 환경처럼 만들고, 실제 Google API 대신 호출만 기록한다."""
    app.dependency_overrides[get_settings] = lambda: SETTINGS.model_copy(
        update={"worker_job": "skworker", "gcp_project": "proj", "gcp_region": "asia-northeast3"}
    )
    calls: list[tuple] = []

    async def fake_start(job, project="", region=""):
        calls.append((job, project, region))
        return result

    monkeypatch.setattr("skapi.routers.analysis.start_worker", fake_start)
    return calls


# ───────── 검사 요청 API ─────────


def test_request_analysis_marks_pending_without_worker_locally(app, client):
    eid = uuid4()
    conn = FakeConn(value=True)
    _use(app, conn)

    res = client.post(f"/v1/episodes/{eid}/analysis", headers=auth_header(make_token()))

    assert res.status_code == 200
    # 로컬 개발(WORKER_JOB 없음)에서는 깨우지 않는다 → 로컬 skpipe worker가 처리
    assert res.json() == {"requested": True, "worker_started": False}
    sql, args = conn.calls[0]
    assert "request_episode_analysis" in sql
    assert args == (eid,)


def test_request_analysis_starts_worker_when_configured(app, client, monkeypatch):
    calls = _with_worker(app, monkeypatch)
    _use(app, FakeConn(value=True))

    res = client.post(f"/v1/episodes/{uuid4()}/analysis", headers=auth_header(make_token()))

    assert res.json() == {"requested": True, "worker_started": True}
    assert calls == [("skworker", "proj", "asia-northeast3")]


def test_already_pending_does_not_start_worker(app, client, monkeypatch):
    calls = _with_worker(app, monkeypatch)
    _use(app, FakeConn(value=False))  # 이미 검사 대기·검사 중, 또는 남의 회차

    res = client.post(f"/v1/episodes/{uuid4()}/analysis", headers=auth_header(make_token()))

    assert res.json() == {"requested": False, "worker_started": False}
    assert calls == []


def test_worker_failure_still_keeps_the_request(app, client, monkeypatch):
    _with_worker(app, monkeypatch, result=False)
    _use(app, FakeConn(value=True))

    res = client.post(f"/v1/episodes/{uuid4()}/analysis", headers=auth_header(make_token()))

    # 깨우기에 실패해도 검사 요청은 성공 (스케줄러가 나중에 처리)
    assert res.status_code == 200
    assert res.json() == {"requested": True, "worker_started": False}


def test_missing_sql_function_returns_409(app, client):
    _use(app, FakeConn(error=asyncpg.UndefinedFunctionError("no function")))

    res = client.post(f"/v1/episodes/{uuid4()}/analysis", headers=auth_header(make_token()))

    assert res.status_code == 409
    assert "20261120000700" in res.json()["detail"]


def test_request_analysis_requires_login(client):
    assert client.post(f"/v1/episodes/{uuid4()}/analysis").status_code == 401


def test_rejects_non_uuid_episode(app, client):
    _use(app, FakeConn())
    res = client.post("/v1/episodes/not-a-uuid/analysis", headers=auth_header(make_token()))
    assert res.status_code == 422


# ───────── 워커 깨우기 (Cloud Run Admin API) ─────────


def _google(handler):
    return httpx.AsyncClient(transport=httpx.MockTransport(handler))


def test_job_path_accepts_short_and_full_names():
    assert job_path("skworker", "p", "r") == "projects/p/locations/r/jobs/skworker"
    full = "projects/p/locations/r/jobs/x"
    assert job_path(full, "", "") == full


def test_start_worker_uses_metadata_token_and_runs_job():
    seen: list[httpx.Request] = []

    def handler(req: httpx.Request) -> httpx.Response:
        seen.append(req)
        if "metadata.google.internal" in req.url.host:
            return httpx.Response(200, json={"access_token": "tok", "expires_in": 3599})
        return httpx.Response(200, json={"name": "operations/1"})

    async def run():
        async with _google(handler) as c:
            return await start_worker("skworker", "proj", "asia-northeast3", client=c)

    assert asyncio.run(run()) is True
    token_req, run_req = seen
    assert token_req.headers["Metadata-Flavor"] == "Google"
    assert run_req.method == "POST"
    assert str(run_req.url) == "https://run.googleapis.com/v2/projects/proj/locations/asia-northeast3/jobs/skworker:run"
    assert run_req.headers["Authorization"] == "Bearer tok"


def test_start_worker_skips_when_not_configured():
    assert asyncio.run(start_worker("")) is False
    # 이름만 있고 프로젝트·리전이 없으면 경로를 만들 수 없다
    assert asyncio.run(start_worker("skworker")) is False


def test_start_worker_debounces_repeated_calls():
    count = {"run": 0}

    def handler(req: httpx.Request) -> httpx.Response:
        if "metadata" in req.url.host:
            return httpx.Response(200, json={"access_token": "tok"})
        count["run"] += 1
        return httpx.Response(200, json={})

    async def run_twice():
        async with _google(handler) as c:
            first = await start_worker("skworker", "p", "r", client=c)
            second = await start_worker("skworker", "p", "r", client=c)
        return first, second

    assert asyncio.run(run_twice()) == (True, False)
    assert count["run"] == 1


def test_start_worker_failure_is_not_raised_and_can_retry():
    def denied(req: httpx.Request) -> httpx.Response:
        if "metadata" in req.url.host:
            return httpx.Response(200, json={"access_token": "tok"})
        return httpx.Response(403, json={"error": "permission denied"})

    async def run():
        async with _google(denied) as c:
            return await start_worker("skworker", "p", "r", client=c)

    assert asyncio.run(run()) is False
    # 실패는 '깨웠다'로 치지 않으므로 다음 요청에서 다시 시도한다
    assert worker_trigger._last_started is None
