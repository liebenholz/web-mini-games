import { describe, expect, it } from 'vitest';
import { doubt } from '../src/index.js';

const {
  fullDeck,
  createDoubt,
  play,
  accept,
  requiredRank,
  canDoubt,
  mustDecide,
  finalRanks,
  autoCards,
  botAct,
} = doubt;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}
function shuffled(seed: number): string[] {
  const r = lcg(seed);
  const a = fullDeck();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j] as string, a[i] as string];
  }
  return a;
}

/** 손으로 만든 상태 */
const make = (hands: string[][], turn = 0, rankIdx = 0): doubt.DoubtState => ({
  players: hands.length,
  hands,
  pile: [],
  last: null,
  turn,
  rankIdx,
  winner: null,
  plays: 0,
  doubts: 0,
  doubtsCorrect: 0,
});

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};

describe('다우트 카드와 나누기 (DB-01, DB-02)', () => {
  it('DA-01: 52장, 중복 없음, 나누면 모든 카드가 한 번씩 (인원 2~6)', () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(52);
    expect(new Set(deck).size).toBe(52);
    for (let n = 2; n <= 6; n += 1) {
      const s = createDoubt(shuffled(n), n, n - 1);
      expect(s.hands.flat().sort()).toEqual([...deck].sort());
      const sizes = s.hands.map((h) => h.length);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      expect(s.turn).toBe(n - 1);
    }
  });
});

describe('다우트 숫자와 내기 (DB-03, DB-04)', () => {
  it('DA-02: 숫자가 A부터 K까지 돌고 다시 A로 돌아온다 (의심이 있어도 이어진다)', () => {
    // 패가 모자라지 않게 서로 다른 카드 이름을 넉넉히 쥐여 준다
    const many = (p: string) => Array.from({ length: 20 }, (_, i) => `${p}${i}`);
    let s = make([many('S'), many('H')]);
    const seen: string[] = [];
    for (let i = 0; i < 14; i += 1) {
      seen.push(requiredRank(s));
      const card = (s.hands[s.turn] as string[])[0] as string;
      s = ok(play(s, s.turn, [card])).state;
      // 3번째 차례 뒤에는 의심해서 숫자가 그래도 이어지는지 본다
      if (i === 2) s = ok(doubt.doubt(s, s.turn)).state;
    }
    expect(seen.slice(0, 13)).toEqual(['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']);
    expect(seen[13]).toBe('A');
  });

  it('DA-03: 1~4장만 허용, 중복·없는 카드·0장·5장은 INVALID_MOVE, 낸 카드는 패에서 빠진다', () => {
    const s = make([['S2', 'S3', 'S4', 'S5', 'S6'], ['H2']]);
    for (const bad of [[], ['S2', 'S3', 'S4', 'S5', 'S6'], ['S2', 'S2'], ['H2'], 'S2', [1], null])
      expect(play(s, 0, bad)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(play(s, 1, ['H2'])).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
    const r = ok(play(s, 0, ['S2', 'S3']));
    expect(r.state.hands[0]).toEqual(['S4', 'S5', 'S6']);
    expect(r.state.pile).toEqual(['S2', 'S3']);
    expect(r.count).toBe(2);
    expect(r.rank).toBe('A');
    expect(r.state.turn).toBe(1);
    expect(requiredRank(r.state)).toBe('2');
  });
});

describe('다우트 의심 (DB-05~DB-07, DB-10)', () => {
  it('DA-04: 모두 사실이면 의심한 사람이, 한 장이라도 다르면 낸 사람이 쌓인 카드를 가져간다', () => {
    const base = make([['SA', 'S9', 'S3'], ['H2', 'H5'], ['D7']]);
    const lie = ok(play(base, 0, ['SA', 'S9']));
    const caught = ok(doubt.doubt(lie.state, 1));
    expect(caught.truth).toBe(false);
    expect(caught.revealed).toEqual(['SA', 'S9']);
    expect(caught.taker).toBe(0);
    expect(caught.state.hands[0]).toEqual(['S3', 'SA', 'S9']);
    const honest = ok(play(base, 0, ['SA']));
    const wrong = ok(doubt.doubt(honest.state, 1));
    expect(wrong.truth).toBe(true);
    expect(wrong.taker).toBe(1);
    expect(wrong.state.hands[1]).toEqual(['H2', 'H5', 'SA']);
    expect(wrong.taken).toBe(1);
  });

  it('DA-05: 의심 뒤 쌓인 카드가 비고 의심한 사람이 다음 차례이며 숫자는 한 칸 간다. 쌓인 카드가 없으면 거부', () => {
    const base = make([['SA', 'S9', 'S3'], ['H2', 'H5'], ['D7']]);
    expect(doubt.doubt(base, 0)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(canDoubt(base)).toBe(false);
    const r = ok(play(base, 0, ['SA']));
    expect(canDoubt(r.state)).toBe(true);
    expect(doubt.doubt(r.state, 2)).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
    const d = ok(doubt.doubt(r.state, 1));
    expect(d.state.pile).toEqual([]);
    expect(d.state.last).toBeNull();
    expect(d.state.turn).toBe(1);
    expect(requiredRank(d.state)).toBe('2');
    expect(d.state.doubts).toBe(1);
    expect(d.state.doubtsCorrect).toBe(0);
  });
});

describe('다우트 마지막 카드와 승리 (DB-08, DB-09, DB-12)', () => {
  const lastCard = (card: string) => ok(play(make([[card], ['H2', 'H5'], ['D7', 'D8']]), 0, [card]));

  it('DA-06: 마지막 카드를 낸 뒤 다음 사람은 의심·인정만 가능하다', () => {
    const r = lastCard('SA');
    expect(mustDecide(r.state)).toBe(true);
    expect(play(r.state, 1, ['H2'])).toEqual({ ok: false, code: 'INVALID_MOVE' });
    // 인정하면 낸 사람 승리
    const a = ok(accept(r.state, 1));
    expect(a.winner).toBe(0);
    expect(a.state.winner).toBe(0);
    expect(doubt.isFinished(a.state)).toBe(true);
    expect(play(a.state, 1, ['H2'])).toEqual({ ok: false, code: 'GAME_OVER' });
    // 의심이 틀리면(사실) 낸 사람 승리
    const wrong = ok(doubt.doubt(r.state, 1));
    expect(wrong.truth).toBe(true);
    expect(wrong.taker).toBeNull();
    expect(wrong.state.winner).toBe(0);
  });

  it('DA-06: 마지막 카드가 거짓이고 의심이 맞으면 낸 사람이 쌓인 카드를 가져가고 계속한다', () => {
    const r = lastCard('S9');
    const d = ok(doubt.doubt(r.state, 1));
    expect(d.truth).toBe(false);
    expect(d.taker).toBe(0);
    expect(d.state.winner).toBeNull();
    expect(d.state.hands[0]).toEqual(['S9']);
    expect(d.state.turn).toBe(1);
    expect(d.state.doubtsCorrect).toBe(1);
  });

  it('인정은 마지막 카드가 있을 때만 (DE-05)', () => {
    const r = ok(play(make([['SA', 'S3'], ['H2'], ['D7']]), 0, ['SA']));
    expect(accept(r.state, 1)).toEqual({ ok: false, code: 'INVALID_MOVE' });
  });

  it('DA-07: 순위는 승자 1위, 나머지는 남은 장수 순이고 같은 장수는 공동', () => {
    const s: doubt.DoubtState = { ...make([[], ['H2', 'H5'], ['D7', 'D8'], ['C3', 'C4', 'C5']]), winner: 0 };
    expect(finalRanks(s)).toEqual([1, 2, 2, 4]);
  });
});

describe('다우트 시간 초과와 봇 (DB-13, DB-14)', () => {
  it('시간 초과 대신 낼 카드: 맞는 숫자가 있으면 그중 1장, 없으면 무작위 1장', () => {
    expect(autoCards(['S7', 'H7', 'D9'], '7', 0)).toEqual(['S7']);
    expect(autoCards(['S7', 'H7', 'D9'], '7', 0.99)).toEqual(['H7']);
    expect(autoCards(['S2', 'H3', 'D9'], '7', 0.99)).toEqual(['D9']);
    expect(autoCards([], '7', 0.5)).toEqual([]);
  });

  it('봇: 4장을 넘는 주장은 반드시 의심하고, 있는 카드는 정직하게 낸다', () => {
    const view = {
      hand: ['S7', 'H7', 'D9'],
      rank: '8' as doubt.Rank,
      last: { count: 3, rank: '7' as const, seatHandAfter: 5 },
      mustDecide: false,
    };
    expect(botAct(view, [0.99, 0.5, 0.5])).toEqual({ type: 'doubt' });
    const honest = botAct({ ...view, last: null, rank: '7' as doubt.Rank }, [0.5, 0.99, 0.5]);
    expect(honest).toEqual({ type: 'play', cards: ['S7', 'H7'] });
    const lie = botAct({ ...view, last: null, rank: '8' as doubt.Rank }, [0.5, 0.1, 0.5]);
    expect(lie.type).toBe('play');
    if (lie.type === 'play') expect(lie.cards).toHaveLength(1);
    expect(
      botAct({ ...view, mustDecide: true, last: { count: 1, rank: '7', seatHandAfter: 0 } }, [0.9, 0, 0]),
    ).toEqual({
      type: 'accept',
    });
  });

  it('DA-10: 봇끼리 1,000판 모두 끝나고 합법 수만 둔다', () => {
    const roll = lcg(123);
    for (let game = 0; game < 1000; game += 1) {
      const players = 3 + (game % 4);
      let s = createDoubt(shuffled(game + 1), players, game % players);
      let guard = 0;
      while (!doubt.isFinished(s) && guard < 20000) {
        const lastSeat = s.last?.seat;
        const view = {
          hand: s.hands[s.turn] as string[],
          rank: requiredRank(s),
          last: s.last
            ? {
                count: s.last.count,
                rank: s.last.rank,
                seatHandAfter: s.hands[lastSeat as number]?.length ?? 0,
              }
            : null,
          mustDecide: mustDecide(s),
        };
        const act = botAct(view, [roll(), roll(), roll()]);
        if (act.type === 'doubt') s = ok(doubt.doubt(s, s.turn)).state;
        else if (act.type === 'accept') s = ok(accept(s, s.turn)).state;
        else s = ok(play(s, s.turn, act.cards)).state;
        guard += 1;
      }
      expect(doubt.isFinished(s)).toBe(true);
      expect(s.hands.flat().length + s.pile.length).toBe(52);
      expect(s.hands[s.winner as number]).toHaveLength(0);
    }
  });
});

describe('다우트 2명', () => {
  it('DA-10: 2명이어도 봇끼리 모두 끝난다 (오래 걸릴 수 있다)', () => {
    const roll = lcg(7);
    for (let game = 0; game < 30; game += 1) {
      let s = createDoubt(shuffled(500 + game), 2, game % 2);
      let guard = 0;
      while (!doubt.isFinished(s) && guard < 60000) {
        const view = {
          hand: s.hands[s.turn] as string[],
          rank: requiredRank(s),
          last: s.last
            ? { count: s.last.count, rank: s.last.rank, seatHandAfter: s.hands[s.last.seat]?.length ?? 0 }
            : null,
          mustDecide: mustDecide(s),
        };
        const act = botAct(view, [roll(), roll(), roll()]);
        if (act.type === 'doubt') s = ok(doubt.doubt(s, s.turn)).state;
        else if (act.type === 'accept') s = ok(accept(s, s.turn)).state;
        else s = ok(play(s, s.turn, act.cards)).state;
        guard += 1;
      }
      expect(doubt.isFinished(s)).toBe(true);
    }
  });
});

describe('다우트 옵션 (3장)', () => {
  it('기본값 4명, 30초. 2~6명, 20/30/45초만 허용', () => {
    expect(doubt.DEFAULT_DOUBT_OPTIONS).toEqual({
      maxPlayers: 4,
      turnSeconds: 30,
      fillWithBots: true,
      isPrivate: true,
    });
    expect(doubt.parseDoubtOptions({ maxPlayers: 7 })).toMatchObject({ ok: false, field: 'maxPlayers' });
    expect(doubt.parseDoubtOptions({ turnSeconds: 15 })).toMatchObject({ ok: false, field: 'turnSeconds' });
    expect(doubt.parseDoubtOptions({ isPrivate: 'x' })).toMatchObject({ ok: false, field: 'isPrivate' });
    expect(doubt.parseDoubtOptions({ turnSeconds: 45, foo: 1 })).toEqual({
      ok: true,
      options: { ...doubt.DEFAULT_DOUBT_OPTIONS, turnSeconds: 45 },
    });
  });
});
