import { BOT_THINK_MAX_TICKS, BOT_THINK_MIN_TICKS } from './constants.js';
import type { HighlowCourse } from './course.js';
import { encodeInput, HighlowRun, simulate, type HighlowResult } from './sim.js';

export interface HighlowBotRun {
  readonly inputs: readonly number[];
  readonly result: HighlowResult;
  /** 틱까지의 최장 연속 (진행 표시용) */
  readonly bestAt: (tick: number) => number;
}

/**
 * HL-11: 봇. 현재 카드가 7보다 낮으면 높음, 높으면 낮음, 7이면 무작위로 고르되
 * 실력(skill)이 낮을수록 반대로 고를 확률이 커진다. 한 번 답하는 데 0.8~2.5초가 걸린다.
 * rand는 [0, 1)이고 서버가 정한 시드 난수다.
 */
export function highlowBot(
  course: HighlowCourse,
  limitTicks: number,
  skill: number,
  rand: () => number,
): HighlowBotRun {
  const run = new HighlowRun(course);
  const inputs: number[] = [];
  const flip = Math.max(0, Math.min(0.5, (1 - skill) * 0.6));
  let tick = 0;
  for (;;) {
    tick += BOT_THINK_MIN_TICKS + Math.floor(rand() * (BOT_THINK_MAX_TICKS - BOT_THINK_MIN_TICKS + 1));
    if (tick >= limitTicks || run.done) break;
    const r = run.current;
    let high = r < 6 ? true : r > 6 ? false : rand() < 0.5;
    if (rand() < flip) high = !high;
    run.answer(tick, high);
    inputs.push(encodeInput(tick, high));
  }
  const result = simulate(course, inputs, limitTicks);
  const timeline = result.timeline;
  return {
    inputs,
    result,
    bestAt: (t) => {
      let best = 0;
      for (const e of timeline) {
        if (e.tick > t) break;
        best = e.best;
      }
      return best;
    },
  };
}
