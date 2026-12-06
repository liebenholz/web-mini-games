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
