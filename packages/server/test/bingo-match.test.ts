import { bingo } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { BingoMatch, type BingoIO, type BingoRecord } from '../src/games/bingo/BingoMatch.js';
import { toBingoSummary } from '../src/games/bingo/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements BingoIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: BingoRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: BingoRecord): void {
    this.records.push(record);
  }
  last(type: string) {
    return [...this.broadcasts].reverse().find((b) => b.type === type)?.payload;
  }
  board(id: string): number[] {
    const m = [...this.sent].reverse().find((s) => s.to === id && s.type === 'your_board');
    return (m?.payload.cells as number[]) ?? [];
  }
}

const ORDERED = Array.from({ length: 25 }, (_, i) => i + 1);

/** 사람 n명이 시작해 배치 단계(PLACING)까지 간다 */
function placing(n = 3, options: Partial<bingo.BingoRoomOptions> = {}, seed = 5) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new BingoMatch(
    'BINGO1',
    { ...bingo.DEFAULT_BINGO_OPTIONS, fillWithBots: false, maxPlayers: n, ...options },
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

/** 모두 같은 판(1~25 순서대로)으로 완료해 PLAYING까지 간다 */
function playing(n = 3, options: Partial<bingo.BingoRoomOptions> = {}, seed = 5) {
  const g = placing(n, options, seed);
  for (const id of g.ids) g.match.handle(id, 'place', { cells: ORDERED, done: true });
  return g;
}

const cur = (m: BingoMatch) => m.state.currentTurn;
const turnId = (m: BingoMatch) => m.state.turnId;
const callN = (m: BingoMatch, id: string, number: number) =>
  m.handle(id, 'call', { number, turnId: turnId(m) });

describe('빙고 방: 배치 (BG-02, BG-03, BE-06~BE-08)', () => {
  it('시작하면 배치 단계가 되고 마감 시각과 빈 판을 본인에게만 받는다', () => {
    const g = placing(3);
    expect(g.match.phase).toBe('PLACING');
    expect(g.match.state.phaseEndsAt).toBeGreaterThan(0);
    expect(g.io.last('placement_start')).toMatchObject({ targetLines: 3 });
    for (const id of g.ids) expect(g.io.board(id)).toEqual(new Array(25).fill(0));
  });

  it('잘못된 판은 거부한다: 중복, 범위 밖, 빈 칸이 있는 완료, 부르기', () => {
    const g = placing(3);
    const id = g.ids[0]!;
    const dup = [...ORDERED];
    dup[1] = 1;
    expect(g.match.handle(id, 'place', { cells: dup, done: false })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(id, 'place', { cells: [...ORDERED.slice(0, 24), 26], done: true })).toMatchObject({
      code: 'INVALID_MOVE',
    });
    const partial = new Array<number>(25).fill(0);
    partial[0] = 3;
    expect(g.match.handle(id, 'place', { cells: partial, done: true })).toMatchObject({
      code: 'INVALID_MOVE',
    });
    expect(g.match.handle(id, 'place', { cells: partial, done: false })).toEqual({ ok: true });
    expect(g.match.handle(id, 'call', { number: 1, turnId: 'x' })).toMatchObject({ code: 'INVALID_STATE' });
    expect(g.match.state.players.get(id)!.placed).toBe(false);
  });

  it('무작위는 서버가 섞은 판을 본인에게 돌려준다', () => {
    const g = placing(3);
    const id = g.ids[1]!;
    expect(g.match.handle(id, 'random_board', {})).toEqual({ ok: true });
    const drafts = g.io.sent.filter((s) => s.to === id && s.type === 'board_draft');
    expect(bingo.isValidBoard(drafts[0]!.payload.cells)).toBe(true);
    expect(g.io.sent.filter((s) => s.type === 'board_draft' && s.to !== id)).toHaveLength(0);
  });

  it('완료하면 더 바꿀 수 없다 (BE-07) 그리고 완료 여부만 공개된다', () => {
    const g = placing(3);
    const id = g.ids[0]!;
    expect(g.match.handle(id, 'place', { cells: ORDERED, done: true })).toEqual({ ok: true });
    expect(g.match.state.players.get(id)!.placed).toBe(true);
    expect(g.match.handle(id, 'place', { cells: ORDERED, done: true })).toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(g.match.handle(id, 'random_board', {})).toMatchObject({ code: 'INVALID_STATE' });
    expect(g.io.last('placed')).toEqual({ playerId: id });
  });

  it('모두 완료하면 바로 부르기가 시작된다', () => {
    const g = playing(3);
    expect(g.match.phase).toBe('PLAYING');
    expect(g.match.state.called).toHaveLength(0);
    expect(g.ids).toContain(cur(g.match));
    expect(g.match.state.phaseEndsAt).toBe(0);
  });

  it('BA-02: 시간이 끝나면 못 끝낸 사람의 빈 칸을 서버가 채운다 (적어 둔 숫자 유지)', () => {
    const g = placing(3);
    const a = g.ids[0]!;
    const partial = new Array<number>(25).fill(0);
    partial[7] = 25;
    g.match.handle(a, 'place', { cells: partial, done: false });
    g.match.handle(g.ids[1]!, 'place', { cells: ORDERED, done: true });
    g.scheduler.advance(bingo.BINGO_PLACE_SECONDS[1] * FAST_TIMING.msPerTurnSecond);
    expect(g.match.phase).toBe('PLAYING');
    for (const id of g.ids) expect(g.match.state.players.get(id)!.placed).toBe(true);
    const mine = g.io.board(a);
    expect(bingo.isValidBoard(mine)).toBe(true);
    expect(mine[7]).toBe(25);
  });
});

describe('빙고 방: 부르기 (BG-04, BG-05, BE-01~BE-05)', () => {
  it('잘못된 요청은 거부하고 상태를 바꾸지 않는다', () => {
    const g = playing(3);
    const a = cur(g.match);
    const b = g.ids[(g.ids.indexOf(a) + 1) % 3]!;
    expect(callN(g.match, b, 5)).toMatchObject({ code: 'NOT_YOUR_TURN' });
    expect(g.match.handle(a, 'call', { number: 5, turnId: 'old' })).toMatchObject({ code: 'STALE_TURN' });
    for (const bad of [0, 26, 1.5, '3', null])
      expect(callN(g.match, a, bad as number)).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.state.called).toHaveLength(0);
  });

  it('부르면 모두의 판에 지워지고 차례가 넘어가며 같은 숫자는 다시 못 부른다', () => {
    const g = playing(3);
    const a = cur(g.match);
    const first = g.match.state.turnId;
    expect(callN(g.match, a, 13)).toEqual({ ok: true });
    expect(g.match.state.called.toJSON()).toEqual([13]);
    expect(cur(g.match)).not.toBe(a);
    expect(g.match.state.turnId).not.toBe(first);
    expect(g.io.last('called')).toMatchObject({ playerId: a, number: 13, isAuto: false, isBot: false });
    const b = cur(g.match);
    expect(callN(g.match, b, 13)).toMatchObject({ code: 'INVALID_MOVE' });
    // 같은 차례의 두 번째 입력은 STALE_TURN (BE-04)
    expect(g.match.handle(a, 'call', { number: 14, turnId: first })).toMatchObject({ code: 'STALE_TURN' });
  });

  it('승부: 같은 판이면 3줄을 만드는 부름에서 끝나고 공동 1위가 된다', () => {
    const g = playing(2);
    let guard = 0;
    // 1~15 = 첫 세 가로줄. 번갈아 부르면 15번째 부름에서 두 사람이 동시에 3줄
    for (let n = 1; n <= 15 && g.match.phase === 'PLAYING'; n += 1) {
      callN(g.match, cur(g.match), n);
      guard += 1;
    }
    expect(guard).toBe(15);
    expect(g.match.phase).toBe('GAME_OVER');
    const ranks = [...g.match.state.players.values()].map((p) => p.rank);
    expect(ranks).toEqual([1, 1]);
    const over = g.io.last('game_over') as { winners: string[]; boards: { cells: number[] }[] };
    expect(over.winners).toHaveLength(2);
    expect(over.boards[0]!.cells).toEqual(ORDERED);
    expect(g.io.records).toHaveLength(1);
    const s = toBingoSummary(g.io.records[0]!);
    expect(s.gameType).toBe('bingo');
    expect(s.summary).toMatchObject({ playerCount: 2, moveCount: 15, forced: true });
    expect(s.players.map((p) => p.finalRank)).toEqual([1, 1]);
  });
});

describe('빙고 방: 숨긴 정보 (원칙 4, BA-08)', () => {
  it('판이 끝나기 전에는 어떤 브로드캐스트·공유 상태에도 판 배치가 없다', () => {
    const g = placing(3, {}, 11);
    const secret = bingo.randomBoard((items) => [...items].reverse());
    for (const id of g.ids) g.match.handle(id, 'place', { cells: secret, done: true });
    for (let n = 1; n <= 6; n += 1) callN(g.match, cur(g.match), n);
    expect(g.match.phase).toBe('PLAYING');
    const text = (o: unknown) => JSON.stringify(o);
    const sequence = text(secret);
    for (const b of g.io.broadcasts) {
      if (b.type === 'game_over') continue;
      expect(text(b.payload)).not.toContain(sequence);
      expect(b.type).not.toBe('your_board');
    }
    const json = text(g.match.state.toJSON());
    expect(json).not.toContain('"cells"');
    for (const p of g.match.state.players.values()) expect(p.finalBoard).toHaveLength(0);
    for (const s of g.io.sent.filter((x) => x.type === 'your_board')) expect(g.ids).toContain(s.to);
  });
});

describe('빙고 방: 시간 초과 (BG-10, BA-07)', () => {
  const turnMs = () => bingo.DEFAULT_BINGO_OPTIONS.turnSeconds * FAST_TIMING.msPerTurnSecond;

  it('시간 초과면 서버가 안 나온 숫자를 대신 부르고, 두 번 연속이면 봇이 진행하며, 직접 하면 돌려받는다', () => {
    const g = playing(3, {}, 21);
    const a = cur(g.match);
    g.scheduler.advance(turnMs());
    expect(g.io.last('called')).toMatchObject({ playerId: a, isAuto: true, isBot: false });
    expect(g.match.state.called).toHaveLength(1);
    let guard = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && guard < 6) {
      const free = ORDERED.find((n) => !g.match.state.called.includes(n))!;
      callN(g.match, cur(g.match), free);
      guard += 1;
    }
    if (g.match.phase !== 'PLAYING' || cur(g.match) !== a) return;
    g.scheduler.advance(turnMs());
    expect(g.match.state.players.get(a)!.autopilot).toBe(true);
    let g2 = 0;
    while (cur(g.match) !== a && g.match.phase === 'PLAYING' && g2 < 6) {
      const free = ORDERED.find((n) => !g.match.state.called.includes(n))!;
      callN(g.match, cur(g.match), free);
      g2 += 1;
    }
    if (g.match.phase === 'PLAYING' && cur(g.match) === a) {
      const free = ORDERED.find((n) => !g.match.state.called.includes(n))!;
      expect(callN(g.match, a, free)).toEqual({ ok: true });
      expect(g.match.state.players.get(a)!.autopilot).toBe(false);
    }
  });
});

describe('빙고 방: 끝까지와 리매치', () => {
  it('봇과 시간 초과로 끝까지 가며 기록과 순위가 맞다', () => {
    const io = new FakeIO();
    const scheduler = new VirtualScheduler();
    const match = new BingoMatch(
      'BINGO2',
      { ...bingo.DEFAULT_BINGO_OPTIONS, maxPlayers: 4, fillWithBots: true },
      { io, scheduler, rng: createSeededRng(9), timing: FAST_TIMING },
    );
    const h = match.join('guest-player-00000', '사람');
    if (!h.ok) throw new Error(h.code);
    for (let i = 0; i < 3; i += 1) match.handle(h.playerId, 'add_bot', {});
    expect(match.handle(h.playerId, 'start_game', {})).toEqual({ ok: true });
    scheduler.advance(FAST_TIMING.startCountdownMs);
    for (let i = 0; i < 2000 && match.phase !== 'GAME_OVER'; i += 1) scheduler.advance(2000);
    expect(match.phase).toBe('GAME_OVER');
    const all = [...match.state.players.values()];
    expect(all.some((p) => p.rank === 1)).toBe(true);
    for (const p of all) expect(bingo.isValidBoard(p.finalBoard.toJSON())).toBe(true);
    const rec = io.records[0]!;
    expect(rec.turns).toBeGreaterThanOrEqual(1);
    expect(rec.turns).toBeLessThanOrEqual(25);
    const s = toBingoSummary(rec);
    expect(s.summary).toMatchObject({ playerCount: 4, hasBot: true });
  });

  it('리매치하면 판과 부른 숫자가 비워지고 대기실로 돌아간다', () => {
    const g = playing(2, {}, 4);
    for (let n = 1; n <= 15 && g.match.phase === 'PLAYING'; n += 1) callN(g.match, cur(g.match), n);
    expect(g.match.phase).toBe('GAME_OVER');
    expect(g.match.handle(g.ids[0]!, 'rematch', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('WAITING');
    expect(g.match.state.called).toHaveLength(0);
    for (const p of g.match.state.players.values())
      expect([p.placed, p.lines, p.finalBoard.length, p.rank]).toEqual([false, 0, 0, 0]);
  });
});
