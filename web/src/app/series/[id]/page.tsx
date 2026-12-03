import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { Card, Pill } from "@/components/page-parts";
import { getSeries, STYLE_LABELS, type Series } from "@/lib/series";
import { getCurrentUser } from "@/lib/supabase/server";
import { CharactersTab } from "./characters-tab";
import { CoverField } from "./cover-field";
import { EpisodesTab } from "./episodes-tab";
import { LocationsTab } from "./locations-tab";
import { DeleteSeriesButton, SeriesSettingsForm } from "./settings-form";

export const metadata: Metadata = {
  title: "시리즈 · SeriesKeeper",
};

// 작업 순서대로: 캐릭터·장소를 먼저 등록하고, 회차(검사)는 마지막에 한다.
const TABS = [
  { key: "characters", label: "캐릭터" },
  { key: "locations", label: "장소" },
  { key: "episodes", label: "회차" },
  { key: "settings", label: "설정" },
] as const;
type TabKey = (typeof TABS)[number]["key"];
const DEFAULT_TAB: TabKey = TABS[0].key;

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });

function Tabs({ seriesId, active }: { seriesId: string; active: TabKey }) {
  return (
    // 알약 모양 탭 (흰 막대 위에서 선택된 탭만 핑크)
    <nav
      aria-label="시리즈 메뉴"
      className="mb-5 flex w-fit max-w-full gap-1 overflow-x-auto rounded-2xl border border-line bg-surface p-1.5 shadow-sm"
    >
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.key === DEFAULT_TAB ? `/series/${seriesId}` : `/series/${seriesId}?tab=${tab.key}`}
            aria-current={isActive ? "page" : undefined}
            className={`shrink-0 rounded-xl px-5 py-2 text-sm ${
              isActive
                ? "bg-primary-soft font-semibold text-primary-strong"
                : "text-black/60 hover:bg-black/5 hover:text-foreground dark:text-white/60 dark:hover:bg-white/10"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}

function TabContent({ series, tab, userId }: { series: Series; tab: TabKey; userId: string }) {
  switch (tab) {
    case "episodes":
      return <EpisodesTab seriesId={series.id} userId={userId} />;
    case "characters":
      return <CharactersTab seriesId={series.id} userId={userId} />;
    case "locations":
      return <LocationsTab seriesId={series.id} userId={userId} />;
    case "settings":
      return (
        <div className="grid gap-5 lg:grid-cols-5">
          <Card title="기본 정보" className="lg:col-span-3">
            <SeriesSettingsForm
              initial={{
                id: series.id,
                title: series.title,
                style: series.style,
                styleNote: series.style_note ?? "",
                stylePrompt: series.style_prompt ?? "",
              }}
            />
          </Card>
          <div className="flex flex-col gap-5 lg:col-span-2">
            <Card>
              <CoverField userId={userId} seriesId={series.id} coverUrl={series.cover_url ?? null} />
            </Card>
            <section className="card border-red-600/30 dark:border-red-400/30">
              <h3 className="font-semibold text-red-700 dark:text-red-300">시리즈 삭제</h3>
              <p className="mb-4 mt-1 text-sm text-black/60 dark:text-white/60">
                시리즈와 그 안의 모든 정보가 삭제되며 되돌릴 수 없습니다.
              </p>
              <DeleteSeriesButton id={series.id} title={series.title} />
            </section>
          </div>
        </div>
      );
  }
}

/** params·searchParams·세션을 모두 읽으므로 Suspense 안에서 요청 때 렌더링된다. */
async function SeriesDetail({
  params,
  searchParams,
}: {
  params: PageProps<"/series/[id]">["params"];
  searchParams: PageProps<"/series/[id]">["searchParams"];
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);

  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const series = await getSeries(id);
  if (!series) notFound(); // 없거나 다른 사람 시리즈

  const tab: TabKey = TABS.some((t) => t.key === query.tab) ? (query.tab as TabKey) : DEFAULT_TAB;

  return (
    <>
      <Link href="/series" className="text-sm text-black/50 hover:text-foreground dark:text-white/50">
        ← 내 시리즈
      </Link>
      {/* 시리즈 머리 카드: 대표 이미지 + 제목·화풍·메모 */}
      <section className="card mt-3 mb-5 flex items-center gap-5">
        <div className="hidden aspect-video w-44 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-soft/60 text-xs text-black/40 sm:flex dark:text-white/40">
          {series.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={series.cover_url} alt="" className="h-full w-full object-cover" />
          ) : (
            <Link href={`/series/${series.id}?tab=settings`} className="hover:text-primary-strong">
              + 대표 이미지
            </Link>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{series.title}</h1>
            <Pill tone="pink">{STYLE_LABELS[series.style] ?? series.style}</Pill>
          </div>
          {series.style_note && <p className="mt-1.5 text-sm text-black/60 dark:text-white/60">{series.style_note}</p>}
          <p className="mt-1.5 text-xs text-black/50 dark:text-white/50">
            {dateFormat.format(new Date(series.created_at))} 생성
          </p>
        </div>
      </section>

      <Tabs seriesId={series.id} active={tab} />
      <TabContent series={series} tab={tab} userId={user.id} />
    </>
  );
}

export default function SeriesPage({ params, searchParams }: PageProps<"/series/[id]">) {
  return (
    <>
      <AppShell>
        <div className="mx-auto w-full max-w-6xl">
          <Suspense fallback={<p className="text-sm text-black/50 dark:text-white/50">불러오는 중…</p>}>
            <SeriesDetail params={params} searchParams={searchParams} />
          </Suspense>
        </div>
      </AppShell>
    </>
  );
}
