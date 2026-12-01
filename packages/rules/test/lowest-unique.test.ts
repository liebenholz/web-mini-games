import { describe, expect, it } from 'vitest';
import { lowestUnique as lu } from '../src/index.js';

describe('홀로 작은 수 룰 (lowest-unique.md)', () => {
  it('LU-04: 혼자 고른 숫자 중 가장 작은 숫자를 고른 사람이 승자 (LA-01 예시 1)', () => {
    const r = lu.resolveRound([1, 1, 2, 3, 3, 5], 6);
    expect(r.uniques).toEqual([2, 5]);
    expect(r.winner).toBe(2);
    expect(r.counts).toEqual([2, 1, 2, 0, 1, 0]);
  });

  it('LU-04: 고유한 숫자가 없으면 승자 없음 (LA-01 예시 2)', () => {
    const r = lu.resolveRound([1, 1, 2, 2, 3, 3], 6);
    expect(r.uniques).toEqual([]);
    expect(r.winner).toBe(-1);
  });

  it('LU-04: 한 사람만 다른 숫자인 경계와 최대 숫자만 고유인 경우', () => {
    expect(lu.resolveRound([2, 2, 2, 1], 4).winner).toBe(3);
    expect(lu.resolveRound([1, 1, 3, 3, 4], 5).winner).toBe(4);
    expect(lu.resolveRound([6, 1, 1, 2, 2, 3, 3], 6).winner).toBe(0);
  });

  it('LU-02: 선택 검증 (1 ~ M 정수만)', () => {
    expect(lu.isValidChoice(1, 6)).toBe(true);
    expect(lu.isValidChoice(6, 6)).toBe(true);
    for (const bad of [0, 7, 2.5, '3', null, NaN]) expect(lu.isValidChoice(bad, 6)).toBe(false);
  });

  it('LU-06: 점수 순위와 공동 순위 (LA-02)', () => {
    expect(lu.rankByScore([3, 2, 2, 0])).toEqual([1, 2, 2, 4]);
  });

  it('LU-06: 1위가 둘 이상이면 동점자, 한 명이면 빈 배열', () => {
    expect(lu.tiedLeaders([3, 3, 1])).toEqual([0, 1]);
    expect(lu.tiedLeaders([3, 2, 1])).toEqual([]);
    expect(lu.tiedLeaders([0, 0, 0])).toEqual([0, 1, 2]);
  });

  it('LU-08: 봇 선택은 항상 1~M이고 작은 수에 치우친다 (LA-06)', () => {
    const M = 6;
    const hist = Array.from({ length: M }, () => 0);
    for (let i = 0; i < 6000; i += 1) {
      const n = lu.botChoice(M, i / 6000);
      expect(n >= 1 && n <= M).toBe(true);
      hist[n - 1] = (hist[n - 1] ?? 0) + 1;
    }
    expect(hist[0]).toBeGreaterThan(hist[1] ?? 0);
    expect(hist[1]).toBeGreaterThan(hist[5] ?? 0);
    expect(hist.every((k) => k > 0)).toBe(true);
    expect(lu.botChoice(3, 0.999999999)).toBe(3);
  });

  it('방 옵션: 기본값과 검증 (3~12명)', () => {
    expect(lu.DEFAULT_LOWEST_UNIQUE_OPTIONS).toMatchObject({ maxPlayers: 6, rounds: 5, roundSeconds: 15 });
    expect(lu.parseLowestUniqueOptions({ maxPlayers: 12, rounds: 7, roundSeconds: 30 })).toMatchObject({
      ok: true,
    });
    for (const bad of [{ maxPlayers: 2 }, { maxPlayers: 13 }, { rounds: 4 }, { roundSeconds: 20 }, 'x'])
      expect(lu.parseLowestUniqueOptions(bad)).toMatchObject({ ok: false, code: 'INVALID_OPTIONS' });
  });
});
