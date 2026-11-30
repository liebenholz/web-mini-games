import {
  FORGIVE,
  JUMP_BUFFER_TICKS,
  JUMP_HEIGHT,
  JUMP_TICKS,
  MAX_INPUTS,
  PLAYER_W,
  PLAYER_X,
  SCORE_UNIT,
} from './constants.js';
import { distMilliAt, tickAtDistance, type Course } from './course.js';

/** RN-03: 점프 k틱째의 높이 (유닛, 정수 포물선) */
export function heightAt(k: number): number {
  return Math.floor((JUMP_HEIGHT * 4 * k * (JUMP_TICKS - k)) / (JUMP_TICKS * JUMP_TICKS));
}

/** RN-07: 틱 수만큼 달렸을 때의 점수 (m). 부딪히지 않고 달린 최댓값이기도 하다 */
export function scoreAtTick(tick: number): number {
  return Math.floor(distMilliAt(Math.max(0, tick)) / (SCORE_UNIT * 1000));
}

export type RunEnd = 'crash' | 'time';

export interface RunResult {
  /** 부딪힌 틱 또는 제한 틱 */
  readonly endTick: number;
  readonly score: number;
  readonly reason: RunEnd;
}

/**
 * 한 사람의 달리기를 틱 단위로 진행한다. 서버 검증(simulate)과 클라이언트 화면이 같은 클래스를 쓴다 (원칙 2).
 * step(pressed)를 틱마다 한 번 부르고, pressed는 그 틱에 점프를 눌렀는가다.
 */
export class RunnerSim {
  /** 지금까지 끝낸 틱 수 */
  tick = 0;
  /** -1이면 땅, 아니면 점프 k틱째 */
  air = -1;
  crashed = false;
  /** 부딪힌 틱 (crashed일 때) */
  crashTick = -1;
  #buffered = false;
  #next = 0;

  constructor(readonly course: Course) {}

  get height(): number {
    return this.air >= 0 ? heightAt(this.air) : 0;
  }

  /** 지금 화면 위치의 거리 (유닛, 소수 포함) */
  get distance(): number {
    return distMilliAt(this.tick) / 1000;
  }

  step(pressed: boolean): void {
    if (this.crashed) return;
    const t = this.tick;
    // RN-03: 점프 진행, 착지
    if (this.air >= 0) {
      this.air += 1;
      if (this.air >= JUMP_TICKS) this.air = -1;
    }
    if (pressed) {
      if (this.air < 0) this.air = 0;
      else if (JUMP_TICKS - this.air <= JUMP_BUFFER_TICKS) this.#buffered = true;
    }
    if (this.air < 0 && this.#buffered) {
      this.air = 0;
      this.#buffered = false;
    }
    const h = this.height;
    // RN-05: 충돌 (보이는 모양보다 FORGIVE씩 작은 상자)
    const base = distMilliAt(t);
    const left = base + (PLAYER_X + FORGIVE) * 1000;
    const right = base + (PLAYER_X + PLAYER_W - FORGIVE) * 1000;
    for (;;) {
      const o = this.course.at(this.#next);
      if ((o.x + o.w - FORGIVE) * 1000 <= left) this.#next += 1;
      else break;
    }
    for (let j = this.#next; ; j += 1) {
      const o = this.course.at(j);
      if ((o.x + FORGIVE) * 1000 >= right) break;
      if ((o.x + o.w - FORGIVE) * 1000 > left && h < o.h - FORGIVE) {
        this.crashed = true;
        this.crashTick = t;
        return;
      }
    }
    this.tick = t + 1;
  }
}

/**
 * RN-11: 시드와 점프를 누른 틱 목록으로 달리기를 다시 돌려 점수를 정한다.
 * limitTicks까지 살아남으면 reason 'time'이다. inputs는 validateInputs를 통과한 값이어야 한다.
 */
export function simulate(course: Course, inputs: readonly number[], limitTicks: number): RunResult {
  const sim = new RunnerSim(course);
  let idx = 0;
  for (let t = 0; t < limitTicks; t += 1) {
    let pressed = false;
    while (idx < inputs.length && (inputs[idx] as number) <= t) {
      if (inputs[idx] === t) pressed = true;
      idx += 1;
    }
    sim.step(pressed);
    if (sim.crashed) return { endTick: sim.crashTick, score: scoreAtTick(sim.crashTick), reason: 'crash' };
  }
  return { endTick: limitTicks, score: scoreAtTick(limitTicks), reason: 'time' };
}

/** RNE-03: 정수, 0 이상 limitTicks 미만, 엄격한 오름차순, 길이 상한 */
export function validateInputs(input: unknown, limitTicks: number): input is number[] {
  if (!Array.isArray(input) || input.length > MAX_INPUTS) return false;
  let prev = -1;
  for (const v of input) {
    if (typeof v !== 'number' || !Number.isInteger(v) || v <= prev || v >= limitTicks) return false;
    prev = v;
  }
  return true;
}

/** RN-10: 점수가 높은 순, 같은 점수는 공동 순위 (1 + 자기보다 높은 사람 수) */
export function rankScores<T extends { readonly score: number }>(
  entries: readonly T[],
): (T & { rank: number })[] {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  return sorted.map((e) => ({ ...e, rank: 1 + sorted.filter((o) => o.score > e.score).length }));
}

interface Group {
  readonly x0: number;
  readonly x1: number;
}

/** 붙어 있는 장애물(간격 100유닛 미만)을 한 번에 넘을 묶음으로 센다 */
function groups(course: Course, untilX: number): Group[] {
  const out: Group[] = [];
  let cur: { x0: number; x1: number } | null = null;
  for (let i = 0; ; i += 1) {
    const o = course.at(i);
    if (o.x > untilX) break;
    if (cur && o.x - cur.x1 < 100) cur.x1 = o.x + o.w;
    else {
      if (cur) out.push(cur);
      cur = { x0: o.x, x1: o.x + o.w };
    }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * 완벽한 점프 계획: 묶음마다 점프의 꼭대기가 묶음의 가운데에 오도록 누를 틱을 정한다.
 * jitter(i, speed)는 i번째 묶음의 타이밍 오차(틱)이고 기본은 0이다. RN-06 완주 가능성 테스트와 봇이 쓴다.
 */
export function planJumps(
  course: Course,
  limitTicks: number,
  jitter: (index: number, speed: number) => number | null = () => 0,
): number[] {
  const out: number[] = [];
  const maxX = distMilliAt(limitTicks) / 1000 + PLAYER_X + 50;
  groups(course, maxX).forEach((g, i) => {
    const centerWorld = (g.x0 + g.x1) / 2;
    const tc = tickAtDistance((centerWorld - PLAYER_X - PLAYER_W / 2) * 1000);
    const speed = distMilliAt(tc + 1) - distMilliAt(tc);
    const j = jitter(i, speed);
    if (j === null) return;
    const start = Math.max(0, tc - JUMP_TICKS / 2 + j);
    if (start < limitTicks && (out.length === 0 || start > (out[out.length - 1] as number))) out.push(start);
  });
  return out;
}
