"""분석 워커(Cloud Run Job) 깨우기.

배포 환경에서 분석 워커는 늘 켜 두지 않고 Cloud Run **Job**으로 둔다.
검사가 요청되면 백엔드가 Job을 한 번 실행시키고, Job은 '검사 대기' 회차를 모두 처리한 뒤 꺼진다.
(요청이 없을 때는 비용 0)

- WORKER_JOB이 비어 있으면(로컬 개발) 아무것도 하지 않는다. 로컬은 `skpipe worker`가 대기열을 직접 본다.
- 실패해도 검사 요청은 이미 DB에 기록됐으므로 사용자 오류로 만들지 않는다.
  못 깨운 회차는 Cloud Scheduler가 주기적으로 Job을 돌려 처리한다 (pipeline/deploy-worker.ps1).
- 짧은 시간에 여러 번 요청돼도 한 번만 깨운다. 이미 도는 Job이 대기열을 끝까지 비우기 때문이다.
"""

import logging
import time

import httpx

log = logging.getLogger("skapi.worker_trigger")

# Cloud Run 안에서 실행 계정의 접근 토큰을 주는 주소 (키 파일 없이 인증)
METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token"
RUN_API = "https://run.googleapis.com/v2"

# 같은 서버 인스턴스에서 이 시간 안에는 다시 깨우지 않는다 (초)
DEBOUNCE_SECONDS = 20.0
_last_started: float | None = None


def job_path(job: str, project: str, region: str) -> str:
    """'skworker'처럼 이름만 주면 Cloud Run API가 쓰는 전체 경로로 바꾼다."""
    if job.startswith("projects/"):
        return job
    return f"projects/{project}/locations/{region}/jobs/{job}"


async def start_worker(
    job: str,
    project: str = "",
    region: str = "",
    *,
    client: httpx.AsyncClient | None = None,
) -> bool:
    """워커 Job을 실행시킨다. 실행 요청을 보냈으면 True (설정이 없거나, 방금 깨웠거나, 실패하면 False)."""
    global _last_started
    if not job:
        return False
    if not job.startswith("projects/") and not (project and region):
        log.warning("WORKER_JOB이 이름만 있는데 GCP_PROJECT/GCP_REGION이 없습니다: %s", job)
        return False
    now = time.monotonic()
    if _last_started is not None and now - _last_started < DEBOUNCE_SECONDS:
        return False

    own_client = client is None
    http = client or httpx.AsyncClient(timeout=10)
    try:
        token_res = await http.get(METADATA_TOKEN_URL, headers={"Metadata-Flavor": "Google"})
        token_res.raise_for_status()
        token = token_res.json()["access_token"]
        res = await http.post(
            f"{RUN_API}/{job_path(job, project, region)}:run",
            headers={"Authorization": f"Bearer {token}"},
            json={},
        )
        res.raise_for_status()
    except (httpx.HTTPError, KeyError, ValueError) as e:
        log.warning("분석 워커를 깨우지 못했습니다 (스케줄러가 나중에 처리): %s", e)
        return False
    finally:
        if own_client:
            await http.aclose()

    _last_started = now
    log.info("분석 워커 Job 실행 요청: %s", job)
    return True


def reset_debounce() -> None:
    """테스트용: 마지막 실행 시각을 지운다."""
    global _last_started
    _last_started = None
