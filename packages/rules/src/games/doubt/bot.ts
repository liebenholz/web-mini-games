import { rankOf, MAX_PLAY, type Card, type LastPlay, type Rank } from './game.js';

/** DB-14: 봇이 보는 것. 자기 패와 공개된 정보뿐이다 */
export interface BotView {
  readonly hand: readonly Card[];
  readonly rank: Rank;
  /** 직전에 낸 것 (카드 번호는 모른다) */
  readonly last: { readonly count: number; readonly rank: Rank; readonly seatHandAfter: number } | null;
  readonly mustDecide: boolean;
}

export type BotAction =
  | { readonly type: 'doubt' }
  | { readonly type: 'accept' }
  | { readonly type: 'play'; readonly cards: Card[] };

/** 직전 낸 것의 BotView용 요약 */
export const summarizeLast = (last: LastPlay | null, handAfter: number): BotView['last'] =>
  last ? { count: last.count, rank: last.rank, seatHandAfter: handAfter } : null;

const ownCount = (hand: readonly Card[], rank: Rank) => hand.filter((c) => rankOf(c) === rank).length;

/**
 * 봇 행동. rolls는 서버가 만든 [0, 1) 난수 세 개 (원칙 3, 5).
 * - 의심: 낸 장수와 내 그 숫자 장수를 합쳐 4장을 넘으면 반드시. 상대가 마지막 카드를 냈거나 패가 적으면 높은 확률, 그 밖에는 낸 장수가 클수록 높은 확률
 * - 내기: 말해야 하는 숫자가 있으면 그것을, 없으면 무작위 1~2장을 거짓으로 낸다
 */
export function botAct(view: BotView, rolls: readonly [number, number, number]): BotAction {
  const [r1, r2, r3] = rolls;
  const { last } = view;
  if (last) {
    const certain = last.count + ownCount(view.hand, last.rank) > MAX_PLAY;
    if (view.mustDecide) return certain || r1 < 0.3 ? { type: 'doubt' } : { type: 'accept' };
    let p = 0.02 + 0.05 * last.count;
    if (last.seatHandAfter <= 2) p += 0.1;
    if (certain || r1 < Math.min(0.85, p)) return { type: 'doubt' };
  }
  const mine = view.hand.filter((c) => rankOf(c) === view.rank);
  if (mine.length > 0) {
    const n = Math.min(mine.length, 1 + Math.floor(r2 * 2));
    return { type: 'play', cards: mine.slice(0, n) };
  }
  const pool = [...view.hand];
  const want = Math.min(pool.length, r2 < 0.7 ? 1 : 2);
  const cards: Card[] = [];
  let roll = r3;
  for (let i = 0; i < want; i += 1) {
    const at = Math.min(pool.length - 1, Math.floor(roll * pool.length));
    cards.push(pool.splice(at, 1)[0] as Card);
    roll = (roll * 7919) % 1;
  }
  return { type: 'play', cards };
}
