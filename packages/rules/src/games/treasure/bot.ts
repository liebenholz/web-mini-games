import { type Cell, cellOf, FREE_MAX, GRID_CELLS } from './game.js';

/**
 * BH-12, BH-13: 봇과 시간 초과 대신 고르기. 보물을 모르므로 81칸 중 고르게 무작위로 고른다.
 * roll은 서버 난수 (0 이상 1 미만)
 */
export function randomCell(roll: number): Cell {
  return cellOf(Math.min(GRID_CELLS - 1, Math.max(0, Math.floor(roll * GRID_CELLS))));
}

/** BH-37: 자유 모드의 무작위 점. 두 값 모두 서버 난수 (0 이상 1 미만), 0~1000 정수 */
export function randomPoint(rollX: number, rollY: number): Cell {
  const pick = (r: number) => Math.min(FREE_MAX, Math.max(0, Math.floor(r * (FREE_MAX + 1))));
  return { x: pick(rollX), y: pick(rollY) };
}
