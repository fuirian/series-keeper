import type { ReactNode } from "react";
import type { ApiResult } from "@/lib/api";

/** 메뉴 화면 공통 제목 */
export function PageTitle({ title, description }: { title: string; description?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {description && <p className="mt-1 text-sm text-black/60 dark:text-white/60">{description}</p>}
    </div>
  );
}

/** 흰 카드 + 제목 (오른쪽에 링크·버튼 자리). 대시보드형 화면의 기본 단위. */
export function Card({
  title,
  action,
  children,
  className = "",
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card flex flex-col gap-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** 예전 이름 호환: 섹션도 카드로 보여 준다 */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Card title={title}>{children}</Card>;
}

/** 작은 알약 모양 표시 (판정·상태) */
export function Pill({ tone = "neutral", children }: { tone?: "red" | "teal" | "pink" | "blue" | "neutral"; children: ReactNode }) {
  const tones = {
    red: "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300",
    teal: "bg-teal-50 text-teal-800 dark:bg-teal-950/40 dark:text-teal-300",
    pink: "bg-primary-soft text-primary-strong",
    blue: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300",
    neutral: "bg-black/5 text-black/70 dark:bg-white/10 dark:text-white/70",
  };
  return <span className={`inline-flex items-center rounded-lg px-2.5 py-1 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

/** 탭 맨 위의 사용 안내 (연한 핑크 상자) */
export function Hint({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-xl bg-primary-soft/60 px-4 py-3 text-sm text-black/70 dark:text-white/70">
      <span aria-hidden className="text-primary-strong">
        ✦
      </span>
      <p>{children}</p>
    </div>
  );
}

/** 백엔드 호출이 실패했을 때 안내 */
export function ApiErrorNotice({ result }: { result: ApiResult<unknown> }) {
  if (result.ok) return null;
  return (
    <p className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
      {result.reason === "unreachable"
        ? "백엔드(API) 서버에 연결하지 못했습니다. api 폴더에서 서버를 켜 주세요 (api/README.md)."
        : "정보를 불러오지 못했습니다. 잠시 후 새로고침해 주세요."}
    </p>
  );
}
