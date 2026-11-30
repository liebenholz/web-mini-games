import { SCREEN_W, UNIT } from './constants.js';
import type { TowerCourse } from './course.js';
import { blockXAt, simulate, speedOfFloor, TowerSim, type TowerResult } from './sim.js';

export interface TowerBotRun {
  readonly inputs: readonly number[];
  readonly result: TowerResult;
  /** 층을 놓은 틱 (실패한 놓기는 빼고). 진행 표시용 */
  readonly dropTicks: readonly number[];
}

/**
 * TW-11: 봇 쌓기. 층마다 아래 층 위치에 "목표 위치와의 오차"를 더한 곳에 가장 가깝게 지나가는 틱에 놓고,
 * 룰로 끝까지 돌린다. skill은 0(서투름)~1(거의 완벽), rand는 [0, 1)을 돌려주는 함수다 (난수는 호출자가 준다, 원칙 3·5).
 * 틱 루프 없이 한 번에 계산하므로 서버는 결과(끝나는 틱과 층 수)만 들고 있으면 된다.
 */
export function towerBot(
  course: TowerCourse,
  limitTicks: number,
  skill: number,
  rand: () => number,
): TowerBotRun {
  const s = Math.min(1, Math.max(0, skill));
  /** 오차 한계 (유닛): skill 1이면 2, 0이면 42 */
  const maxErr = 2 + (1 - s) * 40;
  const sim = new TowerSim(course);
  const inputs: number[] = [];
  const dropTicks: number[] = [];
  while (sim.tick < limitTicks && !sim.failed) {
    const floor = sim.floorNo;
    const right = course.startsRight(floor);
    const want = sim.topX + Math.round((rand() * 2 - 1) * maxErr * UNIT);
    // 한 번 왕복하는 동안 want에 가장 가까운 틱을 찾는다
    const range = SCREEN_W * UNIT - sim.topW;
    const span = Math.ceil((2 * range) / speedOfFloor(floor)) + 1;
    let best = sim.spawnTick;
    let bestDiff = Infinity;
    for (let t = sim.spawnTick; t <= sim.spawnTick + span; t += 1) {
      const d = Math.abs(blockXAt(right, floor, sim.spawnTick, sim.topW, t) - want);
      if (d < bestDiff) {
        bestDiff = d;
        best = t;
      }
    }
    if (best >= limitTicks) break;
    while (sim.tick < best && !sim.failed) sim.step(false);
    if (sim.failed) break;
    inputs.push(best);
    sim.step(true);
    if (!sim.failed) dropTicks.push(best);
  }
  return { inputs, result: simulate(course, inputs, limitTicks), dropTicks };
}
