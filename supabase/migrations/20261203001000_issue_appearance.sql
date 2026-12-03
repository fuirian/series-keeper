-- 검사 종류 추가 (실험 3)
-- - hair_color: 누구인지는 맞지만 머리색이 레퍼런스와 다름
-- - duplicate : 한 화면에 같은 인물이 둘 이상 (AI가 얼굴을 복사)
-- - detail    : 무엇이 어떻게 다른지 (예: {"attribute":"hair_color","reference":"검정","found":"갈색","delta_e":15.0})
--               리포트 문구와 재생성 키트의 '고칠 점'에 쓴다
-- 적용: Supabase SQL Editor에 붙여 넣고 Run (한 번만)

alter table public.issue drop constraint issue_type_check;
alter table public.issue
  add constraint issue_type_check
  check (type in ('low_similarity', 'ambiguous', 'hair_color', 'duplicate'));

alter table public.issue add column detail jsonb;
