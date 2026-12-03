"""실제 얼굴 모델 없이 파이프라인 전체 흐름을 확인한다.

가짜 분석기: 프레임 색을 '얼굴 임베딩'으로 취급한다.
  빨강 컷 = 하린과 똑같음 / 파랑 컷 = 하린과 애매하게 닮음 / 초록 컷 = 도윤
"""

import numpy as np

from skpipe.analyze import _shot_issues, analyze_episode, ms_to_tc
from skpipe.bible import Bible, Character
from skpipe.faces import Face, l2_normalize
from skpipe.match import Thresholds


class ColorAnalyzer:
    name = "fake-color"

    def analyze(self, image):
        b, g, r = (float(x) for x in image[60, 80])
        if r > 150:
            emb = [1, 0, 0]
        elif b > 150:
            emb = [0.4, 0, 0.9]  # 하린과 코사인 ≈ 0.41
        else:
            emb = [0, 1, 0]
        return [Face((10, 10, 50, 50), 0.99, l2_normalize(np.array(emb)))]


BIBLE = Bible([Character("하린", [l2_normalize(np.array([1, 0, 0]))]), Character("도윤", [l2_normalize(np.array([0, 1, 0]))])])


def test_analyze_flags_inconsistent_shot(synthetic_video):
    result = analyze_episode(synthetic_video, BIBLE, ColorAnalyzer(), Thresholds(0.25, 0.45, 0.05), frames_per_shot=2)

    assert result["summary"]["shots"] == 3
    assert result["summary"]["faces"] == 6
    assert len(result["issues"]) == 1
    issue = result["issues"][0]
    assert issue["shot"] == 1
    assert issue["character"] == "하린"
    assert issue["type"] == "low_similarity"
    assert 0.40 < issue["similarity"] < 0.45
    # 결과에 모든 캐릭터 점수가 남아 재평가 가능
    assert set(result["shots"][0]["faces"][0]["scores"]) == {"하린", "도윤"}


def test_ms_to_tc():
    assert ms_to_tc(192_340) == "03:12.3"


# ───────── 컷 단위 판정 (_shot_issues) ─────────


class Shot:
    index, start_ms, end_ms = 4, 30000, 40000


def face(name, sim, t=34000, bbox=(500, 100, 250, 300), issue=None, hair_delta=None):
    f = {
        "time_ms": t,
        "bbox": list(bbox),
        "match": {
            "character": name,
            "similarity": sim,
            "runner_up": None,
            "runner_up_similarity": 0.0,
            "issue": issue,
        },
    }
    if hair_delta is not None:
        f["hair"] = {
            "delta_e": hair_delta,
            "changed": hair_delta > 12,
            "detail": {"attribute": "hair_color", "reference": "검정", "found": "갈색", "delta_e": hair_delta},
        }
    return f


def test_hair_color_issue_when_every_frame_differs():
    faces = [face("유나", 0.68, t, hair_delta=d) for t, d in [(34000, 16.1), (36000, 15.9), (38000, 15.7)]]
    (issue,) = _shot_issues(Shot, faces)
    assert issue["type"] == "hair_color"
    assert issue["character"] == "유나"
    assert issue["detail"]["found"] == "갈색"
    assert issue["detail"]["delta_e"] == 15.7  # 가장 가까운 프레임 기준 (보수적으로)


def test_one_odd_frame_is_not_a_hair_issue():
    # 조명이 튄 프레임 하나만 다르면 이슈가 아니다
    faces = [face("유나", 0.68, t, hair_delta=d) for t, d in [(34000, 16.0), (36000, 3.0)]]
    assert _shot_issues(Shot, faces) == []


def test_duplicate_character_in_one_frame():
    faces = [
        face("유나", 0.69, bbox=(100, 100, 120, 150)),
        face("유나", 0.55, bbox=(600, 120, 110, 140)),
        face("민호", 0.78, bbox=(350, 90, 120, 150)),
    ]
    (issue,) = _shot_issues(Shot, faces)
    assert issue["type"] == "duplicate"
    assert issue["character"] == "유나"
    assert issue["detail"]["count"] == 2
    assert issue["bbox"] == [600, 120, 110, 140]  # 덜 닮은 쪽(복사본 후보)에 박스


def test_duplicate_reported_once_per_shot_and_ignores_uncertain_faces():
    faces = [
        face("유나", 0.69, t=30000, bbox=(100, 100, 120, 150)),
        face("유나", 0.60, t=30000, bbox=(600, 100, 120, 150)),
        face("유나", 0.70, t=32000, bbox=(100, 100, 120, 150)),
        face("유나", 0.61, t=32000, bbox=(600, 100, 120, 150)),
        # 누군지 애매한 얼굴은 복사 판단에 쓰지 않는다
        face("민호", 0.40, t=30000, issue="low_similarity"),
        face("민호", 0.41, t=30000, bbox=(300, 50, 100, 120), issue="low_similarity"),
    ]
    types = sorted(i["type"] for i in _shot_issues(Shot, faces))
    assert types == ["duplicate", "low_similarity"]


class TinyAndBigFaces:
    """작은 배경 얼굴(높이 6px) + 정상 얼굴(높이 50px)."""

    name = "fake-sizes"

    def analyze(self, image):
        return [
            Face((140, 100, 6, 6), 0.9, l2_normalize(np.array([1, 0, 0]))),
            Face((10, 10, 50, 50), 0.99, l2_normalize(np.array([1, 0, 0]))),
        ]


def test_small_faces_are_skipped(synthetic_video):
    result = analyze_episode(synthetic_video, BIBLE, TinyAndBigFaces(), Thresholds(0.25, 0.45, 0.05), frames_per_shot=1)
    assert result["summary"]["faces"] == 3  # 컷 3개 × 큰 얼굴 1개
    assert result["summary"]["small_faces_skipped"] == 3
    # 작은 얼굴을 빼면 한 프레임에 하린이 하나뿐이라 복사 이슈도 없다
    assert all(i["type"] != "duplicate" for i in result["issues"])
