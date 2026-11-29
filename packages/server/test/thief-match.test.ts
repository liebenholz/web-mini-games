import { thief } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { ThiefMatch, type ThiefIO, type ThiefRecord } from '../src/games/thief/ThiefMatch.js';
import { toThiefSummary } from '../src/games/thief/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements ThiefIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: ThiefRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: ThiefRecord): void {
    this.records.push(record);
  }
  last(type: string) {
    return [...this.broadcasts].reverse().find((b) => b.type === type)?.payload;
  }
  hand(id: string): string[] {
    const m = [...this.sent].reverse().find((s) => s.to === id && s.type === 'your_hand');
    return (m?.payload.cards as string[]) ?? [];
  }
}

/** 사람 n명이 시작해 처음 짝 내기 단계(PAIRING)까지 간다 */
function pairing(n = 3, options: Partial<thief.ThiefRoomOptions> = {}, seed = 5) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new ThiefMatch(
    'THIEF1',
    { ...thief.DEFAULT_THIEF_OPTIONS, fillWithBots: false, maxPlayers: n, ...options },
    { io, scheduler, rng: createSeededRng(seed), timing: FAST_TIMING },
  );
  const ids = Array.from({ length: n }, (_, i) => {
    const r = match.join(`guest-player-${i}0000`, `사람${i}`);
    if (!r.ok) throw new Error(r.code);
    return r.playerId;
  });
  for (const id of ids.slice(1)) match.handle(id, 'set_ready', { ready: true });
  expect(match.handle(ids[0]!, 'start_game', {})).toEqual({ ok: true });
  scheduler.advance(FAST_TIMING.startCountdownMs);
  return { io, scheduler, match, ids };
}

/** 모두 남은 짝을 자동으로 내서 뽑기(PLAYING)까지 간다 */
function started(n = 3, options: Partial<thief.ThiefRoomOptions> = {}, seed = 5) {
  const g = pairing(n, options, seed);
  for (const id of g.ids) g.match.handle(id, 'auto_pairs', {});
  return g;
}

const cur = (m: ThiefMatch) => m.state.currentTurn;
const targetCount = (m: ThiefMatch) => m.state.players.get(m.state.targetId)!.handCount;
const draw = (m: ThiefMatch, id: string, index: number) =>
  m.handle(id, 'draw', { index, turnId: m.state.turnId });
/** 뽑고, 짝이 생기면 내 패에서 그 짝을 직접 내서 차례를 넘긴다 */
function drawAndPair(g: ReturnType<typeof started>, id: string, index: number) {
  const r = draw(g.match, id, index);
  if (!r.ok || g.match.state.step !== 'pair') return r;
  const pair = thief.findPair(g.io.hand(id), g.match.state.pairRank as thief.Rank);
  return g.match.handle(id, 'pair', { cards: pair, turnId: g.match.state.turnId });
}

describe('도둑잡기 방: 시작과 처음 짝 내기 (TF-01~TF-03, TF-15)', () => {
  it('TA-12: 시작하면 나누기만 하고 짝은 아직 안 낸다. 각자 자기 패만 받는다', () => {
    const g = pairing(4);
    expect(g.match.phase).toBe('PAIRING');
    const players = [...g.match.state.players.values()];
    expect(players.reduce((a, p) => a + p.handCount, 0)).toBe(53);
    expect(g.match.state.pairs.length).toBe(0);
    expect(g.match.state.phaseEndsAt).toBeGreaterThan(0);
    expect(g.io.last('pairing_start')).toMatchObject({ deadline: g.match.state.phaseEndsAt });
    for (const id of g.ids) expect(g.io.hand(id)).toHaveLength(g.match.state.players.get(id)!.handCount);
    expect(g.match.state.currentTurn).toBe('');
  });

  it('TA-13: 짝을 직접 낸다. 같은 숫자 두 장만, 낸 뒤 패가 2장 줄고 숫자가 공개된다', () => {
    const g = pairing(3, {}, 7);
    const id = g.ids.find((x) => thief.hasPair(g.io.hand(x)))!;
    const hand = g.io.hand(id);
    const pair = thief.findPair(hand)!;
    const other = g.ids.find((x) => x !== id)!;
    const diff = hand.find((c) => thief.rankOf(c) !== thief.rankOf(pair[0]))!;
    expect(g.match.handle(id, 'pair', { cards: [pair[0], diff] })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(id, 'pair', { cards: [pair[0]] })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(id, 'pair', { cards: [pair[0], pair[0]] })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(other, 'pair', { cards: pair })).toMatchObject({ code: 'INVALID_MOVE' });
    // 뽑기는 아직 못 한다
    expect(g.match.handle(id, 'draw', { index: 0, turnId: 'x' })).toMatchObject({ code: 'INVALID_STATE' });
    const before = g.match.state.players.get(id)!.handCount;
    expect(g.match.handle(id, 'pair', { cards: pair })).toEqual({ ok: true });
    expect(g.match.state.players.get(id)!.handCount).toBe(before - 2);
    expect(g.io.last('paired')).toMatchObject({ playerId: id, rank: thief.rankOf(pair[0]!), isAuto: false });
    expect(g.match.state.pairs.length).toBe(1);
    expect(g.io.hand(id)).toHaveLength(before - 2);
  });

  it('모두 남은 짝을 다 내면 마감을 기다리지 않고 시작한다', () => {
    const g = pairing(4, {}, 3);
    for (const id of g.ids) expect(g.match.handle(id, 'auto_pairs', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('PLAYING');
    const total = [...g.match.state.players.values()].reduce((a, p) => a + p.handCount, 0);
    expect(total + g.match.state.pairs.length * 2).toBe(53);
    expect(total % 2).toBe(1);
    expect(g.ids).toContain(cur(g.match));
    expect(g.match.state.step).toBe('draw');
  });

  it('마감까지 못 낸 짝은 서버가 대신 내고(isAuto) 시작한다', () => {
    const g = pairing(3, {}, 9);
    g.scheduler.advance(thief.THIEF_PAIRING_SECONDS * FAST_TIMING.msPerTurnSecond);
    expect(g.match.phase).toBe('PLAYING');
    expect(g.io.broadcasts.some((b) => b.type === 'paired' && b.payload.isAuto === true)).toBe(true);
    const total = [...g.match.state.players.values()].reduce((a, p) => a + p.handCount, 0);
    expect(total + g.match.state.pairs.length * 2).toBe(53);
  });

  it('봇 자리는 시작하자마자 짝을 모두 내고, 사람이 끝내면 시작한다', () => {
    const io = new FakeIO();
    const scheduler = new VirtualScheduler();
    const match = new ThiefMatch(
      'THIEF3',
      { ...thief.DEFAULT_THIEF_OPTIONS, maxPlayers: 3, fillWithBots: true },
      { io, scheduler, rng: createSeededRng(4), timing: FAST_TIMING },
    );
    const h = match.join('guest-player-00000', '사람');
    if (!h.ok) throw new Error(h.code);
    match.handle(h.playerId, 'add_bot', {});
    match.handle(h.playerId, 'add_bot', {});
    match.handle(h.playerId, 'start_game', {});
    scheduler.advance(FAST_TIMING.startCountdownMs);
    expect(match.phase).toBe('PAIRING');
    for (const b of [...match.state.players.values()].filter((p) => p.isBot)) expect(b.pairsDone).toBe(true);
    expect(io.broadcasts.some((b) => b.type === 'paired' && b.payload.isBot === true)).toBe(true);
    match.handle(h.playerId, 'auto_pairs', {});
    expect(match.phase).toBe('PLAYING');
  });
});

describe('도둑잡기 방: 뽑은 뒤 짝 내기 (TF-07, TF-16)', () => {
  /** 짝이 생기는 뽑기가 나올 때까지 직접 뽑는다 (시드를 바꿔 가며) */
  function untilPending() {
    for (let seed = 1; seed < 60; seed += 1) {
      const g = started(3, {}, seed);
      for (let i = 0; i < 30 && g.match.phase === 'PLAYING'; i += 1) {
        const id = cur(g.match);
        draw(g.match, id, 0);
        if (g.match.state.step === 'pair') return { g, id };
        if (g.match.phase !== 'PLAYING') break;
      }
    }
    throw new Error('no pending pair found');
  }

  it('뽑은 카드로 짝이 생기면 직접 낼 때까지 차례가 안 넘어가고, 뽑은 카드는 뽑은 사람에게만 알려진다', () => {
    const { g, id } = untilPending();
    expect(cur(g.match)).toBe(id);
    expect(g.match.state.pairRank).not.toBe('');
    const drawn = g.io.last('drawn')!;
    expect(drawn).toMatchObject({ toId: id, pending: true });
    expect(JSON.stringify(drawn)).not.toMatch(/\b(?:[SHDC](?:10|[2-9AJQK])|JK)\b/);
    const mine = g.io.sent.filter((s) => s.type === 'your_draw');
    expect(mine.at(-1)).toMatchObject({ to: id });
    for (const s of mine) expect(g.ids).toContain(s.to);
    // 짝을 내기 전에는 다시 뽑을 수 없고, 다른 사람은 낼 수 없다
    expect(draw(g.match, id, 0)).toMatchObject({ code: 'INVALID_STATE' });
    const other = g.ids.find((x) => x !== id)!;
    expect(
      g.match.handle(other, 'pair', { cards: ['S2', 'H2'], turnId: g.match.state.turnId }),
    ).toMatchObject({
      code: 'NOT_YOUR_TURN',
    });
    // 낼 수 없는 카드, 지난 turnId
    expect(g.match.handle(id, 'pair', { cards: ['ZZ', 'YY'], turnId: g.match.state.turnId })).toMatchObject({
      code: 'INVALID_MOVE',
    });
    expect(g.match.handle(id, 'pair', { cards: thief.findPair(g.io.hand(id)), turnId: 'old' })).toMatchObject(
      {
        code: 'STALE_TURN',
      },
    );
    // 뽑은 카드의 짝을 낸다
    const pair = thief.findPair(g.io.hand(id), g.match.state.pairRank as thief.Rank)!;
    const before = g.match.state.pairs.length;
    expect(g.match.handle(id, 'pair', { cards: pair, turnId: g.match.state.turnId })).toEqual({ ok: true });
    expect(g.match.state.pairs.length).toBe(before + 1);
    expect(g.io.last('paired')).toMatchObject({ playerId: id, isAuto: false });
    if (g.match.phase === 'PLAYING') {
      expect(cur(g.match)).not.toBe(id);
      expect(g.match.state.step).toBe('draw');
    }
  });

  it('짝을 못 내고 시간이 끝나면 서버가 대신 낸다 (같은 차례 마감)', () => {
    const { g, id } = untilPending();
    const before = g.match.state.pairs.length;
    g.scheduler.advance(thief.DEFAULT_THIEF_OPTIONS.turnSeconds * FAST_TIMING.msPerTurnSecond);
    expect(g.match.state.pairs.length).toBe(before + 1);
    expect(g.io.last('paired')).toMatchObject({ playerId: id, isAuto: true });
    if (g.match.phase === 'PLAYING') expect(cur(g.match)).not.toBe(id);
  });
});

describe('도둑잡기 방: 뽑기 (TF-05~TF-09, TE-01~TE-06)', () => {
  it('잘못된 요청은 거부하고 상태를 바꾸지 않는다', () => {
    const g = started(3);
    const a = cur(g.match);
    const b = g.ids.find((x) => x !== a)!;
    expect(draw(g.match, b, 0)).toMatchObject({ code: 'NOT_YOUR_TURN' });
    expect(g.match.handle(a, 'draw', { index: 0, turnId: 'old' })).toMatchObject({ code: 'STALE_TURN' });
    for (const bad of [-1, 99, 0.5, '0'])
      expect(g.match.handle(a, 'draw', { index: bad, turnId: g.match.state.turnId })).toMatchObject({
        code: 'INVALID_MOVE',
      });
    expect(g.match.state.draws).toBe(0);
  });

  it('뽑으면 차례가 넘어가고 turnId가 바뀌며, 같은 차례의 두 번째 입력은 STALE_TURN', () => {
    const g = started(3);
    const a = cur(g.match);
    const turn = g.match.state.turnId;
    const targetBefore = g.match.state.targetId;
    const countBefore = targetCount(g.match);
    expect(drawAndPair(g, a, 0)).toEqual({ ok: true });
    expect(g.match.state.turnId).not.toBe(turn);
    expect(g.match.state.draws).toBe(1);
    expect(g.match.handle(a, 'draw', { index: 0, turnId: turn })).toMatchObject({ code: 'STALE_TURN' });
    // 뽑힌 사람의 패는 한 장 줄었다 (빠졌을 수도 있다)
    expect(g.match.state.players.get(targetBefore)!.handCount).toBe(countBefore - 1);
    expect(g.io.last('drawn')).toMatchObject({ fromId: targetBefore, toId: a, isAuto: false });
  });
});

describe('도둑잡기 방: 숨긴 정보 (원칙 4, TA-08)', () => {
  it('브로드캐스트와 공유 상태에는 카드 번호가 없고, 남에게 보낸 패는 없다', () => {
    const g = started(4, {}, 11);
    for (let i = 0; i < 12 && g.match.phase === 'PLAYING'; i += 1) drawAndPair(g, cur(g.match), 0);
    const cardLike = /\b(?:[SHDC](?:10|[2-9AJQK])|JK)\b/;
    for (const b of g.io.broadcasts) {
      if (b.type === 'game_over') continue;
      expect(JSON.stringify(b.payload)).not.toMatch(cardLike);
    }
    const json = JSON.stringify(g.match.state.toJSON());
    if (g.match.phase === 'PLAYING') expect(json).not.toMatch(cardLike);
    // 내 패 메시지는 내 장수와 같고, 다른 사람에게 가지 않는다
    for (const s of g.io.sent.filter((x) => x.type === 'your_hand')) expect(g.ids).toContain(s.to);
    for (const id of g.ids) {
      if (g.match.phase !== 'PLAYING') break;
      expect(g.io.hand(id)).toHaveLength(g.match.state.players.get(id)!.handCount);
    }
  });
});

describe('도둑잡기 방: 시간 초과 (TF-12)', () => {
  const turnMs = () => thief.DEFAULT_THIEF_OPTIONS.turnSeconds * FAST_TIMING.msPerTurnSecond;

  it('TA-07: 시간 초과면 서버가 대신 뽑고, 두 번 연속이면 봇이 진행하며, 직접 뽑으면 돌려받는다', () => {
    const g = started(3, {}, 21);
    const a = cur(g.match);
    g.scheduler.advance(turnMs());
    expect(g.io.last('drawn')).toMatchObject({ toId: a, isAuto: true, isBot: false });
    expect(cur(g.match)).not.toBe(a);
    // 한 바퀴 돌아 a 차례가 다시 올 때까지 다른 사람들이 직접 뽑는다
    let guard = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && guard < 6) {
      drawAndPair(g, cur(g.match), 0);
      guard += 1;
    }
    if (g.match.phase !== 'PLAYING' || cur(g.match) !== a) return;
    g.scheduler.advance(turnMs());
    expect(g.match.state.players.get(a)!.autopilot).toBe(true);
    // 직접 뽑으면 돌려받는다
    let g2 = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && g2 < 6) {
      drawAndPair(g, cur(g.match), 0);
      g2 += 1;
    }
    if (g.match.phase === 'PLAYING' && cur(g.match) === a) {
      expect(drawAndPair(g, a, 0)).toEqual({ ok: true });
      expect(g.match.state.players.get(a)!.autopilot).toBe(false);
    }
  });
});

describe('도둑잡기 방: 끝까지 (TF-10, TF-11, 9장)', () => {
  it('봇 + 시간 초과로 끝까지 가며 당첨 1명, 기록과 순위가 맞다', () => {
    const io = new FakeIO();
    const scheduler = new VirtualScheduler();
    const match = new ThiefMatch(
      'THIEF2',
      { ...thief.DEFAULT_THIEF_OPTIONS, maxPlayers: 5, fillWithBots: true },
      { io, scheduler, rng: createSeededRng(9), timing: FAST_TIMING },
    );
    const h = match.join('guest-player-00000', '사람');
    if (!h.ok) throw new Error(h.code);
    for (let i = 0; i < 4; i += 1) match.handle(h.playerId, 'add_bot', {});
    expect(match.handle(h.playerId, 'start_game', {})).toEqual({ ok: true });
    scheduler.advance(FAST_TIMING.startCountdownMs);
    for (let i = 0; i < 3000 && match.phase !== 'GAME_OVER'; i += 1) scheduler.advance(2000);
    expect(match.phase).toBe('GAME_OVER');
    const loserId = match.state.loserId;
    expect(loserId).not.toBe('');
    const finals = [...match.state.players.values()].filter((p) => p.finalHand.length > 0);
    expect(finals).toHaveLength(1);
    expect([...finals[0]!.finalHand]).toEqual([thief.JOKER]);
    expect(finals[0]!.id).toBe(loserId);
    const rec = io.records[0]!;
    expect(rec.players).toHaveLength(5);
    const s = toThiefSummary(rec);
    expect(s.gameType).toBe('thief');
    expect(s.players.filter((p) => p.finalRank === 2)).toHaveLength(1);
    expect(s.players.filter((p) => p.finalRank === 1)).toHaveLength(4);
    expect(s.summary).toMatchObject({ playerCount: 5, hasBot: true });
    expect(rec.pairs * 2 + 1).toBe(53);
  });

  it('리매치하면 패와 짝이 비워지고 대기실로 돌아간다', () => {
    const g = started(2, {}, 3);
    for (let i = 0; i < 200 && g.match.phase === 'PLAYING'; i += 1) drawAndPair(g, cur(g.match), 0);
    expect(g.match.phase).toBe('GAME_OVER');
    expect(g.match.handle(g.ids[0]!, 'rematch', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('WAITING');
    expect(g.match.state.pairs.length).toBe(0);
    for (const p of g.match.state.players.values()) {
      expect([p.handCount, p.out, p.finalHand.length]).toEqual([0, false, 0]);
    }
  });
});
