/**
 * 사선 결투 룰 (docs/specs/duel.md DU-01~DU-11). 순수 함수만 둔다.
 * 무작위 값은 서버가 난수로 정해 넘긴다 (원칙 3, 5).
 */

/** DU-01: 판 크기 선택지 */
export const DUEL_BOARD_SIZES = [7, 9, 11] as const;
export type DuelBoardSize = (typeof DUEL_BOARD_SIZES)[number];

/** 2명은 찍기 싸움이지만 시작은 허용한다 (명세 1장) */
export const DUEL_MIN_PLAYERS = 2;

/** DU-03: 8방향. 0 위에서 시계 방향 (위, 오른쪽 위, 오른쪽, 오른쪽 아래, 아래, 왼쪽 아래, 왼쪽, 왼쪽 위) */
export const DUEL_DIRS: readonly { readonly dx: number; readonly dy: number }[] = Object.freeze([
  { dx: 0, dy: -1 },
  { dx: 1, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 1, dy: 1 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 1 },
  { dx: -1, dy: 0 },
  { dx: -1, dy: -1 },
]);

export interface Aim {
  readonly x: number;
  readonly y: number;
  readonly dir: number;
}

export interface Cell {
  readonly x: number;
  readonly y: number;
}

function isInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v);
}

/** DU-01: 판 안의 칸인가 (열 x, 행 y, 0부터) */
export function isValidCell(x: unknown, y: unknown, size: number): boolean {
  return isInt(x) && isInt(y) && x >= 0 && y >= 0 && x < size && y < size;
}

/** DU-03: 방향 번호 0~7 */
export function isValidDir(dir: unknown): dir is number {
  return isInt(dir) && dir >= 0 && dir < DUEL_DIRS.length;
}

/** DU-03: 자기 칸 다음 칸부터 판 끝까지의 칸들. 막는 것이 없다 */
export function rayCells(x: number, y: number, dir: number, size: number): Cell[] {
  const d = DUEL_DIRS[dir];
  if (!d) return [];
  const cells: Cell[] = [];
  let cx = x + d.dx;
  let cy = y + d.dy;
  while (cx >= 0 && cy >= 0 && cx < size && cy < size) {
    cells.push({ x: cx, y: cy });
    cx += d.dx;
    cy += d.dy;
  }
  return cells;
}

export interface DuelRoundResult {
  /** 각자의 사선 (aims와 같은 순서) */
  readonly rays: readonly (readonly Cell[])[];
  /** 이번 판정에서 맞은 사람 (aims와 같은 순서). 무효 라운드면 모두 false */
  readonly hit: readonly boolean[];
  /** DU-07: 전원이 맞아야 했던 무효 라운드 */
  readonly voided: boolean;
}

/**
 * DU-05~DU-07: 모든 생존자의 사선을 동시에 본다. 누군가의 사선 위에 서 있으면 맞는다.
 * 자기 사선은 자기 칸을 포함하지 않으므로 자신은 맞지 않고(DU-06), 같은 칸의 사람끼리도 서로 맞히지 않는다.
 * 전원이 맞게 되면 아무도 탈락하지 않는다.
 */
export function resolveRound(aims: readonly Aim[], size: number): DuelRoundResult {
  const rays = aims.map((a) => rayCells(a.x, a.y, a.dir, size));
  // 사선의 주인이 같은 라운드에 탈락해도 사선은 유효하다 (DU-05). 자기 사선은 자기 칸을 포함하지 않는다
  const hit = aims.map((a, i) =>
    rays.some((cells, j) => j !== i && cells.some((c) => c.x === a.x && c.y === a.y)),
  );
  const voided = aims.length > 0 && hit.every(Boolean);
  return { rays, hit: voided ? hit.map(() => false) : hit, voided };
}

/**
 * DU-10: 순위 = 1 + 자기보다 오래 버틴 사람 수. out[i]는 i번 사람이 탈락한 라운드(1부터),
 * 끝까지 남았으면 0 (가장 오래 버틴 것으로 본다). 같은 라운드 탈락은 공동 순위.
 */
export function rankByElimination(out: readonly number[]): number[] {
  const lasted = out.map((r) => (r === 0 ? Number.POSITIVE_INFINITY : r));
  return lasted.map((r) => 1 + lasted.filter((o) => o > r).length);
}

/** 이 칸에서 이 방향의 사선 길이 */
export function rayLength(x: number, y: number, dir: number, size: number): number {
  return rayCells(x, y, dir, size).length;
}

/**
 * DU-11: 봇의 선택. 칸은 판 전체에서 무작위, 방향은 사선이 너무 짧지 않은 방향 중 무작위.
 * rollCell·rollDir은 서버 난수 (0 이상 1 미만). 상대의 선택은 모른다.
 */
export function botAim(size: number, rollCell: number, rollDir: number): Aim {
  const clamp = (r: number) => Math.min(0.999999, Math.max(0, r));
  const idx = Math.floor(clamp(rollCell) * size * size);
  const x = idx % size;
  const y = Math.floor(idx / size);
  const minLen = Math.ceil(size / 3);
  let dirs = DUEL_DIRS.map((_, d) => d).filter((d) => rayLength(x, y, d, size) >= minLen);
  if (dirs.length === 0) {
    const best = Math.max(...DUEL_DIRS.map((_, d) => rayLength(x, y, d, size)));
    dirs = DUEL_DIRS.map((_, d) => d).filter((d) => rayLength(x, y, d, size) === best);
  }
  return { x, y, dir: dirs[Math.floor(clamp(rollDir) * dirs.length)] ?? 0 };
}
