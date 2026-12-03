# 분석 워커 이미지 (Cloud Run Job, 서울). 비밀 값은 이미지에 넣지 않고 실행할 때 환경 변수로 준다.
#   SUPABASE_URL        : 환경 변수
#   SUPABASE_SECRET_KEY : Secret Manager → 환경 변수
# 실행하면 '검사 대기' 회차를 모두 처리하고 종료한다 (worker --once). 배포: deploy-worker.ps1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# opencv-python이 쓰는 시스템 라이브러리 (화면 없는 서버에서도 import에 필요)
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgl1 libglib2.0-0 \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# CPU 전용 PyTorch를 먼저 깐다. 기본 PyTorch(GPU용)는 몇 GB라 이미지가 너무 커진다
RUN pip install --index-url https://download.pytorch.org/whl/cpu "torch>=2.2"

COPY pyproject.toml ./
COPY src ./src
RUN pip install ".[worker,anime]"

# 모델을 이미지 안에 미리 넣는다 → 실행할 때마다 내려받지 않음
#   얼굴 검출·인식(OpenCV), 애니 얼굴 검출, DINOv2(애니·3D용)
ENV SKPIPE_MODEL_DIR=/app/models
RUN skpipe --model-dir "$SKPIPE_MODEL_DIR" models \
 && python -c "from pathlib import Path; from skpipe.backends import DinoEmbedder; DinoEmbedder(Path('/app/models'))"

# 실행 중에는 인터넷에서 모델을 다시 찾지 않는다
ENV HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1

# root가 아닌 사용자로 실행 (모델 폴더는 읽기만)
RUN useradd --create-home app && chmod -R a+rX /app/models
USER app

CMD ["sh", "-c", "exec skpipe --model-dir \"$SKPIPE_MODEL_DIR\" worker --once"]
