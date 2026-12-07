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

/** 누가 누구를 맞혔는가 (aims의 인덱스). 연출용이며 무효 라운드에서도 계산해 둔다 */
export interface DuelHitPair {
  readonly by: number;
  readonly target: number;
}

export interface DuelRoundResult {
  /** 각자의 사선 (aims와 같은 순서) */
  readonly rays: readonly (readonly Cell[])[];
  /** 누가 누구를 맞혔는가 */
  readonly pairs: readonly DuelHitPair[];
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
  const pairs = aims.flatMap((a, i) =>
    rays.flatMap((cells, j) =>
      j !== i && cells.some((c) => c.x === a.x && c.y === a.y) ? [{ by: j, target: i }] : [],
    ),
  );
  const voided = aims.length > 0 && hit.every(Boolean);
  return { rays, pairs, hit: voided ? hit.map(() => false) : hit, voided };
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

// ───────────────────────── 자유 위치·방향 모드 (docs/specs/duel.md 13장, DU-30~DU-39) ─────────────────────────

/** DU-30: 판 방식 */
export const DUEL_MODES = ['free', 'grid'] as const;
export type DuelMode = (typeof DUEL_MODES)[number];

export function isDuelMode(v: unknown): v is DuelMode {
  return (DUEL_MODES as readonly unknown[]).includes(v);
}

/** DU-31: 자유 모드의 판은 0~1000 정수 좌표 (양 끝 포함) */
export const DUEL_FREE_MAX = 1000;

/** DU-32: 겨냥점은 서 있는 점에서 이만큼 이상 떨어져야 한다 */
export const DUEL_MIN_AIM = 100;

/** DU-36: 몸 반지름 선택지 (작게 / 보통 / 크게) */
export const DUEL_BODIES = [25, 40, 60] as const;
export type DuelBody = (typeof DUEL_BODIES)[number];
export const DUEL_DEFAULT_BODY: DuelBody = 40;

/** 자유 모드의 선택: 서 있는 점 (x, y)와 겨냥점 (tx, ty) */
export interface FreeAim {
  readonly x: number;
  readonly y: number;
  readonly tx: number;
  readonly ty: number;
}

/** DU-31: 판 안의 점인가 (정수, 0~1000) */
export function isValidFreePoint(x: unknown, y: unknown): boolean {
  return isInt(x) && isInt(y) && x >= 0 && y >= 0 && x <= DUEL_FREE_MAX && y <= DUEL_FREE_MAX;
}

/** DU-31, DU-32: 서 있는 점과 겨냥점이 판 안이고, 겨냥점이 MIN_AIM 이상 떨어져 있는가 */
export function isValidFreeAim(x: unknown, y: unknown, tx: unknown, ty: unknown): boolean {
  if (!isValidFreePoint(x, y) || !isValidFreePoint(tx, ty)) return false;
  const dx = (tx as number) - (x as number);
  const dy = (ty as number) - (y as number);
  return dx * dx + dy * dy >= DUEL_MIN_AIM * DUEL_MIN_AIM;
}

/**
 * DU-34, DU-35: shooter의 사선(반직선)에 target의 몸(반지름 body)이 닿는가. 모두 정수 연산이다.
 * ① 앞쪽 (d·v > 0) ② 폭 안 ((d×v)² ≤ R²·(d·d)) ③ 몸이 겹치지 않음 (v·v > R²)
 */
export function freeHits(shooter: FreeAim, target: { x: number; y: number }, body: number): boolean {
  const dx = shooter.tx - shooter.x;
  const dy = shooter.ty - shooter.y;
  const vx = target.x - shooter.x;
  const vy = target.y - shooter.y;
  const dd = dx * dx + dy * dy;
  if (dd === 0) return false;
  const cross = dx * vy - dy * vx;
  return dx * vx + dy * vy > 0 && cross * cross <= body * body * dd && vx * vx + vy * vy > body * body;
}

/** DU-38: 자유 모드 동시 판정. 전원이 맞게 되면 무효 라운드 (DU-07) */
export function resolveFreeRound(aims: readonly FreeAim[], body: number): DuelRoundResult {
  const pairs = aims.flatMap((a, i) =>
    aims.flatMap((b, j) => (j !== i && freeHits(b, a, body) ? [{ by: j, target: i }] : [])),
  );
  const hit = aims.map((_, i) => pairs.some((p) => p.target === i));
  const voided = aims.length > 0 && hit.every(Boolean);
  return { rays: aims.map(() => []), pairs, hit: voided ? hit.map(() => false) : hit, voided };
}

/** 사선이 판 끝과 만나는 점 (그리기용, 실수). 판정에는 쓰지 않는다 */
export function freeRayEnd(a: FreeAim): { x: number; y: number } {
  const dx = a.tx - a.x;
  const dy = a.ty - a.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return { x: a.x, y: a.y };
  const ux = dx / len;
  const uy = dy / len;
  let t = Number.POSITIVE_INFINITY;
  if (ux > 0) t = Math.min(t, (DUEL_FREE_MAX - a.x) / ux);
  if (ux < 0) t = Math.min(t, -a.x / ux);
  if (uy > 0) t = Math.min(t, (DUEL_FREE_MAX - a.y) / uy);
  if (uy < 0) t = Math.min(t, -a.y / uy);
  return { x: a.x + ux * t, y: a.y + uy * t };
}

/** 클라이언트 입력용: 겨냥점이 너무 가까우면 같은 방향으로 MIN_AIM까지 밀어 판 안으로 넣는다 */
export function fixFreeAim(x: number, y: number, tx: number, ty: number): { tx: number; ty: number } {
  const clamp = (v: number) => Math.min(DUEL_FREE_MAX, Math.max(0, Math.round(v)));
  let ax = clamp(tx);
  let ay = clamp(ty);
  if (isValidFreeAim(x, y, ax, ay)) return { tx: ax, ty: ay };
  let dx = tx - x;
  let dy = ty - y;
  if (dx === 0 && dy === 0) {
    dx = DUEL_FREE_MAX / 2 - x;
    dy = DUEL_FREE_MAX / 2 - y;
    if (dx === 0 && dy === 0) dx = 1;
  }
  const len = Math.hypot(dx, dy);
  // 반올림으로 MIN_AIM 아래로 떨어지지 않게 조금 더 민다
  const k = (DUEL_MIN_AIM + 1) / len;
  ax = clamp(x + dx * k);
  ay = clamp(y + dy * k);
  if (isValidFreeAim(x, y, ax, ay)) return { tx: ax, ty: ay };
  // 가장자리라서 그 방향으로는 못 두면 판 가운데 쪽으로
  const cx = DUEL_FREE_MAX / 2 - x;
  const cy = DUEL_FREE_MAX / 2 - y;
  const cl = Math.hypot(cx, cy) || 1;
  const m = (DUEL_MIN_AIM + 2) / cl;
  return { tx: clamp(x + cx * m), ty: clamp(y + cy * m) };
}

/**
 * DU-39: 봇의 선택. 서 있는 점은 판 안 무작위, 겨냥점은 판 안 무작위이면서 MIN_AIM 이상 떨어진 점.
 * 롤은 서버 난수 (0 이상 1 미만). 상대의 선택은 모른다.
 */
export function botFreeAim(rollX: number, rollY: number, rollTx: number, rollTy: number): FreeAim {
  const clamp = (r: number) => Math.min(0.999999, Math.max(0, r));
  const pt = (r: number) => Math.floor(clamp(r) * (DUEL_FREE_MAX + 1));
  const x = pt(rollX);
  const y = pt(rollY);
  const { tx, ty } = fixFreeAim(x, y, pt(rollTx), pt(rollTy));
  return { x, y, tx, ty };
}
