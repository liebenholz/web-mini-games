import { makeRand } from '../challenge/rand.js';
import { DECK_SIZE } from './constants.js';

/** 카드 숫자 이름. 인덱스 0(A)이 가장 낮고 12(K)가 가장 높다 (HL-04) */
export const RANK_NAMES = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
/** 무늬는 룰에 영향이 없다. 그림으로만 쓴다 */
export const SUIT_NAMES = ['spade', 'heart', 'diamond', 'club'] as const;

/** HL-02: 시드로 섞은 52장 순서. 모든 사람이 똑같이 본다 */
export class HighlowCourse {
  readonly seed: number;
  readonly #deck: readonly number[];

  constructor(seed: number) {
    this.seed = seed >>> 0;
    const rand = makeRand(this.seed);
    const deck = Array.from({ length: DECK_SIZE }, (_, i) => i);
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = rand() % (i + 1);
      [deck[i], deck[j]] = [deck[j] as number, deck[i] as number];
    }
    this.#deck = deck;
  }

  /** i번째 카드의 숫자 (0=A … 12=K) */
  rankAt(i: number): number {
    return (this.#deck[i] ?? 0) % 13;
  }

  /** i번째 카드의 무늬 (0~3, SUIT_NAMES) */
  suitAt(i: number): number {
    return Math.floor((this.#deck[i] ?? 0) / 13);
  }

  /** 52장 순서 (테스트용) */
  cards(): readonly number[] {
    return this.#deck;
  }
}
