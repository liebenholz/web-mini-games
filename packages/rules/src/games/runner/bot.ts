import { simulate, planJumps, type RunResult } from './sim.js';
import type { Course } from './course.js';

export interface BotRun {
  readonly inputs: readonly number[];
  readonly result: RunResult;
}

/**
 * RN-15: 봇 달리기. 완벽한 점프 계획에 타이밍 오차와 가끔 건너뛰는 실수를 섞어 룰로 끝까지 돌린다.
 * skill은 0(서투름)~1(거의 완벽), rand는 [0, 1)을 돌려주는 함수다 (난수는 호출자가 준다, 원칙 3·5).
 * 틱 루프 없이 한 번에 계산하므로 서버는 결과(끝나는 틱과 점수)만 들고 있으면 된다.
 */
export function botRun(course: Course, limitTicks: number, skill: number, rand: () => number): BotRun {
  const s = Math.min(1, Math.max(0, skill));
  const inputs = planJumps(course, limitTicks, (_i, speed) => {
    if (rand() < (1 - s) * 0.06) return null;
    const range = 3 + Math.round((1 - s) * 9) + Math.floor((speed - 5000) / 1000);
    return Math.round((rand() * 2 - 1) * range);
  });
  return { inputs, result: simulate(course, inputs, limitTicks) };
}
