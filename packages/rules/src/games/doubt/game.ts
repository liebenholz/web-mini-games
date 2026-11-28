/**
 * 다우트 룰 (docs/specs/doubt.md DB-01~DB-12). 순수 함수만 둔다.
 * 섞기는 서버가 하고(원칙 5), 여기서는 이미 섞인 덱을 받는다 (원칙 3).
 * 카드 표기는 도둑잡기와 같다: 모양(S H D C) + 숫자(A 2~10 J Q K)
 */
import {
  JOKER,
  RANKS,
  SUITS,
  fullDeck as thiefDeck,
  rankOf,
  suitOf,
  type Card,
  type Rank,
  type Suit,
} from '../thief/game.js';

export { RANKS, SUITS, rankOf, suitOf };
export type { Card, Rank, Suit };

export const DECK_SIZE = 52;
export const MIN_PLAY = 1;
export const MAX_PLAY = 4;

/** DB-01: 52장. 섞지 않은 순서 */
export function fullDeck(): Card[] {
  return thiefDeck().filter((c) => c !== JOKER);
}

export interface LastPlay {
  readonly seat: number;
  /** 엎어 낸 카드 (서버 메모리에만 있다, 원칙 4) */
  readonly cards: readonly Card[];
  readonly count: number;
  /** 그때 말한 숫자 */
  readonly rank: Rank;
}

export interface DoubtState {
  readonly players: number;
  readonly hands: readonly (readonly Card[])[];
  /** 쌓인 카드 (엎어 놓은 것 전부) */
  readonly pile: readonly Card[];
  readonly last: LastPlay | null;
  /** 지금 차례인 좌석 */
  readonly turn: number;
  /** 지금 차례의 숫자 순번 (0 = A). 13으로 나눈 나머지가 숫자 (DB-03) */
  readonly rankIdx: number;
  readonly winner: number | null;
  readonly plays: number;
  readonly doubts: number;
  readonly doubtsCorrect: number;
}

/** DB-03: 이번 차례의 숫자 */
export const requiredRank = (s: DoubtState): Rank => RANKS[s.rankIdx % RANKS.length] as Rank;

export const isFinished = (s: DoubtState): boolean => s.winner !== null;

/** DB-05: 쌓인 카드가 있으면 의심할 수 있다 */
export const canDoubt = (s: DoubtState): boolean => s.last !== null && !isFinished(s);

/** DB-08: 직전에 패를 다 낸 사람이 있으면 의심 또는 인정만 가능하다 */
export const mustDecide = (s: DoubtState): boolean =>
  s.last !== null && !isFinished(s) && (s.hands[s.last.seat]?.length ?? 1) === 0;

/** DB-02: 첫 차례 자리부터 시계 방향으로 한 장씩 모두 나눈다 */
export function createDoubt(deck: readonly Card[], players: number, firstSeat: number): DoubtState {
  if (players < 2 || firstSeat < 0 || firstSeat >= players || deck.length !== DECK_SIZE)
    throw new Error('bad setup');
  const hands: Card[][] = Array.from({ length: players }, () => []);
  deck.forEach((c, i) => hands[(firstSeat + i) % players]?.push(c));
  return {
    players,
    hands,
    pile: [],
    last: null,
    turn: firstSeat,
    rankIdx: 0,
    winner: null,
    plays: 0,
    doubts: 0,
    doubtsCorrect: 0,
  };
}

export type DoubtError = 'NOT_YOUR_TURN' | 'INVALID_MOVE' | 'GAME_OVER';
export type PlayOutcome =
  | {
      readonly ok: true;
      readonly state: DoubtState;
      readonly count: number;
      readonly rank: Rank;
      readonly emptied: boolean;
    }
  | { readonly ok: false; readonly code: DoubtError };

/** DB-04: 정해진 숫자를 말하며 1~4장을 엎어서 낸다 */
export function play(state: DoubtState, seat: number, cards: unknown): PlayOutcome {
  if (isFinished(state)) return { ok: false, code: 'GAME_OVER' };
  if (seat !== state.turn) return { ok: false, code: 'NOT_YOUR_TURN' };
  if (mustDecide(state)) return { ok: false, code: 'INVALID_MOVE' };
  if (!Array.isArray(cards) || cards.length < MIN_PLAY || cards.length > MAX_PLAY)
    return { ok: false, code: 'INVALID_MOVE' };
  const list = cards as unknown[];
  if (list.some((c) => typeof c !== 'string') || new Set(list).size !== list.length)
    return { ok: false, code: 'INVALID_MOVE' };
  const hand = state.hands[seat] ?? [];
  const chosen = list as Card[];
  if (chosen.some((c) => !hand.includes(c))) return { ok: false, code: 'INVALID_MOVE' };
  const rank = requiredRank(state);
  const rest = hand.filter((c) => !chosen.includes(c));
  const hands = state.hands.map((h, i) => (i === seat ? rest : h));
  return {
    ok: true,
    count: chosen.length,
    rank,
    emptied: rest.length === 0,
    state: {
      ...state,
      hands,
      pile: [...state.pile, ...chosen],
      last: { seat, cards: chosen, count: chosen.length, rank },
      turn: (seat + 1) % state.players,
      rankIdx: state.rankIdx + 1,
      plays: state.plays + 1,
    },
  };
}

export type DoubtOutcome =
  | {
      readonly ok: true;
      readonly state: DoubtState;
      /** 공개된 카드 (직전에 낸 카드만) */
      readonly revealed: readonly Card[];
      /** 낸 카드가 모두 말한 숫자였다 (의심이 틀렸다) */
      readonly truth: boolean;
      /** 쌓인 카드를 가져간 좌석 (승리로 끝났으면 null) */
      readonly taker: number | null;
      readonly taken: number;
      readonly playerSeat: number;
    }
  | { readonly ok: false; readonly code: DoubtError };

/** DB-05~DB-08 */
export function doubt(state: DoubtState, seat: number): DoubtOutcome {
  if (isFinished(state)) return { ok: false, code: 'GAME_OVER' };
  if (seat !== state.turn) return { ok: false, code: 'NOT_YOUR_TURN' };
  const last = state.last;
  if (!last) return { ok: false, code: 'INVALID_MOVE' };
  const truth = last.cards.every((c) => rankOf(c) === last.rank);
  const lastEmptied = (state.hands[last.seat]?.length ?? 1) === 0;
  const base = { ...state, doubts: state.doubts + 1, doubtsCorrect: state.doubtsCorrect + (truth ? 0 : 1) };
  if (truth && lastEmptied) {
    // DB-08: 마지막 카드가 사실이었으면 낸 사람 승리
    return {
      ok: true,
      revealed: last.cards,
      truth,
      taker: null,
      taken: 0,
      playerSeat: last.seat,
      state: { ...base, winner: last.seat, turn: last.seat },
    };
  }
  const taker = truth ? seat : last.seat;
  const hands = state.hands.map((h, i) => (i === taker ? [...h, ...state.pile] : h));
  return {
    ok: true,
    revealed: last.cards,
    truth,
    taker,
    taken: state.pile.length,
    playerSeat: last.seat,
    // DB-07: 쌓인 카드는 비고 의심한 사람이 다음 차례 (숫자는 이미 한 칸 갔다)
    state: { ...base, hands, pile: [], last: null, turn: seat },
  };
}

export type AcceptOutcome =
  | { readonly ok: true; readonly state: DoubtState; readonly winner: number }
  | { readonly ok: false; readonly code: DoubtError };

/** DB-08, DB-09: 패를 다 낸 사람을 인정하면 그 사람이 승리한다 */
export function accept(state: DoubtState, seat: number): AcceptOutcome {
  if (isFinished(state)) return { ok: false, code: 'GAME_OVER' };
  if (seat !== state.turn) return { ok: false, code: 'NOT_YOUR_TURN' };
  if (!mustDecide(state) || !state.last) return { ok: false, code: 'INVALID_MOVE' };
  const winner = state.last.seat;
  return { ok: true, winner, state: { ...state, winner, turn: winner } };
}

/** DB-12: 승자 1위, 나머지는 남은 패가 적은 순 (같은 장수는 공동 순위) */
export function finalRanks(s: DoubtState): number[] {
  return s.hands.map((h, seat) =>
    seat === s.winner ? 1 : 1 + s.hands.filter((o, i) => i === s.winner || o.length < h.length).length,
  );
}

/** DB-13: 시간 초과 때 대신 낼 카드. 말해야 하는 숫자의 카드가 있으면 그중 1장, 없으면 무작위 1장 */
export function autoCards(hand: readonly Card[], rank: Rank, roll01: number): Card[] {
  if (hand.length === 0) return [];
  const match = hand.filter((c) => rankOf(c) === rank);
  const pool = match.length > 0 ? match : hand;
  return [pool[Math.min(pool.length - 1, Math.floor(roll01 * pool.length))] as Card];
}
