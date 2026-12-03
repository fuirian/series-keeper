"""모습 검사: '누구인가'(얼굴 인식)와 따로, 레퍼런스와 겉모습이 같은지 본다.

얼굴 인식 모델(SFace 등)은 같은 사람이면 머리를 염색해도 같다고 보도록 학습돼서,
AI 영상에서 자주 생기는 "머리색이 바뀜"을 못 잡는다 (실험 3: 갈색 머리 컷이 0.70으로 통과).
그래서 얼굴 박스 바로 위 띠(머리카락)의 색을 Lab으로 재서 레퍼런스와 비교한다.

색 차이는 밝기(L) 비중을 낮춘 Lab 거리:  √((L_WEIGHT·ΔL)² + Δa² + Δb²)
조명이 밝아지면 머리카락도 밝게 찍혀 L이 크게 움직이지만, 색상(a·b)은 거의 그대로다.
실험 6 (합성 회차): L 가중치 1 → 0.5로 정상 '밝게' 최대 10.2 → 6.9, 실제 갈색 머리 14.3 → 12.8.
0으로 두지 않는 건 검정 → 회색·흰머리처럼 밝기만 바뀌는 변화도 잡기 위해서다.
"""

from __future__ import annotations

from dataclasses import dataclass

import cv2
import numpy as np

BBox = tuple[int, int, int, int]

# 밝기 성분 가중치 (위 설명). 1이면 일반 CIE76 ΔE
L_WEIGHT = 0.5
# 실험 6: 정상 최대 6.9 / 실제 갈색 머리 12.8 사이. 데이터를 더 모아 조정할 값
HAIR_DELTA_E = 9.5


@dataclass(frozen=True)
class Lab:
    L: float  # 0~100
    a: float  # 초록(-) ~ 빨강(+)
    b: float  # 파랑(-) ~ 노랑(+)

    def delta(self, other: Lab, l_weight: float = L_WEIGHT) -> float:
        """밝기 비중을 낮춘 색 차이. l_weight=1이면 CIE76 ΔE."""
        dl = l_weight * (self.L - other.L)
        return float(np.sqrt(dl**2 + (self.a - other.a) ** 2 + (self.b - other.b) ** 2))

    def as_list(self) -> list[float]:
        return [round(self.L, 1), round(self.a, 1), round(self.b, 1)]


def hair_color(image: np.ndarray, bbox: BBox) -> Lab | None:
    """얼굴 박스 위쪽 띠(이마 위 ~ 앞머리)의 머리카락 색.

    띠 안에서 밝기가 중간값 이하인 픽셀(대개 머리카락이 이마·배경보다 어둡다)만 써서
    배경·피부가 섞이는 것을 줄인다.
    """
    x, y, w, h = bbox
    H, W = image.shape[:2]
    y0, y1 = max(0, int(y - 0.25 * h)), min(H, int(y + 0.12 * h))
    x0, x1 = max(0, int(x + 0.15 * w)), min(W, int(x + 0.85 * w))
    if y1 - y0 < 2 or x1 - x0 < 2:
        return None
    lab = cv2.cvtColor(image[y0:y1, x0:x1], cv2.COLOR_BGR2LAB).reshape(-1, 3).astype(np.float32)
    dark = lab[lab[:, 0] <= np.median(lab[:, 0])]
    if len(dark) == 0:
        return None
    L, a, b = np.median(dark, axis=0)
    # OpenCV 8비트 Lab → 표준 범위 (L 0~100, a·b -128~127)
    return Lab(float(L) * 100 / 255, float(a) - 128, float(b) - 128)


def color_name(c: Lab) -> str:
    """머리색을 사람이 읽을 이름으로 (안내 문구·재생성 키트용, 대략적인 구분)."""
    if c.L < 18 and abs(c.a) < 6 and abs(c.b) < 8:
        return "검정"
    if c.L > 70 and c.b > 15:
        return "금발"
    if c.a > 18 and c.a > c.b:
        return "빨강"
    if c.b > 6 and c.a > 2:
        return "갈색"
    if c.L > 65 and abs(c.a) < 6 and abs(c.b) < 8:
        return "흰색·회색"
    return "기타 색"


@dataclass(frozen=True)
class HairCheck:
    found: Lab
    reference: Lab  # 가장 가까운 레퍼런스
    delta: float

    @property
    def changed(self) -> bool:
        return self.delta > HAIR_DELTA_E

    def detail(self) -> dict:
        return {
            "attribute": "hair_color",
            "reference": color_name(self.reference),
            "found": color_name(self.found),
            "delta_e": round(self.delta, 1),
            "reference_lab": self.reference.as_list(),
            "found_lab": self.found.as_list(),
        }


def check_hair(image: np.ndarray, bbox: BBox, references: list[Lab]) -> HairCheck | None:
    """레퍼런스 머리색들 중 가장 가까운 것과 비교한다. 잴 수 없으면 None."""
    if not references:
        return None
    found = hair_color(image, bbox)
    if found is None:
        return None
    ref = min(references, key=found.delta)
    return HairCheck(found, ref, found.delta(ref))
