import { lowestUnique } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import {
  LowestUniqueMatch,
  type LowestUniqueIO,
  type LowestUniqueRecord,
} from '../src/games/lowest-unique/LowestUniqueMatch.js';
import { toLowestUniqueSummary } from '../src/games/lowest-unique/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements LowestUniqueIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: LowestUniqueRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: LowestUniqueRecord): void {
    this.records.push(record);
  }
  last(type: string) {
    return [...this.broadcasts].reverse().find((b) => b.type === type)?.payload;
  }
}

function started(n: number, options: Partial<lowestUnique.LowestUniqueRoomOptions> = {}, seed = 5) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new LowestUniqueMatch(
    'LOWUNI',
    { ...lowestUnique.DEFAULT_LOWEST_UNIQUE_OPTIONS, fillWithBots: false, rounds: 3, ...options },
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
const phaseOf = (m: LowestUniqueMatch): string => m.phase;
const rid = (g: G) => g.match.state.roundId;
const choose = (g: G, id: string, n: number) => g.match.handle(id, 'choose', { n, roundId: rid(g) });
/** 한 라운드를 정해진 숫자로 끝내고 공개 연출까지 넘긴다 */
function play(g: G, ns: number[]) {
  g.ids.forEach((id, i) => {
    if (ns[i] !== undefined) expect(choose(g, id, ns[i]!)).toEqual({ ok: true });
  });
  expect(phaseOf(g.match)).toBe('REVEAL');
  g.scheduler.advance(FAST_TIMING.revealMs);
}
const score = (g: G, i: number) => g.match.state.players.get(g.ids[i]!)!.score;

describe('홀로 작은 수 방: 시작과 정보 은닉 (LU-01, LU-02, LA-04)', () => {
  it('LU-01: 범위는 인원 수이고 모두 참가한다. 3명 미만이면 시작할 수 없다', () => {
    const g = started(4);
    expect(phaseOf(g.match)).toBe('CHOOSING');
    expect(g.match.state.range).toBe(4);
    expect(g.match.state.round).toBe(1);
    const two = new LowestUniqueMatch(
      'LOWUNI',
      { ...lowestUnique.DEFAULT_LOWEST_UNIQUE_OPTIONS, fillWithBots: false },
      { io: new FakeIO(), scheduler: new VirtualScheduler(), rng: createSeededRng(1), timing: FAST_TIMING },
    );
    const a = two.join('guest-player-10000', '사람a');
    const b = two.join('guest-player-20000', '사람b');
    if (!a.ok || !b.ok) throw new Error('join');
    two.handle(b.playerId, 'set_ready', { ready: true });
    expect(two.handle(a.playerId, 'start_game', {})).toMatchObject({ ok: false, code: 'NOT_ENOUGH_PLAYERS' });
  });

  it('LA-04: 확정 전에는 본인에게만 your_choice가 가고, 공유 상태·브로드캐스트에 숫자가 없다', () => {
    const g = started(3);
    expect(choose(g, g.ids[0]!, 2)).toEqual({ ok: true });
    expect(g.io.sent.filter((s) => s.type === 'your_choice')).toEqual([
      { to: g.ids[0], type: 'your_choice', payload: { roundId: rid(g), n: 2 } },
    ]);
    expect(g.match.state.players.get(g.ids[0]!)?.locked).toBe(true);
    expect(g.match.state.players.get(g.ids[1]!)?.locked).toBe(false);
    for (const b of g.io.broadcasts) {
      expect(Object.keys(b.payload)).not.toContain('n');
      expect(Object.keys(b.payload)).not.toContain('picks');
    }
    expect(g.match.state.reveal.picks.length).toBe(0);
  });

  it('LUE-01~04: 확정 뒤 재선택, 범위 밖·정수 아님, 지난 roundId, 관전자는 거부', () => {
    const g = started(3);
    const a = g.ids[0]!;
    for (const n of [0, 4, 2.5, '2'])
      expect(g.match.handle(a, 'choose', { n, roundId: rid(g) })).toMatchObject({ code: 'INVALID_MOVE' });
    expect(g.match.handle(a, 'choose', { n: 1, roundId: 'old' })).toMatchObject({ code: 'STALE_TURN' });
    expect(choose(g, a, 1)).toEqual({ ok: true });
    expect(choose(g, a, 2)).toMatchObject({ code: 'INVALID_STATE' });
    const s = g.match.join('guest-spectator0000', '관전');
    if (s.ok) expect(choose(g, s.playerId, 1)).toMatchObject({ ok: false });
  });
});

describe('홀로 작은 수 방: 판정과 점수 (LU-04, LU-05, LA-01)', () => {
  it('모두 확정하면 마감 전에 공개되고, 가장 작은 고유 숫자의 사람이 1점', () => {
    const g = started(4);
    play(g, [1, 1, 2, 3]);
    expect(g.io.last('reveal')).toMatchObject({
      counts: [2, 1, 1, 0],
      uniques: [2, 3],
      winnerId: g.ids[2],
    });
    expect([0, 1, 2, 3].map((i) => score(g, i))).toEqual([0, 0, 1, 0]);
  });

  it('고유한 숫자가 없으면 승자 없음, 아무도 점수를 얻지 못한다', () => {
    const g = started(4);
    play(g, [1, 1, 2, 2]);
    expect(g.io.last('reveal')).toMatchObject({ winnerId: '', uniques: [] });
    expect([0, 1, 2, 3].map((i) => score(g, i))).toEqual([0, 0, 0, 0]);
  });
});

describe('홀로 작은 수 방: 끝과 서든데스 (LU-06, LA-02)', () => {
  it('라운드가 끝났을 때 1위가 한 명이면 순위가 정해지고 판 요약이 만들어진다', () => {
    const g = started(3);
    play(g, [1, 2, 2]); // 0 승
    play(g, [2, 1, 2]); // 1 승
    play(g, [1, 3, 2]); // 0 승 → 0: 2점
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const ranks = g.io.last('game_over')!.ranks as { playerId: string; score: number; rank: number }[];
    expect(ranks.map((r) => [r.score, r.rank])).toEqual([
      [2, 1],
      [1, 2],
      [0, 3],
    ]);
    expect(g.match.state.players.get(g.ids[0]!)?.rank).toBe(1);
    const sum = toLowestUniqueSummary(g.io.records[0]!);
    expect(sum).toMatchObject({ gameType: 'lowest_unique', summary: { rounds: 3, range: 3, forced: false } });
    expect(sum.players.map((p) => p.finalRank)).toEqual([1, 2, 3]);
  });

  it('1위가 동점이면 그 사람들끼리 서든데스(범위는 그 사람 수), 승자가 나오면 끝난다', () => {
    const g = started(3);
    play(g, [1, 2, 2]); // 0
    play(g, [2, 1, 2]); // 1
    play(g, [2, 2, 1]); // 2 → 모두 1점
    expect(phaseOf(g.match)).toBe('CHOOSING');
    expect(g.match.state.suddenDeath).toBe(1);
    expect(g.match.state.range).toBe(3);
    // 동점자가 3명이므로 전원 참가. 한 명만 고유
    play(g, [1, 2, 2]);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect((g.io.last('game_over')!.ranks as { rank: number }[]).map((r) => r.rank)).toEqual([1, 2, 2]);
    expect(g.io.records[0]).toMatchObject({ suddenDeaths: 1, rounds: 4 });
  });

  it('서든데스 참가자가 아닌 사람의 입력은 거부되고 범위가 줄어든다', () => {
    const g = started(4, { rounds: 3 });
    play(g, [1, 2, 2, 3]); // 0
    play(g, [2, 1, 2, 3]); // 1
    play(g, [3, 3, 4, 4]); // 승자 없음 → 0,1 이 1점 동점
    expect(g.match.state.suddenDeath).toBe(1);
    expect(g.match.state.range).toBe(2);
    expect(g.match.state.players.get(g.ids[2]!)?.inRound).toBe(false);
    expect(choose(g, g.ids[2]!, 1)).toMatchObject({ code: 'NOT_YOUR_TURN' });
    expect(choose(g, g.ids[0]!, 3)).toMatchObject({ code: 'INVALID_MOVE' });
  });

  it('서든데스를 3번 해도 못 가리면 공동 1위', () => {
    const g = started(3);
    play(g, [1, 2, 2]);
    play(g, [2, 1, 2]);
    play(g, [2, 2, 1]);
    for (let i = 0; i < 3; i += 1) {
      expect(g.match.state.suddenDeath).toBe(i + 1);
      play(g, [1, 1, 1]);
    }
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect((g.io.last('game_over')!.ranks as { rank: number }[]).map((r) => r.rank)).toEqual([1, 1, 1]);
  });
});

describe('홀로 작은 수 방: 시간 초과와 봇 (LU-03, LU-07, LU-08, LA-03, LA-05)', () => {
  it('마감 때 확정하지 않은 사람의 숫자는 서버가 1~M에서 무작위로 고르고 isAuto', () => {
    const g = started(4);
    choose(g, g.ids[0]!, 1);
    g.scheduler.advance(15_000);
    expect(phaseOf(g.match)).toBe('REVEAL');
    const picks = g.io.last('reveal')!.picks as { playerId: string; n: number; isAuto: boolean }[];
    expect(picks).toHaveLength(4);
    for (const p of picks) expect(p.n >= 1 && p.n <= 4).toBe(true);
    expect(picks.filter((p) => p.isAuto)).toHaveLength(3);
    expect(picks.find((p) => p.playerId === g.ids[0])?.isAuto).toBe(false);
  });

  it('시간 초과가 연속 두 번이면 봇이 대신 하고, 직접 고르면 돌려받는다', () => {
    const g = started(3, { rounds: 7 });
    const a = g.ids[0]!;
    // 2명은 매번 직접 고르고 a만 가만히 있는다
    for (let r = 0; r < 2; r += 1) {
      choose(g, g.ids[1]!, 1);
      choose(g, g.ids[2]!, 2);
      g.scheduler.advance(15_000);
      g.scheduler.advance(FAST_TIMING.revealMs);
    }
    expect(g.match.state.players.get(a)?.autopilot).toBe(true);
    // 다음 라운드에서는 봇이 알아서 고르므로 a의 입력 없이도 끝난다
    choose(g, g.ids[1]!, 1);
    choose(g, g.ids[2]!, 2);
    for (let t = 0; t < 10 && phaseOf(g.match) === 'CHOOSING'; t += 1) g.scheduler.advance(500);
    expect(phaseOf(g.match)).toBe('REVEAL');
    g.scheduler.advance(FAST_TIMING.revealMs);
    // 직접 고르면 돌려받는다
    expect(choose(g, a, 1)).toEqual({ ok: true });
    expect(g.match.state.players.get(a)?.autopilot).toBe(false);
  });

  it('LA-06: 봇만으로 200판이 모두 끝나고 합법 선택만 한다 (3~12명)', () => {
    for (let i = 0; i < 200; i += 1) {
      const io = new FakeIO();
      const scheduler = new VirtualScheduler();
      const match = new LowestUniqueMatch(
        'LOWUNI',
        {
          ...lowestUnique.DEFAULT_LOWEST_UNIQUE_OPTIONS,
          maxPlayers: 3 + (i % 10),
          rounds: ([3, 5, 7] as const)[i % 3] as 3 | 5 | 7,
        },
        { io, scheduler, rng: createSeededRng(i + 1), timing: FAST_TIMING },
      );
      const host = match.join('guest-human-host000', '사람');
      if (!host.ok) throw new Error(host.code);
      while (match.state.players.size < match.state.options.maxPlayers)
        if (!match.handle(host.playerId, 'add_bot', {}).ok) break;
      expect(match.handle(host.playerId, 'start_game', {})).toEqual({ ok: true });
      scheduler.advance(FAST_TIMING.startCountdownMs);
      for (let t = 0; t < 600 && phaseOf(match) !== 'GAME_OVER'; t += 1) scheduler.advance(5_000);
      expect(phaseOf(match)).toBe('GAME_OVER');
      expect(io.records).toHaveLength(1);
      const range = io.records[0]!.range;
      for (const b of io.broadcasts)
        if (b.type === 'reveal')
          for (const p of b.payload.picks as { n: number }[]) expect(p.n >= 1 && p.n <= range).toBe(true);
    }
  });
});
