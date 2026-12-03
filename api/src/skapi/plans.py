"""요금제 한도. 아직 결제·요금제가 없어 모든 사용자는 '무료 베타'다 (docs/backend-plan.md 5.5).

숫자는 임시값이다. 요금제가 정해지면 사용자별 요금제를 DB에서 읽도록 바꾼다.
지금은 화면에 '얼마나 썼는지'를 보여 줄 뿐, 한도를 넘어도 검사를 막지 않는다.
"""

from dataclasses import dataclass


@dataclass(frozen=True)
class Plan:
    id: str
    name: str
    check_minutes_per_month: int  # 한 달에 검사할 수 있는 영상 길이(분)
    storage_bytes: int  # 회차 영상 저장 공간
    enforced: bool  # 한도를 넘으면 검사를 막는지


FREE_BETA = Plan(
    id="free_beta",
    name="무료 베타",
    check_minutes_per_month=60,
    storage_bytes=1024**3,  # 1GB (Supabase 무료 플랜 저장 공간 기준)
    enforced=False,
)


def plan_for(user_id: str) -> Plan:  # noqa: ARG001 — 요금제가 생기면 user_id로 찾는다
    return FREE_BETA
