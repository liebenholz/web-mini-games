/** RN-10: 점수가 높은 순, 같은 점수는 공동 순위 (1 + 자기보다 높은 사람 수) */
export function rankScores<T extends { readonly score: number }>(
  entries: readonly T[],
): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return sorted.map((e) => ({ ...e, rank: 1 + sorted.filter((o) => o.score > e.score).length }));
}
