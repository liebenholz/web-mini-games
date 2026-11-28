/**
 * 도둑잡기 룰 (docs/specs/thief.md TF-01~TF-16). 순수 함수만 둔다.
 * 섞기는 서버가 하고(원칙 5), 여기서는 섞는 함수를 인자로 받는다 (원칙 3).
 * 카드 표기: 모양(S H D C) + 숫자(A 2~10 J Q K). 조커는 JK
 */
export const SUITS = ['S', 'H', 'D', 'C'] as const;
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'] as const;
export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
export type Card = string;
export const JOKER = 'JK';

/** TF-01: 52장 + 조커 1장. 섞지 않은 순서 */
export function fullDeck(): Card[] {
  const cards: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) cards.push(`${s}${r}`);
  cards.push(JOKER);
  return cards;
}

export const DECK_SIZE = 53;

export const isJoker = (card: Card): boolean => card === JOKER;

export function rankOf(card: Card): Rank | null {
  if (isJoker(card)) return null;
  const r = card.slice(1);
  return RANKS.find((x) => x === r) ?? null;
}

export function suitOf(card: Card): Suit | null {
  if (isJoker(card)) return null;
  return SUITS.find((s) => s === card[0]) ?? null;
}

export type Shuffle = (cards: readonly Card[]) => Card[];

/** TF-03: 패에서 짝을 모두 낸다. 같은 숫자 3장이면 1장, 4장이면 0장이 남는다. 조커는 짝이 없다 */
export function removePairs(hand: readonly Card[]): { hand: Card[]; pairs: Rank[] } {
  const byRank = new Map<Rank, Card[]>();
  const rest: Card[] = [];
  for (const c of hand) {
    const r = rankOf(c);
    if (r === null) {
      rest.push(c);
      continue;
    }
    const list = byRank.get(r) ?? [];
    list.push(c);
    byRank.set(r, list);
  }
  const pairs: Rank[] = [];
  const kept: Card[] = [];
  for (const [r, list] of byRank) {
    for (let i = 0; i + 1 < list.length; i += 2) pairs.push(r);
    if (list.length % 2 === 1) kept.push(list[list.length - 1] as Card);
  }
  // 원래 패 순서를 최대한 지킨다
  const keep = new Set(kept);
  return { hand: hand.filter((c) => isJoker(c) || keep.has(c)), pairs };
}

export interface ThiefState {
  readonly players: number;
  readonly hands: readonly (readonly Card[])[];
  /** 패를 다 낸 사람 (안전) */
  readonly out: readonly boolean[];
  /** 빠진 순서대로 좌석 */
  readonly outOrder: readonly number[];
  /** 내려놓은 짝의 숫자 (공개 정보) */
  readonly pairs: readonly Rank[];
  /** 지금 뽑을 차례인 좌석 (처음 짝 내기 단계에서는 첫 차례가 될 좌석) */
  readonly turn: number;
  readonly draws: number;
  /** TF-03: 처음 짝 내기 단계. 모두가 동시에 자기 패의 짝을 직접 내려놓는다 */
  readonly setup: boolean;
  /** TF-07: 뽑은 뒤 짝을 직접 내야 하는 좌석. 없으면 null (뽑기 차례) */
  readonly pending: number | null;
}

const nextActive = (out: readonly boolean[], from: number): number => {
  const n = out.length;
  for (let i = 1; i <= n; i += 1) {
    const s = (from + i) % n;
    if (!out[s]) return s;
  }
  return -1;
};

export const activeCount = (s: ThiefState): number => s.out.filter((o) => !o).length;

/** TF-10 (처음 짝 내기 중에는 끝난 판이 아니다) */
export const isFinished = (s: ThiefState): boolean => !s.setup && activeCount(s) <= 1;

/** 끝난 뒤 조커를 든 사람(당첨). 아직 안 끝났으면 null */
export function loserSeat(s: ThiefState): number | null {
  if (!isFinished(s)) return null;
  const seat = s.out.findIndex((o) => !o);
  return seat >= 0 ? seat : null;
}

/** TF-02: 나누기만 한다. 짝은 아직 안 낸 상태(처음 짝 내기 단계)다. deck은 서버가 섞은 53장 */
export function dealThief(deck: readonly Card[], players: number, firstSeat: number): ThiefState {
  if (players < 2 || firstSeat < 0 || firstSeat >= players || deck.length !== DECK_SIZE)
    throw new Error('bad setup');
  const dealt: Card[][] = Array.from({ length: players }, () => []);
  deck.forEach((c, i) => dealt[(firstSeat + i) % players]?.push(c));
  return {
    players,
    hands: dealt,
    out: dealt.map(() => false),
    outOrder: [],
    pairs: [],
    turn: firstSeat,
    draws: 0,
    setup: true,
    pending: null,
  };
}

/** 패에 짝으로 낼 수 있는 숫자들 (같은 숫자 2장 이상) */
export function pairableRanks(hand: readonly Card[]): Rank[] {
  const count = new Map<Rank, number>();
  for (const c of hand) {
    const r = rankOf(c);
    if (r !== null) count.set(r, (count.get(r) ?? 0) + 1);
  }
  return RANKS.filter((r) => (count.get(r) ?? 0) >= 2);
}

export const hasPair = (hand: readonly Card[]): boolean => pairableRanks(hand).length > 0;

/** 그 숫자(없으면 맨 앞의 짝 숫자)의 카드 두 장. 없으면 null */
export function findPair(hand: readonly Card[], rank?: Rank): [Card, Card] | null {
  const r = rank ?? pairableRanks(hand)[0];
  if (!r) return null;
  const same = hand.filter((c) => rankOf(c) === r);
  return same.length >= 2 ? [same[0] as Card, same[1] as Card] : null;
}

export type ThiefError = 'NOT_YOUR_TURN' | 'INVALID_MOVE' | 'INVALID_STATE' | 'GAME_OVER';

export type PairOutcome =
  | {
      readonly ok: true;
      readonly state: ThiefState;
      readonly rank: Rank;
      /** 처음 짝 내기 단계에서 이 사람이 더 낼 짝이 남았는지 */
      readonly morePairs: boolean;
      /** 짝을 내고 패가 0장이 돼 빠졌는지 (뽑은 뒤 짝 내기에서만) */
      readonly out: boolean;
    }
  | { readonly ok: false; readonly code: ThiefError };

/** 두 장이 내 패에 있는 같은 숫자의 서로 다른 카드인지 */
function validPair(hand: readonly Card[], cards: unknown): [Card, Card] | null {
  if (!Array.isArray(cards) || cards.length !== 2) return null;
  const [a, b] = cards as unknown[];
  if (typeof a !== 'string' || typeof b !== 'string' || a === b) return null;
  if (!hand.includes(a) || !hand.includes(b)) return null;
  const ra = rankOf(a);
  return ra !== null && ra === rankOf(b) ? [a, b] : null;
}

/**
 * TF-03, TF-07: 짝 두 장을 직접 내려놓는다 (공개).
 * 처음 짝 내기 단계에서는 누구나 언제든, 뽑은 뒤에는 뽑은 사람이 한 번 낸다
 */
export function discardPair(state: ThiefState, seat: number, cards: unknown): PairOutcome {
  if (isFinished(state)) return { ok: false, code: 'GAME_OVER' };
  const hand = state.hands[seat] ?? [];
  if (state.setup) {
    if (state.out[seat] === true) return { ok: false, code: 'INVALID_STATE' };
  } else {
    if (state.pending === null) return { ok: false, code: 'INVALID_STATE' };
    if (state.pending !== seat) return { ok: false, code: 'NOT_YOUR_TURN' };
  }
  const pair = validPair(hand, cards);
  if (!pair) return { ok: false, code: 'INVALID_MOVE' };
  const rank = rankOf(pair[0]) as Rank;
  const nextHand = hand.filter((c) => c !== pair[0] && c !== pair[1]);
  const hands = state.hands.map((h, i) => (i === seat ? nextHand : h));
  const pairs = [...state.pairs, rank];
  if (state.setup)
    return {
      ok: true,
      state: { ...state, hands, pairs },
      rank,
      morePairs: hasPair(nextHand),
      out: false,
    };
  const out = nextHand.length === 0;
  const outFlags = state.out.map((o, i) => o || (i === seat && out));
  const finished = outFlags.filter((o) => !o).length <= 1;
  return {
    ok: true,
    state: {
      ...state,
      hands,
      pairs,
      out: outFlags,
      outOrder: out ? [...state.outOrder, seat] : state.outOrder,
      turn: finished ? seat : nextActive(outFlags, seat),
      pending: null,
    },
    rank,
    morePairs: false,
    out,
  };
}

/** TF-03: 시간 초과나 "자동으로 내기": 그 사람 패의 남은 짝을 모두 낸다 (처음 짝 내기 단계) */
export function autoPairs(state: ThiefState, seat: number): { state: ThiefState; ranks: Rank[] } | null {
  if (!state.setup || state.out[seat] === true) return null;
  const r = removePairs(state.hands[seat] ?? []);
  return {
    state: {
      ...state,
      hands: state.hands.map((h, i) => (i === seat ? r.hand : h)),
      pairs: [...state.pairs, ...r.pairs],
    },
    ranks: r.pairs,
  };
}

/** TF-03: 처음 짝 내기가 끝나 뽑기를 시작한다. 패가 0장이 된 사람은 처음부터 빠진 상태 */
export function startPlay(state: ThiefState): ThiefState {
  const out = state.hands.map((h) => h.length === 0);
  const outOrder = out.flatMap((o, seat) => (o ? [seat] : []));
  const first = state.turn;
  const turn = out[first] ? nextActive(out, first) : first;
  return { ...state, out, outOrder, turn, setup: false, pending: null };
}

/** 첫 짝을 서버가 대신 내고 바로 시작하는 상태 (봇 모의 대국, 시간 초과 뒤 일괄 처리용) */
export function createThief(deck: readonly Card[], players: number, firstSeat: number): ThiefState {
  let s = dealThief(deck, players, firstSeat);
  for (let seat = 0; seat < players; seat += 1) s = autoPairs(s, seat)?.state ?? s;
  return startPlay(s);
}

/** 뽑을 대상: 차례인 사람의 다음 사람 중 패가 남은 사람 (TF-05) */
export function targetOf(s: ThiefState, seat: number): number {
  return nextActive(s.out, seat);
}

export interface DrawOk {
  readonly ok: true;
  readonly state: ThiefState;
  readonly target: number;
  /** 뽑은 카드 (뽑은 사람에게만 알린다) */
  readonly card: Card;
  /** 뽑은 카드로 내 패에 짝이 생겨 직접 내야 하는지 (TF-07). 아니면 바로 다음 차례 */
  readonly pending: boolean;
  /**
   * 뽑는 순간 판이 끝나 짝을 서버가 대신 내려놓았다면 그 숫자 (남은 한 명의 패가 조커 한 장이 되게, TF-10).
   * 아니면 null
   */
  readonly matched: Rank | null;
  readonly targetOut: boolean;
}
export type DrawOutcome = DrawOk | { readonly ok: false; readonly code: ThiefError };

/**
 * TF-05~TF-07: 다음 사람의 index번째 카드를 뽑아 내 패에 더한다. 양쪽 패는 섞는다 (TF-06).
 * 뽑은 카드로 짝이 생기면 pending이고, 짝을 직접 낼 때까지(discardPair) 차례가 넘어가지 않는다
 */
export function draw(state: ThiefState, seat: number, index: unknown, shuffle: Shuffle): DrawOutcome {
  if (isFinished(state)) return { ok: false, code: 'GAME_OVER' };
  if (state.setup || state.pending !== null) return { ok: false, code: 'INVALID_STATE' };
  if (seat !== state.turn) return { ok: false, code: 'NOT_YOUR_TURN' };
  const target = targetOf(state, seat);
  const targetHand = state.hands[target] ?? [];
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= targetHand.length)
    return { ok: false, code: 'INVALID_MOVE' };
  const card = targetHand[index] as Card;
  const targetRest = targetHand.filter((_, i) => i !== index);
  const mine = state.hands[seat] ?? [];
  const rank = rankOf(card);
  const canPair = rank !== null && mine.some((c) => rankOf(c) === rank);
  const targetOut = targetRest.length === 0;
  const out = state.out.map((o, i) => o || (i === target && targetOut));
  const outOrder = [...state.outOrder, ...(targetOut ? [target] : [])];
  const finished = out.filter((o) => !o).length <= 1;
  let mineNext = [...mine, card];
  let pairs = state.pairs;
  let matched: Rank | null = null;
  if (canPair && finished) {
    // 이제 남은 사람은 뽑은 사람 하나뿐이다. 짝은 대신 내려놓아 남는 패가 조커 한 장이 되게 한다
    const pair = findPair(mineNext, rank as Rank);
    if (pair) mineNext = mineNext.filter((c) => c !== pair[0] && c !== pair[1]);
    pairs = [...pairs, rank as Rank];
    matched = rank;
  }
  const pending = canPair && !finished;
  const hands = state.hands.map((h, i) =>
    i === seat ? shuffle(mineNext) : i === target ? shuffle(targetRest) : h,
  );
  const next: ThiefState = {
    ...state,
    hands,
    out,
    outOrder,
    pairs,
    turn: pending ? seat : finished ? seat : nextActive(out, seat),
    draws: state.draws + 1,
    pending: pending ? seat : null,
  };
  return { ok: true, state: next, target, card, pending, matched, targetOut };
}

/** 뽑고, 짝이 생기면 서버가 대신 내려놓는다 (시간 초과, 봇, 모의 대국용) */
export function drawAndPair(
  state: ThiefState,
  seat: number,
  index: unknown,
  shuffle: Shuffle,
):
  | { ok: true; state: ThiefState; target: number; card: Card; matched: Rank | null }
  | { ok: false; code: ThiefError } {
  const r = draw(state, seat, index, shuffle);
  if (!r.ok) return r;
  if (!r.pending) return { ok: true, state: r.state, target: r.target, card: r.card, matched: r.matched };
  const hand = r.state.hands[seat] ?? [];
  const pair = findPair(hand, rankOf(r.card) as Rank);
  const d = discardPair(r.state, seat, pair);
  if (!d.ok) return d;
  return { ok: true, state: d.state, target: r.target, card: r.card, matched: d.rank };
}

/** TF-11: 순위. 당첨 = 2위, 나머지 = 1위 (파티 게임 공통) */
export function finalRanks(s: ThiefState): number[] {
  const loser = loserSeat(s);
  return s.out.map((_, seat) => (seat === loser ? 2 : 1));
}
