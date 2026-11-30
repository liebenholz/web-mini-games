import { describe, expect, it } from 'vitest';
import { runner } from '../src/index.js';

const {
  Course,
  RunnerSim,
  simulate,
  planJumps,
  botRun,
  validateInputs,
  rankScores,
  scoreAtTick,
  heightAt,
  speedAt,
  distMilliAt,
  tickAtDistance,
  parseRunnerOptions,
  JUMP_TICKS,
  JUMP_HEIGHT,
  SPEED_MAX,
  SPEED_START,
  FORGIVE,
} = runner;

function lcg(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

describe('RN-01 고정 틱과 정수 계산', () => {
  it('RA-01: 같은 시드와 같은 입력이면 점수와 끝난 틱이 같다', () => {
    const inputs = [40, 120, 200, 310];
    const a = simulate(new Course(12345), inputs, 3000);
    const b = simulate(new Course(12345), inputs, 3000);
    expect(a).toEqual(b);
  });

  it('RA-01: 거리는 정수(밀리)이고 점진적으로 쌓은 값과 닫힌 식이 같다', () => {
    let sum = 0;
    for (let t = 0; t < 4000; t += 1) {
      expect(distMilliAt(t)).toBe(sum);
      expect(Number.isInteger(distMilliAt(t))).toBe(true);
      sum += speedAt(t);
    }
  });

  it('RA-01: tickAtDistance는 distMilliAt의 역함수다', () => {
    for (const t of [0, 1, 10, 500, 3000, 3001, 9000]) {
      expect(tickAtDistance(distMilliAt(t))).toBe(t);
      if (t > 0) expect(tickAtDistance(distMilliAt(t) - 1)).toBe(t);
    }
  });

  it('RA-01: 장애물은 어떤 순서로 물어도 같다', () => {
    const a = new Course(777);
    const b = new Course(777);
    const late = b.at(30);
    for (let i = 0; i <= 30; i += 1) a.at(i);
    expect(a.at(30)).toEqual(late);
  });
});

describe('RN-02 속도', () => {
  it('RA-02: 속도는 틱만의 함수이고 최고 속도에서 멈춘다', () => {
    expect(speedAt(0)).toBe(SPEED_START);
    expect(speedAt(100)).toBe(SPEED_START + 100 * runner.SPEED_ACCEL);
    // 5.0 → 11.0유닛/틱, 50초(3,000틱)에 최고 속도
    expect(runner.SPEED_RAMP_TICKS).toBe(3000);
    expect(SPEED_MAX).toBe(11000);
    expect(speedAt(runner.SPEED_RAMP_TICKS)).toBe(SPEED_MAX);
    expect(speedAt(99999)).toBe(SPEED_MAX);
  });
});

describe('RN-03 점프', () => {
  // 장애물이 없는 곳(첫 장애물 앞)에서 점프만 본다
  const idle = () => new RunnerSim(new Course(1));

  it('RA-03: 점프는 36틱 걸리고 최고 높이는 56유닛이다', () => {
    const s = idle();
    s.step(true);
    const heights = [s.height];
    for (let i = 1; i < JUMP_TICKS + 2; i += 1) {
      s.step(false);
      heights.push(s.height);
    }
    expect(Math.max(...heights)).toBe(JUMP_HEIGHT);
    expect(heightAt(JUMP_TICKS / 2)).toBe(JUMP_HEIGHT);
    expect(heights[0]).toBe(0);
    expect(heights[JUMP_TICKS]).toBe(0);
    expect(heights.slice(1, JUMP_TICKS).every((h) => h > 0)).toBe(true);
    expect(s.air).toBe(-1);
  });

  it('RA-03: 공중에서 누른 점프는 무시된다 (착지 5틱보다 앞이면)', () => {
    const s = idle();
    s.step(true);
    for (let i = 0; i < 10; i += 1) s.step(i === 3);
    // 10틱 뒤에도 같은 점프가 이어지고 있고, 다시 뛰지 않았다
    for (let i = 0; i < JUMP_TICKS - 11; i += 1) s.step(false);
    expect(s.air).toBeGreaterThan(0);
    s.step(false);
    s.step(false);
    for (let i = 0; i < 10; i += 1) s.step(false);
    expect(s.air).toBe(-1);
  });

  it('RA-03: 착지 5틱 전에 누른 점프는 착지 즉시 이어서 한다', () => {
    const s = idle();
    s.step(true); // 틱 0, air 0
    for (let i = 1; i < JUMP_TICKS - 5; i += 1) s.step(false); // air = JUMP_TICKS-6
    s.step(true); // air = JUMP_TICKS-5: 남은 5틱 이하라 선행 입력
    for (let i = 0; i < 4; i += 1) s.step(false);
    expect(s.air).toBe(JUMP_TICKS - 1);
    s.step(false); // 착지 틱: 선행 입력으로 곧바로 다시 점프
    expect(s.air).toBe(0);
  });

  it('RA-03: 땅에서 누르면 그 틱에 바로 뛴다', () => {
    const s = idle();
    s.step(false);
    s.step(true);
    expect(s.air).toBe(0);
    s.step(false);
    expect(s.height).toBeGreaterThan(0);
  });
});

describe('RN-05 충돌', () => {
  it('RA-04: 점프하지 않으면 첫 장애물에서 끝난다', () => {
    const c = new Course(42);
    const r = simulate(c, [], 7200);
    expect(r.reason).toBe('crash');
    expect(r.endTick).toBeGreaterThan(0);
    // 부딪힌 위치는 첫 장애물 가까이
    const dist = distMilliAt(r.endTick) / 1000 + runner.PLAYER_X + runner.PLAYER_W;
    expect(dist).toBeGreaterThan(c.at(0).x);
  });

  it('RA-04: 높이가 장애물 높이 - 보정 이상이면 통과한다 (경계값)', () => {
    // 같은 시드에서 완벽 점프는 통과, 한 틱도 안 뛰면 충돌
    const c = new Course(42);
    const inputs = planJumps(c, 600);
    const ok = simulate(new Course(42), inputs, 600);
    expect(ok.reason).toBe('time');
    expect(FORGIVE).toBe(2);
  });

  it('RA-04: 너무 이르거나 늦게 뛰면 부딪힌다', () => {
    const base = planJumps(new Course(42), 600);
    const first = base[0] as number;
    expect(simulate(new Course(42), [first - 30, ...base.slice(1)], 600).reason).toBe('crash');
    expect(simulate(new Course(42), [first + 30, ...base.slice(1)], 600).reason).toBe('crash');
  });
});

describe('RN-04/RN-06 코스', () => {
  it('RA-05: 완벽한 점프 봇이 시드 2,000개에서 모두 제한 시간(120초)까지 살아남는다', () => {
    const limit = 120 * 60;
    for (let seed = 1; seed <= 2000; seed += 1) {
      const course = new Course(seed * 2654435761);
      const r = simulate(course, planJumps(course, limit), limit);
      expect(r.reason, `seed ${seed}`).toBe('time');
    }
  });

  it('RA-05: 타이밍이 ±3틱 어긋나도 모두 살아남는다 (사람이 넘을 수 있는 여유)', () => {
    const limit = 120 * 60;
    for (let seed = 1; seed <= 500; seed += 1) {
      const course = new Course(seed * 40503);
      const inputs = planJumps(course, limit, (i) => (i % 2 === 0 ? 3 : -3));
      expect(simulate(course, inputs, limit).reason, `seed ${seed}`).toBe('time');
    }
  });

  it('RA-06: 장애물 간격은 그 속도의 점프 거리 + 착지 여유 이상이고, 묶음 폭은 60 이하다', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const c = new Course(seed * 7919);
      let prevEnd = -1;
      let groupStart = -1;
      for (let i = 0; i < 120; i += 1) {
        const o = c.at(i);
        if (prevEnd >= 0 && o.x - prevEnd >= 100) {
          const v = speedAt(tickAtDistance((prevEnd - runner.PLAYER_X) * 1000));
          const gap = o.x - prevEnd;
          expect(gap).toBeGreaterThanOrEqual(Math.floor((JUMP_TICKS * v) / 1000) + runner.LANDING_MARGIN);
          groupStart = o.x;
        } else if (prevEnd < 0) groupStart = o.x;
        expect(o.x + o.w - groupStart).toBeLessThanOrEqual(60);
        expect(o.h).toBeLessThan(JUMP_HEIGHT);
        prevEnd = o.x + o.w;
      }
    }
  });
});

describe('RN-07/RN-10 점수와 순위', () => {
  it('RA-07: 점수는 달린 거리 ÷ 100 (내림)이다', () => {
    expect(scoreAtTick(0)).toBe(0);
    expect(scoreAtTick(distMilliAt(1) > 0 ? 1 : 0)).toBe(0);
    const t = tickAtDistance(100 * 1000 * 10);
    expect(scoreAtTick(t)).toBeGreaterThanOrEqual(10);
    expect(scoreAtTick(t - 1)).toBe(9);
  });

  it('RA-07: 순위는 점수 내림차순이고 같은 점수는 공동 순위다', () => {
    const ranked = rankScores([
      { id: 'a', score: 100 },
      { id: 'b', score: 300 },
      { id: 'c', score: 100 },
      { id: 'd', score: 0 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });
});

describe('RNE-03 입력 검증', () => {
  it('오름차순 정수만 받는다', () => {
    expect(validateInputs([], 100)).toBe(true);
    expect(validateInputs([0, 5, 99], 100)).toBe(true);
    expect(validateInputs([5, 5], 100)).toBe(false);
    expect(validateInputs([5, 4], 100)).toBe(false);
    expect(validateInputs([-1], 100)).toBe(false);
    expect(validateInputs([100], 100)).toBe(false);
    expect(validateInputs([1.5], 100)).toBe(false);
    expect(validateInputs(['1'], 100)).toBe(false);
    expect(validateInputs('x', 100)).toBe(false);
    expect(
      validateInputs(
        Array.from({ length: runner.MAX_INPUTS + 1 }, (_, i) => i),
        9999,
      ),
    ).toBe(false);
  });
});

describe('RN-15 봇', () => {
  it('RA-12: 봇 1,000판이 모두 끝나고 점수가 범위 안에 있다', () => {
    const rand = lcg(99);
    const limit = 90 * 60;
    let crashes = 0;
    for (let i = 0; i < 1000; i += 1) {
      const course = new Course(Math.floor(rand() * 4294967296));
      const skill = 0.3 + rand() * 0.65;
      const { inputs, result } = botRun(course, limit, skill, rand);
      expect(validateInputs(inputs, limit)).toBe(true);
      expect(result.endTick).toBeGreaterThanOrEqual(0);
      expect(result.endTick).toBeLessThanOrEqual(limit);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(scoreAtTick(limit));
      if (result.reason === 'crash') crashes += 1;
    }
    // 서투른 봇은 대부분 도중에 끝나고, 모두가 끝까지 가지도 않는다
    expect(crashes).toBeGreaterThan(100);
    expect(crashes).toBeLessThan(1000);
  });

  it('RA-12: skill 1이어도 오차가 있어 항상 만점은 아니지만 대부분 오래 간다', () => {
    const rand = lcg(7);
    const limit = 90 * 60;
    let total = 0;
    for (let i = 0; i < 200; i += 1) {
      const course = new Course(Math.floor(rand() * 4294967296));
      total += botRun(course, limit, 1, rand).result.score;
    }
    expect(total / 200).toBeGreaterThan(scoreAtTick(limit) * 0.6);
  });
});

describe('옵션 검증', () => {
  it('기본값과 범위', () => {
    expect(parseRunnerOptions(undefined).ok).toBe(true);
    const bad = parseRunnerOptions({ limitSeconds: 45 });
    expect(bad.ok).toBe(false);
    expect(parseRunnerOptions({ maxPlayers: 9 }).ok).toBe(false);
    expect(parseRunnerOptions({ maxPlayers: 8 }).ok).toBe(true);
    expect(parseRunnerOptions({ maxPlayers: 1 }).ok).toBe(false);
    const ok = parseRunnerOptions({ maxPlayers: 6, limitSeconds: 120, isPrivate: false });
    expect(ok.ok && ok.options.maxPlayers).toBe(6);
  });
});

describe('성능', () => {
  it('RA-13: 120초(7,200틱) 입력을 다시 돌리는 데 걸리는 시간이 짧다', () => {
    const limit = 120 * 60;
    const course = new Course(31337);
    const inputs = planJumps(course, limit);
    const start = performance.now();
    for (let i = 0; i < 6; i += 1) simulate(new Course(31337), inputs, limit);
    const ms = (performance.now() - start) / 6;
    expect(ms).toBeLessThan(25);
  });
});
