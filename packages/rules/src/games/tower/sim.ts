import { validateInputLog } from '../challenge/inputs.js';
import {
  MAX_INPUTS,
  MIN_TICKS_PER_FLOOR,
  MIN_W,
  PEAK_FACTOR,
  PERFECT_TOL,
  SCREEN_W,
  SPAWN_DELAY,
  SPEED_MAX,
  SPEED_START,
  SPEED_STEP,
  UNIT,
  BASE_W,
  BASE_X,
} from './constants.js';
import type { TowerCourse } from './course.js';

/** TW-04: k층(1부터) 블록의 속도 (밀리 유닛/틱). 층으로만 정해지고 입력과 무관하다 */
export function speedOfFloor(floor: number): number {
  return Math.min(SPEED_MAX, SPEED_START + Math.max(0, floor - 1) * SPEED_STEP);
}

/**
 * TW-08: k층의 완벽 정렬 허용 오차 (밀리 유닛). 최소 PERFECT_TOL이고, 빨라지면 가운데 순간 속도(평균 × 1.5)의 절반 + 1로 넓어진다.
 * 가장 가까운 틱과 목표의 차이는 한 틱 이동 거리의 절반 이하이므로, 어느 속도에서나 완벽 위치를 지나갈 수 있다.
 */
export function perfectTolMilli(floor: number): number {
  return Math.max(PERFECT_TOL * UNIT, Math.ceil((speedOfFloor(floor) * PEAK_FACTOR) / 2) + 1);
}

/**
 * TW-03: 출발한 지 (t − spawnTick)틱 뒤 블록 왼쪽 끝의 위치 (밀리 유닛). 판의 왼쪽 끝과 오른쪽 끝을 오가되
 * 양 끝에서 느려지고 가운데서 가장 빠른 부드러운 가감속이다 (smoothstep: e = 3u² − 2u³).
 * 삼각파로 움직인 거리 tri(0~range)를 정수만으로 e = tri² × (3·range − 2·tri) ÷ range²로 바꾼다 (삼각함수를 쓰지 않아
 * 어느 기기에서도 결과가 같다). 출발 전(t < spawnTick)에는 출발 위치에 서 있다. widthMilli는 블록 폭이다.
 */
export function blockXAt(
  startsRight: boolean,
  floor: number,
  spawnTick: number,
  widthMilli: number,
  tick: number,
): number {
  const range = SCREEN_W * UNIT - widthMilli;
  const travelled = Math.max(0, tick - spawnTick) * speedOfFloor(floor);
  const period = 2 * range;
  const m = travelled % period;
  const tri = m <= range ? m : period - m;
  // 나눗셈 두 번 모두 정수끼리라 정확하고, 중간 값이 2^53보다 훨씬 작다
  const a = Math.floor((tri * tri) / range);
  const eased = Math.floor((a * (3 * range - 2 * tri)) / range);
  return startsRight ? range - eased : eased;
}

/** TW-09: 진행 표시의 최댓값. t틱까지 가능한 최대 층 수 (한 층에 최소 SPAWN_DELAY틱) */
export function scoreAtTick(tick: number): number {
  return tick <= 0 ? 0 : Math.floor((tick - 1) / MIN_TICKS_PER_FLOOR) + 1;
}

export type DropKind = 'perfect' | 'trim' | 'miss';

/** 방금 놓은 블록 하나 (화면 연출용). 길이는 밀리 유닛 */
export interface Drop {
  readonly tick: number;
  readonly kind: DropKind;
  /** 놓은 블록의 위치와 폭 (놓는 순간 그대로) */
  readonly x: number;
  readonly w: number;
  /** 잘려 나간 조각 (없으면 폭 0) */
  readonly cutX: number;
  readonly cutW: number;
}

/** 놓인 층 하나 (밀리 유닛) */
export interface Floor {
  readonly x: number;
  readonly w: number;
}

/**
 * 한 사람의 쌓기를 틱 단위로 진행한다. 서버 검증(simulate)과 클라이언트 화면이 같은 클래스를 쓴다 (원칙 2).
 * step(pressed)를 틱마다 한 번 부르고, pressed는 그 틱에 놓기를 눌렀는가다.
 */
export class TowerSim {
  /** 지금까지 끝낸 틱 수 */
  tick = 0;
  /** 놓은 층 수 (= 점수, TW-09) */
  floors = 0;
  failed = false;
  /** 실패한 틱 (failed일 때) */
  failTick = -1;
  /** 지금 탑 맨 위 층 (처음은 바닥 판) */
  topX = BASE_X * UNIT;
  topW = BASE_W * UNIT;
  /** 지금 블록이 출발하는 틱 (첫 층은 0) */
  spawnTick = 0;
  lastDrop: Drop | null = null;
  /** 놓인 층 (아래에서 위로, 바닥 판 제외). 화면용 */
  readonly history: Floor[] = [];

  constructor(readonly course: TowerCourse) {}

  /** 지금 움직이는 블록의 층 번호 (1부터) */
  get floorNo(): number {
    return this.floors + 1;
  }

  /** 지금 움직이는 블록의 왼쪽 끝 (밀리 유닛) */
  blockX(atTick: number = this.tick): number {
    return blockXAt(this.course.startsRight(this.floorNo), this.floorNo, this.spawnTick, this.topW, atTick);
  }

  step(pressed: boolean): void {
    if (this.failed) return;
    const t = this.tick;
    // TW-05: 출발 전의 놓기 입력은 무시한다
    if (pressed && t >= this.spawnTick) {
      const x = this.blockX(t);
      const w = this.topW;
      const diff = Math.abs(x - this.topX);
      if (diff <= perfectTolMilli(this.floorNo)) {
        // TW-08: 완벽 정렬은 아래 층과 같은 위치와 폭
        this.#place(t, 'perfect', x, w, this.topX, this.topW, 0, 0);
      } else {
        // TW-06, TW-07: 겹친 부분만 층이 된다
        const left = Math.max(x, this.topX);
        const right = Math.min(x + w, this.topX + this.topW);
        const overlap = right - left;
        if (overlap < MIN_W * UNIT) {
          this.failed = true;
          this.failTick = t;
          this.lastDrop = { tick: t, kind: 'miss', x, w, cutX: x, cutW: w };
          return;
        }
        const cutX = x < this.topX ? x : this.topX + this.topW;
        const cutW = x < this.topX ? this.topX - x : x + w - (this.topX + this.topW);
        this.#place(t, 'trim', x, w, left, overlap, cutX, cutW);
      }
    }
    this.tick = t + 1;
  }

  #place(
    t: number,
    kind: DropKind,
    x: number,
    w: number,
    newX: number,
    newW: number,
    cutX: number,
    cutW: number,
  ): void {
    this.floors += 1;
    this.topX = newX;
    this.topW = newW;
    this.spawnTick = t + SPAWN_DELAY;
    this.history.push({ x: newX, w: newW });
    this.lastDrop = { tick: t, kind, x, w, cutX, cutW };
  }
}

export type TowerEnd = 'miss' | 'time';

export interface TowerResult {
  /** 빗나간 틱 또는 제한 틱 */
  readonly endTick: number;
  /** 놓은 층 수 */
  readonly score: number;
  readonly reason: TowerEnd;
}

/**
 * TW-10: 시드와 놓기를 누른 틱 목록으로 쌓기를 다시 돌려 층 수를 정한다 (러너 RN-11과 같다).
 * limitTicks까지 살아남으면 reason 'time'이다. inputs는 validateInputs를 통과한 값이어야 한다.
 */
export function simulate(course: TowerCourse, inputs: readonly number[], limitTicks: number): TowerResult {
  const sim = new TowerSim(course);
  let idx = 0;
  for (let t = 0; t < limitTicks; t += 1) {
    let pressed = false;
    while (idx < inputs.length && (inputs[idx] as number) <= t) {
      if (inputs[idx] === t) pressed = true;
      idx += 1;
    }
    sim.step(pressed);
    if (sim.failed) return { endTick: sim.failTick, score: sim.floors, reason: 'miss' };
  }
  return { endTick: limitTicks, score: sim.floors, reason: 'time' };
}

/** TWE-02, TWE-03: 정수, 0 이상 limitTicks 미만, 엄격한 오름차순, 길이 1,000 이하 */
export function validateInputs(input: unknown, limitTicks: number): input is number[] {
  return validateInputLog(input, limitTicks, MAX_INPUTS);
}

export { rankScores } from '../challenge/rank.js';
