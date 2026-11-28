import { describe, expect, it } from 'vitest';
import { thief } from '../src/index.js';

const {
  fullDeck,
  createThief,
  dealThief,
  draw,
  drawAndPair,
  discardPair,
  autoPairs,
  startPlay,
  pairableRanks,
  findPair,
  removePairs,
  isFinished,
  loserSeat,
  finalRanks,
  thiefBotIndex,
  JOKER,
} = thief;

function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return s / 4294967296;
  };
}
function shuffler(seed: number): thief.Shuffle {
  const r = lcg(seed);
  return (cards) => {
    const a = [...cards];
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(r() * (i + 1));
      [a[i], a[j]] = [a[j] as string, a[i] as string];
    }
    return a;
  };
}
const identity: thief.Shuffle = (c) => [...c];

describe('도둑잡기 카드와 나누기 (TF-01~TF-03)', () => {
  it('TA-01: 53장, 조커 1장, 나누면 모든 카드가 한 번씩 (인원 2~6)', () => {
    const deck = fullDeck();
    expect(deck).toHaveLength(53);
    expect(new Set(deck).size).toBe(53);
    expect(deck.filter((c) => c === JOKER)).toHaveLength(1);
    for (let n = 2; n <= 6; n += 1) {
      const dealt = shuffler(n)(deck);
      const s = createThief(dealt, n, n - 1);
      // 첫 짝을 내기 전의 장수: 나눈 뒤 패 + 내려놓은 짝 × 2 = 53
      const left = s.hands.reduce((a, h) => a + h.length, 0);
      expect(left + s.pairs.length * 2).toBe(53);
      // 첫 짝 내기 뒤 남은 장수는 홀수 (조커가 짝이 없으므로)
      expect(left % 2).toBe(1);
      const sizes = Array.from({ length: n }, (_, seat) => {
        let c = 0;
        for (let i = 0; i < 53; i += 1) if ((n - 1 + i) % n === seat) c += 1;
        return c;
      });
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
    }
  });

  it('TA-02: 같은 숫자 2, 3, 4장일 때 낸 짝과 남은 장수, 조커는 안 낸다', () => {
    expect(removePairs(['S7', 'H7'])).toEqual({ hand: [], pairs: ['7'] });
    const three = removePairs(['S7', 'H7', 'D7', 'C2']);
    expect(three.pairs).toEqual(['7']);
    expect(three.hand).toHaveLength(2);
    expect(three.hand).toContain('C2');
    const four = removePairs(['S7', 'H7', 'D7', 'C7', JOKER]);
    expect(four.pairs).toEqual(['7', '7']);
    expect(four.hand).toEqual([JOKER]);
  });

  it('시작에서 패를 다 낸 사람은 처음부터 빠진 상태이고 차례는 패가 남은 사람', () => {
    // 2명: 0번 패는 짝만, 1번은 조커 포함. 직접 만든 53장 배열 대신 deal 결과를 검증한다
    for (let seed = 1; seed < 200; seed += 1) {
      const s = createThief(shuffler(seed)(fullDeck()), 4, seed % 4);
      expect(s.out.every((o, i) => o === (s.hands[i]?.length === 0))).toBe(true);
      expect(s.out[s.turn]).toBe(false);
    }
  });
});

describe('도둑잡기 처음 짝 내기 (TF-03, TF-15)', () => {
  const deal = (n = 4, seed = 3) => dealThief(shuffler(seed)(fullDeck()), n, seed % n);

  it('TA-12: 나누기만 하고 짝은 아직 안 낸다. 53장이 모두 패에 있고 끝난 판이 아니다', () => {
    const s = deal();
    expect(s.setup).toBe(true);
    expect(s.pairs).toEqual([]);
    expect(s.hands.reduce((a, h) => a + h.length, 0)).toBe(53);
    expect(isFinished(s)).toBe(false);
    expect(draw(s, s.turn, 0, identity)).toEqual({ ok: false, code: 'INVALID_STATE' });
  });

  it('TA-13: 같은 숫자 두 장을 직접 내고, 더 낼 짝이 남았는지 알려 준다', () => {
    const s: thief.ThiefState = {
      ...deal(2, 1),
      hands: [
        ['S3', 'H3', 'S4', 'H4', 'D4', JOKER],
        ['C9', 'D9'],
      ],
    };
    expect(pairableRanks(s.hands[0] ?? [])).toEqual(['3', '4']);
    expect(findPair(s.hands[0] ?? [])).toEqual(['S3', 'H3']);
    expect(findPair(s.hands[0] ?? [], '4')).toEqual(['S4', 'H4']);
    const a = discardPair(s, 0, ['S3', 'H3']);
    if (!a.ok) throw new Error(a.code);
    expect(a.morePairs).toBe(true);
    expect(a.state.pairs).toEqual(['3']);
    const b = discardPair(a.state, 0, ['H4', 'D4']);
    if (!b.ok) throw new Error(b.code);
    expect(b.morePairs).toBe(false);
    expect(b.state.hands[0]).toEqual(['S4', JOKER]);
    // 다른 숫자, 조커, 패에 없는 카드는 거부. 이미 낸 카드를 또 낼 수 없다
    expect(discardPair(s, 0, ['S3', 'S4'])).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(discardPair(s, 0, [JOKER, 'S3'])).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(discardPair(a.state, 0, ['S3', 'H3'])).toEqual({ ok: false, code: 'INVALID_MOVE' });
    // 다른 사람의 패는 못 낸다
    expect(discardPair(s, 1, ['S3', 'H3'])).toEqual({ ok: false, code: 'INVALID_MOVE' });
  });

  it('TA-14: 자동으로 내면 남은 짝이 모두 내려가고(3장이면 1장 남김), 시작하면 빈 패는 빠진다', () => {
    const s: thief.ThiefState = {
      ...deal(3, 2),
      hands: [
        ['S3', 'H3', 'D3', 'S4', 'H4'],
        ['C9', 'D9'],
        ['C2', JOKER, 'D5'],
      ],
      turn: 1,
    };
    const a = autoPairs(s, 0);
    if (!a) throw new Error('no auto');
    expect(a.ranks.sort()).toEqual(['3', '4']);
    expect(a.state.hands[0]).toHaveLength(1);
    const b = autoPairs(a.state, 1);
    if (!b) throw new Error('no auto');
    const play = startPlay(b.state);
    expect(play.setup).toBe(false);
    expect(play.out).toEqual([false, true, false]);
    expect(play.outOrder).toEqual([1]);
    // 첫 차례가 빠졌으면 다음 사람이 차례
    expect(play.turn).toBe(2);
    expect(autoPairs(play, 0)).toBeNull();
  });
});

describe('도둑잡기 뽑기 (TF-05~TF-09)', () => {
  /** 손으로 만든 상태 */
  const make = (hands: string[][], turn = 0): thief.ThiefState => ({
    players: hands.length,
    hands,
    out: hands.map((h) => h.length === 0),
    outOrder: [],
    pairs: [],
    turn,
    draws: 0,
    setup: false,
    pending: null,
  });

  it('TA-03: 범위 검사와 차례 검사, 상태는 그대로', () => {
    const s = make([
      ['S3', JOKER],
      ['H3', 'H5', 'D5'],
    ]);
    for (const bad of [-1, 3, 1.5, '0', null])
      expect(draw(s, 0, bad, identity)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    expect(draw(s, 1, 0, identity)).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
  });

  it('TA-04: 짝이 맞으면 내려놓을 때까지 차례가 그대로이고, 안 맞으면 패가 1장 늘어 바로 다음 차례', () => {
    const s = make([
      ['S3', 'S9', JOKER],
      ['H3', 'H5'],
    ]);
    const hit = draw(s, 0, 0, identity);
    if (!hit.ok) throw new Error(hit.code);
    expect(hit.card).toBe('H3');
    expect(hit.pending).toBe(true);
    expect(hit.matched).toBeNull();
    expect(hit.state.pending).toBe(0);
    expect(hit.state.turn).toBe(0);
    expect(hit.state.hands[0]).toHaveLength(4);
    expect(hit.state.hands[0]).toContain('H3');
    expect(hit.state.pairs).toEqual([]);
    const miss = draw(s, 0, 1, identity);
    if (!miss.ok) throw new Error(miss.code);
    expect(miss.pending).toBe(false);
    expect(miss.state.pending).toBeNull();
    expect(miss.state.turn).toBe(1);
    expect(miss.state.hands[0]).toHaveLength(4);
    expect(miss.state.hands[0]).toContain('H5');
    expect(miss.state.pairs).toEqual([]);
  });

  it('TA-11: 뽑은 뒤 짝을 직접 낸다. 뽑은 사람만, 같은 숫자 두 장만, 낸 뒤 차례가 넘어간다', () => {
    const s = make([
      ['S3', 'S9', JOKER],
      ['H3', 'H5', 'D8'],
    ]);
    const hit = draw(s, 0, 0, identity);
    if (!hit.ok) throw new Error(hit.code);
    const st = hit.state;
    // 뽑는 사람은 짝을 내기 전에 또 뽑을 수 없다
    expect(draw(st, 0, 0, identity)).toEqual({ ok: false, code: 'INVALID_STATE' });
    // 짝을 낼 자리가 아닌 사람
    expect(discardPair(st, 1, ['H5', 'D8'])).toEqual({ ok: false, code: 'NOT_YOUR_TURN' });
    // 잘못된 카드: 숫자가 다름, 같은 카드 두 번, 패에 없음, 조커, 장수 틀림
    for (const bad of [['S3', 'S9'], ['S3', 'S3'], ['S3', 'C3'], [JOKER, 'S9'], ['S3'], 'S3H3', null])
      expect(discardPair(st, 0, bad)).toEqual({ ok: false, code: 'INVALID_MOVE' });
    const ok = discardPair(st, 0, ['H3', 'S3']);
    if (!ok.ok) throw new Error(ok.code);
    expect(ok.rank).toBe('3');
    expect(ok.out).toBe(false);
    expect(ok.state.hands[0]).toEqual(['S9', JOKER]);
    expect(ok.state.pairs).toEqual(['3']);
    expect(ok.state.pending).toBeNull();
    expect(ok.state.turn).toBe(1);
    // 낸 뒤에는 더 낼 수 없다
    expect(discardPair(ok.state, 0, ['S9', JOKER])).toEqual({ ok: false, code: 'INVALID_STATE' });
  });

  it('TA-03: 뽑은 뒤 양쪽 패에 섞기가 적용된다', () => {
    const s = make([
      ['S3', 'S9', JOKER],
      ['H3', 'H5', 'D8'],
    ]);
    const rev: thief.Shuffle = (c) => [...c].reverse();
    const r = draw(s, 0, 1, rev);
    if (!r.ok) throw new Error(r.code);
    expect(r.state.hands[0]).toEqual(['H5', JOKER, 'S9', 'S3']);
    expect(r.state.hands[1]).toEqual(['D8', 'H3']);
  });

  it('TA-05: 마지막 카드를 빼앗긴 사람도 빠지고, 다음 차례는 빠진 사람을 건너뛴다', () => {
    // 4명. 1번은 카드 1장, 0번이 뽑으면 1번이 빠진다. 다음 차례는 0번 다음 사람(1번)은 빠졌으니 2번
    const s = make([['S3', 'S4', JOKER], ['H9'], ['S5', 'H5', 'D2'], ['D9', 'D2', 'C4']], 0);
    const r = draw(s, 0, 0, identity);
    if (!r.ok) throw new Error(r.code);
    expect(r.targetOut).toBe(true);
    expect(r.state.out[1]).toBe(true);
    expect(r.state.outOrder).toEqual([1]);
    expect(r.state.turn).toBe(2);
    // 2번은 3번에게서 뽑는다
    expect(thief.targetOf(r.state, 2)).toBe(3);
    // 3번 다음 대상은 0번 (1번 건너뜀)
    expect(thief.targetOf(r.state, 3)).toBe(0);
  });

  it('뽑는 순간 마지막 한 명이 되면 짝은 서버가 대신 내려놓아 조커 한 장만 남는다 (TF-10)', () => {
    const s = make([['S3', JOKER], ['H3']]);
    const r = draw(s, 0, 0, identity);
    if (!r.ok) throw new Error(r.code);
    expect(r.targetOut).toBe(true);
    expect(r.pending).toBe(false);
    expect(r.matched).toBe('3');
    expect(r.state.hands[0]).toEqual([JOKER]);
    expect(r.state.pairs).toEqual(['3']);
    expect(isFinished(r.state)).toBe(true);
    expect(loserSeat(r.state)).toBe(0);
    expect(finalRanks(r.state)).toEqual([2, 1]);
    expect(draw(r.state, 0, 0, identity)).toEqual({ ok: false, code: 'GAME_OVER' });
  });

  it('TF-08: 짝을 내고 0장이 되면 빠진다', () => {
    const s = make([['S3'], ['H3', JOKER, 'D4'], ['C4']], 0);
    const r = draw(s, 0, 0, identity);
    if (!r.ok) throw new Error(r.code);
    expect(r.pending).toBe(true);
    const d = discardPair(r.state, 0, ['S3', 'H3']);
    if (!d.ok) throw new Error(d.code);
    expect(d.out).toBe(true);
    expect(d.state.out).toEqual([true, false, false]);
    expect(d.state.outOrder).toEqual([0]);
    expect(d.state.turn).toBe(1);
  });

  it('남은 둘 중 뽑은 사람이 짝을 내 빠지면 끝나고 상대가 당첨', () => {
    const s = make([['S3'], ['H3', JOKER, 'D4']], 0);
    // 0번(1장)이 1번의 H3을 뽑으면 0번 패 S3,H3 → 짝, 1번은 그대로 2장 남음
    const r = draw(s, 0, 0, identity);
    if (!r.ok) throw new Error(r.code);
    const d = discardPair(r.state, 0, ['S3', 'H3']);
    if (!d.ok) throw new Error(d.code);
    expect(d.out).toBe(true);
    expect(isFinished(d.state)).toBe(true);
    expect(loserSeat(d.state)).toBe(1);
  });

  it('TA-10: 2명 시작과 조커를 뽑은 경우는 계속된다', () => {
    const s = make([['S3', JOKER], ['H3']], 1);
    const r = draw(s, 1, 1, identity);
    if (!r.ok) throw new Error(r.code);
    // 1번이 0번의 조커를 뽑는다: 1번 패 H3 + 조커, 0번 패 S3
    expect(r.matched).toBeNull();
    expect(r.state.hands[1]).toHaveLength(2);
    expect(r.state.turn).toBe(0);
    expect(isFinished(r.state)).toBe(false);
  });
});

describe('도둑잡기 끝까지 (TF-10, TF-13)', () => {
  it('TA-06, TA-09: 봇끼리 1,000판 모두 끝나고, 마지막 한 명은 조커 한 장만 든다', () => {
    const roll = lcg(99);
    for (let game = 0; game < 1000; game += 1) {
      const players = 2 + (game % 5);
      const sh = shuffler(game + 1);
      let s = createThief(sh(fullDeck()), players, game % players);
      let guard = 0;
      while (!isFinished(s) && guard < 500) {
        const target = thief.targetOf(s, s.turn);
        const idx = thiefBotIndex(s.hands[target]?.length ?? 0, roll());
        const r = drawAndPair(s, s.turn, idx, sh);
        if (!r.ok) throw new Error(r.code);
        s = r.state;
        guard += 1;
      }
      expect(isFinished(s)).toBe(true);
      const loser = loserSeat(s);
      expect(loser).not.toBeNull();
      expect(s.hands[loser as number]).toEqual([JOKER]);
      expect(s.hands.filter((h) => h.length > 0)).toHaveLength(1);
      // 모든 카드가 한 번씩: 남은 1장 + 내려놓은 짝 × 2
      expect(1 + s.pairs.length * 2).toBe(53);
    }
  });

  it('봇 위치는 범위 안', () => {
    expect(thiefBotIndex(5, 0)).toBe(0);
    expect(thiefBotIndex(5, 0.999999)).toBe(4);
    expect(thiefBotIndex(0, 0.5)).toBe(0);
  });
});

describe('도둑잡기 옵션 (3장)', () => {
  it('기본값 4명, 15초, 봇 채우기, 비공개. 2~6명, 10/15/30초만 허용', () => {
    expect(thief.DEFAULT_THIEF_OPTIONS).toEqual({
      maxPlayers: 4,
      turnSeconds: 15,
      fillWithBots: true,
      isPrivate: true,
    });
    expect(thief.parseThiefOptions({ maxPlayers: 7 })).toMatchObject({ ok: false, field: 'maxPlayers' });
    expect(thief.parseThiefOptions({ maxPlayers: 1 })).toMatchObject({ ok: false, field: 'maxPlayers' });
    expect(thief.parseThiefOptions({ maxPlayers: 6 })).toMatchObject({ ok: true });
    expect(thief.parseThiefOptions({ turnSeconds: 20 })).toMatchObject({ ok: false, field: 'turnSeconds' });
    expect(thief.parseThiefOptions({ isPrivate: 1 })).toMatchObject({ ok: false, field: 'isPrivate' });
    expect(thief.parseThiefOptions({ turnSeconds: 30, foo: 1 })).toEqual({
      ok: true,
      options: { ...thief.DEFAULT_THIEF_OPTIONS, turnSeconds: 30 },
    });
  });
});
