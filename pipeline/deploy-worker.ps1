# 분석 워커를 Google Cloud Run Job으로 서울(asia-northeast3)에 배포한다.
#
# 구조 (docs/worker-deploy-plan.md):
#   - 워커는 늘 켜 두지 않는다. 검사가 요청되면 백엔드가 이 Job을 실행시키고,
#     Job은 '검사 대기' 회차를 모두 처리한 뒤 꺼진다 → 요청이 없으면 비용 0
#   - 안전망: Cloud Scheduler가 10분마다 Job을 실행 (깨우기에 실패한 회차도 처리)
#
# 먼저 (사용자가 직접, 한 번):
#   1. 백엔드와 같은 Google Cloud 프로젝트 + 결제 계정 (+ 예산 알림)
#   2. gcloud CLI 설치 후:  gcloud auth login
#   3. pipeline/.env 에 SUPABASE_URL, SUPABASE_SECRET_KEY
#
# 비밀 값(SUPABASE_SECRET_KEY)은 이미지·코드에 넣지 않고 Secret Manager에 둔다 (화면에 출력하지 않음).
#
# 사용:  .\deploy-worker.ps1 -ProjectId my-project-id
#       .\deploy-worker.ps1 -ProjectId my-project-id -SkipSetup   # 두 번째부터 (코드만 다시 배포)

param(
  [Parameter(Mandatory = $true)][string]$ProjectId,
  [string]$Region = "asia-northeast3",
  [string]$Job = "skworker",
  # 안전망 주기 (cron). 빈 문자열이면 스케줄러를 만들지 않는다
  [string]$Schedule = "*/10 * * * *",
  [switch]$SkipSetup
)

$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

function Read-DotEnv([string]$name) {
  $line = Get-Content .env | Where-Object { $_ -match "^$name=" } | Select-Object -First 1
  if (-not $line) { throw "pipeline/.env에 $name 이 없습니다." }
  return $line.Substring($name.Length + 1).Trim().Trim('"')
}

$supabaseUrl = Read-DotEnv "SUPABASE_URL"

gcloud config set project $ProjectId | Out-Null
$projectNumber = gcloud projects describe $ProjectId --format="value(projectNumber)"
# 백엔드(Cloud Run 서비스)와 워커가 함께 쓰는 기본 실행 계정
$runAccount = "$projectNumber-compute@developer.gserviceaccount.com"

if (-not $SkipSetup) {
  Write-Host "1/4 필요한 Google Cloud 기능 켜기 (처음엔 1~2분)"
  gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudscheduler.googleapis.com

  Write-Host "2/4 SUPABASE_SECRET_KEY를 Secret Manager에 저장"
  $tmp = New-TemporaryFile
  try {
    [IO.File]::WriteAllText($tmp, (Read-DotEnv "SUPABASE_SECRET_KEY"), [Text.UTF8Encoding]::new($false))
    gcloud secrets describe skworker-secret-key 2>$null | Out-Null
    if ($LASTEXITCODE -eq 0) {
      gcloud secrets versions add skworker-secret-key --data-file=$tmp | Out-Null
    } else {
      gcloud secrets create skworker-secret-key --replication-policy=automatic --data-file=$tmp | Out-Null
    }
  } finally {
    Remove-Item $tmp -Force
  }

  # 실행 계정이 이 비밀 값만 읽을 수 있게
  gcloud secrets add-iam-policy-binding skworker-secret-key `
    --member="serviceAccount:$runAccount" `
    --role="roles/secretmanager.secretAccessor" | Out-Null
}

Write-Host "3/4 빌드하고 Job 배포 (Dockerfile 기준, PyTorch 때문에 처음엔 5~10분)"
# --max-retries 0 : 실패한 회차는 워커가 '실패 + 이유'로 남기므로 Job을 다시 돌릴 필요가 없다
# --task-timeout   : 긴 영상 여러 편을 한 번에 처리해도 끝나도록 1시간
gcloud run jobs deploy $Job `
  --source . `
  --region $Region `
  --cpu 2 `
  --memory 2Gi `
  --task-timeout 3600 `
  --max-retries 0 `
  --set-env-vars "SUPABASE_URL=$supabaseUrl" `
  --set-secrets "SUPABASE_SECRET_KEY=skworker-secret-key:latest"

if (-not $SkipSetup) {
  Write-Host "4/4 백엔드가 이 Job을 실행할 권한 + 안전망 스케줄러"
  # 백엔드(같은 실행 계정)가 검사 요청 때 Job을 깨울 수 있게. 이 Job에만 준다
  gcloud run jobs add-iam-policy-binding $Job `
    --region $Region `
    --member="serviceAccount:$runAccount" `
    --role="roles/run.invoker" | Out-Null

  if ($Schedule) {
    $runUri = "https://run.googleapis.com/v2/projects/$ProjectId/locations/$Region/jobs/${Job}:run"
    gcloud scheduler jobs describe "$Job-sweep" --location $Region 2>$null | Out-Null
    $verb = if ($LASTEXITCODE -eq 0) { "update" } else { "create" }
    gcloud scheduler jobs $verb http "$Job-sweep" `
      --location $Region `
      --schedule $Schedule `
      --time-zone "Asia/Seoul" `
      --uri $runUri `
      --http-method POST `
      --oauth-service-account-email $runAccount | Out-Null
  }
}

Write-Host ""
Write-Host "워커 Job: $Job ($Region)"
Write-Host "직접 한 번 돌려 보기:  gcloud run jobs execute $Job --region $Region --wait"
Write-Host "로그 보기:            gcloud run jobs executions list --job $Job --region $Region"
Write-Host "백엔드에 연결:        api\deploy.ps1 -ProjectId $ProjectId -SkipSetup  (WORKER_JOB=$Job 이 함께 설정됨)"
