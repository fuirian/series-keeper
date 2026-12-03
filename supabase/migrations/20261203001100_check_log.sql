-- 검사 기록: 검사가 끝날 때마다 한 줄 (다시 검사도 따로 센다)
-- 이번 달 검사 시간(분)·요금제 한도 계산에 쓴다 (docs/backend-plan.md 5.5 사용량)
-- 회차를 지워도 사용량은 남아야 하므로 episode_id는 null로 바뀐다
-- 적용: Supabase SQL Editor에 붙여 넣고 Run (한 번만)

create table public.check_log (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null references auth.users (id) on delete cascade,
  episode_id   uuid references public.episode (id) on delete set null,
  duration_ms  integer not null default 0 check (duration_ms >= 0),  -- 검사한 영상 길이
  backend      text,
  created_at   timestamptz not null default now()
);

create index check_log_owner_created_idx on public.check_log (owner_id, created_at desc);

alter table public.check_log enable row level security;

-- 사용자는 본인 기록을 읽기만 한다. 쓰기는 분석 워커(service_role)만.
create policy "check_log_select_own" on public.check_log
  for select to authenticated
  using ((select auth.uid()) = owner_id);

grant select on table public.check_log to authenticated;
grant select, insert on table public.check_log to service_role;
