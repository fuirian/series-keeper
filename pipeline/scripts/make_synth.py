"""합성 테스트 회차 만들기: 정상 컷을 일부러 망가뜨려 '정답이 붙은' 테스트 영상을 만든다.

원본: samples/cafe-semi/ep01.mp4 (8초 클립 5개: A 유나 / B 민호 / C 유나(어깨 너머) / D 유나 / E 갈색 머리 NG)
만드는 것 (클립마다 3초 구간 2개씩):
  ok        원본 그대로, 밝게, 어둡게, 흐리게          → 오탐을 잰다
  hair      머리카락 색을 갈색·금발·빨강으로           → hair_color 이슈가 나와야 함
  outfit    옷 색을 빨강·파랑으로                      → (아직 검사 없음) 기준선
  duplicate 같은 인물 얼굴을 화면 옆자리에 하나 더      → duplicate 이슈가 나와야 함
  face_swap 다른 인물 얼굴로 바꿔치기                  → (누가 나와야 하는지 모르면 못 잡음) 기준선
  real_ng   E 클립 (Veo가 실제로 만든 갈색 머리)       → hair_color
구간 사이에 검은 화면을 넣어 컷이 확실히 나뉘게 하고, 순서는 섞는다 (같은 원본이 붙어 있지 않게).

출력: <out>/synth.mp4, <out>/synth.labels.csv (start_ms,end_ms,character,label,kind,variant,base)
사용: python scripts/make_synth.py ../samples/cafe-semi ../samples/synth
"""

from __future__ import annotations

import csv
import random
import sys
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np

from skpipe.backends import YuNetDetector
from skpipe.bible import imread_unicode

SEG_MS = 3000
WINDOWS = (500, 4500)  # 클립 시작부터 몇 ms 뒤에서 3초를 자를지
GAP_FRAMES = 10  # 구간 사이 검은 화면 (컷 경계를 확실히)

BASES = {  # 이름: (클립 시작 ms, 그 클립의 주인공)
    "A": (0, "yuna"),
    "B": (8000, "minho"),
    "C": (16000, "yuna"),
    "D": (24000, "yuna"),
}
OTHER = {"yuna": "minho", "minho": "yuna"}

# 목표 색 (Lab: L 0~100, a, b)
HAIR = {"brown": (32, 14, 24), "blonde": (68, 6, 38), "red": (34, 42, 30)}
OUTFIT = {"red": (42, 52), "blue": (4, -42)}


@dataclass
class Segment:
    kind: str
    variant: str
    base: str
    start_ms: int  # 원본 영상 기준
    character: str
    label: str  # ok | ng


def largest_face(det: YuNetDetector, frame: np.ndarray):
    faces = det.detect(frame)
    return max(faces, key=lambda f: f[0][2] * f[0][3])[0] if faces else None


# ───────── 망가뜨리기 ─────────


def to_lab(img):
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
    lab[..., 0] *= 100 / 255
    lab[..., 1:] -= 128
    return lab


def from_lab(lab):
    out = lab.copy()
    out[..., 0] *= 255 / 100
    out[..., 1:] += 128
    return cv2.cvtColor(np.clip(out, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)


def recolor_hair(frame, bbox, target):
    x, y, w, h = bbox
    H, W = frame.shape[:2]
    x0, x1 = max(0, int(x - 0.6 * w)), min(W, int(x + 1.6 * w))
    y0, y1 = max(0, int(y - 0.6 * h)), min(H, int(y + 1.05 * h))
    roi = frame[y0:y1, x0:x1]
    lab = to_lab(roi)
    mask = (lab[..., 0] < 22).astype(np.float32)  # 어두운 픽셀 = 머리카락
    # 눈썹·눈은 어둡지만 머리카락이 아니다 → 얼굴 안쪽은 뺀다
    fx0, fx1 = int(x + 0.15 * w) - x0, int(x + 0.85 * w) - x0
    fy0, fy1 = int(y + 0.28 * h) - y0, int(y + 1.0 * h) - y0
    mask[max(0, fy0) : fy1, max(0, fx0) : fx1] = 0
    mask = cv2.GaussianBlur(mask, (0, 0), 2.5)[..., None]
    tL, ta, tb = target
    new = lab.copy()
    new[..., 0] = np.clip(tL + (lab[..., 0] - 8) * 2.0, 0, 100)  # 결은 남기고 밝기만 옮김
    new[..., 1], new[..., 2] = ta, tb
    roi[:] = from_lab(lab * (1 - mask) + new * mask)


def recolor_outfit(frame, bbox, target_ab):
    x, y, w, h = bbox
    H, W = frame.shape[:2]
    x0, x1 = max(0, int(x - 0.9 * w)), min(W, int(x + 1.9 * w))
    y0 = min(H - 2, int(y + 1.25 * h))
    roi = frame[y0:H, x0:x1]
    lab = to_lab(roi)
    # 가슴 쪽 작은 영역의 색 = 옷 색, 그와 가까운 픽셀만 바꾼다
    py0, py1 = int(0.25 * h), int(0.75 * h)
    px0, px1 = int(x + 0.2 * w) - x0, int(x + 0.8 * w) - x0
    patch = lab[py0:py1, max(0, px0) : px1].reshape(-1, 3)
    if len(patch) == 0:
        return
    ref = np.median(patch, axis=0)
    dist = np.linalg.norm(lab - ref, axis=-1)
    mask = cv2.GaussianBlur((dist < 20).astype(np.float32), (0, 0), 2)[..., None]
    new = lab.copy()
    new[..., 1], new[..., 2] = target_ab
    roi[:] = from_lab(lab * (1 - mask) + new * mask)


def paste_face(dst, src_img, src_box, dst_box, margin=0.3):
    """src의 얼굴(여유 포함)을 dst_box 크기로 맞춰 자연스럽게 붙인다 (seamlessClone)."""
    sx, sy, sw, sh = src_box
    H, W = src_img.shape[:2]
    cx0, cy0 = max(0, int(sx - margin * sw)), max(0, int(sy - margin * 1.3 * sh))
    cx1, cy1 = min(W, int(sx + sw * (1 + margin))), min(H, int(sy + sh * (1 + margin * 0.6)))
    crop = src_img[cy0:cy1, cx0:cx1]
    dx, dy, dw, dh = dst_box
    scale = dw / sw
    crop = cv2.resize(crop, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    ch, cw = crop.shape[:2]
    center = (int(dx + dw / 2), int(dy + dh / 2))
    DH, DW = dst.shape[:2]
    if center[0] - cw // 2 < 1 or center[1] - ch // 2 < 1 or center[0] + cw // 2 >= DW - 1 or center[1] + ch // 2 >= DH - 1:
        return False
    mask = np.zeros((ch, cw), np.uint8)
    cv2.ellipse(mask, (cw // 2, ch // 2), (int(cw * 0.46), int(ch * 0.48)), 0, 0, 360, 255, -1)
    dst[:] = cv2.seamlessClone(crop, dst, mask, center, cv2.NORMAL_CLONE)
    return True


def duplicate_face(frame, bbox, side: int) -> bool:
    x, y, w, h = bbox
    nx = int(x + side * 2.1 * w)
    return paste_face(frame, frame.copy(), bbox, (nx, int(y + 0.05 * h), w, h))


def jitter(frame, variant):
    if variant == "bright":
        frame[:] = np.clip(frame.astype(np.float32) * 1.25 + 10, 0, 255).astype(np.uint8)
    elif variant == "dark":
        frame[:] = np.clip(frame.astype(np.float32) * 0.7, 0, 255).astype(np.uint8)
    elif variant == "blur":
        frame[:] = cv2.GaussianBlur(frame, (0, 0), 2.2)


# ───────── 만들기 ─────────


def plan() -> list[Segment]:
    segs: list[Segment] = []
    for base, (clip_ms, who) in BASES.items():
        for off in WINDOWS:
            s = clip_ms + off
            for v in ("original", "bright", "dark", "blur"):
                segs.append(Segment("ok", v, base, s, who, "ok"))
            for v in HAIR:
                segs.append(Segment("hair", v, base, s, who, "ng"))
            for v in OUTFIT:
                segs.append(Segment("outfit", v, base, s, who, "ng"))
            for v in ("right", "left"):
                segs.append(Segment("duplicate", v, base, s, who, "ng"))
            segs.append(Segment("face_swap", OTHER[who], base, s, who, "ng"))
    for off in WINDOWS:
        segs.append(Segment("real_ng", "veo_brown", "E", 32000 + off, "yuna", "ng"))
    return segs


def main(src_dir: Path, out_dir: Path) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    det = YuNetDetector()
    cap = cv2.VideoCapture(str(src_dir / "ep01.mp4"))
    fps = cap.get(cv2.CAP_PROP_FPS)
    W, H = int(cap.get(3)), int(cap.get(4))
    per_seg = int(SEG_MS / 1000 * fps)

    refs = {}
    for name in ("yuna", "minho"):
        img = imread_unicode(src_dir / "refs" / name / "front.jpg")
        refs[name] = (img, largest_face(det, img))

    segs = plan()
    random.Random(7).shuffle(segs)

    writer = cv2.VideoWriter(str(out_dir / "synth.mp4"), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    black = np.zeros((H, W, 3), np.uint8)
    rows, t_frames, skipped = [], 0, []
    for seg in segs:
        cap.set(cv2.CAP_PROP_POS_MSEC, seg.start_ms)
        frames, ok_all = [], True
        last_box = None
        for _ in range(per_seg):
            ok, frame = cap.read()
            if not ok:
                break
            box = largest_face(det, frame) or last_box
            last_box = box
            if box is None:
                frames.append(frame)
                continue
            if seg.kind == "hair":
                recolor_hair(frame, box, HAIR[seg.variant])
            elif seg.kind == "outfit":
                recolor_outfit(frame, box, OUTFIT[seg.variant])
            elif seg.kind == "duplicate":
                ok_all &= duplicate_face(frame, box, 1 if seg.variant == "right" else -1)
            elif seg.kind == "face_swap":
                img, rbox = refs[seg.variant]
                ok_all &= paste_face(frame, img, rbox, box, margin=0.12)
            elif seg.kind == "ok":
                jitter(frame, seg.variant)
            frames.append(frame)
        if not ok_all or len(frames) < per_seg // 2:
            skipped.append(f"{seg.kind}/{seg.variant}/{seg.base}@{seg.start_ms}")
            continue
        start = int(t_frames / fps * 1000)
        for f in frames:
            writer.write(f)
        t_frames += len(frames)
        end = int(t_frames / fps * 1000)
        rows.append([start, end, seg.character, seg.label, seg.kind, seg.variant, seg.base])
        for _ in range(GAP_FRAMES):
            writer.write(black)
        t_frames += GAP_FRAMES
    writer.release()

    with open(out_dir / "synth.labels.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["start_ms", "end_ms", "character", "label", "kind", "variant", "base"])
        w.writerows(rows)

    kinds: dict[str, int] = {}
    for r in rows:
        kinds[r[4]] = kinds.get(r[4], 0) + 1
    print(f"구간 {len(rows)}개 ({t_frames / fps:.0f}초) → {out_dir / 'synth.mp4'}")
    print("종류별:", kinds)
    if skipped:
        print(f"건너뜀 {len(skipped)}개 (붙일 자리가 화면 밖):", ", ".join(skipped))


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
