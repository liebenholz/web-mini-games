import { describe, expect, it } from 'vitest';
import { threeRolls as t } from '../src/index.js';

describe('세 번 굴리기 룰 (three-rolls.md)', () => {
  it('TR-04: 합계는 5개 눈의 합', () => {
    expect(t.sumOf([1, 1, 1, 1, 1])).toBe(5);
    expect(t.sumOf([6, 6, 6, 6, 6])).toBe(30);
    expect(t.sumOf([6, 2, 5, 6, 2])).toBe(21);
  });

  it('TR-02: 고정하지 않은 주사위만 새 눈으로 바뀐다 (TA-01)', () => {
    const next = t.applyReroll([6, 2, 5, 6, 2], [true, false, false, true, false], [3, 4, 1]);
    expect(next).toEqual([6, 3, 4, 6, 1]);
  });

  it('TR-02: 모두 고정이면 굴릴 수 없고, 눈이 모자라도 null', () => {
    expect(t.applyReroll([1, 2, 3, 4, 5], [true, true, true, true, true], [])).toBeNull();
    expect(t.applyReroll([1, 2, 3, 4, 5], [false, false, true, true, true], [1])).toBeNull();
  });

  it('TR-02: 입력 검증 (길이 5의 boolean 배열만)', () => {
    expect(t.parseHeld([true, false, false, false, true])).toEqual([true, false, false, false, true]);
    expect(t.parseHeld([true, false])).toBeNull();
    expect(t.parseHeld([1, 0, 0, 0, 1])).toBeNull();
    expect(t.parseHeld('x')).toBeNull();
  });

  it('TR-06: 합계 순위, 같은 합계는 공동 순위 (TA-03)', () => {
    expect(t.rankBySum([27, 25, 22, 20])).toEqual([1, 2, 3, 4]);
    expect(t.rankBySum([25, 25, 20, 30])).toEqual([2, 2, 4, 1]);
    expect(t.rankBySum([20, 20])).toEqual([1, 1]);
  });

  it('TR-07: 가장 낮은 합계가 탈락, 같은 합계 여럿은 모두 탈락 (TA-04)', () => {
    expect(t.survivalOutcome([27, 12, 20])).toEqual({ kind: 'eliminate', out: [1] });
    expect(t.survivalOutcome([27, 12, 12, 20])).toEqual({ kind: 'eliminate', out: [1, 2] });
  });

  it('TR-07: 전원 같은 합계이면 아무도 탈락하지 않고 다시 한다', () => {
    expect(t.survivalOutcome([18, 18, 18])).toEqual({ kind: 'redo' });
  });

  it('TR-08: 서바이벌 최종 순위 (마지막 생존자 1위, 나중에 탈락할수록 높음, 같은 라운드는 공동)', () => {
    // 0번 생존, 1번 1라운드 탈락, 2·3번 2라운드 탈락
    expect(t.survivalRanks([null, 1, 2, 2])).toEqual([1, 4, 2, 2]);
  });

  it('TR-08: 재라운드를 다 써도 전원 같으면 생존자 공동 1위', () => {
    expect(t.survivalRanks([null, null, 1])).toEqual([1, 1, 3]);
  });

  it('TR-10: 봇은 4 이상을 고정하고 나머지를 다시 굴린다', () => {
    expect(t.botAction([6, 2, 5, 1, 2], 2)).toEqual({
      kind: 'reroll',
      held: [true, false, true, false, false],
    });
  });

  it('TR-10: 합계가 22 이상이거나 횟수가 없으면 멈춘다', () => {
    expect(t.botAction([6, 6, 5, 3, 2], 2)).toEqual({ kind: 'stand' });
    expect(t.botAction([1, 1, 1, 1, 1], 0)).toEqual({ kind: 'stand' });
  });

  it('TR-10: 전부 4 이상이면 굴릴 것이 없어 멈춘다', () => {
    expect(t.botAction([4, 4, 4, 4, 4], 2)).toEqual({ kind: 'stand' });
  });

  it('방 옵션: 기본값과 검증', () => {
    expect(t.DEFAULT_THREE_ROLLS_OPTIONS).toMatchObject({ maxPlayers: 4, mode: 'single', roundSeconds: 30 });
    expect(t.parseThreeRollsOptions({ mode: 'survival', maxPlayers: 8, roundSeconds: 45 })).toMatchObject({
      ok: true,
      options: { mode: 'survival', maxPlayers: 8, roundSeconds: 45 },
    });
    for (const bad of [{ maxPlayers: 9 }, { maxPlayers: 1 }, { mode: 'x' }, { roundSeconds: 10 }, 5]) {
      expect(t.parseThreeRollsOptions(bad)).toMatchObject({ ok: false, code: 'INVALID_OPTIONS' });
    }
  });
});
