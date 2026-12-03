/** 서버·브라우저 양쪽에서 쓰는 리포트 관련 상수. */

export const ISSUE_REVIEWS = ["open", "resolved", "false_positive"] as const;
export type IssueReview = (typeof ISSUE_REVIEWS)[number];

export const REVIEW_LABELS: Record<IssueReview, string> = {
  open: "미처리",
  resolved: "해결됨",
  false_positive: "오탐",
};

export const ISSUE_TYPE_LABELS: Record<string, string> = {
  low_similarity: "얼굴 유사도 낮음",
  ambiguous: "인물 매칭 불확실",
  hair_color: "머리색 다름",
  duplicate: "같은 인물 복사",
};

/** 분석 워커가 남긴 '무엇이 어떻게 다른지' (issue.detail) */
export type IssueDetail = {
  attribute?: string;
  reference?: string;
  found?: string;
  delta_e?: number;
  count?: number;
} | null;

/** 이슈를 사람이 읽을 한 줄로. detail이 있으면 구체적으로 (예: 머리색이 다릅니다: 검정 → 갈색) */
export function describeIssue(type: string, detail: IssueDetail, characterName?: string | null): string {
  const who = characterName ?? "인물";
  if (type === "hair_color" && detail?.reference && detail.found)
    return `${who}의 머리색이 레퍼런스와 다릅니다 (${detail.reference} → ${detail.found})`;
  if (type === "duplicate") return `${who}이(가) 한 화면에 ${detail?.count ?? 2}명 나옵니다 (얼굴 복사 의심)`;
  if (type === "ambiguous") return `${who}인지 다른 인물인지 애매합니다`;
  if (type === "low_similarity") return `${who}의 얼굴이 레퍼런스와 덜 닮았습니다`;
  return ISSUE_TYPE_LABELS[type] ?? type;
}

/** 밀리초 → 03:12.4 */
export function formatTimecode(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 100)); // 0.1초 단위
  const tenths = total % 10;
  const s = Math.floor(total / 10) % 60;
  const m = Math.floor(total / 600);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${tenths}`;
}
