/**
 * 빙고 룰 엔진 (docs/specs/bingo.md). 순수 함수다.
 * 난수가 필요한 곳(빈 칸 채우기)은 섞는 함수를 인자로 받는다 (원칙 3).
 */

export const SIZE = 5;
export const CELLS = SIZE * SIZE;
/** 판의 숫자는 1~25 (BG-01) */
export const MAX_NUMBER = CELLS;
export const MIN_TARGET_LINES = 3;

/** BG-06: 가로 5 + 세로 5 + 대각선 2 = 12줄. 칸 번호는 0~24 (왼쪽 위부터 가로로) */
export const LINES: readonly (readonly number[])[] = (() => {
  const lines: number[][] = [];
  for (let r = 0; r < SIZE; r += 1) lines.push(Array.from({ length: SIZE }, (_, c) => r * SIZE + c));
  for (let c = 0; c < SIZE; c += 1) lines.push(Array.from({ length: SIZE }, (_, r) => r * SIZE + c));
  lines.push(Array.from({ length: SIZE }, (_, i) => i * SIZE + i));
  lines.push(Array.from({ length: SIZE }, (_, i) => i * SIZE + (SIZE - 1 - i)));
  return lines;
})();
export const LINE_COUNT = LINES.length;

export type ShuffleFn = (items: readonly number[]) => number[];

export type Draft = readonly number[];

/** BG-01: 25칸이 1~25의 순열인지 */
export function isValidBoard(cells: unknown): cells is number[] {
  if (!Array.isArray(cells) || cells.length !== CELLS) return false;
  const seen = new Set<number>();
  for (const v of cells) {
    if (!Number.isInteger(v) || v < 1 || v > MAX_NUMBER || seen.has(v)) return false;
    seen.add(v);
  }
  return true;
}

/** 배치 중인 판(0 = 빈 칸): 길이 25, 0~25, 0이 아닌 값은 중복 없음 (BE-06) */
export function parseDraft(cells: unknown): { ok: true; cells: number[] } | { ok: false } {
  if (!Array.isArray(cells) || cells.length !== CELLS) return { ok: false };
  const seen = new Set<number>();
  for (const v of cells) {
    if (!Number.isInteger(v) || v < 0 || v > MAX_NUMBER) return { ok: false };
    if (v !== 0) {
      if (seen.has(v)) return { ok: false };
      seen.add(v);
    }
  }
  return { ok: true, cells: [...(cells as number[])] };
}

export function emptyDraft(): number[] {
  return new Array<number>(CELLS).fill(0);
}

/** BG-03: 빈 칸을 남은 숫자로 무작위로 채운다. 적어 둔 숫자는 유지한다 */
export function fillBoard(draft: Draft, shuffle: ShuffleFn): number[] {
  const used = new Set(draft.filter((v) => v !== 0));
  const rest = shuffle(Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter((n) => !used.has(n)));
  let k = 0;
  return draft.map((v) => (v === 0 ? (rest[k++] ?? 0) : v));
}

/** BG-02: 무작위 판 */
export function randomBoard(shuffle: ShuffleFn): number[] {
  return fillBoard(emptyDraft(), shuffle);
}

/** BG-06: 완성된 줄의 번호들 (LINES 기준) */
export function completedLines(board: readonly number[], called: ReadonlySet<number>): number[] {
  const out: number[] = [];
  LINES.forEach((line, i) => {
    if (line.every((cell) => called.has(board[cell] ?? 0))) out.push(i);
  });
  return out;
}

export function countLines(board: readonly number[], called: ReadonlySet<number>): number {
  return completedLines(board, called).length;
}

export interface BingoState {
  readonly players: number;
  readonly boards: readonly (readonly number[])[];
  /** 부른 순서대로 */
  readonly called: readonly number[];
  readonly turn: number;
  readonly target: number;
  /** 승부가 났으면 공동 승자 좌석들 */
  readonly winners: readonly number[] | null;
}

export function createBingo(
  boards: readonly (readonly number[])[],
  firstTurn: number,
  target: number,
): BingoState {
  return { players: boards.length, boards, called: [], turn: firstTurn, target, winners: null };
}

export function isFinished(state: BingoState): boolean {
  return state.winners !== null;
}

export function lineCounts(state: BingoState): number[] {
  const called = new Set(state.called);
  return state.boards.map((b) => countLines(b, called));
}

export function uncalled(state: BingoState): number[] {
  const called = new Set(state.called);
  return Array.from({ length: MAX_NUMBER }, (_, i) => i + 1).filter((n) => !called.has(n));
}

export type CallResult =
  | {
      readonly ok: true;
      readonly state: BingoState;
      readonly lines: readonly number[];
      readonly winners: readonly number[] | null;
    }
  | { readonly ok: false; readonly code: 'INVALID_STATE' | 'NOT_YOUR_TURN' | 'INVALID_MOVE' };

/** BG-05, BG-07: 숫자 하나를 부른다. 부른 직후 목표 줄 수 이상인 사람이 있으면 모두 공동 승자 */
export function call(state: BingoState, seat: number, number: unknown): CallResult {
  if (state.winners !== null) return { ok: false, code: 'INVALID_STATE' };
  if (seat !== state.turn) return { ok: false, code: 'NOT_YOUR_TURN' };
  if (!Number.isInteger(number) || (number as number) < 1 || (number as number) > MAX_NUMBER)
    return { ok: false, code: 'INVALID_MOVE' };
  const n = number as number;
  if (state.called.includes(n)) return { ok: false, code: 'INVALID_MOVE' };
  const called = [...state.called, n];
  const calledSet = new Set(called);
  const lines = state.boards.map((b) => countLines(b, calledSet));
  const winners = lines.flatMap((l, s) => (l >= state.target ? [s] : []));
  const next: BingoState = {
    ...state,
    called,
    turn: (state.turn + 1) % state.players,
    winners: winners.length > 0 ? winners : null,
  };
  return { ok: true, state: next, lines, winners: next.winners };
}

/** BG-08: 승자는 모두 1위, 나머지는 1 + 자기보다 줄 수가 많은 사람 수 */
export function finalRanks(state: BingoState): number[] {
  const lines = lineCounts(state);
  const winners = new Set(state.winners ?? []);
  return lines.map((l, s) => (winners.has(s) ? 1 : 1 + lines.filter((o) => o > l).length));
}
