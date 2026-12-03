import { Card, Pill } from "@/components/page-parts";
import type { UsageStats } from "@/lib/api";
import { formatBytes } from "@/lib/episode-constants";

/**
 * 사용량 그래프. 라이브러리 없이 div 막대로 그린다 (서버 컴포넌트, 자바스크립트 불필요).
 * 색: 사용량·검사 = 테마 핑크, 한도 90% 넘으면 빨강, 이슈 = 상태 색(미처리 빨강 / 해결 민트 / 오탐 회색)
 */

const dateLabel = new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", timeZone: "UTC" });
const dayLabel = new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "UTC" });
// 날짜 문자열(YYYY-MM-DD)을 UTC 자정으로 읽어 그대로 월·일만 보여 준다
const asDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

function formatMinutes(seconds: number) {
  if (seconds < 60) return `${Math.round(seconds)}초`;
  const m = seconds / 60;
  return `${m < 10 ? m.toFixed(1) : Math.round(m)}분`;
}

function Meter({ label, used, limit, ratio }: { label: string; used: string; limit: string; ratio: number }) {
  const percent = Math.min(ratio, 1) * 100;
  const tone = ratio >= 1 ? "bg-red-500" : ratio >= 0.9 ? "bg-red-400" : "bg-primary";
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-sm tabular-nums">
          <strong className="text-lg">{used}</strong>
          <span className="text-black/50 dark:text-white/50"> / {limit}</span>
        </span>
      </div>
      <div
        role="meter"
        aria-label={`${label} 사용량`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(percent)}
        className="h-3 w-full overflow-hidden rounded-full bg-primary-soft"
      >
        {/* 아주 조금 썼어도 막대가 보이게 최소 폭을 둔다 */}
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${ratio > 0 ? Math.max(percent, 1.5) : 0}%` }} />
      </div>
      <span className="text-xs text-black/50 dark:text-white/50">
        {ratio >= 1 ? "한도를 넘었어요" : `${percent < 0.1 && ratio > 0 ? "0.1% 미만" : `${percent.toFixed(1)}%`} 사용`}
      </span>
    </div>
  );
}

/** 이번 달 사용량 / 요금제 한도 */
export function MonthUsageCard({ stats }: { stats: UsageStats }) {
  const { plan, month } = stats;
  const limitSeconds = plan.check_minutes_per_month * 60;
  const lastDay = new Date(asDate(month.resets_on).getTime() - 24 * 3600 * 1000);

  return (
    <Card
      title="이번 달 사용량"
      action={<Pill tone="pink">{plan.name}</Pill>}
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <Meter
          label="검사한 영상 길이"
          used={formatMinutes(month.check_seconds)}
          limit={`${plan.check_minutes_per_month}분`}
          ratio={month.check_seconds / limitSeconds}
        />
        <Meter
          label="영상 저장 공간"
          used={formatBytes(stats.storage_bytes)}
          limit={formatBytes(plan.storage_bytes)}
          ratio={stats.storage_bytes / plan.storage_bytes}
        />
      </div>
      <p className="text-xs text-black/60 dark:text-white/60">
        {dateLabel.format(asDate(month.start))} ~ {dateLabel.format(lastDay)} · 이번 달 검사 {month.checks}회
        (다시 검사 포함) · {dateLabel.format(asDate(month.resets_on))}에 검사 시간이 초기화돼요.
        {!plan.enforced && " 베타 기간에는 한도를 넘어도 검사가 막히지 않아요."}
        {!month.exact && " (검사 기록이 쌓이기 전이라 회차 기준으로 추정한 값이에요.)"}
      </p>
    </Card>
  );
}

export function DailyChecksChart({ days }: { days: UsageStats["daily_checks"] }) {
  const total = days.reduce((s, d) => s + d.count, 0);
  const max = Math.max(1, ...days.map((d) => d.count));
  const label = (iso: string) => dayLabel.format(asDate(iso));

  return (
    <Card
      title="일별 검사 횟수"
      action={<span className="text-xs text-black/50 dark:text-white/50">최근 30일 · 총 {total}회</span>}
    >
      <div className="flex h-36 items-end gap-[3px]" role="img" aria-label={`최근 30일 동안 검사 ${total}회`}>
        {days.map((d) => (
          <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${label(d.date)} · ${d.count}회`}>
            <div
              className={`w-full rounded-t-sm ${d.count > 0 ? "bg-primary group-hover:bg-primary-strong" : "bg-black/5 dark:bg-white/10"}`}
              style={{ height: d.count > 0 ? `${(d.count / max) * 100}%` : "2px" }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-xs text-black/50 tabular-nums dark:text-white/50">
        <span>{days.length > 0 && label(days[0].date)}</span>
        <span>{days.length > 0 && label(days[Math.floor(days.length / 2)].date)}</span>
        <span>오늘</span>
      </div>
      {total === 0 && <p className="text-sm text-black/50 dark:text-white/50">최근 30일 동안 검사한 회차가 없어요.</p>}
    </Card>
  );
}

const ISSUE_PARTS = [
  { key: "open", label: "미처리", color: "bg-red-500" },
  { key: "resolved", label: "해결됨", color: "bg-teal-500" },
  { key: "false_positive", label: "오탐", color: "bg-black/25 dark:bg-white/30" },
] as const;

export function IssueStatusChart({ issues }: { issues: UsageStats["issues"] }) {
  const total = issues.open + issues.resolved + issues.false_positive;
  const done = issues.resolved + issues.false_positive;

  return (
    <Card
      title="이슈 처리 현황"
      action={
        total > 0 ? (
          <span className="text-xs text-black/50 dark:text-white/50">
            총 {total}개 중 {done}개 확인
          </span>
        ) : undefined
      }
    >
      {total === 0 ? (
        <p className="text-sm text-black/50 dark:text-white/50">아직 발견된 이슈가 없어요.</p>
      ) : (
        <>
          <div
            className="flex h-4 w-full overflow-hidden rounded-full bg-black/5 dark:bg-white/10"
            role="img"
            aria-label={ISSUE_PARTS.map((p) => `${p.label} ${issues[p.key]}개`).join(", ")}
          >
            {ISSUE_PARTS.map((p) =>
              issues[p.key] > 0 ? (
                <div key={p.key} className={p.color} style={{ width: `${(issues[p.key] / total) * 100}%` }} />
              ) : null,
            )}
          </div>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
            {ISSUE_PARTS.map((p) => (
              <li key={p.key} className="flex items-center gap-1.5">
                <span className={`h-2.5 w-2.5 rounded-full ${p.color}`} aria-hidden />
                {p.label}
                <span className="font-semibold tabular-nums">{issues[p.key]}</span>
                <span className="text-black/50 tabular-nums dark:text-white/50">
                  ({Math.round((issues[p.key] / total) * 100)}%)
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
