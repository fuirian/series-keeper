"""검사 요청: 회차를 '검사 대기'로 바꾸고 분석 워커를 깨운다."""

from typing import Annotated
from uuid import UUID

import asyncpg
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from ..auth import get_current_user
from ..config import Settings, get_settings
from ..db import UserConn
from ..worker_trigger import start_worker

router = APIRouter(tags=["analysis"], dependencies=[Depends(get_current_user)])

NEEDS_MIGRATION = (
    "분석 SQL이 아직 적용되지 않았습니다. "
    "supabase/migrations의 20261120000700_episode_uploaded_status.sql까지 실행해 주세요."
)


class AnalysisRequested(BaseModel):
    # False면 이미 검사 대기·검사 중이거나, 내 회차가 아니다
    requested: bool
    # 배포 환경에서 워커 Job 실행을 보냈는지 (로컬 개발에서는 항상 False)
    worker_started: bool


@router.post("/episodes/{episode_id}/analysis")
async def request_analysis(
    episode_id: UUID,
    conn: UserConn,
    settings: Annotated[Settings, Depends(get_settings)],
) -> AnalysisRequested:
    """검사하기 / 다시 검사.

    본인 회차인지, 지금 상태(검사 전·완료·실패만 가능)인지는 DB 함수가 확인한다.
    """
    try:
        changed = await conn.fetchval("select public.request_episode_analysis($1)", episode_id)
    except asyncpg.UndefinedFunctionError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, NEEDS_MIGRATION) from e

    started = False
    if changed:
        started = await start_worker(settings.worker_job, settings.gcp_project, settings.gcp_region)
    return AnalysisRequested(requested=bool(changed), worker_started=started)
