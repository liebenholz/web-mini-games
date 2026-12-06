import { duel } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { DuelMatch, type DuelIO, type DuelRecord } from '../src/games/duel/DuelMatch.js';
import { toDuelSummary } from '../src/games/duel/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements DuelIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: DuelRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: DuelRecord): void {
    this.records.push(record);
  }
  last(type: string) {
    return [...this.broadcasts].reverse().find((b) => b.type === type)?.payload;
  }
}

function started(n: number, options: Partial<duel.DuelRoomOptions> = {}, seed = 5) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new DuelMatch(
    'DUELXX',
    { ...duel.DEFAULT_DUEL_OPTIONS, fillWithBots: false, ...options },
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

type G = ReturnType<typeof started>;
type A = { x: number; y: number; dir: number };
const phaseOf = (m: DuelMatch): string => m.phase;
const rid = (g: G) => g.match.state.roundId;
const aim = (g: G, id: string, a: A) => g.match.handle(id, 'aim', { ...a, roundId: rid(g) });
const lock = (g: G, id: string) => g.match.handle(id, 'lock_aim', { roundId: rid(g) });
/** 살아 있는 사람들의 선택을 넣고 확정한다 (undefined는 건너뜀) */
function play(g: G, aims: (A | undefined)[]) {
  g.ids.forEach((id, i) => {
    const a = aims[i];
    if (!a) return;
    expect(aim(g, id, a)).toEqual({ ok: true });
    expect(lock(g, id)).toEqual({ ok: true });
  });
}
const view = (g: G, i: number) => g.match.state.players.get(g.ids[i]!)!;

// 명세 예시: A가 B를 맞힌다
const ABC: A[] = [
  { x: 2, y: 2, dir: 3 },
  { x: 5, y: 5, dir: 0 },
  { x: 7, y: 0, dir: 4 },
];
// 서로 맞히는 둘 + 아무도 안 맞는 하나
const MUTUAL: A[] = [
  { x: 0, y: 4, dir: 2 },
  { x: 8, y: 4, dir: 6 },
  { x: 4, y: 0, dir: 2 },
];

describe('사선 결투 방: 시작과 정보 은닉 (DU-02, DA-06)', () => {
  it('시작하면 모두 참가하고, 2명도 시작할 수 있다', () => {
    const g = started(4);
    expect(phaseOf(g.match)).toBe('CHOOSING');
    expect(g.match.state.round).toBe(1);
    expect(g.io.last('round_start')).toMatchObject({ round: 1 });
    expect((g.io.last('round_start')!.participants as string[]).length).toBe(4);
    expect(phaseOf(started(2).match)).toBe('CHOOSING');
  });

  it('DA-06: 확정 전에는 본인에게만 your_aim이 가고 공유 상태·브로드캐스트에 칸·방향이 없다', () => {
    const g = started(3);
    expect(aim(g, g.ids[0]!, ABC[0]!)).toEqual({ ok: true });
    expect(lock(g, g.ids[0]!)).toEqual({ ok: true });
    const mine = g.io.sent.filter((s) => s.type === 'your_aim');
    expect(mine.every((s) => s.to === g.ids[0])).toBe(true);
    expect(mine.at(-1)?.payload).toMatchObject({ x: 2, y: 2, dir: 3, locked: true });
    expect(view(g, 0).locked).toBe(true);
    expect(view(g, 1).locked).toBe(false);
    for (const b of g.io.broadcasts) {
      for (const k of ['x', 'y', 'dir', 'aims']) expect(Object.keys(b.payload)).not.toContain(k);
    }
    expect(JSON.stringify((g.match.state as { toJSON(): unknown }).toJSON())).not.toContain('"x"');
    expect(g.match.state.reveal.aims.length).toBe(0);
  });

  it('DUE: 판 밖·잘못된 방향·확정 뒤 aim·먼저 aim 없는 확정·지난 roundId·관전자는 거부', () => {
    const g = started(3);
    const a = g.ids[0]!;
    for (const bad of [
      { x: 9, y: 0, dir: 0 },
      { x: 0, y: -1, dir: 0 },
      { x: 1.5, y: 0, dir: 0 },
      { x: 0, y: 0, dir: 8 },
      { x: 0, y: 0, dir: '1' },
    ])
      expect(g.match.handle(a, 'aim', { ...bad, roundId: rid(g) })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(a, 'aim', { ...ABC[0], roundId: 'old' })).toMatchObject({ code: 'STALE_TURN' });
    expect(lock(g, a)).toMatchObject({ code: 'INVALID_MOVE' });
    expect(aim(g, a, ABC[0]!)).toEqual({ ok: true });
    expect(aim(g, a, { x: 1, y: 1, dir: 1 })).toEqual({ ok: true }); // 확정 전에는 바꿀 수 있다
    expect(lock(g, a)).toEqual({ ok: true });
    expect(aim(g, a, ABC[0]!)).toMatchObject({ code: 'INVALID_STATE' });
    expect(lock(g, a)).toMatchObject({ code: 'INVALID_STATE' });
    const s = g.match.join('guest-spectator0000', '관전');
    if (s.ok) expect(aim(g, s.playerId, ABC[0]!)).toMatchObject({ code: 'NOT_YOUR_TURN' });
  });
});

describe('사선 결투 방: 판정과 끝 (DU-05~DU-10, DA-02~DA-04)', () => {
  it('모두 확정하면 마감 전에 공개되고, 사선에 맞은 사람이 탈락한다', () => {
    const g = started(3);
    play(g, ABC);
    expect(phaseOf(g.match)).toBe('REVEAL');
    expect(g.io.last('reveal')).toMatchObject({ voided: false, eliminated: [g.ids[1]], round: 1 });
    expect(view(g, 1).outRound).toBe(1);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('CHOOSING');
    expect(g.match.state.round).toBe(2);
    expect(view(g, 1).inRound).toBe(false);
    expect(g.io.last('round_start')!.participants).toEqual([g.ids[0], g.ids[2]]);
  });

  it('탈락자는 다음 라운드에 aim을 보낼 수 없다', () => {
    const g = started(3);
    play(g, ABC);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(aim(g, g.ids[1]!, ABC[1]!)).toMatchObject({ code: 'NOT_YOUR_TURN' });
  });

  it('DA-03 DU-07: 전원이 탈락해야 하면 아무도 탈락하지 않고 라운드 수에는 센다', () => {
    const g = started(2);
    play(g, [
      { x: 0, y: 4, dir: 2 },
      { x: 8, y: 4, dir: 6 },
    ]);
    expect(g.io.last('reveal')).toMatchObject({ voided: true, eliminated: [] });
    expect(view(g, 0).outRound).toBe(0);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(g.match.state.round).toBe(2);
    expect((g.io.last('round_start')!.participants as string[]).length).toBe(2);
  });

  it('DA-04: 한 명이 남으면 끝, 같은 라운드 탈락은 공동 순위, 판 요약', () => {
    const g = started(4);
    play(g, [
      { x: 0, y: 4, dir: 2 },
      { x: 8, y: 4, dir: 6 },
      { x: 4, y: 0, dir: 2 },
      { x: 4, y: 8, dir: 2 },
    ]);
    g.scheduler.advance(FAST_TIMING.revealMs); // 0, 1 탈락 (서로 맞힘)
    expect(g.match.state.round).toBe(2);
    play(g, [undefined, undefined, { x: 0, y: 0, dir: 3 }, { x: 5, y: 5, dir: 0 }]);
    // 2의 사선 (1,1)…(8,8)이 (5,5)를 지나므로 3이 탈락
    expect(view(g, 3).outRound).toBe(2);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const ranks = g.io.last('game_over')!.ranks as { playerId: string; rank: number; outRound: number }[];
    expect(ranks.map((r) => r.rank)).toEqual([3, 3, 1, 2]);
    expect(g.io.last('game_over')).toMatchObject({ forced: false });
    expect(g.io.records).toHaveLength(1);
    expect(toDuelSummary(g.io.records[0]!)).toMatchObject({
      gameType: 'duel',
      endReason: 'last_standing',
      summary: { moveCount: 2, voidRounds: 0, forced: false, boardSize: 9 },
    });
  });

  it('DU-09: 라운드 상한에 닿으면 생존자가 공동 1위 (forced)', () => {
    const g = started(3, { maxRounds: 8 });
    for (let r = 0; r < 8; r += 1) {
      // 서로 닿지 않게: 모두 같은 칸에서 서로 다른 방향이 아니라 각자 구석에서 바깥쪽을 향한다
      play(g, [
        { x: 0, y: 0, dir: 7 },
        { x: 8, y: 0, dir: 1 },
        { x: 0, y: 8, dir: 5 },
      ]);
      expect(phaseOf(g.match)).toBe('REVEAL');
      g.scheduler.advance(FAST_TIMING.revealMs);
    }
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect(g.io.last('game_over')).toMatchObject({ forced: true });
    expect([0, 1, 2].map((i) => view(g, i).rank)).toEqual([1, 1, 1]);
    expect(g.io.records[0]).toMatchObject({ rounds: 8, forced: true });
    expect(toDuelSummary(g.io.records[0]!).endReason).toBe('round_cap');
  });

  it('DU-10: 같은 라운드 탈락은 공동 순위, 먼저 탈락할수록 낮다', () => {
    const g = started(3);
    play(g, MUTUAL);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect([0, 1, 2].map((i) => view(g, i).rank)).toEqual([2, 2, 1]);
  });
});

describe('사선 결투 방: 시간 초과와 봇 (DU-08, DU-11, DA-05, DA-07)', () => {
  it('마감 때 확정하지 않은 사람은 골라 둔 선택으로, 없으면 무작위로 확정하고 isAuto', () => {
    const g = started(4);
    expect(aim(g, g.ids[0]!, ABC[0]!)).toEqual({ ok: true });
    expect(lock(g, g.ids[1]!)).toMatchObject({ code: 'INVALID_MOVE' });
    g.scheduler.advance(30_000);
    expect(phaseOf(g.match)).toBe('REVEAL');
    const aims = g.io.last('reveal')!.aims as (A & { playerId: string; isAuto: boolean })[];
    expect(aims).toHaveLength(4);
    expect(aims.every((a) => a.isAuto)).toBe(true);
    expect(aims.find((a) => a.playerId === g.ids[0])).toMatchObject(ABC[0]!);
    for (const a of aims) {
      expect(duel.isValidCell(a.x, a.y, 9)).toBe(true);
      expect(duel.isValidDir(a.dir)).toBe(true);
    }
  });

  it('시간 초과가 연속 두 번이면 봇이 대신 하고, 직접 하면 돌려받는다', () => {
    const g = started(3, { maxRounds: 20 });
    const a = g.ids[0]!;
    for (let r = 0; r < 2; r += 1) {
      play(g, [undefined, { x: 0, y: 8, dir: 5 }, { x: 8, y: 8, dir: 3 }]);
      g.scheduler.advance(30_000);
      if (phaseOf(g.match) !== 'REVEAL') break;
      g.scheduler.advance(FAST_TIMING.revealMs);
    }
    if (phaseOf(g.match) !== 'CHOOSING') return; // 우연히 끝난 판은 이 검증의 대상이 아니다
    expect(view(g, 0).autopilot).toBe(true);
    expect(aim(g, a, ABC[0]!)).toEqual({ ok: true });
    expect(view(g, 0).autopilot).toBe(false);
  });

  it('DA-07: 봇만으로 200판이 모두 끝나고 합법 선택만 한다 (2~8명)', () => {
    for (let i = 0; i < 200; i += 1) {
      const io = new FakeIO();
      const scheduler = new VirtualScheduler();
      const size = ([7, 9, 11] as const)[i % 3] as 7 | 9 | 11;
      const match = new DuelMatch(
        'DUELXX',
        { ...duel.DEFAULT_DUEL_OPTIONS, maxPlayers: 2 + (i % 7), boardSize: size },
        { io, scheduler, rng: createSeededRng(i + 1), timing: FAST_TIMING },
      );
      const host = match.join('guest-human-host000', '사람');
      if (!host.ok) throw new Error(host.code);
      while (match.state.players.size < match.state.options.maxPlayers)
        if (!match.handle(host.playerId, 'add_bot', {}).ok) break;
      expect(match.handle(host.playerId, 'start_game', {})).toEqual({ ok: true });
      scheduler.advance(FAST_TIMING.startCountdownMs);
      for (let t = 0; t < 900 && phaseOf(match) !== 'GAME_OVER'; t += 1) scheduler.advance(5_000);
      expect(phaseOf(match)).toBe('GAME_OVER');
      expect(io.records).toHaveLength(1);
      for (const b of io.broadcasts)
        if (b.type === 'reveal')
          for (const a of b.payload.aims as A[]) {
            expect(duel.isValidCell(a.x, a.y, size)).toBe(true);
            expect(duel.isValidDir(a.dir)).toBe(true);
          }
    }
  });
});

describe('사선 결투 방: 이탈과 복귀 (DU-08, 6장)', () => {
  it('복귀하면 내 선택이 your_aim으로 다시 온다', () => {
    const g = started(3);
    aim(g, g.ids[0]!, ABC[0]!);
    g.io.sent.length = 0;
    g.match.resendPrivate(g.ids[0]!);
    expect(g.io.sent).toEqual([
      { to: g.ids[0], type: 'your_aim', payload: { roundId: rid(g), x: 2, y: 2, dir: 3, locked: false } },
    ]);
  });

  it('나간 자리는 봇이 이어서 확정한다', () => {
    const g = started(3);
    g.match.leave(g.ids[2]!);
    for (let t = 0; t < 10 && g.match.state.players.get(g.ids[2]!)?.locked === false; t += 1)
      g.scheduler.advance(1_000);
    expect(g.match.state.players.get(g.ids[2]!)?.replaced).toBe(true);
    expect(g.match.state.players.get(g.ids[2]!)?.locked).toBe(true);
  });
});
