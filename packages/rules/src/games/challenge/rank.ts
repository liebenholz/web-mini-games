/** RN-10: 점수가 높은 순, 같은 점수는 공동 순위 (1 + 자기보다 높은 사람 수) */
export function rankScores<T extends { readonly score: number }>(
  entries: readonly T[],
): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return sorted.map((e) => ({ ...e, rank: 1 + sorted.filter((o) => o.score > e.score).length }));
}

/** 순위 비교값: 점수가 크면 이기고, 같으면 보조 값(detail)이 큰 쪽. detail은 이 값보다 작아야 한다 */
export const DETAIL_BASE = 10_000;

/** 점수, 같으면 보조 값으로 순위를 매긴다 (높낮이 맞히기: 최장 연속 > 총 정답 수). 같으면 공동 순위 */
export function rankScoresWithDetail<T extends { readonly score: number; readonly detail: number }>(
  entries: readonly T[],
): (T & { rank: number })[] {
  const key = (e: T) => e.score * DETAIL_BASE + e.detail;
  const sorted = [...entries].sort((a, b) => key(b) - key(a));
  return sorted.map((e) => ({ ...e, rank: 1 + sorted.filter((o) => key(o) > key(e)).length }));
}
