"""대시보드(홈) 한 화면에 필요한 데이터를 한 번에 (요청 1번)."""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..auth import get_current_user
from ..db import UserConn

router = APIRouter(tags=["dashboard"], dependencies=[Depends(get_current_user)])

RECENT_LIMIT = 6

# RLS가 본인 것만 보여 주므로 where owner_id 없이 세도 내 것만 나온다
COUNTS_SQL = """
select
  (select count(*) from public.series)                                     as series,
  (select count(*) from public.character)                                  as characters,
  (select count(*) from public.episode)                                    as episodes,
  (select count(*) from public.episode where status = 'done')              as checked,
  (select count(*) from public.episode where status in ('pending', 'processing')) as in_progress,
  (select count(*) from public.issue where review = 'open')                as open_issues,
  (select count(*) from public.issue where review = 'resolved')            as resolved_issues,
  (select count(*) from public.issue where review = 'false_positive')      as false_positive_issues
"""

# 최근 움직인 회차: 검사가 끝난 시각, 없으면 올린 시각 기준
RECENT_SQL = """
select e.id, e.series_id, s.title as series_title, e.number, e.title, e.status,
       coalesce(e.analysis_finished_at, e.created_at) as updated_at,
       (select count(*) from public.issue i where i.episode_id = e.id) as issues,
       (select count(*) from public.issue i where i.episode_id = e.id and i.review = 'open') as open_issues
from public.episode e
join public.series s on s.id = e.series_id
order by coalesce(e.analysis_finished_at, e.created_at) desc
limit $1
"""


class DashboardCounts(BaseModel):
    series: int
    characters: int
    episodes: int
    checked: int
    in_progress: int
    open_issues: int
    resolved_issues: int
    false_positive_issues: int


class RecentEpisode(BaseModel):
    id: UUID
    series_id: UUID
    series_title: str
    number: int
    title: str | None
    status: str
    updated_at: datetime
    issues: int
    open_issues: int


class Dashboard(BaseModel):
    counts: DashboardCounts
    recent_episodes: list[RecentEpisode]


@router.get("/dashboard")
async def get_dashboard(conn: UserConn) -> Dashboard:
    """홈 대시보드: 검사 현황 숫자 + 최근 움직인 회차."""
    counts = await conn.fetchrow(COUNTS_SQL)
    recent = await conn.fetch(RECENT_SQL, RECENT_LIMIT)
    return Dashboard(
        counts=DashboardCounts(**dict(counts)),
        recent_episodes=[RecentEpisode(**dict(r)) for r in recent],
    )
