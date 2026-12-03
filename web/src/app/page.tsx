import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { BrandMark } from "@/components/brand";
import { Donut } from "@/components/donut";
import { ApiErrorNotice, Card, PageTitle, Pill } from "@/components/page-parts";
import { NewSeriesCard, SeriesCard } from "@/components/series-card";
import { apiGet, type Dashboard } from "@/lib/api";
import { STATUS_LABELS } from "@/lib/episode-constants";
import { listMySeries, type Series } from "@/lib/series";
import { getCurrentUser } from "@/lib/supabase/server";

const timeFormat = new Intl.DateTimeFormat("ko-KR", {
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Seoul",
});

type Counts = Dashboard["counts"];
type Recent = Dashboard["recent_episodes"][number];

const STATUS_TONE = {
  uploaded: "neutral",
  pending: "neutral",
  processing: "blue",
  done: "teal",
  failed: "red",
} as const;

/* ───────── 다음 할 일 (참고 이미지의 '업로드 및 비교' 자리) ───────── */

type Step = { label: string; detail: string; done: boolean };

function nextAction(counts: Counts, series: Series[], recent: Recent[]) {
  const first = series[0];
  if (counts.series === 0 || !first) return { label: "첫 시리즈 만들기", href: "/series/new" };
  if (counts.characters === 0) return { label: "캐릭터 등록하기", href: `/series/${first.id}?tab=characters` };
  if (counts.episodes === 0) return { label: "회차 영상 올리기", href: `/series/${first.id}?tab=episodes` };
  const toReview = recent.find((e) => e.status === "done" && e.open_issues > 0);
  if (toReview) return { label: "미처리 이슈 검토하기", href: `/series/${toReview.series_id}/episodes/${toReview.id}` };
  return { label: "새 회차 올리기", href: `/series/${(recent[0]?.series_id ?? first.id)}?tab=episodes` };
}

function StepTile({ index, step }: { index: number; step: Step }) {
  return (
    <div
      className={`flex flex-col gap-3 rounded-xl border border-dashed p-4 ${
        step.done ? "border-primary-strong/40 bg-primary-soft/40" : "border-line"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">
          {index}. {step.label}
        </span>
        {step.done ? (
          <span className="text-xs font-medium text-teal-700 dark:text-teal-300">완료</span>
        ) : (
          <span className="text-xs text-black/50 dark:text-white/50">대기</span>
        )}
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-line">
        <div className={`h-full rounded-full ${step.done ? "w-full bg-primary" : "w-0"}`} />
      </div>
      <span className="text-xs text-black/60 dark:text-white/60">{step.detail}</span>
    </div>
  );
}

function NextStepsCard({ counts, series, recent }: { counts: Counts; series: Series[]; recent: Recent[] }) {
  const steps: Step[] = [
    {
      label: "바이블 등록",
      detail: `시리즈 ${counts.series} · 캐릭터 ${counts.characters}`,
      done: counts.series > 0 && counts.characters > 0,
    },
    { label: "회차 업로드", detail: `회차 ${counts.episodes}개`, done: counts.episodes > 0 },
    {
      label: "검사 · 검토",
      detail: counts.in_progress > 0 ? `검사 중 ${counts.in_progress}개` : `검사 완료 ${counts.checked}개`,
      done: counts.checked > 0 && counts.open_issues === 0,
    },
  ];
  const action = nextAction(counts, series, recent);

  return (
    <Card title="다음 할 일" className="lg:col-span-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <StepTile key={s.label} index={i + 1} step={s} />
        ))}
      </div>
      <Link
        href={action.href}
        className="mt-auto rounded-xl bg-primary px-4 py-3 text-center text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
      >
        {action.label} →
      </Link>
    </Card>
  );
}

/* ───────── 검사 결과 개요 (도넛) ───────── */

function OverviewCard({ counts }: { counts: Counts }) {
  const total = counts.open_issues + counts.resolved_issues + counts.false_positive_issues;
  const handled = counts.resolved_issues + counts.false_positive_issues;
  const hasIssues = total > 0;
  // 이슈가 있으면 '처리율', 없으면 '검사 완료율'
  const percent = hasIssues
    ? Math.round((handled / total) * 100)
    : counts.episodes > 0
      ? Math.round((counts.checked / counts.episodes) * 100)
      : 0;

  return (
    <Card title="검사 결과 개요" className="lg:col-span-2">
      <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col xl:flex-row">
        <Donut percent={percent} label={hasIssues ? "이슈 처리율" : "검사 완료율"} value={`${percent}%`} />
        <div className="flex w-full flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            {counts.open_issues > 0 ? (
              <Pill tone="red">미처리 이슈 {counts.open_issues}개</Pill>
            ) : (
              <Pill tone="teal">미처리 이슈 없음</Pill>
            )}
            <Pill tone="pink">
              검사 완료 {counts.checked} / {counts.episodes}회
            </Pill>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            <dt className="text-black/60 dark:text-white/60">해결됨</dt>
            <dd className="text-right tabular-nums">{counts.resolved_issues}</dd>
            <dt className="text-black/60 dark:text-white/60">오탐</dt>
            <dd className="text-right tabular-nums">{counts.false_positive_issues}</dd>
            <dt className="text-black/60 dark:text-white/60">검사 중</dt>
            <dd className="text-right tabular-nums">{counts.in_progress}</dd>
          </dl>
        </div>
      </div>
    </Card>
  );
}

/* ───────── 최근 회차 ───────── */

function RecentCard({ recent }: { recent: Recent[] }) {
  return (
    <Card title="최근 회차" className="lg:col-span-5">
      {recent.length === 0 ? (
        <p className="py-6 text-center text-sm text-black/50 dark:text-white/50">
          아직 올린 회차가 없습니다. 시리즈의 회차 탭에서 영상을 올려 보세요.
        </p>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {recent.map((e) => {
            const report = e.status === "done" ? `/series/${e.series_id}/episodes/${e.id}` : null;
            return (
              <li key={e.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm text-black/60 dark:text-white/60">{e.series_title}</span>
                    <span className="font-semibold tabular-nums">{e.number}화</span>
                    {e.title && <span className="truncate text-sm">{e.title}</span>}
                    <Pill tone={STATUS_TONE[e.status]}>{STATUS_LABELS[e.status]}</Pill>
                  </div>
                  <p className="mt-0.5 text-xs text-black/50 dark:text-white/50">{timeFormat.format(new Date(e.updated_at))}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {e.status === "done" &&
                    (e.open_issues > 0 ? (
                      <Pill tone="red">미처리 {e.open_issues}</Pill>
                    ) : (
                      <Pill tone="teal">{e.issues > 0 ? "모두 처리" : "이슈 없음"}</Pill>
                    ))}
                  <Link
                    href={report ?? `/series/${e.series_id}?tab=episodes`}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                      report
                        ? "bg-primary text-on-primary hover:bg-primary-hover"
                        : "border border-line hover:bg-black/5 dark:hover:bg-white/10"
                    }`}
                  >
                    {report ? "리포트" : "회차 보기"}
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

/* ───────── 화면 ───────── */

async function DashboardContent({ verified }: { verified: boolean }) {
  const [dashboard, seriesResult] = await Promise.all([apiGet<Dashboard>("/v1/dashboard"), listMySeries()]);
  const series = seriesResult.ok ? seriesResult.series : [];

  return (
    <div className="flex flex-col gap-5">
      {verified && (
        <p
          role="status"
          className="rounded-xl bg-teal-50 px-4 py-3 text-sm text-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
        >
          이메일 인증이 완료되었습니다. 가입을 환영합니다!
        </p>
      )}

      {dashboard.ok ? (
        <div className="grid gap-5 lg:grid-cols-5">
          <NextStepsCard counts={dashboard.data.counts} series={series} recent={dashboard.data.recent_episodes} />
          <OverviewCard counts={dashboard.data.counts} />
          <RecentCard recent={dashboard.data.recent_episodes} />
        </div>
      ) : (
        <ApiErrorNotice result={dashboard} />
      )}

      <Card
        title="내 시리즈"
        action={
          <Link href="/series" className="text-sm font-medium text-primary-strong hover:underline">
            전체 보기 →
          </Link>
        }
      >
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {series.slice(0, 2).map((s) => (
            <SeriesCard key={s.id} series={s} />
          ))}
          <NewSeriesCard />
        </ul>
      </Card>
    </div>
  );
}

function Landing() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
      <BrandMark size={72} />
      <h1 className="text-4xl font-bold tracking-tight sm:text-6xl">
        Series<span className="text-primary-strong">Keeper</span>
      </h1>
      <p className="max-w-lg text-black/60 dark:text-white/60">
        AI로 만든 연재물의 캐릭터·장소를 시리즈 단위로 관리하고,
        <br />
        회차마다 달라진 컷을 찾아 줍니다.
      </p>
      <Link
        href="/signup"
        className="rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-on-primary shadow-sm hover:bg-primary-hover"
      >
        무료로 시작하기
      </Link>
    </div>
  );
}

/** 로그인 여부에 따라 대시보드 또는 소개를 보여 준다. */
async function HomeContent({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const [user, query] = await Promise.all([getCurrentUser(), searchParams]);
  if (!user) return <Landing />;

  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageTitle title="대시보드" description="시리즈 바이블과 회차 검사 현황을 한눈에 봅니다." />
      <Suspense fallback={<p className="text-sm text-black/50 dark:text-white/50">불러오는 중…</p>}>
        <DashboardContent verified={query.verified === "1"} />
      </Suspense>
    </div>
  );
}

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <HomeContent searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}
