# 분석 워커 배포 계획

> 상태: **구현 중** (2026-12-03). 4장의 1~4단계 완료(`feat/worker-deploy`, 워커 이미지 로컬 빌드 성공). 5·6단계(실제 배포)는 아직.
> 상위 계획: [backend-plan.md](backend-plan.md) 6단계(배포) 중 "워커 서버".

지금 분석 워커(`skpipe worker`)는 **개발자 PC에서만** 돈다. 친구·테스터가 영상을 올려도 PC에서 워커를 켜기 전까지는 '검사 대기'에 머문다.
이 문서는 워커를 서버에 올려 **외부 사용자가 업로드 → 검사 → 리포트까지 혼자 쓸 수 있게** 하는 계획이다.

---

## 1. 결정: Google Cloud Run (서울, asia-northeast3)

| | **Google Cloud Run** (선택) | AWS EC2 프리티어 | AWS Lambda |
| --- | --- | --- | --- |
| 무료 범위 | **매달 무료 한도, 기간 제한 없음** | 신규 계정 크레딧 $100~200, 최대 6개월 | 매달 무료 한도, 기간 제한 없음 |
| 워커 실행 방식 | 검사 요청 때만 켜짐 (Job) | 서버를 계속 켜 둬야 함 | 요청 때만 실행 |
| 메모리 | 2GB 이상 자유 | 무료 서버 1GB → PyTorch 워커에 부족 | 최대 10GB |
| 준비 상태 | 백엔드 배포 스크립트(`api/deploy.ps1`)·Dockerfile 있음 | 처음부터 | 처음부터, FastAPI 변환 필요 |
| 서버 관리 | 없음 | OS·보안 직접 | 없음 |

**선택 이유**
- 기간 제한 없는 무료 한도 → 베타를 길게 운영해도 비용 부담이 거의 없다. AWS 프리티어는 6개월 뒤가 문제.
- 워커는 PyTorch + DINOv2 때문에 메모리 약 2GB가 필요 → AWS 무료 서버(1GB)에 맞지 않는다.
- 백엔드(Cloud Run)와 같은 클라우드 → 백엔드가 워커를 깨울 때 **키 파일 없이** 실행 계정으로 인증된다.

**나중에 다시 볼 조건**: 창업 지원 프로그램에서 AWS 크레딧(Activate 등)을 크게 받거나, 포트폴리오에 AWS 경험이 꼭 필요할 때 → 워커만 Lambda 컨테이너로 옮기는 안.

---

## 2. 구조: Cloud Run Job + "검사 요청 시 깨우기"

```
웹: [검사하기] / [업로드하고 바로 검사]
  → 백엔드  POST /v1/episodes/{id}/analysis
       ① DB 함수 request_episode_analysis()로 '검사 대기'로 바꿈
          (본인 회차인지, 지금 상태가 검사 가능한지는 DB가 확인)
       ② 바뀌었으면 워커 Job 실행 요청 (Cloud Run Admin API, 실패해도 ①은 유지)
  → 워커 Job: skpipe worker --once
       대기 회차를 모두 처리하고 종료 → 요청이 없으면 0대, 비용 0

안전망: Cloud Scheduler가 10분마다 Job 실행
       → 깨우기에 실패했거나 워커가 죽은 회차도 결국 처리됨
```

**다른 방식과 비교**

| 방식 | 월 비용 | 검사 시작까지 | 판단 |
| --- | --- | --- | --- |
| **Job + 요청 시 깨우기** | 거의 0 (무료 한도 안) | 약 20~40초 (Job이 켜지는 시간) | ✅ 선택 |
| 워커 서버 상시 실행 (최소 인스턴스 1) | 약 $60 | 즉시 | 사용자가 많아지면 다시 검토 |
| 1분마다 Job 실행 | 무료 한도 초과 위험 | 최대 1분 | ❌ |

**겹침 처리**: 여러 Job이 동시에 떠도 `claim_next_episode()`의 `FOR UPDATE SKIP LOCKED` 덕분에 같은 회차를 두 번 집지 않는다. 할 일이 없는 Job은 바로 끝난다.
백엔드는 같은 인스턴스에서 20초 안에 다시 깨우지 않는다 (이미 도는 Job이 대기열을 비우므로).

---

## 3. 만들 것

| 위치 | 내용 |
| --- | --- |
| `api/src/skapi/routers/analysis.py` | `POST /v1/episodes/{id}/analysis` → `{requested, worker_started}`. DB 함수가 없으면 409 + 어느 SQL을 적용할지 안내 |
| `api/src/skapi/worker_trigger.py` | Job 실행 요청. Cloud Run 안에서는 메타데이터 서버로 접근 토큰을 받는다 (키 파일 없음). 실패는 로그만 남기고 사용자 오류로 만들지 않음 |
| `api/src/skapi/config.py` | `WORKER_JOB`, `GCP_PROJECT`, `GCP_REGION`. **`WORKER_JOB`이 비어 있으면 아무것도 안 함** → 로컬 개발은 지금처럼 `skpipe worker`가 대기열을 직접 봄 |
| `api/tests` | 요청 성공 / 이미 대기 중 / 마이그레이션 없음(409) / 로그인 필요 / 깨우기 실패해도 요청은 성공 / 짧은 시간 중복 깨우기 방지 |
| `web/src/app/actions/episodes.ts` | `requestAnalysis`, `createEpisode`의 '바로 검사'를 Supabase RPC 직접 호출 → **백엔드 호출(`apiRequest`)**로 (CLAUDE.md 원칙) |
| `pipeline/Dockerfile` | Python 3.12 slim + OpenCV용 시스템 라이브러리(`libgl1`, `libglib2.0-0`) + **CPU용 PyTorch** + `.[worker,anime]`. 얼굴 모델(`skpipe models`)과 DINOv2 가중치를 **이미지 안에 미리 넣고** `HF_HUB_OFFLINE=1` → 실행 때 내려받지 않음. 실행: `skpipe worker --once --model-dir /app/models` |
| `pipeline/.gcloudignore`·`.dockerignore` | `.env`, `.venv`, `out/`, `models/`(빌드 때 새로 받음) 제외 |
| `pipeline/deploy-worker.ps1` | ① 필요한 기능 켜기(Run, Build, Artifact Registry, Secret Manager, Scheduler) ② `pipeline/.env`의 `SUPABASE_SECRET_KEY`를 Secret Manager에 (화면 출력 없이) ③ Job 배포: 2 vCPU · 2GiB · 작업 시간 최대 1시간 · 재시도 0 ④ 백엔드 실행 계정에 이 Job 실행 권한(`roles/run.invoker`) ⑤ 10분 주기 Scheduler |
| `api/deploy.ps1` | 백엔드 환경 변수에 `WORKER_JOB=skworker`, `GCP_PROJECT`, `GCP_REGION` 추가 |
| 문서 | `pipeline/README.md` 배포 절차, `supabase/README.md`(변경 없음 확인), `backend-plan.md` 6단계 체크 |

DB 마이그레이션은 **필요 없다** (기존 `request_episode_analysis`, `claim_next_episode` 그대로 사용).

---

## 4. 진행 순서

| 단계 | 내용 | 누가 | 배포 필요 |
| --- | --- | --- | --- |
| 1 | 백엔드 검사 요청 API + 테스트 | Claude | ❌ |
| 2 | 웹이 1의 API를 쓰도록 변경 | Claude | ❌ |
| 3 | 워커 Docker 이미지를 **로컬에서 빌드**하고 `--once`로 실제 대기 회차 처리해 보기 | Claude 빌드 · 사용자 확인 | ❌ |
| 4 | `deploy-worker.ps1` 작성, `api/deploy.ps1` 수정 | Claude | ❌ |
| 5 | Google Cloud 프로젝트·결제 계정·gcloud CLI 준비 → 백엔드 배포 → 워커 배포 | **사용자** | ✅ |
| 6 | Vercel `API_URL` 설정 → 배포 사이트에서 가입~업로드~검사~리포트 확인 | **사용자** | ✅ |

1~4는 하나의 PR(`feat/worker-deploy`)로 묶는다. 5~6은 상용화·테스터 모집 시점에 맞춰 진행.

---

## 5. 비용 예상 (Cloud Run 서울, 2026-12 기준 추정)

| 항목 | 예상 |
| --- | --- |
| 워커 Job | 10분 영상 1편 분석 1~2분 × 월 수백 편 → **무료 한도 안** |
| 안전망 Scheduler | 10분마다 짧게 실행 → 월 약 6만 vCPU-초, 무료 한도 안 (Scheduler 작업 3개까지 무료) |
| 이미지 저장 (Artifact Registry) | 이미지 약 1~2GB → 월 몇백 원 |
| 백엔드 | 기존 계획대로 요청 없으면 0대 |

> 단가·무료 한도는 바뀔 수 있다. 배포 전에 [Cloud Run 가격](https://cloud.google.com/run/pricing)에서 서울(Tier 2) 기준으로 다시 확인한다.

---

## 6. 위험과 대응

| 위험 | 대응 |
| --- | --- |
| PyTorch 때문에 이미지가 커서 시작이 느림 | CPU 전용 PyTorch, 모델 미리 포함. 첫 시작 20~40초는 감수 (화면은 '검사 대기' + 자동 갱신) |
| 관리자 키(`SUPABASE_SECRET_KEY`) 유출 | Secret Manager로만 전달. 이미지·코드·로그에 넣지 않음. `.env`는 빌드 대상에서 제외 |
| 워커가 중간에 죽음 | 기존 "30분 넘게 검사 중인 회차 다시 가져가기" + 10분 주기 Scheduler |
| 메모리 부족 (긴 영상·큰 프레임) | 2GiB로 시작, 실패 로그 보고 조정. 업로드 50MB 제한·프레임 폭 960px 제한이 이미 있음 |
| 백엔드가 Job을 못 깨움 (권한·설정 누락) | 검사 요청은 성공 처리하고 로그만 남김 → Scheduler가 처리. 배포 직후 로그로 확인 |
| 로컬 개발이 깨짐 | `WORKER_JOB` 비어 있으면 깨우기 생략 → 지금처럼 로컬 워커 사용 |

---

## 7. 완료 기준

- [ ] 로컬: 백엔드 API 테스트·웹 검사(lint·typecheck·build) 통과, 검사하기가 백엔드를 거쳐 동작
- [ ] 로컬: 워커 Docker 이미지로 대기 회차 1편을 끝까지 처리
- [ ] 배포: 외부(휴대폰)에서 가입 → 업로드 → 검사 → 리포트까지, **개발자 PC 없이** 동작
- [ ] 배포: 요청이 없을 때 워커 인스턴스 0대, 첫 달 청구 0원에 가까움

## 8. 정할 것

- [ ] Google Cloud 프로젝트를 백엔드와 같은 곳에 둘지 (같은 곳 추천)
- [ ] 검사 시작까지 20~40초 지연을 받아들일지 (사용자가 늘면 상시 실행으로 전환 검토)
