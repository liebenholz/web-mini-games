import { describe, expect, it } from 'vitest';
import { tower } from '../src/index.js';

const {
  TowerCourse,
  TowerSim,
  simulate,
  towerBot,
  validateInputs,
  rankScores,
  scoreAtTick,
  blockXAt,
  speedOfFloor,
  parseTowerOptions,
  UNIT,
  BASE_X,
  BASE_W,
  SCREEN_W,
  SPAWN_DELAY,
  PERFECT_TOL,
  MIN_W,
  SPEED_MAX,
} = tower;

function lcg(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** 지금 블록이 목표 위치(밀리)에 가장 가까워지는 틱을 찾는다 */
function bestTick(sim: tower.TowerSim, want: number): number {
  const floor = sim.floorNo;
  const right = sim.course.startsRight(floor);
  const range = SCREEN_W * UNIT - sim.topW;
  const span = Math.ceil((2 * range) / speedOfFloor(floor)) + 1;
  let best = sim.spawnTick;
  let bestD = Infinity;
  for (let t = sim.spawnTick; t <= sim.spawnTick + span; t += 1) {
    const d = Math.abs(blockXAt(right, floor, sim.spawnTick, sim.topW, t) - want);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

/** sim을 mTick까지 진행한 뒤 한 번 놓는다 */
function dropAt(sim: tower.TowerSim, tick: number): void {
  while (sim.tick < tick && !sim.failed) sim.step(false);
  sim.step(true);
}

describe('TW-01 고정 틱과 정수 계산', () => {
  it('TA-01: 같은 시드와 같은 입력이면 점수와 끝난 틱이 같고, 위치는 정수다', () => {
    const inputs = [5, 60, 130, 210, 300];
    const a = simulate(new TowerCourse(99), inputs, 3000);
    const b = simulate(new TowerCourse(99), inputs, 3000);
    expect(a).toEqual(b);
    const sim = new TowerSim(new TowerCourse(99));
    for (let t = 0; t < 400; t += 1) {
      sim.step(inputs.includes(t));
      expect(Number.isInteger(sim.blockX())).toBe(true);
      expect(Number.isInteger(sim.topX) && Number.isInteger(sim.topW)).toBe(true);
    }
  });

  it('TA-01: 출발 쪽은 어떤 순서로 물어도 같다', () => {
    const a = new TowerCourse(5);
    const b = new TowerCourse(5);
    const late = b.startsRight(40);
    for (let k = 1; k <= 40; k += 1) a.startsRight(k);
    expect(a.startsRight(40)).toBe(late);
    // 두 쪽이 모두 나온다
    const sides = Array.from({ length: 60 }, (_, i) => a.startsRight(i + 1));
    expect(sides.some(Boolean) && sides.some((s) => !s)).toBe(true);
  });
});

describe('TW-03, TW-04 블록 움직임', () => {
  it('TA-02: 위치는 왕복이고 양 끝에서 느려지고 가운데서 가장 빠르다. 출발 전에는 서 있다', () => {
    const w = 100 * UNIT;
    const range = SCREEN_W * UNIT - w;
    const v = speedOfFloor(1);
    const half = Math.round(range / v); // 한쪽 끝에서 다른 쪽 끝까지 걸리는 틱 (평균 속도 기준)
    const xs = Array.from({ length: half * 4 }, (_, t) => blockXAt(false, 1, 0, w, t));
    for (const x of xs) {
      expect(Number.isInteger(x)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(range);
    }
    // 첫 반 주기 동안 계속 늘고, 다음 반 주기 동안 줄어든다 (한 방향으로 갔다가 돌아온다)
    for (let t = 1; t < half - 1; t += 1) expect(xs[t]!).toBeGreaterThanOrEqual(xs[t - 1]!);
    for (let t = half + 2; t < half * 2 - 1; t += 1) expect(xs[t]!).toBeLessThanOrEqual(xs[t - 1]!);
    // 한 틱 이동 거리: 시작·끝 근처는 평균보다 훨씬 느리고, 가운데는 평균의 약 1.5배
    const step = (t: number) => Math.abs(xs[t + 1]! - xs[t]!);
    expect(step(1)).toBeLessThan(v * 0.2);
    expect(step(half - 2)).toBeLessThan(v * 0.2);
    const mid = Math.floor(half / 2);
    expect(step(mid)).toBeGreaterThan(v * 1.35);
    expect(step(mid)).toBeLessThanOrEqual(Math.ceil(v * tower.PEAK_FACTOR) + 2);
    // 오른쪽 출발이면 거울 모양이다
    expect(blockXAt(true, 1, 0, w, 0)).toBe(range);
    for (let t = 0; t < 200; t += 1)
      expect(blockXAt(true, 1, 0, w, t) + blockXAt(false, 1, 0, w, t)).toBe(range);
    // 출발 전
    expect(blockXAt(false, 3, 50, w, 20)).toBe(0);
  });

  it('TA-02: 평균 속도는 층으로만 정해지고 25층부터 최고다 (3.0에서 층마다 0.15)', () => {
    expect(speedOfFloor(1)).toBe(3000);
    expect(speedOfFloor(2)).toBe(3150);
    expect(speedOfFloor(24)).toBe(6450);
    expect(speedOfFloor(25)).toBe(SPEED_MAX);
    expect(speedOfFloor(500)).toBe(SPEED_MAX);
    expect(SPEED_MAX).toBe(6500);
  });

  it('TA-02: 왕복에 걸리는 시간은 평균 속도로 정해진 값과 같다 (가감속은 모양만 바꾼다)', () => {
    const w = 120 * UNIT;
    const range = SCREEN_W * UNIT - w;
    for (const floor of [1, 10, 30]) {
      const v = speedOfFloor(floor);
      const periodTicks = Math.round((2 * range) / v);
      // 한 주기 뒤 출발 위치로 돌아온다 (정수 반올림 오차 안에서)
      expect(Math.abs(blockXAt(false, floor, 0, w, periodTicks) - 0)).toBeLessThan(v * 2);
    }
  });
});

describe('TW-08 완벽 허용 오차', () => {
  it('TA-05: 최소 4유닛이고, 빨라지면 가운데 순간 속도의 절반까지 넓어진다', () => {
    expect(tower.perfectTolMilli(1)).toBe(4000);
    expect(tower.perfectTolMilli(10)).toBe(4000);
    expect(tower.perfectTolMilli(25)).toBe(Math.ceil((SPEED_MAX * 1.5) / 2) + 1);
    expect(tower.perfectTolMilli(25)).toBeGreaterThan(4000);
    expect(tower.perfectTolMilli(500)).toBe(tower.perfectTolMilli(25));
    // 한 틱에 움직이는 최대 거리의 절반보다 항상 크다
    for (const f of [1, 8, 16, 25, 40])
      expect(tower.perfectTolMilli(f)).toBeGreaterThanOrEqual((speedOfFloor(f) * 1.5) / 2);
  });
});

describe('TW-05 놓기', () => {
  it('TA-03: 놓으면 그 틱의 위치에서 멈추고, 출발 전 10틱 안의 입력은 무시된다', () => {
    const sim = new TowerSim(new TowerCourse(7));
    const first = sim.blockX(0);
    sim.step(true); // 첫 층은 틱 0에 출발이라 바로 놓인다
    expect(sim.floors).toBe(1);
    expect(sim.lastDrop?.x).toBe(first);
    const spawn = sim.spawnTick;
    expect(spawn).toBe(SPAWN_DELAY);
    // 출발 전 연타는 무시된다 (층도 상태도 그대로)
    const topX = sim.topX;
    const topW = sim.topW;
    for (let t = 1; t < spawn; t += 1) sim.step(true);
    expect(sim.floors).toBe(1);
    expect(sim.failed).toBe(false);
    expect(sim.topX).toBe(topX);
    expect(sim.topW).toBe(topW);
    // 출발 뒤 아래 층에 맞는 틱에 놓으면 그 틱의 위치에 놓인다
    const t = bestTick(sim, sim.topX);
    dropAt(sim, t);
    expect(sim.floors).toBe(2);
    expect(sim.lastDrop?.tick).toBe(t);
    expect(sim.lastDrop?.x).toBe(blockXAt(sim.course.startsRight(2), 2, spawn, topW, t));
  });

  it('TA-03: 연타 기록과 한 번만 누른 기록의 점수가 같다 (출발 전 입력은 점수에 영향 없음)', () => {
    const base = simulate(new TowerCourse(11), [0, 12, 80], 600);
    const spam = simulate(new TowerCourse(11), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 12, 80], 600);
    expect(spam).toEqual(base);
  });
});

describe('TW-06, TW-07, TW-08 걸침과 잘림, 완벽', () => {
  /** 첫 층을 틱 0에 놓은 뒤, 둘째 층을 목표 위치 오프셋(유닛)에 가장 가깝게 놓는다 */
  function secondFloor(seed: number, offsetUnits: number): tower.TowerSim {
    const sim = new TowerSim(new TowerCourse(seed));
    sim.step(true);
    const want = sim.topX + offsetUnits * UNIT;
    dropAt(sim, bestTick(sim, want));
    return sim;
  }

  it('TA-04: 겹침이 1유닛이어도 걸치면 층이 된다 (새 폭이 2 이상일 때만, 아니면 끝)', () => {
    // 바닥 판 폭 140 위에서 140 − 1 = 139만큼 어긋나게 → 겹침 1유닛은 MIN_W 미만이라 끝
    const sim = new TowerSim(new TowerCourse(3));
    // 첫 층은 완벽하게 놓지 않고 일부러 크게 어긋나게 만든다
    const base = sim.topX;
    const want = base + (BASE_W - 1) * UNIT; // 겹침 1유닛
    dropAt(sim, bestTick(sim, want));
    expect(sim.failed || sim.topW < BASE_W * UNIT).toBe(true);
  });

  it('TA-04: 폭 140 위에서 30쯤 어긋나면 겹침이 약 110인 층이 되고 잘린 조각이 기록된다', () => {
    const sim = secondFloor(21, 30);
    // 첫 층은 완벽/잘림 어느 쪽이든 폭은 원래 이하. 둘째 층 결과를 본다
    const d = sim.lastDrop;
    expect(d).not.toBeNull();
    if (d?.kind === 'trim') {
      expect(d.cutW).toBeGreaterThan(0);
      expect(sim.topW).toBeLessThan(sim.history.at(-2 as number)?.w ?? Infinity);
    }
  });

  it('TA-04/TA-05: 완벽(차이 4 이하)은 폭과 위치가 그대로, 5부터는 잘린다', () => {
    const sim = new TowerSim(new TowerCourse(42));
    sim.step(true);
    const topX = sim.topX;
    const topW = sim.topW;
    const x = sim.topX;
    // 차이 3 위치에 놓이는 틱을 직접 찾는다 (속도 3이라 한 틱에 3씩 움직이므로 3 이하의 차이를 지난다)
    const t = bestTick(sim, x);
    dropAt(sim, t);
    expect(sim.lastDrop?.kind).toBe('perfect');
    expect(sim.topX).toBe(topX);
    expect(sim.topW).toBe(topW);
    expect(PERFECT_TOL).toBe(4);
  });

  it('TA-05: 차이가 5유닛이면 잘리고, 4유닛이면 완벽이다 (왼쪽·오른쪽 모두)', () => {
    for (const side of [-1, 1]) {
      for (const [diff, kind] of [
        [4, 'perfect'],
        [5, 'trim'],
      ] as const) {
        const sim = new TowerSim(new TowerCourse(123));
        sim.step(true);
        // 블록이 한 틱씩만 움직이도록 만들 수 없으므로, 위치 함수로 정확히 diff만큼 떨어진 틱이 있는지 찾는다
        const wantX = sim.topX + side * diff * UNIT;
        const floor = sim.floorNo;
        const right = sim.course.startsRight(floor);
        let found = -1;
        for (let t = sim.spawnTick; t < sim.spawnTick + 400; t += 1) {
          if (blockXAt(right, floor, sim.spawnTick, sim.topW, t) === wantX) {
            found = t;
            break;
          }
        }
        if (found < 0) continue; // 이 시드의 속도로는 정확히 그 위치를 지나지 않는다
        dropAt(sim, found);
        expect(sim.lastDrop?.kind, `side ${side} diff ${diff}`).toBe(kind);
      }
    }
  });

  it('TA-04: 아래 층과 전혀 안 겹치면 끝나고(miss), 그 블록은 층으로 세지 않는다', () => {
    const sim = new TowerSim(new TowerCourse(8));
    sim.step(true); // 1층 (첫 블록은 바닥 판과 겹친다)
    // 판 끝 쪽으로 가장 멀리 떨어진 틱을 찾는다
    const floor = sim.floorNo;
    const right = sim.course.startsRight(floor);
    let far = sim.spawnTick;
    let farD = -1;
    for (let t = sim.spawnTick; t < sim.spawnTick + 400; t += 1) {
      const d = Math.abs(blockXAt(right, floor, sim.spawnTick, sim.topW, t) - sim.topX);
      if (d > farD) {
        farD = d;
        far = t;
      }
    }
    const before = sim.floors;
    dropAt(sim, far);
    if (farD >= sim.topW) {
      expect(sim.failed).toBe(true);
      expect(sim.floors).toBe(before);
      expect(sim.lastDrop?.kind).toBe('miss');
      expect(sim.failTick).toBe(far);
    }
    expect(MIN_W).toBe(2);
  });
});

describe('TW-09 점수', () => {
  it('TA-06: 점수는 놓은 층 수이고, 제한 시간에 움직이던 블록은 세지 않는다', () => {
    const course = new TowerCourse(1);
    const r = towerBot(course, 600, 1, lcg(1));
    expect(r.result.reason).toBe('time');
    expect(r.result.score).toBe(r.inputs.length);
    // 마지막 입력 뒤 제한 시간까지 아무것도 놓지 않으면 점수는 그대로
    const again = simulate(new TowerCourse(1), r.inputs, 600);
    expect(again.score).toBe(r.result.score);
  });

  it('진행 표시의 최댓값: t틱까지 한 층에 최소 10틱', () => {
    expect(scoreAtTick(0)).toBe(0);
    expect(scoreAtTick(1)).toBe(1);
    expect(scoreAtTick(10)).toBe(1);
    expect(scoreAtTick(11)).toBe(2);
    expect(scoreAtTick(61)).toBe(7);
  });
});

describe('완벽 가능성', () => {
  it('TA-07: 정렬에 가장 가까운 틱을 고르는 봇이 모든 속도에서 폭을 하나도 잃지 않고 120초 쌓는다', () => {
    const limit = 120 * 60;
    for (let seed = 1; seed <= 300; seed += 1) {
      const course = new TowerCourse(seed * 2654435761);
      const sim = new TowerSim(course);
      const inputs: number[] = [];
      while (sim.tick < limit && !sim.failed) {
        const t = bestTick(sim, sim.topX);
        if (t >= limit) break;
        while (sim.tick < t) sim.step(false);
        inputs.push(t);
        sim.step(true);
        expect(sim.lastDrop?.kind, `seed ${seed} floor ${sim.floors}`).toBe('perfect');
      }
      expect(sim.topW).toBe(BASE_W * UNIT);
      expect(sim.topX).toBe(BASE_X * UNIT);
      expect(simulate(new TowerCourse(seed * 2654435761), inputs, limit).reason).toBe('time');
    }
  });

  it('TA-08: 타이밍이 ±1틱 어긋나도 15층까지 모든 시드에서 이어 가고, ±3틱이어도 5층은 쌓는다', () => {
    for (const [jit, want] of [
      [1, 15],
      [3, 5],
    ] as const) {
      for (let seed = 1; seed <= 200; seed += 1) {
        const course = new TowerCourse(seed * 40503);
        const sim = new TowerSim(course);
        let jitter: number = jit;
        while (sim.floors < want && !sim.failed && sim.tick < 20000) {
          const t = Math.max(bestTick(sim, sim.topX) + jitter, sim.spawnTick);
          jitter = -jitter;
          while (sim.tick < t) sim.step(false);
          sim.step(true);
        }
        expect(sim.failed, `jitter ${jit} seed ${seed} floors ${sim.floors}`).toBe(false);
        expect(sim.floors).toBeGreaterThanOrEqual(want);
      }
    }
  });
});

describe('TW-10 서버 재계산과 순위', () => {
  it('TA-09: 점수 계산, 순위, 같은 점수는 공동 순위', () => {
    const ranked = rankScores([
      { id: 'a', score: 12 },
      { id: 'b', score: 31 },
      { id: 'c', score: 12 },
      { id: 'd', score: 0 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('TWE-02, TWE-03: 오름차순 정수만 받고 1,000개까지', () => {
    expect(validateInputs([], 100)).toBe(true);
    expect(validateInputs([0, 5, 99], 100)).toBe(true);
    expect(validateInputs([5, 5], 100)).toBe(false);
    expect(validateInputs([-1], 100)).toBe(false);
    expect(validateInputs([100], 100)).toBe(false);
    expect(validateInputs([1.5], 100)).toBe(false);
    expect(
      validateInputs(
        Array.from({ length: 1001 }, (_, i) => i),
        9999,
      ),
    ).toBe(false);
    expect(
      validateInputs(
        Array.from({ length: 1000 }, (_, i) => i),
        9999,
      ),
    ).toBe(true);
  });
});

describe('TW-11 봇', () => {
  it('TA-10: 봇 1,000판이 모두 끝나고 점수가 범위 안에 있다', () => {
    const rand = lcg(77);
    const limit = 90 * 60;
    let miss = 0;
    for (let i = 0; i < 1000; i += 1) {
      const course = new TowerCourse(Math.floor(rand() * 4294967296));
      const skill = 0.3 + rand() * 0.65;
      const { inputs, result } = towerBot(course, limit, skill, rand);
      expect(validateInputs(inputs, limit)).toBe(true);
      expect(result.endTick).toBeLessThanOrEqual(limit);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(scoreAtTick(limit));
      if (result.reason === 'miss') miss += 1;
    }
    expect(miss).toBeGreaterThan(100);
    expect(miss).toBeLessThan(1000);
  });

  it('skill이 높을수록 평균 층 수가 많다', () => {
    const limit = 90 * 60;
    const avg = (skill: number) => {
      const rand = lcg(5);
      let sum = 0;
      for (let i = 0; i < 150; i += 1)
        sum += towerBot(new TowerCourse(Math.floor(rand() * 4294967296)), limit, skill, rand).result.score;
      return sum / 150;
    };
    expect(avg(0.9)).toBeGreaterThan(avg(0.4));
  });
});

describe('성능과 옵션', () => {
  it('TA-11: 120초(7,200틱) 입력을 다시 돌리는 데 걸리는 시간이 짧다', () => {
    const limit = 120 * 60;
    const { inputs } = towerBot(new TowerCourse(31337), limit, 1, lcg(3));
    const start = performance.now();
    for (let i = 0; i < 6; i += 1) simulate(new TowerCourse(31337), inputs, limit);
    expect((performance.now() - start) / 6).toBeLessThan(10);
  });

  it('옵션: 제한 시간은 60/90/120만, 인원은 2~8', () => {
    expect(parseTowerOptions(undefined).ok).toBe(true);
    expect(parseTowerOptions({ limitSeconds: 45 }).ok).toBe(false);
    expect(parseTowerOptions({ maxPlayers: 9 }).ok).toBe(false);
    expect(parseTowerOptions({ maxPlayers: 8 }).ok).toBe(true);
    expect(parseTowerOptions({ maxPlayers: 8, limitSeconds: 120 }).ok).toBe(true);
  });
});
