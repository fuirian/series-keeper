import Link from "next/link";

/** 로고 마크: 필름 프레임 + 돋보기 (컷을 들여다보는 검수 서비스). */
export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden>
      <rect x="3" y="7" width="26" height="20" rx="4" fill="var(--primary-soft)" stroke="var(--primary-strong)" strokeWidth="2" />
      <path d="M3 12h26M3 22h26" stroke="var(--primary-strong)" strokeWidth="1.5" opacity="0.5" />
      <path d="M14 13.5v7l5.5-3.5z" fill="var(--primary-strong)" />
      <circle cx="27" cy="25" r="7" fill="var(--surface)" stroke="var(--primary-strong)" strokeWidth="2.5" />
      <path d="M32 30l5 5" stroke="var(--primary-strong)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** 로고 + 이름. 사이드바(세로)·헤더(가로)에서 쓴다. */
export function Brand({ stacked = false }: { stacked?: boolean }) {
  return (
    <Link
      href="/"
      className={`inline-flex items-center gap-2 font-semibold tracking-tight ${stacked ? "flex-col text-lg" : "text-lg"}`}
    >
      <BrandMark size={stacked ? 48 : 30} />
      <span>
        Series<span className="text-primary-strong">Keeper</span>
      </span>
    </Link>
  );
}
