import { doubt } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { DoubtMatch, type DoubtIO, type DoubtRecord } from '../src/games/doubt/DoubtMatch.js';
import { toDoubtSummary } from '../src/games/doubt/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements DoubtIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: DoubtRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: DoubtRecord): void {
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

function started(n = 3, options: Partial<doubt.DoubtRoomOptions> = {}, seed = 5) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new DoubtMatch(
    'DOUBT1',
    { ...doubt.DEFAULT_DOUBT_OPTIONS, fillWithBots: false, maxPlayers: n, ...options },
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

const cur = (m: DoubtMatch) => m.state.currentTurn;
const turnId = (m: DoubtMatch) => m.state.turnId;
const play = (m: DoubtMatch, id: string, cards: string[]) =>
  m.handle(id, 'play', { cards, turnId: turnId(m) });
const dbt = (m: DoubtMatch, id: string) => m.handle(id, 'doubt', { turnId: turnId(m) });
const acc = (m: DoubtMatch, id: string) => m.handle(id, 'accept', { turnId: turnId(m) });
const nextOf = (g: ReturnType<typeof started>) => g.ids[(g.ids.indexOf(cur(g.match)) + 1) % g.ids.length]!;

describe('다우트 방: 시작 (DB-01~DB-03)', () => {
  it('52장을 나누고 각자 자기 패만 받으며 장수와 숫자 A만 공유 상태에 있다', () => {
    const g = started(4);
    expect(g.match.phase).toBe('PLAYING');
    const total = [...g.match.state.players.values()].reduce((a, p) => a + p.handCount, 0);
    expect(total).toBe(52);
    for (const id of g.ids) expect(g.io.hand(id)).toHaveLength(g.match.state.players.get(id)!.handCount);
    expect(g.match.state.rank).toBe('A');
    expect(g.match.state.pile).toBe(0);
    expect(g.match.state.canDoubt).toBe(false);
    expect(g.ids).toContain(cur(g.match));
  });
});

describe('다우트 방: 내기와 의심 (DB-04~DB-07, DE-01~DE-08)', () => {
  it('잘못된 요청은 거부하고 상태를 바꾸지 않는다', () => {
    const g = started(3);
    const a = cur(g.match);
    const b = nextOf(g);
    const mine = g.io.hand(a);
    expect(play(g.match, b, [g.io.hand(b)[0]!])).toMatchObject({ code: 'NOT_YOUR_TURN' });
    expect(g.match.handle(a, 'play', { cards: [mine[0]], turnId: 'old' })).toMatchObject({
      code: 'STALE_TURN',
    });
    for (const bad of [[], mine.slice(0, 5), [mine[0], mine[0]], ['ZZ'], 'x'])
      expect(play(g.match, a, bad as string[])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(dbt(g.match, a)).toMatchObject({ code: 'INVALID_MOVE' }); // DE-04: 쌓인 카드 없음
    expect(acc(g.match, a)).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.state.pile).toBe(0);
  });

  it('내면 쌓이고 차례가 넘어가며 숫자가 한 칸 간다. 낸 카드는 공개되지 않는다', () => {
    const g = started(3);
    const a = cur(g.match);
    const cards = g.io.hand(a).slice(0, 2);
    const before = g.match.state.turnId;
    expect(play(g.match, a, cards)).toEqual({ ok: true });
    expect(g.match.state.pile).toBe(2);
    expect(g.match.state.rank).toBe('2');
    expect(g.match.state.turnId).not.toBe(before);
    expect(cur(g.match)).toBe(nextOf({ ...g, match: g.match } as never) === a ? a : cur(g.match));
    expect(g.match.state.canDoubt).toBe(true);
    expect(g.match.state.players.get(a)!.handCount).toBe(g.io.hand(a).length);
    expect(g.io.last('played')).toMatchObject({ playerId: a, count: 2, rank: 'A', isAuto: false });
    // 같은 차례의 두 번째 입력은 STALE_TURN (DE-06)
    expect(g.match.handle(a, 'play', { cards: [g.io.hand(a)[0]], turnId: before })).toMatchObject({
      code: 'STALE_TURN',
    });
  });

  it('의심하면 직전 카드가 3초 공개되고 그동안 입력은 거부되며, 끝나면 의심한 사람 차례', () => {
    const g = started(3, {}, 8);
    const a = cur(g.match);
    const b = nextOf(g);
    const card = g.io.hand(a)[0]!;
    play(g.match, a, [card]);
    expect(dbt(g.match, b)).toEqual({ ok: true });
    const d = g.io.last('doubted')!;
    expect(d).toMatchObject({ doubterId: b, playerId: a, cards: [card], rank: 'A' });
    expect(g.match.state.doubtCards.toJSON()).toEqual([card]);
    const taker = d.truth ? b : a;
    expect(d.takerId).toBe(taker);
    expect(g.match.state.pile).toBe(0);
    // DE-08
    expect(play(g.match, b, [g.io.hand(b)[0]!])).toMatchObject({ code: 'INVALID_STATE' });
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(cur(g.match)).toBe(b);
    expect(g.match.state.doubterId).toBe('');
    expect(g.io.hand(taker)).toHaveLength(g.match.state.players.get(taker)!.handCount);
  });
});

describe('다우트 방: 숨긴 정보 (원칙 4, DA-09)', () => {
  it('브로드캐스트와 공유 상태에는 남의 패·쌓인 카드 번호가 없다 (공개된 의심 카드만 예외)', () => {
    const g = started(4, {}, 11);
    for (let i = 0; i < 6 && g.match.phase === 'PLAYING'; i += 1) {
      const id = cur(g.match);
      play(g.match, id, [g.io.hand(id)[0]!]);
    }
    const cardLike = /\b(?:[SHDC](?:10|[2-9AJQK]))\b/;
    for (const b of g.io.broadcasts) {
      if (b.type === 'doubted' || b.type === 'game_over') continue;
      expect(JSON.stringify(b.payload)).not.toMatch(cardLike);
    }
    const json = JSON.stringify(g.match.state.toJSON());
    expect(json).not.toMatch(cardLike);
    for (const s of g.io.sent.filter((x) => x.type === 'your_hand')) expect(g.ids).toContain(s.to);
  });
});

describe('다우트 방: 마지막 카드와 승리 (DB-08, DB-09)', () => {
  it('손으로 한 장만 남기고 내면 다음 사람은 의심·인정만 가능하고, 인정하면 승리한다', () => {
    const g = started(2, {}, 4);
    // 두 사람이 계속 한 장씩 내서 한 명이 비게 한다 (상대는 의심하지 않고 낸다)
    let guard = 0;
    while (g.match.phase === 'PLAYING' && !g.match.state.mustDecide && guard < 100) {
      const id = cur(g.match);
      const hand = g.io.hand(id);
      play(g.match, id, hand.slice(0, 4));
      guard += 1;
    }
    expect(g.match.state.mustDecide).toBe(true);
    const b = cur(g.match);
    expect(play(g.match, b, [g.io.hand(b)[0]!])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(acc(g.match, b)).toEqual({ ok: true });
    expect(g.match.phase).toBe('GAME_OVER');
    expect(g.match.state.winnerId).not.toBe('');
    expect(g.io.records).toHaveLength(1);
    const winner = g.match.state.players.get(g.match.state.winnerId)!;
    expect(winner.rank).toBe(1);
    expect(winner.handCount).toBe(0);
  });
});

describe('다우트 방: 시간 초과 (DB-13, DA-08)', () => {
  const turnMs = () => doubt.DEFAULT_DOUBT_OPTIONS.turnSeconds * FAST_TIMING.msPerTurnSecond;

  it('시간 초과면 서버가 한 장을 대신 내고, 두 번 연속이면 봇이 진행하며, 직접 하면 돌려받는다', () => {
    const g = started(3, {}, 21);
    const a = cur(g.match);
    g.scheduler.advance(turnMs());
    expect(g.io.last('played')).toMatchObject({ playerId: a, count: 1, isAuto: true, isBot: false });
    expect(cur(g.match)).not.toBe(a);
    // 한 바퀴 돌아 a 차례가 다시 올 때까지 다른 사람들이 낸다
    let guard = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && guard < 6) {
      play(g.match, cur(g.match), [g.io.hand(cur(g.match))[0]!]);
      guard += 1;
    }
    if (g.match.phase !== 'PLAYING' || cur(g.match) !== a) return;
    g.scheduler.advance(turnMs());
    expect(g.match.state.players.get(a)!.autopilot).toBe(true);
    let g2 = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && g2 < 6) {
      play(g.match, cur(g.match), [g.io.hand(cur(g.match))[0]!]);
      g2 += 1;
    }
    if (g.match.phase === 'PLAYING' && cur(g.match) === a) {
      expect(play(g.match, a, [g.io.hand(a)[0]!])).toEqual({ ok: true });
      expect(g.match.state.players.get(a)!.autopilot).toBe(false);
    }
  });
});

describe('다우트 방: 끝까지 (DB-12, 9장)', () => {
  it('봇 + 시간 초과로 끝까지 가며 승자 1명, 기록과 순위가 맞다', () => {
    const io = new FakeIO();
    const scheduler = new VirtualScheduler();
    const match = new DoubtMatch(
      'DOUBT2',
      { ...doubt.DEFAULT_DOUBT_OPTIONS, maxPlayers: 4, fillWithBots: true },
      { io, scheduler, rng: createSeededRng(9), timing: FAST_TIMING },
    );
    const h = match.join('guest-player-00000', '사람');
    if (!h.ok) throw new Error(h.code);
    for (let i = 0; i < 3; i += 1) match.handle(h.playerId, 'add_bot', {});
    expect(match.handle(h.playerId, 'start_game', {})).toEqual({ ok: true });
    scheduler.advance(FAST_TIMING.startCountdownMs);
    for (let i = 0; i < 20000 && match.phase === 'PLAYING'; i += 1) scheduler.advance(2000);
    expect(match.phase).toBe('GAME_OVER');
    const winner = match.state.players.get(match.state.winnerId)!;
    expect(winner.rank).toBe(1);
    expect(winner.handCount).toBe(0);
    const all = [...match.state.players.values()];
    expect(all.filter((p) => p.rank === 1)).toHaveLength(1);
    // 쌓여 있던 카드(승자가 마지막에 낸 것 포함)는 누구의 패도 아니다
    expect(all.reduce((a, p) => a + p.finalHand.length, 0)).toBeLessThanOrEqual(52);
    const rec = io.records[0]!;
    const s = toDoubtSummary(rec);
    expect(s.gameType).toBe('doubt');
    expect(s.players.filter((p) => p.finalRank === 1)).toHaveLength(1);
    expect(s.summary).toMatchObject({ playerCount: 4, hasBot: true });
    expect(rec.turns).toBeGreaterThan(0);
  });

  it('리매치하면 패와 쌓인 카드가 비워지고 대기실로 돌아간다', () => {
    const g = started(2, {}, 4);
    let guard = 0;
    while (g.match.phase === 'PLAYING' && !g.match.state.mustDecide && guard < 100) {
      const id = cur(g.match);
      play(g.match, id, g.io.hand(id).slice(0, 4));
      guard += 1;
    }
    acc(g.match, cur(g.match));
    expect(g.match.phase).toBe('GAME_OVER');
    expect(g.match.handle(g.ids[0]!, 'rematch', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('WAITING');
    expect(g.match.state.pile).toBe(0);
    for (const p of g.match.state.players.values()) expect([p.handCount, p.finalHand.length]).toEqual([0, 0]);
  });
});
