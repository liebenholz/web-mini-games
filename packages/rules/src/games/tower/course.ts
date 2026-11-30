import { makeRand } from '../challenge/rand.js';

/**
 * TW-03: 시드에서 정해지는 코스. 층마다 블록이 어느 쪽에서 출발하는지만 시드로 정해진다.
 * 필요할 때 앞에서부터 하나씩 만들고, 어떤 순서로 물어봐도 같은 값이 나온다.
 */
export class TowerCourse {
  readonly seed: number;
  readonly #rand: () => number;
  readonly #sides: boolean[] = [];

  constructor(seed: number) {
    this.seed = seed >>> 0;
    this.#rand = makeRand(this.seed);
  }

  /** k층(1부터) 블록이 오른쪽 끝에서 출발하는가 */
  startsRight(floor: number): boolean {
    while (floor > this.#sides.length) this.#sides.push(this.#rand() >>> 31 === 1);
    return this.#sides[floor - 1] as boolean;
  }
}
