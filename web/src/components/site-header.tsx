import Link from "next/link";
import { Suspense } from "react";
import { logout } from "@/app/actions/auth";
import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";
import { getCurrentUser } from "@/lib/supabase/server";

const ghostButton = "rounded-md px-4 py-2 text-sm font-medium hover:bg-black/5 dark:hover:bg-white/10";

/** 이메일 앞부분을 부를 이름으로 (예: harin.kim@… → harin.kim) */
function displayName(email: string | null) {
  return email ? email.split("@")[0] : "크리에이터";
}

/** 로그인했을 때: 인사 · 시리즈 검색 · 프로필. 세션을 읽으므로 Suspense 안. */
async function HeaderContent() {
  const user = await getCurrentUser();

  if (!user) {
    return (
      <>
        <Brand />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Link href="/login" className={ghostButton}>
            로그인
          </Link>
          <Link
            href="/signup"
            className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-on-primary hover:bg-primary-hover"
          >
            회원가입
          </Link>
        </div>
      </>
    );
  }

  const name = displayName(user.email);
  return (
    <>
      <div className="flex min-w-0 items-center gap-3">
        <span className="md:hidden">
          <Brand />
        </span>
        <p className="hidden truncate text-lg font-semibold md:block">
          안녕하세요, <span className="text-primary-strong">{name}</span>님
        </p>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {/* 시리즈 이름으로 찾기 → 내 시리즈 목록에서 걸러 보여 준다 */}
        <form action="/series" role="search" className="hidden sm:block">
          <label className="relative block">
            <span className="sr-only">시리즈 검색</span>
            <svg
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-black/40 dark:text-white/40"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              name="q"
              type="search"
              placeholder="시리즈 검색"
              className="w-56 rounded-xl border border-line bg-surface py-2 pr-3 pl-9 text-sm outline-none focus:border-primary-strong lg:w-72"
            />
          </label>
        </form>
        <span className="md:hidden">
          <ThemeToggle />
        </span>
        <form action={logout} className="md:hidden">
          <button type="submit" className="rounded-md px-2 py-2 text-sm hover:bg-black/5 dark:hover:bg-white/10">
            로그아웃
          </button>
        </form>
        <Link
          href="/mypage"
          title={`${user.email ?? ""} · 마이페이지`}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-on-primary ring-2 ring-surface hover:bg-primary-hover"
        >
          {name.charAt(0).toUpperCase()}
        </Link>
      </div>
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="flex h-[4.5rem] shrink-0 items-center justify-between gap-3 border-b border-line bg-surface px-4 sm:px-8">
      <Suspense fallback={<span />}>
        <HeaderContent />
      </Suspense>
    </header>
  );
}
