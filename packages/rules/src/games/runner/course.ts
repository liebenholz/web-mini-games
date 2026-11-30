import {
  GAP_RANDOM_SPAN,
  JUMP_TICKS,
  LANDING_MARGIN,
  PLAYER_X,
  SPEED_MAX,
  SPEED_RAMP_TICKS,
  SPEED_START,
  START_CLEAR,
  START_JITTER,
} from './constants.js';

/** 땅에 붙은 장애물 하나. x는 코스 시작에서 왼쪽 끝까지의 거리(유닛) */
export interface Obstacle {
  readonly x: number;
  readonly w: number;
  readonly h: number;
}

/** RN-02: 틱 t에 움직이는 속도 (밀리 유닛/틱). 틱에만 따라 정해지고 입력과 무관하다 */
export function speedAt(tick: number): number {
  return Math.min(SPEED_MAX, SPEED_START + tick);
}

const RAMP_SUM = SPEED_RAMP_TICKS * SPEED_START + (SPEED_RAMP_TICKS * (SPEED_RAMP_TICKS - 1)) / 2;

/** 틱 t가 되기까지 달린 거리 (밀리 유닛). 닫힌 식이라 정수로 정확하다 */
export function distMilliAt(tick: number): number {
  if (tick <= SPEED_RAMP_TICKS) return tick * SPEED_START + (tick * (tick - 1)) / 2;
  return RAMP_SUM + (tick - SPEED_RAMP_TICKS) * SPEED_MAX;
}

/** 거리(밀리 유닛)에 처음 닿는 틱 */
export function tickAtDistance(distMilli: number): number {
  let lo = 0;
  let hi = 4_000_000;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (distMilliAt(mid) >= distMilli) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

/** 시드 난수 (mulberry32, 32비트 정수). 시드는 서버가 crypto로 정하고 룰은 이 값만 받는다 (원칙 3) */
function makeRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/**
 * RN-04, RN-06: 시드에서 정해지는 코스. 장애물은 필요할 때 앞에서부터 하나씩 만들고,
 * 어떤 순서로 물어봐도 같은 장애물이 나온다. 간격은 그 자리의 속도로 점프 거리를 재서
 * 한 번 점프로 항상 넘을 수 있게 둔다.
 */
export class Course {
  readonly seed: number;
  readonly #rand: () => number;
  readonly #obstacles: Obstacle[] = [];
  #cursor = START_CLEAR;
  #first = true;

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.#rand = makeRand(this.seed);
  }

  #int(n: number): number {
    return this.#rand() % n;
  }

  #nextCluster(): void {
    let x: number;
    if (this.#first) {
      x = START_CLEAR + this.#int(START_JITTER + 1);
      this.#first = false;
    } else {
      const v = speedAt(tickAtDistance((this.#cursor - PLAYER_X) * 1000));
      x =
        this.#cursor + Math.floor((JUMP_TICKS * v) / 1000) + LANDING_MARGIN + this.#int(GAP_RANDOM_SPAN + 1);
    }
    const kind = this.#int(100);
    let end: number;
    if (kind < 35) {
      this.#obstacles.push({ x, w: 16, h: 26 });
      end = x + 16;
    } else if (kind < 60) {
      this.#obstacles.push({ x, w: 16, h: 40 });
      end = x + 16;
    } else if (kind < 80) {
      this.#obstacles.push({ x, w: 44, h: 22 });
      end = x + 44;
    } else {
      this.#obstacles.push({ x, w: 12, h: 30 });
      this.#obstacles.push({ x: x + 48, w: 12, h: 30 });
      end = x + 60;
    }
    this.#cursor = end;
  }

  /** i번째 장애물 (왼쪽 끝 오름차순) */
  at(i: number): Obstacle {
    while (i >= this.#obstacles.length) this.#nextCluster();
    return this.#obstacles[i] as Obstacle;
  }

  /** 거리 구간 [from, to) 유닛과 겹치는 장애물 (그리기용) */
  range(from: number, to: number): Obstacle[] {
    const out: Obstacle[] = [];
    for (let i = 0; ; i += 1) {
      const o = this.at(i);
      if (o.x >= to) break;
      if (o.x + o.w > from) out.push(o);
    }
    return out;
  }
}
