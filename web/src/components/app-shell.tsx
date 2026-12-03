import { Suspense, type ReactNode } from "react";
import { SidebarNav } from "@/components/sidebar-nav";
import { SiteHeader } from "@/components/site-header";
import { getCurrentUser } from "@/lib/supabase/server";

/** 로그인했을 때만 왼쪽 메뉴를 보여 준다 (세션을 읽으므로 Suspense 안). */
async function Sidebar() {
  const user = await getCurrentUser();
  return user ? <SidebarNav /> : null;
}

/**
 * 공통 틀 (대시보드형): 왼쪽 메뉴(로고·메뉴·로그아웃) | 위 헤더(인사·검색·프로필) + 본문.
 * 본문 바탕(canvas)은 한 톤 어둡게 두고, 내용은 흰 카드(.card)에 담는다.
 */
export function AppShell({
  children,
  mainClassName = "flex flex-1 flex-col px-4 py-8 sm:px-8",
}: {
  children: ReactNode;
  mainClassName?: string;
}) {
  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <Suspense fallback={null}>
        <Sidebar />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col bg-canvas">
        <SiteHeader />
        <main className={`min-w-0 ${mainClassName}`}>{children}</main>
      </div>
    </div>
  );
}
