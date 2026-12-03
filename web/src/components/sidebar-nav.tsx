"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions/auth";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

type NavItem = { href: string; label: string; icon: React.ReactNode; match: (path: string) => boolean };

const iconProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const ITEMS: NavItem[] = [
  {
    href: "/",
    label: "대시보드",
    match: (p) => p === "/",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    href: "/series",
    label: "내 시리즈",
    // 시리즈 상세·새 시리즈·리포트도 '내 시리즈' 아래로 본다
    match: (p) => p.startsWith("/series"),
    icon: (
      <svg {...iconProps}>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </svg>
    ),
  },
  {
    href: "/usage",
    label: "사용량",
    match: (p) => p.startsWith("/usage"),
    icon: (
      <svg {...iconProps}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    ),
  },
  {
    href: "/mypage",
    label: "마이페이지",
    match: (p) => p.startsWith("/mypage"),
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" />
      </svg>
    ),
  },
];

/** 왼쪽 메뉴. 넓은 화면에선 로고가 있는 세로 막대, 좁은 화면에선 헤더 아래 가로 줄. */
export function SidebarNav() {
  const pathname = usePathname();

  return (
    <aside className="shrink-0 border-b border-line bg-surface md:sticky md:top-0 md:flex md:h-screen md:w-60 md:flex-col md:border-r md:border-b-0">
      <div className="hidden justify-center px-4 pt-8 pb-6 md:flex">
        <Brand stacked />
      </div>
      <nav aria-label="메인 메뉴" className="flex gap-1 overflow-x-auto px-2 py-2 md:flex-col md:overflow-visible md:px-4 md:py-0">
        {ITEMS.map((item) => {
          const active = item.match(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex shrink-0 items-center gap-3 rounded-xl px-3 py-2.5 text-sm ${
                active
                  ? "bg-primary-soft font-semibold text-primary-strong"
                  : "text-black/60 hover:bg-black/5 hover:text-foreground dark:text-white/60 dark:hover:bg-white/10"
              }`}
            >
              {item.icon}
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto hidden items-center justify-between border-t border-line px-4 py-4 md:flex">
        <form action={logout}>
          <button
            type="submit"
            className="rounded-lg px-3 py-2 text-sm text-black/60 hover:bg-black/5 hover:text-foreground dark:text-white/60 dark:hover:bg-white/10"
          >
            로그아웃
          </button>
        </form>
        <ThemeToggle />
      </div>
    </aside>
  );
}
