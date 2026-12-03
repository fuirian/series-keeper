import Link from "next/link";
import { STYLE_LABELS, type Series } from "@/lib/series";

const dateFormat = new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeZone: "Asia/Seoul" });

/** 시리즈 카드 (대표 이미지 + 제목 + 화풍). 대시보드·시리즈 목록에서 쓴다. */
export function SeriesCard({ series }: { series: Series }) {
  return (
    <li>
      <Link
        href={`/series/${series.id}`}
        className="card flex h-full flex-col p-3 transition-colors hover:border-primary-strong"
      >
        <div className="mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-xl bg-primary-soft/60 text-xs text-black/40 dark:text-white/40">
          {series.cover_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={series.cover_url} alt="" className="h-full w-full object-cover" />
          ) : (
            "대표 이미지 없음"
          )}
        </div>
        <div className="flex items-center gap-2 px-1">
          <h3 className="truncate font-semibold">{series.title}</h3>
          <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary-strong">
            {STYLE_LABELS[series.style] ?? series.style}
          </span>
        </div>
        {series.style_note && (
          <p className="mt-1 line-clamp-2 px-1 text-sm text-black/60 dark:text-white/60">{series.style_note}</p>
        )}
        <p className="mt-auto px-1 pt-3 text-xs text-black/50 dark:text-white/50">
          {dateFormat.format(new Date(series.created_at))} 생성
        </p>
      </Link>
    </li>
  );
}

export function NewSeriesCard() {
  return (
    <li>
      <Link
        href="/series/new"
        className="flex h-full min-h-48 items-center justify-center rounded-2xl border-2 border-dashed border-line bg-surface/60 text-sm font-medium text-black/60 hover:border-primary-strong hover:text-primary-strong dark:text-white/60"
      >
        + 새 시리즈 만들기
      </Link>
    </li>
  );
}
