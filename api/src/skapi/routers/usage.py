"""사용량 페이지: 이번 달 사용량/한도 + 그래프 데이터 (요청 1번)."""

from datetime import date, datetime, time, timedelta, timezone

import asyncpg
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from ..auth import CurrentUserDep, get_current_user
from ..db import UserConn
from ..plans import plan_for

router = APIRouter(tags=["usage"], dependencies=[Depends(get_current_user)])

STATS_DAYS = 30
# 한국은 일광절약시간이 없어 고정 +9시간으로 충분하다 (Windows에서 tzdata 없이도 동작)
KST = timezone(timedelta(hours=9), "Asia/Seoul")


class DailyCount(BaseModel):
    date: date
    count: int


class IssueCounts(BaseModel):
    open: int = 0
    resolved: int = 0
    false_positive: int = 0


class PlanInfo(BaseModel):
    id: str
    name: str
    check_minutes_per_month: int
    storage_bytes: int
    enforced: bool


class MonthUsage(BaseModel):
    start: date  # 이번 달 1일 (한국 날짜)
    resets_on: date  # 다음 달 1일
    checks: int  # 이번 달 검사 횟수 (다시 검사 포함)
    check_seconds: float  # 이번 달 검사한 영상 길이 합
    exact: bool  # False면 검사 기록 테이블이 없어 회차 기준으로 추정한 값


class UsageStats(BaseModel):
    plan: PlanInfo
    month: MonthUsage
    storage_bytes: int
    daily_checks: list[DailyCount]
    issues: IssueCounts


STORAGE_SQL = "select coalesce(sum(size_bytes), 0)::bigint as storage_bytes from public.episode"

# 검사가 끝난 회차를 한국 날짜별로 센다. 다시 검사하면 마지막 검사 날짜로 옮겨 간다.
DAILY_CHECKS_SQL = """
select (analysis_finished_at at time zone 'Asia/Seoul')::date as day, count(*) as n
from public.episode
where status = 'done' and analysis_finished_at >= $1
group by 1
"""

ISSUE_COUNTS_SQL = "select review, count(*) as n from public.issue group by review"

# 이번 달 검사 시간: 검사 기록(check_log)이 있으면 다시 검사까지 정확히 센다
MONTH_FROM_LOG_SQL = """
select count(*) as checks, coalesce(sum(duration_ms), 0)::bigint as ms
from public.check_log where created_at >= $1
"""
# 기록 테이블이 없으면(마이그레이션 1100 전) 이번 달 마지막 검사가 끝난 회차 기준으로 추정
MONTH_FROM_EPISODES_SQL = """
select count(*) as checks, coalesce(sum(duration_ms), 0)::bigint as ms
from public.episode where status = 'done' and analysis_finished_at >= $1
"""


def fill_days(rows: list[dict], today: date, days: int = STATS_DAYS) -> list[DailyCount]:
    """검사가 없던 날도 0으로 채워 오늘까지 days일을 빠짐없이 돌려준다."""
    by_day = {r["day"]: r["n"] for r in rows}
    start = today - timedelta(days=days - 1)
    return [DailyCount(date=d, count=by_day.get(d, 0)) for d in (start + timedelta(days=i) for i in range(days))]


def month_range(today: date) -> tuple[date, date]:
    start = today.replace(day=1)
    nxt = (start + timedelta(days=32)).replace(day=1)
    return start, nxt


@router.get("/me/stats")
async def get_my_stats(user: CurrentUserDep, conn: UserConn) -> UsageStats:
    """사용량 페이지: 요금제 한도, 이번 달 검사 시간, 저장 공간, 최근 30일 일별 검사, 이슈 처리 현황."""
    now = datetime.now(KST)
    today = now.date()
    since = datetime.combine(today - timedelta(days=STATS_DAYS - 1), time.min, tzinfo=KST)
    m_start, m_next = month_range(today)
    month_since = datetime.combine(m_start, time.min, tzinfo=KST)

    storage = await conn.fetchrow(STORAGE_SQL)
    daily = await conn.fetch(DAILY_CHECKS_SQL, since)
    issues = await conn.fetch(ISSUE_COUNTS_SQL)

    exact = True
    try:
        # 기록 테이블이 없을 때 실패해도 트랜잭션 전체가 깨지지 않게 저장점 안에서
        async with conn.transaction():
            month = await conn.fetchrow(MONTH_FROM_LOG_SQL, month_since)
    except asyncpg.UndefinedTableError:
        exact = False
        month = await conn.fetchrow(MONTH_FROM_EPISODES_SQL, month_since)

    plan = plan_for(user.id)
    return UsageStats(
        plan=PlanInfo(**plan.__dict__),
        month=MonthUsage(
            start=m_start,
            resets_on=m_next,
            checks=month["checks"],
            check_seconds=round(month["ms"] / 1000, 1),
            exact=exact,
        ),
        storage_bytes=storage["storage_bytes"] if storage else 0,
        daily_checks=fill_days([dict(r) for r in daily], today),
        issues=IssueCounts(**{r["review"]: r["n"] for r in issues if r["review"] in IssueCounts.model_fields}),
    )
