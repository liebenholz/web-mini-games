import { describe, expect, it } from 'vitest';
import { challenge, highlow as hl } from '../src/index.js';

/** 정해진 카드 순서를 만든다 (시드 대신 직접 넣을 수 있는 가짜 코스) */
function fixed(ranks: number[]): hl.HighlowCourse {
  const c = new hl.HighlowCourse(1);
  const proto = Object.create(c) as hl.HighlowCourse;
  (proto as { rankAt: (i: number) => number }).rankAt = (i) => ranks[i] ?? 0;
  return proto;
}

describe('높낮이 맞히기 룰 (highlow.md)', () => {
  it('HL-02, HA-01: 같은 시드면 같은 순서, 52장이 한 번씩, 시드가 다르면 순서가 다르다', () => {
    const a = new hl.HighlowCourse(123).cards();
    const b = new hl.HighlowCourse(123).cards();
    const c = new hl.HighlowCourse(124).cards();
    expect(a).toEqual(b);
    expect([...a].sort((x, y) => x - y)).toEqual(Array.from({ length: 52 }, (_, i) => i));
    expect(a).not.toEqual(c);
  });

  it('HL-04, HA-02: 정답·오답 경계, 같은 숫자는 오답, A가 가장 낮고 K가 가장 높다', () => {
    expect(hl.judge(5, 6, true)).toBe(true);
    expect(hl.judge(5, 4, true)).toBe(false);
    expect(hl.judge(5, 4, false)).toBe(true);
    expect(hl.judge(5, 6, false)).toBe(false);
    expect(hl.judge(12, 12, true)).toBe(false);
    expect(hl.judge(12, 12, false)).toBe(false);
    expect(hl.judge(0, 12, true)).toBe(true);
    expect(hl.judge(12, 0, false)).toBe(true);
    expect(hl.RANK_NAMES[0]).toBe('A');
    expect(hl.RANK_NAMES[12]).toBe('K');
  });

  it('HL-05, HA-03: 오답이면 지금 연속이 0이 되고 최장은 유지, 이어서 맞히면 다시 쌓인다', () => {
    // 현재 5 → 8(높음 정답) → 9(높음 정답) → 9(높음 오답) → 3(낮음 정답)
    const run = new hl.HighlowRun(fixed([5, 8, 9, 9, 3]));
    run.answer(0, true);
    run.answer(12, true);
    expect([run.streak, run.best]).toEqual([2, 2]);
    run.answer(24, true); // 같은 숫자
    expect([run.streak, run.best, run.correct]).toEqual([0, 2, 2]);
    run.answer(36, false);
    expect([run.streak, run.best, run.correct]).toEqual([1, 2, 3]);
  });

  it('HL-06, HA-04: 답한 뒤 12틱 안의 입력은 무시된다', () => {
    const run = new hl.HighlowRun(fixed([5, 8, 9, 2]));
    expect(run.answer(0, true).accepted).toBe(true);
    expect(run.answer(11, true).accepted).toBe(false);
    expect(run.answers).toBe(1);
    expect(run.answer(12, true).accepted).toBe(true);
  });

  it('HL-03: 첫 답은 틱 0부터 할 수 있다', () => {
    expect(new hl.HighlowRun(fixed([1, 2])).answer(0, true).accepted).toBe(true);
  });

  it('입력 인코딩: 틱 × 2 + 높음 1 / 낮음 0', () => {
    expect(hl.encodeInput(30, true)).toBe(61);
    expect(hl.encodeInput(30, false)).toBe(60);
    expect(hl.decodeTick(61)).toBe(30);
    expect(hl.decodeHigh(61)).toBe(true);
    expect(hl.decodeHigh(60)).toBe(false);
  });

  it('HA-06: 입력 기록 검증 (정수, 오름차순, 범위, 길이 상한)', () => {
    const limit = 2700;
    expect(hl.validateInputs([1, 25, 51], limit)).toBe(true);
    expect(hl.validateInputs([], limit)).toBe(true);
    expect(hl.validateInputs([5, 3], limit)).toBe(false);
    expect(hl.validateInputs([4, 4], limit)).toBe(false);
    expect(hl.validateInputs([limit * 2], limit)).toBe(false);
    expect(hl.validateInputs([1.5], limit)).toBe(false);
    expect(
      hl.validateInputs(
        Array.from({ length: 61 }, (_, i) => i * 24),
        limit,
      ),
    ).toBe(false);
    expect(hl.validateInputs('x', limit)).toBe(false);
  });

  it('HL-10, HA-07: 시드로 다시 돌리면 점수가 정해지고, 제한 틱 이후 입력은 무시된다', () => {
    const course = fixed([5, 8, 9, 2, 3]);
    const inputs = [hl.encodeInput(10, true), hl.encodeInput(30, true), hl.encodeInput(50, false)];
    const r = hl.simulate(course, inputs, 100);
    expect([r.score, r.detail, r.reason, r.endTick]).toEqual([3, 3, 'time', 100]);
    const cut = hl.simulate(course, inputs, 40);
    expect([cut.score, cut.detail]).toEqual([2, 2]);
  });

  it('HL-07: 카드를 다 열면 끝나고 reason은 deck', () => {
    const ranks = Array.from({ length: 52 }, (_, i) => (i % 2 === 0 ? 3 : 9));
    const inputs = Array.from({ length: 51 }, (_, i) => hl.encodeInput(i * 12, i % 2 === 0));
    const r = hl.simulate(fixed(ranks), inputs, 10_000);
    expect([r.score, r.detail, r.reason, r.endTick]).toEqual([51, 51, 'deck', 50 * 12]);
  });

  it('RN-14: 진행 표시의 최댓값은 시간에 따라 늘고 51을 넘지 않는다', () => {
    expect(hl.scoreAtTick(0)).toBe(1);
    expect(hl.scoreAtTick(12)).toBe(2);
    expect(hl.scoreAtTick(100_000)).toBe(51);
  });

  it('HL-08, HL-09, HA-05: 최장 연속이 먼저, 같으면 총 정답, 그래도 같으면 공동 순위', () => {
    const ranked = challenge.rankScoresWithDetail([
      { id: 'a', score: 7, detail: 18 },
      { id: 'b', score: 9, detail: 12 },
      { id: 'c', score: 7, detail: 18 },
      { id: 'd', score: 7, detail: 20 },
    ]);
    const rank = Object.fromEntries(ranked.map((r) => [r.id, r.rank]));
    expect(rank).toEqual({ b: 1, d: 2, a: 3, c: 3 });
  });

  it('HL-11, HA-08: 봇은 항상 끝나고 범위 안이며, 실력이 높을수록 평균 최장 연속이 길다', () => {
    const avg = (skill: number) => {
      let sum = 0;
      for (let s = 1; s <= 300; s += 1) {
        const rand = challenge.makeRand(s * 7919);
        const r = () => rand() / 4294967296;
        const run = hl.highlowBot(new hl.HighlowCourse(s), 2700, skill, r);
        expect(run.result.score).toBeLessThanOrEqual(51);
        expect(run.result.detail).toBeGreaterThanOrEqual(run.result.score);
        expect(hl.validateInputs([...run.inputs], 2700)).toBe(true);
        sum += run.result.score;
      }
      return sum / 300;
    };
    expect(avg(0.8)).toBeGreaterThan(avg(0.2));
  });

  it('방 옵션: 기본값과 검증 (30/45/60초, 1/3/5라운드, 2~8명)', () => {
    expect(hl.DEFAULT_HIGHLOW_OPTIONS).toMatchObject({ maxPlayers: 4, limitSeconds: 45, rounds: 1 });
    expect(hl.parseHighlowOptions({ limitSeconds: 30, rounds: 5, maxPlayers: 8 })).toMatchObject({
      ok: true,
    });
    for (const bad of [{ limitSeconds: 90 }, { rounds: 2 }, { maxPlayers: 9 }, { maxPlayers: 1 }])
      expect(hl.parseHighlowOptions(bad)).toMatchObject({ ok: false, code: 'INVALID_OPTIONS' });
  });

  it('러너·탑 쌓기 옵션은 라운드가 1로 고정이다', () => {
    expect(
      challenge.parseChallengeOptions({ rounds: 3 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 8),
    ).toMatchObject({
      ok: false,
    });
    expect(
      challenge.parseChallengeOptions({ limitSeconds: 60 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 8),
    ).toMatchObject({
      ok: true,
    });
  });
});
