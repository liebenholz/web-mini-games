/**
 * 홀로 작은 수 룰 (docs/specs/lowest-unique.md LU-01~LU-08). 순수 함수만 둔다.
 * 무작위 값은 서버가 난수로 정해 넘긴다 (원칙 3, 5).
 */

/** LU-01: 시작하려면 3명 이상 (2명은 의미가 없다) */
export const LU_MIN_PLAYERS = 3;
/** LU-06: 서든데스는 최대 이만큼 */
export const MAX_SUDDEN_DEATH = 3;

/** LU-02: 1 ~ M 안의 정수인가 */
export function isValidChoice(n: unknown, range: number): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= range;
}

export interface RoundResult {
  /** counts[n - 1] = n을 고른 사람 수 (길이 = 범위) */
  readonly counts: readonly number[];
  /** 정확히 한 사람만 고른 숫자들 (작은 순) */
  readonly uniques: readonly number[];
  /** 가장 작은 고유 숫자를 고른 사람의 인덱스. 고유한 숫자가 없으면 -1 (LU-04) */
  readonly winner: number;
}

/** LU-04: 혼자만 고른 숫자 중 가장 작은 숫자를 고른 사람이 승자. choices[i]는 i번 사람의 숫자 */
export function resolveRound(choices: readonly number[], range: number): RoundResult {
  const counts = Array.from({ length: range }, () => 0);
  for (const c of choices) if (isValidChoice(c, range)) counts[c - 1] = (counts[c - 1] ?? 0) + 1;
  const uniques = counts.flatMap((k, i) => (k === 1 ? [i + 1] : []));
  const smallest = uniques[0];
  return { counts, uniques, winner: smallest === undefined ? -1 : choices.indexOf(smallest) };
}

/** LU-06: 점수가 큰 순서의 순위. 같은 점수는 공동 순위 (순위 = 1 + 자기보다 큰 사람 수) */
export function rankByScore(scores: readonly number[]): number[] {
  return scores.map((s) => 1 + scores.filter((o) => o > s).length);
}

/** LU-06: 1위가 둘 이상이면 그 사람들(인덱스)을 돌려준다. 아니면 빈 배열 */
export function tiedLeaders(scores: readonly number[]): number[] {
  if (scores.length === 0) return [];
  const top = Math.max(...scores);
  const leaders = scores.flatMap((s, i) => (s === top ? [i] : []));
  return leaders.length > 1 ? leaders : [];
}

/**
 * LU-08: 봇의 선택. 작은 수일수록 높은 확률(1/n 비중)이고 roll은 서버 난수 (0 이상 1 미만).
 * 큰 수에도 확률이 남아 있어 겹치는 위험을 흩뜨린다
 */
export function botChoice(range: number, roll: number): number {
  let total = 0;
  for (let n = 1; n <= range; n += 1) total += 1 / n;
  let x = Math.min(0.999999, Math.max(0, roll)) * total;
  for (let n = 1; n <= range; n += 1) {
    x -= 1 / n;
    if (x < 0) return n;
  }
  return range;
}
