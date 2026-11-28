import { LINES, MAX_NUMBER } from './game.js';

/**
 * BG-11: 안 나온 숫자 중, 내 판에서 부르면 가장 많은 줄이 완성에 가까워지는 숫자.
 * 칸이 속한 줄마다 (그 줄에서 이미 지워진 칸 수)^2을 더한 값이 가장 큰 칸을 고른다.
 * 같으면 roll(0 이상 1 미만)로 고른다. 자기 판과 나온 숫자만 쓴다.
 */
export function botPick(board: readonly number[], called: readonly number[], roll: number): number {
  const calledSet = new Set(called);
  const marked = LINES.map((line) => line.filter((cell) => calledSet.has(board[cell] ?? 0)).length);
  const scores = new Map<number, number>();
  board.forEach((n, cell) => {
    if (n < 1 || n > MAX_NUMBER || calledSet.has(n)) return;
    let s = 0;
    LINES.forEach((line, i) => {
      if (line.includes(cell)) s += (marked[i] ?? 0) ** 2;
    });
    scores.set(n, s);
  });
  if (scores.size === 0) return 0;
  const best = Math.max(...scores.values());
  const top = [...scores].filter(([, s]) => s === best).map(([n]) => n);
  const idx = Math.min(top.length - 1, Math.floor(Math.max(0, Math.min(0.999999, roll)) * top.length));
  return top[idx] ?? 0;
}
