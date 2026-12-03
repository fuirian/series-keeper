import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { PageTitle } from "@/components/page-parts";
import { NewSeriesCard, SeriesCard } from "@/components/series-card";
import { listMySeries } from "@/lib/series";
import { getCurrentUser } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "내 시리즈 · SeriesKeeper",
};

/** 내 시리즈 전체 (헤더 검색 ?q= 로 제목 걸러 보기). 세션·주소를 읽으므로 Suspense 안. */
async function SeriesList({ searchParams }: { searchParams: PageProps<"/series">["searchParams"] }) {
  const [user, query] = await Promise.all([getCurrentUser(), searchParams]);
  if (!user) redirect("/login");

  const q = typeof query.q === "string" ? query.q.trim() : "";
  const result = await listMySeries();
  if (!result.ok) {
    return (
      <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
        시리즈 목록을 불러오지 못했습니다. 잠시 후 새로고침해 주세요.
      </p>
    );
  }

  const series = q ? result.series.filter((s) => s.title.toLowerCase().includes(q.toLowerCase())) : result.series;

  return (
    <>
      {q && (
        <p className="mb-4 text-sm text-black/60 dark:text-white/60">
          &lsquo;{q}&rsquo; 검색 결과 {series.length}개 ·{" "}
          <Link href="/series" className="text-primary-strong underline underline-offset-2">
            전체 보기
          </Link>
        </p>
      )}
      {result.series.length === 0 && (
        <p className="mb-4 text-sm text-black/60 dark:text-white/60">
          아직 시리즈가 없습니다. 첫 시리즈를 만들어 캐릭터와 회차를 관리해 보세요.
        </p>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {series.map((s) => (
          <SeriesCard key={s.id} series={s} />
        ))}
        {!q && <NewSeriesCard />}
      </ul>
    </>
  );
}

export default function SeriesIndexPage({ searchParams }: PageProps<"/series">) {
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-6xl">
        <div className="flex items-start justify-between gap-4">
          <PageTitle title="내 시리즈" description="시리즈마다 캐릭터·장소 바이블과 회차 검사 결과를 관리합니다." />
          <Link
            href="/series/new"
            className="shrink-0 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-on-primary hover:bg-primary-hover"
          >
            + 새 시리즈
          </Link>
        </div>
        <Suspense fallback={<p className="text-sm text-black/50 dark:text-white/50">불러오는 중…</p>}>
          <SeriesList searchParams={searchParams} />
        </Suspense>
      </div>
    </AppShell>
  );
}
