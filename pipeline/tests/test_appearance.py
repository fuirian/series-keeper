"""모습 검사 (머리색). 합성 이미지: 얼굴 박스 위쪽에 머리카락 색 띠를 칠한다."""

import numpy as np

from skpipe.appearance import HAIR_DELTA_E, Lab, check_hair, color_name, hair_color

BBOX = (60, 60, 80, 100)  # x, y, w, h
BLACK = (15, 15, 15)  # BGR
BROWN = (30, 60, 110)
SKIN = (150, 180, 220)
WALL = (200, 200, 200)


def portrait(hair_bgr) -> np.ndarray:
    img = np.full((240, 200, 3), WALL, dtype=np.uint8)
    x, y, w, h = BBOX
    img[y - 30 : y + 15, x - 10 : x + w + 10] = hair_bgr  # 머리카락 (앞머리까지)
    img[y + 15 : y + h, x : x + w] = SKIN  # 얼굴
    return img


def test_hair_color_reads_dark_hair_not_wall():
    lab = hair_color(portrait(BLACK), BBOX)
    assert lab is not None
    assert lab.L < 15
    assert color_name(lab) == "검정"


def test_brown_hair_is_flagged_against_black_reference():
    ref = hair_color(portrait(BLACK), BBOX)
    same = check_hair(portrait(BLACK), BBOX, [ref])
    dyed = check_hair(portrait(BROWN), BBOX, [ref])

    assert same is not None and not same.changed and same.delta < 1
    assert dyed is not None and dyed.changed and dyed.delta > HAIR_DELTA_E
    assert dyed.detail()["reference"] == "검정"
    assert dyed.detail()["found"] == "갈색"


def test_closest_reference_is_used():
    black, brown = Lab(5, 0, 0), Lab(30, 15, 25)
    check = check_hair(portrait(BROWN), BBOX, [black, brown])
    assert check.reference == brown


def test_no_reference_or_box_outside_image():
    assert check_hair(portrait(BLACK), BBOX, []) is None
    assert hair_color(portrait(BLACK), (500, 500, 10, 10)) is None


def test_color_names():
    assert color_name(Lab(3, 0, 0)) == "검정"
    assert color_name(Lab(12, 8, 11)) == "갈색"  # 실험 3의 갈색 머리 측정값
    assert color_name(Lab(80, 2, 30)) == "금발"
