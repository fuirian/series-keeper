# SeriesKeeper — Claude 작업 규칙

AI로 만든 연재 영상(드라마·애니)의 캐릭터·장소 바이블을 관리하고, 회차 영상에서 캐릭터가 레퍼런스와 다르게 나온 컷을 찾아 주는 서비스. 1인 개발 포트폴리오 → 상용화 목표.

## 구조

```
web/       화면 (Next.js 16, React 19, Tailwind 4)     — Vercel
api/       백엔드 (FastAPI, 패키지 skapi)              — Cloud Run 서울 (배포 준비됨)
pipeline/  AI 분석 (skpipe: 컷 분할·얼굴 비교, 워커)   — 지금은 로컬 실행
supabase/  DB 스키마 (migrations/, 수동 적용)          — Supabase 서울(ap-northeast-2)
docs/      계획서·실험 기록 (backend-plan, regen-kit-plan, experiments)
```

## 아키텍처 원칙 (docs/backend-plan.md)

- **웹 → 백엔드(FastAPI) → DB + AI.** 새 기능의 데이터 읽기·쓰기는 `api/`에 만든다. 웹 서버 액션에 **새** Supabase DB 코드를 넣지 않는다. 기존 서버 액션은 계획서 3·4단계에서 화면 단위로 옮긴다.
- 웹은 `web/src/lib/api.ts`의 `apiGet`(서버 컴포넌트) / `apiRequest`(서버 액션)로 백엔드를 부른다. 백엔드 응답 타입은 `api/`의 Pydantic 모델과 같은 모양으로 맞춘다.
- 백엔드 DB 접근은 **요청한 사용자 권한**(`db.py`의 `UserConn`: `set local role authenticated` + JWT claims) → RLS가 그대로 걸린다. 서버 권한(풀 직접)은 꼭 필요한 한 줄만, 검증한 토큰의 본인 id로만.
- 보호된 라우터는 `dependencies=[Depends(get_current_user)]`로 로그인을 따로 강제한다.
- 파일 업로드: 브라우저 → Storage 직접 업로드 → 서버가 **경로 모양을 확인**하고 기록 → 예전 파일 삭제. 경로는 `{user_id}/{series_id}/...` (Storage 정책: 첫 폴더가 본인 id). 서명 URL·삭제는 사용자 토큰으로 (`api/src/skapi/storage.py`).
- 웹·백엔드·DB는 모두 서울 리전에 둔다 (요청당 지연 때문).

## DB 변경

- `supabase/migrations/YYYYMMDDHHMMSS_이름.sql` 새 파일로. 이미 적용된 파일은 고치지 않는다.
- 적용은 **사용자가 Supabase SQL Editor에서 수동 실행**한다. 실행해 달라고 안내하고, `supabase/README.md` 적용 기록 표에 한 줄 추가.
- 새 테이블: RLS 켜기 + 본인 행 정책 + `authenticated`에 필요한 grant만 (이 프로젝트는 자동 grant 없음).
- 마이그레이션 전에도 화면이 깨지지 않게: 웹은 없는 칸(42703)이면 그 칸 없이 다시 읽고, 백엔드는 409 + "어느 SQL을 적용하라"는 안내.

## 확인 명령 (커밋 전에 관련된 것 모두)

```powershell
cd web;      npm run lint; npm run typecheck; npm run build
cd api;      .\.venv\Scripts\python.exe -m ruff check .; .\.venv\Scripts\python.exe -m ruff format --check .; .\.venv\Scripts\python.exe -m pytest
cd pipeline; .\.venv\Scripts\python.exe -m pytest
```

CI(`.github/workflows/web.yml`, `api.yml`, `pipeline.yml`)도 같은 것을 폴더별로 돌린다. `worker-image.yml`은 워커 배포 이미지를 빌드하고 네트워크 없이 모델 로드를 확인한다 (`pipeline/` Dockerfile·의존성·소스가 바뀔 때). 로컬에서는 `cd pipeline; docker build -t skworker .`

## Next.js 16 주의 (web/AGENTS.md)

학습한 Next.js와 다르다. 모르면 `web/node_modules/next/dist/docs/`를 먼저 본다.
- `cacheComponents: true` → 세션·`params`·`searchParams`를 읽는 컴포넌트는 `<Suspense>` 안에.
- `getCurrentUser()`·`apiGet()`은 `connection()`을 부른다 (요청 때 렌더링). 서버 액션에서는 `apiRequest`.
- 미들웨어 대신 `proxy.ts`, 페이지 타입은 전역 `PageProps<"/경로">`.
- lint `react-hooks/set-state-in-effect`: setState는 effect가 아니라 이벤트·액션 안에서.
- 한국어 줄바꿈은 `word-break: keep-all`.

## Git · PR

- 기능은 `feat/…`·`fix/…` 브랜치 → PR. 문서만 바꿀 때는 main에 바로 커밋.
- **열린 PR이 있으면 그 브랜치에 커밋한다.** 새 PR을 따로 만들거나 PR을 쌓지 않는다. 작업 시작 전에 PR이 머지됐는지 확인하고, 머지됐으면 최신 main에서 새 브랜치.
- 작업이 끝나면 PR까지 올려 둔다 (브랜치만 남으면 다른 작업이 먼저 머지될 때 기능이 사라진 것처럼 보인다).
- 커밋·푸시·PR은 사용자가 요청할 때만. 강제 푸시는 사용자 확인 후.
- **커밋 메시지·PR 본문에 Claude 이름, `Co-Authored-By`, "Generated with Claude Code"를 넣지 않는다.**
- 커밋 메시지는 한국어, `feat(web): …` / `fix(api): …` / `docs: …` 형식. 본문에 "왜"를 쓴다.

## 비밀 값

- `.env` 파일은 커밋하지 않는다 (`.gitignore`). 커밋 전에 스테이징 목록에 `.env`가 없는지 확인.
- 키·비밀번호 값을 출력하거나 채팅에 쓰지 않는다. 필요하면 "있다/없다"만 확인한다.
- 관리자 키(`SUPABASE_SECRET_KEY`)·`DATABASE_URL`은 `api/.env`, `pipeline/.env`에만. 웹에는 공개 키(publishable)만.

## 화면 확인

- **UI는 사용자가 직접 확인한다.** 개발 서버를 띄우거나 스크린샷을 찍지 않는다. 바꾼 뒤 확인 방법과 실행 명령을 안내한다.
- 로컬 실행 (터미널 3개):
  ```powershell
  npm --prefix web run dev                                                     # 웹 :3000
  cd api; .\.venv\Scripts\uvicorn.exe skapi.main:create_app --factory --reload  # 백엔드 :8000
  cd pipeline; .\.venv\Scripts\skpipe.exe worker                                # 분석 워커
  ```
- 백엔드 동작 확인처럼 화면이 아닌 것은 직접 확인해도 된다 (실제 DB는 **읽기만**, 쓰기는 사용자 허락 후).

## 소통

- 한국어, 쉬운 말로. 결과는 표·목록으로 짧게.
- 파이썬 백엔드는 처음이라 새 개념(Depends, Pydantic, async 등)은 한두 줄 설명을 곁들인다.
- 확인하지 못한 것은 "확인 못 함"이라고 분명히 쓴다.
