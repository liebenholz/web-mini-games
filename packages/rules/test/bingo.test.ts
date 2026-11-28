import { describe, expect, it } from 'vitest';
import { bingo } from '../src/index.js';

const {
  LINES,
  isValidBoard,
  parseDraft,
  fillBoard,
  randomBoard,
  completedLines,
  countLines,
  createBingo,
  call,
  finalRanks,
  lineCounts,
  botPick,
  parseBingoOptions,
} = bingo;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}
function shuffler(seed: number) {
  const r = lcg(seed);
  return (items: readonly number[]) => {
    const a = [...items];
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j] as number, a[i] as number];
    }
    return a;
  };
}
const ORDERED = Array.from({ length: 25 }, (_, i) => i + 1);
/** 칸 i에 숫자 i+1이 있는 판 */
const identity = () => [...ORDERED];

describe('BA-01 / BG-01·BG-02: 판 검증', () => {
  it('1~25 순열만 유효하다', () => {
    expect(isValidBoard(identity())).toBe(true);
    expect(isValidBoard(randomBoard(shuffler(1)))).toBe(true);
    expect(isValidBoard(ORDERED.slice(0, 24))).toBe(false);
    expect(isValidBoard([...ORDERED.slice(0, 24), 24])).toBe(false);
    expect(isValidBoard([...ORDERED.slice(0, 24), 26])).toBe(false);
    expect(isValidBoard([...ORDERED.slice(0, 24), 0])).toBe(false);
    expect(isValidBoard('x')).toBe(false);
  });

  it('배치 중인 판: 0은 빈 칸, 중복·범위 밖은 거부 (BE-06)', () => {
    const d = new Array<number>(25).fill(0);
    d[0] = 7;
    expect(parseDraft(d).ok).toBe(true);
    d[1] = 7;
    expect(parseDraft(d).ok).toBe(false);
    expect(parseDraft([...new Array<number>(24).fill(0)]).ok).toBe(false);
    expect(parseDraft([...new Array<number>(24).fill(0), 26]).ok).toBe(false);
    expect(parseDraft([...new Array<number>(24).fill(0), 1.5]).ok).toBe(false);
  });
});

describe('BA-02 / BG-03: 빈 칸 채우기', () => {
  it('적어 둔 숫자는 유지하고 나머지로 순열을 만든다', () => {
    const d = new Array<number>(25).fill(0);
    d[3] = 22;
    d[10] = 5;
    const b = fillBoard(d, shuffler(9));
    expect(isValidBoard(b)).toBe(true);
    expect(b[3]).toBe(22);
    expect(b[10]).toBe(5);
  });
});

describe('BA-04 / BG-06: 줄 세기', () => {
  it('12줄(가로 5, 세로 5, 대각선 2)', () => {
    expect(LINES).toHaveLength(12);
    expect(LINES[10]).toEqual([0, 6, 12, 18, 24]);
    expect(LINES[11]).toEqual([4, 8, 12, 16, 20]);
  });

  it('가로·세로·대각선 각각 5칸 완성일 때만 센다', () => {
    const b = identity();
    expect(countLines(b, new Set([1, 2, 3, 4, 5]))).toBe(1); // 첫 가로
    expect(countLines(b, new Set([1, 6, 11, 16, 21]))).toBe(1); // 첫 세로
    expect(countLines(b, new Set([1, 7, 13, 19, 25]))).toBe(1); // ↘ 대각선
    expect(countLines(b, new Set([5, 9, 13, 17, 21]))).toBe(1); // ↙ 대각선
    expect(countLines(b, new Set([1, 2, 3, 4]))).toBe(0);
  });

  it('한 칸이 여러 줄에 걸리면 각각 센다', () => {
    const b = identity();
    // ↘ 대각선 + 마지막 가로(21~25): 25(오른쪽 아래)가 두 줄에 모두 속한다
    const called = new Set([1, 7, 13, 19, 25, 21, 22, 23, 24]);
    expect(completedLines(b, called)).toEqual([4, 10]);
    expect(countLines(b, called)).toBe(2);
  });
});

describe('BA-03·05 / BG-05·BG-07: 부르기와 승부', () => {
  function game(target = 3, boards = [identity(), identity(), identity()]) {
    return createBingo(boards, 0, target);
  }

  it('차례가 아닌 사람, 범위 밖, 이미 나온 숫자는 거부한다', () => {
    const g = game();
    expect(call(g, 1, 5)).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
    expect(call(g, 0, 0)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(call(g, 0, 26)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(call(g, 0, 1.5)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    const r = call(g, 0, 5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.turn).toBe(1);
    expect(call(r.state, 1, 5)).toEqual({ ok: false, code: 'INVALID_MOVE' });
  });

  it('부른 숫자는 모두의 판에서 지워진다', () => {
    const a = identity();
    const b = [...ORDERED].reverse();
    const r = call(createBingo([a, b], 0, 3), 0, 1);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.called).toEqual([1]);
    expect(lineCounts(r.state)).toEqual([0, 0]);
  });

  it('목표 줄 수(3)를 달성하면 바로 끝난다. 부른 사람이 아니어도 이긴다', () => {
    // A: 첫 세 가로줄(1~15), B: 아무 관련 없는 판
    const a = identity();
    const b = [...ORDERED].reverse();
    let s = createBingo([a, b], 1, 3); // B가 먼저 부르는 차례
    // B가 1..15를 번갈아 부르는 대신 A 차례도 이어 가며 1~15를 모두 부른다
    const order = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
    let last = null as ReturnType<typeof call> | null;
    for (const n of order) {
      last = call(s, s.turn, n);
      expect(last.ok).toBe(true);
      if (!last.ok) return;
      s = last.state;
      if (s.winners) break;
    }
    // B의 판은 뒤집혀 있어 25..11 → 1~15를 부르면 11~25 중 일부만 지워진다
    expect(s.winners).toContain(0);
    expect(last && last.ok && last.winners).toContain(0);
    expect(call(s, s.turn, 20)).toEqual({ ok: false, code: 'INVALID_STATE' });
  });

  it('같은 부름으로 둘 이상이 달성하면 공동 승자 (공동 1위)', () => {
    const a = identity();
    const b = identity();
    // 1~15를 모두 불러도 3줄이 안 되는 판을 찾는다
    const called15 = new Set(Array.from({ length: 15 }, (_, i) => i + 1));
    let c = randomBoard(shuffler(100));
    for (let seed = 101; countLines(c, called15) >= 3; seed += 1) c = randomBoard(shuffler(seed));
    let s = createBingo([a, b, c], 0, 3);
    for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]) {
      const r = call(s, s.turn, n);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      s = r.state;
      expect(s.winners).toBeNull();
    }
    const r = call(s, s.turn, 15);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.winners).toEqual([0, 1]);
    expect(finalRanks(r.state)[0]).toBe(1);
    expect(finalRanks(r.state)[1]).toBe(1);
  });

  it('BG-09: 목표 5줄도 모두 부르면 반드시 끝난다', () => {
    let s = createBingo([identity(), randomBoard(shuffler(5))], 0, 5);
    for (let n = 1; n <= 25 && !s.winners; n += 1) {
      const r = call(s, s.turn, n);
      expect(r.ok).toBe(true);
      if (r.ok) s = r.state;
    }
    expect(s.winners).not.toBeNull();
  });
});

describe('BA-06 / BG-08: 순위', () => {
  it('승자는 1위, 나머지는 줄 수가 많은 순이고 같으면 공동 순위', () => {
    // 4명. 줄 수를 직접 만든 판으로 맞춘다 (identity 기준으로 숫자 부르기)
    const state = {
      players: 4,
      boards: [identity(), identity(), identity(), identity()],
      called: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15],
      turn: 0,
      target: 3,
      winners: [0],
    };
    // 모두 같은 판 → 줄 수 같음, 승자만 1위, 나머지는 같은 줄 수이므로 모두 1 + 0 = 1
    expect(finalRanks(state)).toEqual([1, 1, 1, 1]);
    const diff = {
      ...state,
      boards: [identity(), randomBoard(shuffler(2)), randomBoard(shuffler(3)), randomBoard(shuffler(4))],
    };
    const ranks = finalRanks(diff);
    expect(ranks[0]).toBe(1);
    const lines = lineCounts(diff);
    for (let i = 1; i < 4; i += 1)
      expect(ranks[i]).toBe(1 + lines.filter((o) => o > (lines[i] as number)).length);
  });
});

describe('BA-09 / BG-11: 봇', () => {
  it('안 나온 숫자만 고르고 줄 완성에 가까운 칸을 고른다', () => {
    const b = identity();
    const called = [1, 2, 3, 4]; // 첫 가로 4칸
    expect(botPick(b, called, 0)).toBe(5); // 완성 직전 칸이 가장 높은 점수
    expect(called).not.toContain(botPick(b, called, 0.7));
  });

  it('봇끼리 1,000판 모두 끝나고 합법 수만 둔다 (2~6명, 3·5줄)', () => {
    const r = lcg(77);
    for (let game = 0; game < 1000; game += 1) {
      const players = 2 + (game % 5);
      const target = game % 2 === 0 ? 3 : 5;
      const sh = shuffler(game + 1);
      const boards = Array.from({ length: players }, () => randomBoard(sh));
      let s = createBingo(boards, game % players, target);
      let guard = 0;
      while (!s.winners && guard < 26) {
        const n = botPick(boards[s.turn] as number[], s.called, r());
        const res = call(s, s.turn, n);
        expect(res.ok).toBe(true);
        if (!res.ok) return;
        s = res.state;
        guard += 1;
      }
      expect(s.winners).not.toBeNull();
      expect(guard).toBeLessThanOrEqual(25);
    }
  });
});

describe('방 옵션', () => {
  it('기본값과 범위', () => {
    const d = parseBingoOptions(undefined);
    expect(d.ok && d.options).toMatchObject({
      maxPlayers: 4,
      turnSeconds: 30,
      placeSeconds: 45,
      targetLines: 3,
    });
    expect(parseBingoOptions({ targetLines: 4 }).ok).toBe(false);
    expect(parseBingoOptions({ targetLines: 5 }).ok).toBe(true);
    expect(parseBingoOptions({ placeSeconds: 10 }).ok).toBe(false);
    expect(parseBingoOptions({ maxPlayers: 7 }).ok).toBe(false);
    expect(parseBingoOptions({ maxPlayers: 6 }).ok).toBe(true);
    expect(parseBingoOptions({ turnSeconds: 15 }).ok).toBe(false);
  });
});
