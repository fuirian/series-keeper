"""회차 한 편 분석: 컷 분할 → 대표 프레임 → 얼굴 → 바이블 매칭 → 이슈.

검사는 세 갈래다.
  1. 누구인가 (얼굴 인식): low_similarity(레퍼런스와 덜 닮음), ambiguous(두 인물 중 애매)
  2. 모습이 같은가 (appearance): hair_color(머리색이 레퍼런스와 다름)
  3. 화면 구성 (같은 프레임의 얼굴끼리): duplicate(한 화면에 같은 인물이 둘 이상 = 얼굴 복사)

결과 JSON에는 판정만이 아니라 얼굴마다 *모든 캐릭터와의 유사도*와 머리색 차이를 남긴다.
그래야 임계값을 바꿔 가며 다시 평가할 때 영상을 재분석하지 않아도 된다.
"""

from __future__ import annotations

import json
import time
from collections import Counter, defaultdict
from dataclasses import asdict
from pathlib import Path

from .appearance import check_hair
from .bible import Bible
from .faces import FaceAnalyzer
from .match import Thresholds, character_scores, judge
from .shots import detect_shots, extract_keyframes

# 프레임 높이 대비 이보다 작은 얼굴은 검사하지 않는다 (배경의 작은 인물: 임베딩·색이 불안정, 실험 3)
MIN_FACE_RATIO = 0.08


def ms_to_tc(ms: int) -> str:
    s, ms = divmod(int(ms), 1000)
    m, s = divmod(s, 60)
    return f"{m:02d}:{s:02d}.{ms // 100}"


def _issue(shot, name: str, kind: str, face: dict, detail: dict | None = None) -> dict:
    m = face["match"]
    return {
        "shot": shot.index,
        "start": ms_to_tc(shot.start_ms),
        "end": ms_to_tc(shot.end_ms),
        "character": name,
        "type": kind,
        "similarity": m["similarity"],
        "runner_up": m["runner_up"],
        "runner_up_similarity": m["runner_up_similarity"],
        "time_ms": face["time_ms"],
        "bbox": face["bbox"],
        "detail": detail,
    }


def _shot_issues(shot, faces: list[dict]) -> list[dict]:
    issues: list[dict] = []
    named = [f for f in faces if f["match"]["character"] is not None]

    # 1. 누구인가: 캐릭터별 '가장 잘 나온 프레임' 유사도 (눈 감음·옆모습 프레임 하나로 오탐 나지 않게)
    best: dict[str, dict] = {}
    for f in named:
        name = f["match"]["character"]
        if name not in best or f["match"]["similarity"] > best[name]["match"]["similarity"]:
            best[name] = f
    for name, f in best.items():
        if f["match"]["issue"]:
            issues.append(_issue(shot, name, f["match"]["issue"], f))

    # 아래 검사는 '누구인지 확실한' 얼굴만 쓴다 (누군지 애매하면 모습·복사 판단도 믿을 수 없다)
    confident = [f for f in named if f["match"]["issue"] is None]

    # 2. 머리색: 컷 안에서 그 인물의 모든 얼굴이 레퍼런스와 다를 때만 (조명이 튄 프레임 하나로 오탐 나지 않게)
    by_char: dict[str, list[dict]] = defaultdict(list)
    for f in confident:
        if f.get("hair"):
            by_char[f["match"]["character"]].append(f)
    for name, fs in by_char.items():
        closest = min(fs, key=lambda f: f["hair"]["delta_e"])
        if closest["hair"]["changed"]:
            issues.append(_issue(shot, name, "hair_color", closest, closest["hair"]["detail"]))

    # 3. 복사: 한 프레임에 같은 인물이 확실하게 둘 이상 (컷당 인물별 한 번만)
    reported: set[str] = set()
    by_frame: dict[int, list[dict]] = defaultdict(list)
    for f in confident:
        by_frame[f["time_ms"]].append(f)
    for frame_faces in by_frame.values():
        counts = Counter(f["match"]["character"] for f in frame_faces)
        for name, n in counts.items():
            if n < 2 or name in reported:
                continue
            same = sorted(
                (f for f in frame_faces if f["match"]["character"] == name),
                key=lambda f: f["match"]["similarity"],
                reverse=True,
            )
            # 박스는 '덜 닮은 쪽'(복사본일 가능성이 큰 쪽)에
            issues.append(_issue(shot, name, "duplicate", same[-1], {"count": n, "boxes": [f["bbox"] for f in same]}))
            reported.add(name)

    return issues


def analyze_episode(
    video_path: str | Path,
    bible: Bible,
    analyzer: FaceAnalyzer,
    thresholds: Thresholds = Thresholds(),
    shot_threshold: float = 27.0,
    frames_per_shot: int = 3,
    keyframe_dir: str | Path | None = None,
    min_face_ratio: float = MIN_FACE_RATIO,
) -> dict:
    timings: dict[str, float] = {}

    t0 = time.perf_counter()
    shots = detect_shots(video_path, threshold=shot_threshold)
    timings["shot_detection_s"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    frames = extract_keyframes(video_path, shots, keyframe_dir, per_shot=frames_per_shot)
    timings["keyframes_s"] = time.perf_counter() - t0

    t0 = time.perf_counter()
    shot_results, issues = [], []
    small_faces = 0
    for shot in shots:
        faces_out = []
        for time_ms, image in frames.get(shot.index, []):
            min_h = min_face_ratio * image.shape[0]
            for face in analyzer.analyze(image):
                if face.bbox[3] < min_h:
                    small_faces += 1
                    continue
                scores = character_scores(face.embedding, bible)
                match = judge(scores, thresholds)
                entry = {
                    "time_ms": time_ms,
                    "bbox": list(face.bbox),
                    "det_score": round(face.det_score, 4),
                    "scores": {name: round(sim, 4) for name, sim in scores},
                    "match": asdict(match),
                }
                char = bible.get(match.character) if match.character else None
                hair = check_hair(image, face.bbox, char.hair_colors) if char else None
                if hair is not None:
                    entry["hair"] = {
                        "found": hair.found.as_list(),
                        "delta_e": round(hair.delta, 1),
                        "changed": hair.changed,
                        "detail": hair.detail(),
                    }
                faces_out.append(entry)

        issues.extend(_shot_issues(shot, faces_out))
        shot_results.append({"index": shot.index, "start_ms": shot.start_ms, "end_ms": shot.end_ms, "faces": faces_out})
    timings["faces_s"] = time.perf_counter() - t0

    issues.sort(key=lambda i: (i["shot"], i["time_ms"]))
    duration_ms = shots[-1].end_ms if shots else 0
    return {
        "video": str(video_path),
        "analyzer": analyzer.name,
        "thresholds": asdict(thresholds),
        "bible": {
            "characters": {c.name: c.sources for c in bible.characters},
            "skipped_refs": bible.skipped,
        },
        "summary": {
            "duration_s": round(duration_ms / 1000, 1),
            "shots": len(shots),
            "shots_with_faces": sum(1 for s in shot_results if s["faces"]),
            "faces": sum(len(s["faces"]) for s in shot_results),
            "small_faces_skipped": small_faces,
            "issues": len(issues),
            "issue_types": dict(Counter(i["type"] for i in issues)),
        },
        "timings": {k: round(v, 2) for k, v in timings.items()},
        "issues": issues,
        "shots": shot_results,
    }


def save_result(result: dict, path: str | Path) -> None:
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
