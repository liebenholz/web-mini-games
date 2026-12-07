import { describe, expect, it } from 'vitest';
import { duel } from '../src/index.js';

const { rayCells, resolveRound, rankByElimination, botAim, parseDuelOptions } = duel;

describe('사선 결투 룰 (duel.md)', () => {
  it('DA-01 DU-03: 사선은 자기 칸을 빼고 판 끝까지', () => {
    expect(rayCells(4, 4, 2, 9)).toHaveLength(4);
    expect(rayCells(4, 4, 0, 9)).toHaveLength(4);
    expect(rayCells(0, 0, 3, 9)).toHaveLength(8);
    expect(rayCells(0, 0, 7, 9)).toHaveLength(0);
    expect(rayCells(8, 0, 1, 9)).toHaveLength(0);
    expect(rayCells(2, 6, 1, 9)).toEqual([
      { x: 3, y: 5 },
      { x: 4, y: 4 },
      { x: 5, y: 3 },
      { x: 6, y: 2 },
      { x: 7, y: 1 },
      { x: 8, y: 0 },
    ]);
    expect(rayCells(1, 1, 99, 9)).toEqual([]);
  });

  it('DU-01: 칸과 방향 검증', () => {
    expect(duel.isValidCell(0, 8, 9)).toBe(true);
    expect(duel.isValidCell(9, 0, 9)).toBe(false);
    expect(duel.isValidCell(-1, 0, 9)).toBe(false);
    expect(duel.isValidCell(1.5, 0, 9)).toBe(false);
    expect(duel.isValidDir(7)).toBe(true);
    expect(duel.isValidDir(8)).toBe(false);
    expect(duel.isValidDir('1')).toBe(false);
  });

  it('DU-05 명세 예시: A가 B를 맞히고 A·C는 생존', () => {
    const r = resolveRound(
      [
        { x: 2, y: 2, dir: 3 },
        { x: 5, y: 5, dir: 0 },
        { x: 7, y: 0, dir: 4 },
      ],
      9,
    );
    expect(r.hit).toEqual([false, true, false]);
    expect(r.voided).toBe(false);
  });

  it('DA-02 DU-05: 서로 맞히면 둘 다 탈락, 사선은 사람을 뚫는다', () => {
    const r = resolveRound(
      [
        { x: 0, y: 4, dir: 2 },
        { x: 8, y: 4, dir: 6 },
        { x: 4, y: 0, dir: 0 },
      ],
      9,
    );
    expect(r.hit).toEqual([true, true, false]);
    const through = resolveRound(
      [
        { x: 0, y: 0, dir: 2 },
        { x: 3, y: 0, dir: 4 },
        { x: 6, y: 0, dir: 4 },
      ],
      9,
    );
    // 사선이 (3,0)을 뚫고 (6,0)까지 간다
    expect(through.hit).toEqual([false, true, true]);
  });

  it('DA-02 DU-06: 같은 칸은 서로 안 맞고 다른 사람 사선에는 맞는다', () => {
    const same = resolveRound(
      [
        { x: 4, y: 4, dir: 0 },
        { x: 4, y: 4, dir: 4 },
        { x: 0, y: 8, dir: 0 },
      ],
      9,
    );
    expect(same.hit).toEqual([false, false, false]);
    const crossed = resolveRound(
      [
        { x: 4, y: 4, dir: 0 },
        { x: 4, y: 4, dir: 4 },
        { x: 0, y: 4, dir: 2 },
      ],
      9,
    );
    expect(crossed.hit).toEqual([true, true, false]);
  });

  it('DA-03 DU-07: 전원이 맞아야 하면 무효 라운드', () => {
    const r = resolveRound(
      [
        { x: 0, y: 4, dir: 2 },
        { x: 8, y: 4, dir: 6 },
      ],
      9,
    );
    expect(r.voided).toBe(true);
    expect(r.hit).toEqual([false, false]);
  });

  it('DA-04 DU-10: 오래 버틴 순서, 같은 라운드 탈락은 공동 순위', () => {
    expect(rankByElimination([0, 2, 1, 2])).toEqual([1, 2, 4, 2]);
    expect(rankByElimination([0, 0, 3])).toEqual([1, 1, 3]);
  });

  it('DU-11: 봇은 합법 칸과 너무 짧지 않은 방향을 고른다', () => {
    for (let i = 0; i < 200; i += 1) {
      const a = botAim(9, (i * 0.0137) % 1, (i * 0.071) % 1);
      expect(duel.isValidCell(a.x, a.y, 9)).toBe(true);
      expect(duel.isValidDir(a.dir)).toBe(true);
      expect(rayCells(a.x, a.y, a.dir, 9).length).toBeGreaterThanOrEqual(3);
    }
    expect(botAim(7, 5, -3).dir).toBeGreaterThanOrEqual(0);
  });

  it('방 옵션 검증', () => {
    expect(parseDuelOptions(undefined)).toMatchObject({ ok: true, options: { boardSize: 9, maxPlayers: 4 } });
    expect(parseDuelOptions({ boardSize: 11, maxRounds: 20, maxPlayers: 8 }).ok).toBe(true);
    expect(parseDuelOptions({ boardSize: 10 })).toMatchObject({ ok: false, field: 'boardSize' });
    expect(parseDuelOptions({ maxPlayers: 9 })).toMatchObject({ ok: false, field: 'maxPlayers' });
    expect(parseDuelOptions({ maxPlayers: 1 })).toMatchObject({ ok: false, field: 'maxPlayers' });
    expect(parseDuelOptions({ isPrivate: 'x' })).toMatchObject({ ok: false, field: 'isPrivate' });
    expect(parseDuelOptions([])).toMatchObject({ ok: false, field: 'input' });
  });
});

describe('사선 결투 자유 모드 룰 (duel.md 13장, DU-30~DU-39)', () => {
  const { freeHits, resolveFreeRound, isValidFreeAim, isValidFreePoint, fixFreeAim, botFreeAim, freeRayEnd } =
    duel;

  it('DU-30 DU-36: 기본 옵션은 자유 위치·몸 40, 옵션 검증', () => {
    expect(duel.DEFAULT_DUEL_OPTIONS).toMatchObject({ mode: 'free', body: 40 });
    const ok = parseDuelOptions({ mode: 'grid', body: 25 });
    expect(ok.ok && ok.options).toMatchObject({ mode: 'grid', body: 25, boardSize: 9 });
    expect(parseDuelOptions({ mode: 'diag' })).toMatchObject({ ok: false, field: 'mode' });
    expect(parseDuelOptions({ body: 30 })).toMatchObject({ ok: false, field: 'body' });
  });

  it('DU-31 DU-32: 점과 겨냥은 0~1000 정수, 겨냥은 100 이상 떨어져야 한다', () => {
    expect(isValidFreePoint(0, 1000)).toBe(true);
    expect(isValidFreePoint(-1, 0)).toBe(false);
    expect(isValidFreePoint(1001, 0)).toBe(false);
    expect(isValidFreePoint(1.5, 0)).toBe(false);
    expect(isValidFreeAim(500, 500, 600, 500)).toBe(true); // 정확히 100
    expect(isValidFreeAim(500, 500, 599, 500)).toBe(false);
    expect(isValidFreeAim(500, 500, 570, 570)).toBe(false); // 약 99.0
    expect(isValidFreeAim(500, 500, 571, 571)).toBe(true); // 약 100.4
    expect(isValidFreeAim(500, 500, 500, 500)).toBe(false);
    expect(isValidFreeAim(500, 500, 1001, 500)).toBe(false);
  });

  it('DA-20 DU-34: 폭 경계 (수직 거리 = R은 맞고 R+1은 빗나감)', () => {
    const shooter = { x: 100, y: 500, tx: 600, ty: 500 }; // 오른쪽, 사선 y = 500
    expect(freeHits(shooter, { x: 700, y: 540 }, 40)).toBe(true); // 수직 40
    expect(freeHits(shooter, { x: 700, y: 541 }, 40)).toBe(false); // 수직 41
    expect(freeHits(shooter, { x: 700, y: 460 }, 40)).toBe(true);
    expect(freeHits(shooter, { x: 700, y: 540 }, 25)).toBe(false);
    expect(freeHits(shooter, { x: 700, y: 525 }, 25)).toBe(true);
  });

  it('DA-20 DU-34: 뒤쪽·옆쪽은 맞지 않고, 대각선·세로·먼 곳도 맞는다', () => {
    const right = { x: 500, y: 500, tx: 700, ty: 500 };
    expect(freeHits(right, { x: 300, y: 500 }, 40)).toBe(false); // 뒤
    expect(freeHits(right, { x: 500, y: 300 }, 40)).toBe(false); // 옆
    expect(freeHits(right, { x: 1000, y: 500 }, 40)).toBe(true); // 판 끝
    const diag = { x: 100, y: 100, tx: 300, ty: 300 };
    expect(freeHits(diag, { x: 900, y: 900 }, 40)).toBe(true);
    expect(freeHits(diag, { x: 900, y: 860 }, 40)).toBe(true); // 수직 약 28
    expect(freeHits(diag, { x: 900, y: 800 }, 40)).toBe(false); // 수직 약 71
    const down = { x: 500, y: 100, tx: 500, ty: 300 };
    expect(freeHits(down, { x: 500, y: 950 }, 40)).toBe(true);
  });

  it('DA-21 DU-35: 몸이 겹치면(거리 ≤ R) 서로 맞히지 않는다, 같은 점도 포함', () => {
    const a = { x: 500, y: 500, tx: 900, ty: 500 };
    expect(freeHits(a, { x: 540, y: 500 }, 40)).toBe(false); // 거리 = R
    expect(freeHits(a, { x: 541, y: 500 }, 40)).toBe(true); // 거리 R+1
    expect(freeHits(a, { x: 500, y: 500 }, 40)).toBe(false); // 같은 점
  });

  it('DA-25 DU-38: 동시 판정, 명세 예시(A가 B를 맞힘), pairs, 무효 라운드', () => {
    const r = resolveFreeRound(
      [
        { x: 200, y: 200, tx: 500, ty: 500 },
        { x: 600, y: 630, tx: 600, ty: 100 },
        { x: 900, y: 100, tx: 900, ty: 900 },
      ],
      40,
    );
    expect(r.hit).toEqual([false, true, false]);
    expect(r.pairs).toEqual([{ by: 0, target: 1 }]);
    expect(r.voided).toBe(false);
    const mutual = resolveFreeRound(
      [
        { x: 100, y: 500, tx: 900, ty: 500 },
        { x: 900, y: 500, tx: 100, ty: 500 },
      ],
      40,
    );
    expect(mutual.voided).toBe(true);
    expect(mutual.hit).toEqual([false, false]);
    expect(mutual.pairs).toHaveLength(2);
  });

  it('DA-23 DU-36: 몸 반지름에 따라 맞는 폭이 달라진다', () => {
    const s = { x: 0, y: 500, tx: 500, ty: 500 };
    const p = { x: 800, y: 550 };
    expect([25, 40, 60].map((b) => freeHits(s, p, b))).toEqual([false, false, true]);
  });

  it('겨냥 보정(fixFreeAim): 가까우면 같은 방향으로 밀고, 항상 합법이며 판 안', () => {
    const f = fixFreeAim(500, 500, 520, 500);
    expect(f).toEqual({ tx: 601, ty: 500 });
    for (const [x, y] of [
      [0, 0],
      [1000, 1000],
      [0, 1000],
      [500, 500],
      [999, 3],
    ] as const) {
      for (const [tx, ty] of [
        [x, y],
        [x + 1, y],
        [x - 5, y + 5],
        [500, 500],
        [2000, -50],
      ] as const) {
        const r = fixFreeAim(x, y, tx, ty);
        expect(isValidFreeAim(x, y, r.tx, r.ty)).toBe(true);
      }
    }
  });

  it('DA-24 DU-39: 봇은 항상 합법 선택만 한다 (롤 전 범위)', () => {
    for (let i = 0; i < 4000; i += 1) {
      const a = botFreeAim(
        ((i * 7919) % 1000) / 1000,
        ((i * 104729) % 1000) / 1000,
        ((i * 1299709) % 1000) / 1000,
        ((i * 15485863) % 1000) / 1000,
      );
      expect(isValidFreeAim(a.x, a.y, a.tx, a.ty)).toBe(true);
    }
    expect(
      isValidFreeAim(...(Object.values(botFreeAim(1, 1, 0, 0)) as [number, number, number, number])),
    ).toBe(true);
  });

  it('사선이 판 끝과 만나는 점', () => {
    expect(freeRayEnd({ x: 200, y: 500, tx: 400, ty: 500 })).toEqual({ x: 1000, y: 500 });
    const e = freeRayEnd({ x: 500, y: 500, tx: 600, ty: 600 });
    expect(Math.round(e.x)).toBe(1000);
    expect(Math.round(e.y)).toBe(1000);
  });
});
