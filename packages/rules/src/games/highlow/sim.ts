import { validateInputLog } from '../challenge/inputs.js';
import { ANSWER_GAP_TICKS, CHOICE_HIGH, MAX_ANSWERS, MAX_INPUT_LENGTH } from './constants.js';
import type { HighlowCourse } from './course.js';

/** HL-04: 다음 카드가 엄격히 높거나 낮으면 정답. 같은 숫자는 어느 쪽을 골라도 오답 */
export function judge(current: number, next: number, high: boolean): boolean {
  return high ? next > current : next < current;
}

/** 입력 값 인코딩 (틱 × 2 + 높음 1 / 낮음 0) */
export const encodeInput = (tick: number, high: boolean): number => tick * 2 + (high ? CHOICE_HIGH : 0);
export const decodeTick = (value: number): number => Math.floor(value / 2);
export const decodeHigh = (value: number): boolean => value % 2 === CHOICE_HIGH;

/** HA-06: 정수, 오름차순, 틱 범위, 길이 상한 */
export function validateInputs(input: unknown, limitTicks: number): input is number[] {
  return validateInputLog(input, limitTicks * 2, MAX_INPUT_LENGTH);
}

export type AnswerOutcome =
  | { readonly accepted: false }
  | { readonly accepted: true; readonly correct: boolean; readonly next: number };

/**
 * 한 사람의 진행 (HL-03~HL-07). 서버가 입력 기록으로 다시 돌릴 때와 클라이언트가 화면에서 진행할 때
 * 같은 이 클래스를 쓴다 (원칙 2).
 */
export class HighlowRun {
  /** 지금 열린 카드의 순서 (0부터) */
  index = 0;
  /** HL-05: 지금 연속, 최장 연속, 총 정답 */
  streak = 0;
  best = 0;
  correct = 0;
  lastTick = -ANSWER_GAP_TICKS;
  answers = 0;
  readonly course: HighlowCourse;

  constructor(course: HighlowCourse) {
    this.course = course;
  }

  /** 지금 카드의 숫자 */
  get current(): number {
    return this.course.rankAt(this.index);
  }

  /** HL-07: 52장을 다 열었다 */
  get done(): boolean {
    return this.answers >= MAX_ANSWERS;
  }

  /** HL-06: 지난 답에서 충분히 지났는가 */
  canAnswer(tick: number): boolean {
    return !this.done && tick - this.lastTick >= ANSWER_GAP_TICKS;
  }

  /** 답한다. 간격 안이거나 끝났으면 무시한다 (HLE-01, HLE-02) */
  answer(tick: number, high: boolean): AnswerOutcome {
    if (!this.canAnswer(tick)) return { accepted: false };
    const cur = this.current;
    const next = this.course.rankAt(this.index + 1);
    const ok = judge(cur, next, high);
    this.index += 1;
    this.answers += 1;
    this.lastTick = tick;
    if (ok) {
      this.streak += 1;
      this.correct += 1;
      if (this.streak > this.best) this.best = this.streak;
    } else this.streak = 0;
    return { accepted: true, correct: ok, next };
  }
}

export interface HighlowResult {
  /** 끝난 틱 (카드를 다 연 틱 또는 제한 틱) */
  readonly endTick: number;
  /** 최장 연속 (HL-08의 첫째 값) */
  readonly score: number;
  /** 총 정답 수 (둘째 값) */
  readonly detail: number;
  /** time(제한 시간까지) | deck(카드 소진) */
  readonly reason: 'time' | 'deck';
  /** 틱 → 그 틱까지의 최장 연속 (봇의 진행 표시) */
  readonly timeline: readonly { readonly tick: number; readonly best: number }[];
}

/** HL-10: 시드와 입력 기록으로 다시 돌린다. limitTicks 이후의 입력은 무시한다 */
export function simulate(
  course: HighlowCourse,
  inputs: readonly number[],
  limitTicks: number,
): HighlowResult {
  const run = new HighlowRun(course);
  const timeline: { tick: number; best: number }[] = [];
  for (const v of inputs) {
    const tick = decodeTick(v);
    if (tick >= limitTicks) break;
    const out = run.answer(tick, decodeHigh(v));
    if (out.accepted) timeline.push({ tick, best: run.best });
    if (run.done) break;
  }
  return {
    endTick: run.done ? run.lastTick : limitTicks,
    score: run.best,
    detail: run.correct,
    reason: run.done ? 'deck' : 'time',
    timeline,
  };
}

/** RN-14: 틱까지 가능한 최장 연속의 최댓값 (진행 표시를 줄여 전달할 때) */
export function scoreAtTick(tick: number): number {
  return Math.min(MAX_ANSWERS, Math.max(0, Math.floor(tick / ANSWER_GAP_TICKS) + 1));
}
