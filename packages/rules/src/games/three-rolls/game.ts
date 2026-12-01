/**
 * 세 번 굴리기 룰 (docs/specs/three-rolls.md TR-01~TR-10). 순수 함수만 둔다.
 * 주사위 눈은 서버가 난수로 굴려 넘긴다 (원칙 3, 5).
 */

/** TR-01: 주사위 5개 */
export const DICE_COUNT = 5;
/** TR-02: 다시 굴리기는 최대 2번 (처음 굴림까지 합쳐 3번) */
export const MAX_REROLLS = 2;
/** TR-08: 서바이벌에서 전원 같은 합계라 다시 하는 라운드는 최대 이만큼 */
export const MAX_REDO = 3;
/** TR-10: 봇은 이 눈 이상은 고정한다. 합계가 이만큼 미만이면 다시 굴린다 */
export const BOT_KEEP_FACE = 4;
export const BOT_STAND_SUM = 22;

export function isDie(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6;
}

/** TR-04: 합계 (5~30) */
export function sumOf(dice: readonly number[]): number {
  return dice.reduce((a, b) => a + b, 0);
}

/** TR-02: held 입력 검증. 길이 5의 boolean 배열이어야 한다 */
export function parseHeld(input: unknown): boolean[] | null {
  if (!Array.isArray(input) || input.length !== DICE_COUNT) return null;
  if (!input.every((v) => typeof v === 'boolean')) return null;
  return [...input] as boolean[];
}

/**
 * TR-02: 고정하지 않은 주사위만 새 눈으로 바꾼다. rolls는 서버 난수(1~6)를 순서대로 담은 값이고,
 * 고정하지 않은 칸 수만큼 쓴다. 모두 고정했으면 null (굴릴 주사위가 없다)
 */
export function applyReroll(
  dice: readonly number[],
  held: readonly boolean[],
  rolls: readonly number[],
): number[] | null {
  const free = held.filter((h) => !h).length;
  if (free === 0 || rolls.length < free) return null;
  let k = 0;
  return dice.map((d, i) => (held[i] ? d : (rolls[k++] as number)));
}

/** 고정하지 않은 주사위 수 */
export function freeCount(held: readonly boolean[]): number {
  return held.filter((h) => !h).length;
}

/** TR-06: 합계가 큰 순서의 순위. 같은 합계는 공동 순위 (순위 = 1 + 자기보다 큰 사람 수) */
export function rankBySum(sums: readonly number[]): number[] {
  return sums.map((s) => 1 + sums.filter((o) => o > s).length);
}

export type SurvivalOutcome =
  /** TR-07: 생존자 전원이 같은 합계 → 아무도 탈락하지 않고 다시 한다 */
  | { readonly kind: 'redo' }
  /** 가장 낮은 합계를 가진 사람들(모두) 탈락. 인덱스는 입력 배열 기준 */
  | { readonly kind: 'eliminate'; readonly out: readonly number[] };

/** TR-07: 생존자 합계로 이번 라운드 결과를 정한다 */
export function survivalOutcome(sums: readonly number[]): SurvivalOutcome {
  if (sums.length === 0) return { kind: 'redo' };
  const min = Math.min(...sums);
  const max = Math.max(...sums);
  if (min === max) return { kind: 'redo' };
  return { kind: 'eliminate', out: sums.flatMap((s, i) => (s === min ? [i] : [])) };
}

/**
 * TR-08: 서바이벌 최종 순위. outRound[i]는 i번이 탈락한 라운드 번호, 끝까지 남았으면 null.
 * 나중에 탈락할수록 높은 순위, 같은 라운드 탈락은 공동 순위, 생존자는 1위(여럿이면 공동)
 */
export function survivalRanks(outRound: readonly (number | null)[]): number[] {
  const at = (r: number | null) => (r === null ? Number.POSITIVE_INFINITY : r);
  return outRound.map((r) => 1 + outRound.filter((o) => at(o) > at(r)).length);
}

export type BotAction =
  { readonly kind: 'stand' } | { readonly kind: 'reroll'; readonly held: readonly boolean[] };

/**
 * TR-10: 봇 판단. 남은 횟수가 있고 합계가 22 미만이면 4 이상 눈을 고정하고 나머지를 다시 굴린다.
 * 고정하지 않을 주사위가 없으면(전부 4 이상) 멈춘다
 */
export function botAction(dice: readonly number[], rerollsLeft: number): BotAction {
  if (rerollsLeft <= 0 || sumOf(dice) >= BOT_STAND_SUM) return { kind: 'stand' };
  const held = dice.map((d) => d >= BOT_KEEP_FACE);
  if (freeCount(held) === 0) return { kind: 'stand' };
  return { kind: 'reroll', held };
}
