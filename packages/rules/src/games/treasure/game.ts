/**
 * 보물 찾기 룰 (docs/specs/treasure.md BH-01~BH-07). 순수 함수만 둔다.
 * 보물 위치와 무작위 값은 서버가 난수로 정해 넘긴다 (원칙 3, 5).
 */

/** BH-01: 9×9 칸. 칸 번호는 열 A~I, 행 1~9 */
export const GRID_SIZE = 9;
export const GRID_CELLS = GRID_SIZE * GRID_SIZE;
/** BH-07: 동점 재대결은 최대 이만큼 */
export const MAX_REPLAYS = 5;

/** BH-30: 판 방식. free = 판 위 아무 곳(0~1000 정수 좌표), grid = 9×9 칸 */
export const TREASURE_MODES = ['free', 'grid'] as const;
export type TreasureMode = (typeof TREASURE_MODES)[number];
/** BH-31: 자유 모드 좌표는 0~FREE_MAX 정수 (가장자리 포함) */
export const FREE_MAX = 1000;
/** BH-33: 자유 모드 판 한 변을 칸 몇 개로 환산해 보여 줄지 */
export const FREE_SPAN_CELLS = GRID_SIZE;

export function isTreasureMode(v: unknown): v is TreasureMode {
  return TREASURE_MODES.some((m) => m === v);
}

/** BH-31, BH-35: 모드에 맞는 판 안의 점인지 (정수만) */
export function inBoard(mode: TreasureMode, x: unknown, y: unknown): boolean {
  if (mode === 'grid') return inGrid(x, y);
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x <= FREE_MAX &&
    y <= FREE_MAX
  );
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

export function inGrid(x: unknown, y: unknown): boolean {
  return (
    typeof x === 'number' &&
    typeof y === 'number' &&
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < GRID_SIZE &&
    y < GRID_SIZE
  );
}

/** 0~80 번호 ↔ 칸 (행 우선) */
export function cellOf(index: number): Cell {
  return { x: index % GRID_SIZE, y: Math.floor(index / GRID_SIZE) };
}

export function cellLabel(c: Cell): string {
  return `${'ABCDEFGHI'[c.x] ?? '?'}${c.y + 1}`;
}

/** BH-05: 거리의 제곱 (정수). 클수록 멀다. 화면에 보이는 거리는 제곱근(칸 중심 사이 직선거리) */
export function distanceSq(a: Cell, b: Cell): number {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

export interface Pick extends Cell {
  readonly seat: number;
}

export interface RoundResult {
  /** 거리 가까운 순서 (같으면 좌석 순서) */
  readonly ranked: readonly {
    readonly seat: number;
    readonly x: number;
    readonly y: number;
    readonly distSq: number;
  }[];
  /** 가장 가까운 거리의 제곱 */
  readonly minSq: number;
  /** 가장 가까운 사람들. 하나면 당첨 (BH-06), 둘 이상이면 동점 (BH-07) */
  readonly near: readonly number[];
}

/** BH-04~BH-07: 보물에서 가장 가까운 사람(들)을 가린다 (2026-11-29: 가장 먼 사람에서 변경) */
export function resolveRound(treasure: Cell, picks: readonly Pick[]): RoundResult {
  if (picks.length === 0) throw new Error('no picks');
  const ranked = picks
    .map((p) => ({ seat: p.seat, x: p.x, y: p.y, distSq: distanceSq(treasure, p) }))
    .sort((a, b) => a.distSq - b.distSq || a.seat - b.seat);
  const minSq = ranked[0]?.distSq ?? 0;
  return { ranked, minSq, near: ranked.filter((r) => r.distSq === minSq).map((r) => r.seat) };
}

/**
 * 화면에 보이는 거리를 소수 첫째 자리까지 ("2.2"). 칸 모드는 칸 중심 사이의 직선거리,
 * 자유 모드(BH-33)는 한 변을 9칸으로 본 환산값이다
 */
export function distanceLabel(distSq: number, mode: TreasureMode = 'grid'): string {
  const d = Math.sqrt(distSq);
  return (mode === 'free' ? (d / FREE_MAX) * FREE_SPAN_CELLS : d).toFixed(1);
}
