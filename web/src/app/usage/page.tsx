import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { ApiErrorNotice, Card, PageTitle } from "@/components/page-parts";
import { DailyChecksChart, IssueStatusChart, MonthUsageCard } from "@/components/usage-charts";
import { apiGet, type Me, type UsageStats } from "@/lib/api";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "사용량 · SeriesKeeper",
};

function Stat({ label, value, highlight }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className="rounded-xl border border-line p-4">
      <p className="text-xs text-black/50 dark:text-white/50">{label}</p>
      <p
        className={`mt-1 text-2xl font-semibold tabular-nums ${highlight ? "text-red-700 dark:text-red-300" : ""}`}
      >
        {value}
      </p>
    </div>
  );
}

/** 세션을 읽고 백엔드를 부르므로 Suspense 안에서 요청 때 렌더링된다. */
async function UsageContent() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [result, stats] = await Promise.all([apiGet<Me>("/v1/me"), apiGet<UsageStats>("/v1/me/stats")]);
  if (!result.ok && result.reason === "unauthorized") redirect("/login");
  if (!result.ok) return <ApiErrorNotice result={result} />;
  const { usage } = result.data;

  return (
    <div className="flex flex-col gap-5">
      {stats.ok ? (
        <>
          <MonthUsageCard stats={stats.data} />
          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <DailyChecksChart days={stats.data.daily_checks} />
            </div>
            <div className="lg:col-span-2">
              <IssueStatusChart issues={stats.data.issues} />
            </div>
          </div>
        </>
      ) : (
        <ApiErrorNotice result={stats} />
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="만든 것">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="시리즈" value={usage.series} />
            <Stat label="캐릭터" value={usage.characters} />
            <Stat label="회차" value={usage.episodes} />
          </div>
        </Card>
        <Card title="검사">
          <div className="grid grid-cols-2 gap-3">
            <Stat label="검사 완료 회차" value={usage.checked_episodes} />
            <Stat label="미처리 이슈" value={usage.open_issues} highlight={usage.open_issues > 0} />
          </div>
        </Card>
      </div>
    </div>
  );
}

export default function UsagePage() {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-6xl">
        <PageTitle title="사용량" description="이번 달 검사 시간과 저장 공간, 검사 현황을 봅니다." />
        <Suspense fallback={<p className="text-sm text-black/50 dark:text-white/50">불러오는 중…</p>}>
          <UsageContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
