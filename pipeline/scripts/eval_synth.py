"""합성 테스트 회차 채점: 구간(정답)마다 검사가 이슈를 냈는지, 맞는 종류로 냈는지.

사용: python scripts/eval_synth.py <analyze 결과 JSON> <synth.labels.csv>
"""

from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

# 정답 종류 → 기대하는 이슈 종류 (None = 아직 그 검사가 없어 '기준선'으로만 잰다)
EXPECTED = {
    "hair": {"hair_color"},
    "real_ng": {"hair_color"},
    "duplicate": {"duplicate"},
    "outfit": None,
    "face_swap": None,
}


def main(result_path: Path, labels_path: Path) -> dict:
    result = json.loads(result_path.read_text(encoding="utf-8"))
    with open(labels_path, encoding="utf-8") as f:
        segs = list(csv.DictReader(f))

    issues = result["issues"]
    faces = [f for s in result["shots"] for f in s["faces"]]

    stats: dict[str, dict] = defaultdict(lambda: {"n": 0, "any": 0, "right": 0, "types": defaultdict(int), "hair": []})
    for seg in segs:
        s, e = int(seg["start_ms"]), int(seg["end_ms"])
        found = [i for i in issues if s <= i["time_ms"] <= e]
        kinds = {i["type"] for i in found}
        st = stats[seg["kind"]]
        st["n"] += 1
        st["any"] += bool(found)
        exp = EXPECTED.get(seg["kind"])
        if exp and kinds & exp:
            st["right"] += 1
        for k in kinds:
            st["types"][k] += 1
        # 그 구간 주인공 얼굴들의 머리색 차이 (컷 안 최소 = 판정에 쓰는 값)
        hs = [
            f["hair"]["delta_e"]
            for f in faces
            if s <= f["time_ms"] <= e and f.get("hair") and f["match"]["character"] == seg["character"]
        ]
        if hs:
            st["hair"].append(min(hs))

    print(f"{'종류':<10} {'구간':>4} {'이슈 나옴':>8} {'맞는 종류':>8}  나온 이슈 종류 / 머리색 ΔE(컷 최소) 범위")
    for kind in ("ok", "hair", "real_ng", "duplicate", "outfit", "face_swap"):
        if kind not in stats:
            continue
        st = stats[kind]
        right = "-" if kind == "ok" or EXPECTED.get(kind) is None else f"{st['right']}/{st['n']}"
        hair = f"ΔE {min(st['hair']):.1f}~{max(st['hair']):.1f}" if st["hair"] else ""
        types = ", ".join(f"{k} {v}" for k, v in sorted(st["types"].items()))
        print(f"{kind:<10} {st['n']:>4} {st['any']:>5}/{st['n']:<3} {right:>8}  {types or '-'}  {hair}")

    ok = stats["ok"]
    print(f"\n오탐률 (정상 구간에 이슈): {ok['any']}/{ok['n']}")
    return stats


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]))
