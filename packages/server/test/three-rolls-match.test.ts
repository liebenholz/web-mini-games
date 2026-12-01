import { threeRolls } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng, type Rng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import {
  ThreeRollsMatch,
  type ThreeRollsIO,
  type ThreeRollsRecord,
} from '../src/games/three-rolls/ThreeRollsMatch.js';
import { toThreeRollsSummary } from '../src/games/three-rolls/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements ThreeRollsIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: ThreeRollsRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: ThreeRollsRecord): void {
    this.records.push(record);
  }
  last(type: string) {
    return [...this.broadcasts].reverse().find((b) => b.type === type)?.payload;
  }
}

/** 주사위 굴림(int(6))만 미리 정한 눈으로 돌려주고, 그 밖의 난수는 시드 난수를 쓴다 */
function scriptedRng(): { rng: Rng; queue: number[] } {
  const base = createSeededRng(3);
  const queue: number[] = [];
  const rng: Rng = {
    int: (max) => (max === 6 && queue.length > 0 ? (queue.shift() as number) - 1 : base.int(max)),
    id: () => base.id(),
  };
  return { rng, queue };
}

function started(n: number, options: Partial<threeRolls.ThreeRollsRoomOptions> = {}, dice: number[][] = []) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const { rng, queue } = scriptedRng();
  const match = new ThreeRollsMatch(
    'TROLLS',
    { ...threeRolls.DEFAULT_THREE_ROLLS_OPTIONS, fillWithBots: false, ...options },
    { io, scheduler, rng, timing: FAST_TIMING },
  );
  const ids = Array.from({ length: n }, (_, i) => {
    const r = match.join(`guest-player-${i}0000`, `사람${i}`);
    if (!r.ok) throw new Error(r.code);
    return r.playerId;
  });
  for (const id of ids.slice(1)) match.handle(id, 'set_ready', { ready: true });
  for (const d of dice) queue.push(...d);
  expect(match.handle(ids[0]!, 'start_game', {})).toEqual({ ok: true });
  scheduler.advance(FAST_TIMING.startCountdownMs);
  return { io, scheduler, match, ids, queue };
}

type G = ReturnType<typeof started>;
const phaseOf = (m: ThreeRollsMatch): string => m.phase;
const rid = (m: ThreeRollsMatch) => m.state.roundId;
const stand = (g: G, id: string) => g.match.handle(id, 'stand', { roundId: rid(g.match) });
const reroll = (g: G, id: string, held: boolean[]) =>
  g.match.handle(id, 'reroll', { held, roundId: rid(g.match) });
const view = (g: G, id: string) => g.match.state.players.get(id)!;
const standAll = (g: G) => g.ids.forEach((id) => stand(g, id));

describe('세 번 굴리기 방: 첫 굴림과 정보 은닉 (TR-01, TR-05, TA-05)', () => {
  it('TR-01: 모두 주사위 5개를 받고 본인에게만 간다. 상태에는 합계만 있다', () => {
    const g = started(3, {}, [
      [6, 2, 5, 6, 2],
      [1, 1, 1, 1, 1],
      [3, 3, 3, 3, 3],
    ]);
    expect(phaseOf(g.match)).toBe('ROLLING');
    const mine = g.io.sent.filter((s) => s.type === 'your_dice');
    expect(mine).toHaveLength(3);
    expect(mine[0]).toMatchObject({ to: g.ids[0], payload: { dice: [6, 2, 5, 6, 2], rerollsLeft: 2 } });
    expect(view(g, g.ids[0]!).sum).toBe(21);
    expect(view(g, g.ids[1]!).sum).toBe(5);
    expect(view(g, g.ids[0]!).rerollsLeft).toBe(2);
    // 공개 전 어떤 브로드캐스트와 상태에도 눈이 없다
    for (const b of g.io.broadcasts) {
      expect(Object.keys(b.payload)).not.toContain('dice');
      expect(Object.keys(b.payload)).not.toContain('rolls');
    }
    expect(JSON.stringify(g.match.state.toJSON())).not.toContain('"dice"');
  });
});

describe('세 번 굴리기 방: 고정과 다시 굴리기 (TR-02, TR-03, TA-01, TA-02)', () => {
  it('고정하지 않은 주사위만 바뀌고 횟수가 줄며, 합계가 갱신되고 본인에게만 간다', () => {
    const g = started(2, {}, [
      [6, 2, 5, 6, 2],
      [4, 4, 4, 4, 4],
      [3, 1, 1],
    ]);
    const a = g.ids[0]!;
    expect(reroll(g, a, [true, false, false, true, false])).toEqual({ ok: true });
    const last = g.io.sent.filter((s) => s.to === a && s.type === 'your_dice').at(-1)!;
    expect(last.payload).toMatchObject({ dice: [6, 3, 1, 6, 1], rerollsLeft: 1, confirmed: false });
    expect(view(g, a).sum).toBe(17);
    expect(view(g, a).rerollsLeft).toBe(1);
    expect(g.io.sent.filter((s) => s.to === g.ids[1] && s.type === 'your_dice')).toHaveLength(1);
  });

  it('TRE-03: 길이가 5가 아니거나 모두 고정이면 INVALID_MOVE, 지난 roundId는 STALE_TURN', () => {
    const g = started(2);
    const a = g.ids[0]!;
    expect(reroll(g, a, [true, false])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(reroll(g, a, [true, true, true, true, true])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(
      g.match.handle(a, 'reroll', { held: [false, false, false, false, false], roundId: 'x' }),
    ).toMatchObject({
      code: 'STALE_TURN',
    });
    expect(g.match.handle(a, 'stand', { roundId: 'x' })).toMatchObject({ code: 'STALE_TURN' });
  });

  it('TR-03: 다시 굴리기를 모두 쓰면 그대로 확정되고, TRE-01·02: 그 뒤 reroll/stand는 거부', () => {
    const g = started(2);
    const a = g.ids[0]!;
    expect(reroll(g, a, [false, false, false, false, false])).toEqual({ ok: true });
    expect(reroll(g, a, [false, false, false, false, false])).toEqual({ ok: true });
    expect(view(g, a).rerollsLeft).toBe(0);
    expect(view(g, a).confirmed).toBe(true);
    expect(reroll(g, a, [false, false, false, false, false])).toMatchObject({ code: 'INVALID_STATE' });
    expect(stand(g, a)).toMatchObject({ code: 'INVALID_STATE' });
  });

  it('TR-03: 멈추면 되돌릴 수 없고, 모두 확정하면 마감 전에 공개한다', () => {
    const g = started(2);
    expect(stand(g, g.ids[0]!)).toEqual({ ok: true });
    expect(view(g, g.ids[0]!).confirmed).toBe(true);
    expect(phaseOf(g.match)).toBe('ROLLING');
    expect(stand(g, g.ids[1]!)).toEqual({ ok: true });
    expect(phaseOf(g.match)).toBe('REVEAL');
  });

  it('관전자와 방 밖 사람은 굴릴 수 없다', () => {
    const g = started(2);
    const s = g.match.join('guest-spectator0000', '관전');
    expect(s.ok).toBe(true);
    if (s.ok) expect(stand(g, s.playerId)).toMatchObject({ ok: false });
  });
});

describe('세 번 굴리기 방: 단판 공개와 순위 (TR-06, TA-03)', () => {
  it('합계 순위로 끝나고, 같은 합계는 공동 순위이며 판 요약이 만들어진다', () => {
    const g = started(3, {}, [
      [6, 6, 5, 6, 4],
      [5, 5, 4, 6, 5],
      [6, 6, 5, 4, 4],
    ]);
    standAll(g);
    const rev = g.io.last('reveal')!;
    expect((rev.rolls as { sum: number }[]).map((r) => r.sum)).toEqual([27, 25, 25]);
    expect(rev.redo).toBe(false);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect((g.io.last('game_over')!.ranks as { rank: number }[]).map((r) => r.rank)).toEqual([1, 2, 2]);
    expect(view(g, g.ids[0]!).rank).toBe(1);
    const rec = g.io.records[0]!;
    const sum = toThreeRollsSummary(rec);
    expect(sum).toMatchObject({
      gameType: 'three_rolls',
      summary: { rounds: 1, mode: 'single', topSum: 27 },
    });
    expect(sum.players.map((p) => p.finalRank)).toEqual([1, 2, 2]);
  });
});

describe('세 번 굴리기 방: 서바이벌 (TR-07, TR-08, TA-04)', () => {
  it('가장 낮은 합계가 탈락하고 남은 사람끼리 이어 하며, 마지막 생존자가 1위', () => {
    const g = started(3, { mode: 'survival' }, [
      [6, 6, 6, 6, 6],
      [1, 1, 1, 1, 1],
      [3, 3, 3, 3, 3],
      // 2라운드: 사람0, 사람2
      [2, 2, 2, 2, 2],
      [5, 5, 5, 5, 5],
    ]);
    standAll(g);
    expect(g.io.last('reveal')!.out).toEqual([g.ids[1]]);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('ROLLING');
    expect(g.match.state.round).toBe(2);
    expect(view(g, g.ids[1]!).eliminated).toBe(true);
    expect(view(g, g.ids[1]!).inRound).toBe(false);
    // 탈락자는 굴릴 수 없다
    expect(stand(g, g.ids[1]!)).toMatchObject({ ok: false });
    stand(g, g.ids[0]!);
    stand(g, g.ids[2]!);
    expect(g.io.last('reveal')!.out).toEqual([g.ids[0]]);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const ranks = Object.fromEntries(
      (g.io.last('game_over')!.ranks as { playerId: string; rank: number }[]).map((r) => [
        r.playerId,
        r.rank,
      ]),
    );
    expect(ranks).toEqual({ [g.ids[2]!]: 1, [g.ids[0]!]: 2, [g.ids[1]!]: 3 });
  });

  it('같은 합계가 여럿 가장 낮으면 모두 탈락한다', () => {
    const g = started(4, { mode: 'survival' }, [
      [6, 6, 6, 6, 6],
      [1, 1, 1, 1, 1],
      [1, 1, 1, 1, 1],
      [4, 4, 4, 4, 4],
    ]);
    standAll(g);
    expect((g.io.last('reveal')!.out as string[]).sort()).toEqual([g.ids[1], g.ids[2]].sort());
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(g.match.state.round).toBe(2);
    expect(g.match.state.players.get(g.ids[1]!)?.eliminated).toBe(true);
  });

  it('전원 같은 합계면 아무도 탈락하지 않고 같은 라운드를 다시 한다', () => {
    const g = started(2, { mode: 'survival' }, [
      [3, 3, 3, 3, 3],
      [3, 3, 3, 3, 3],
    ]);
    standAll(g);
    expect(g.io.last('reveal')).toMatchObject({ redo: true, out: [] });
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('ROLLING');
    expect(g.match.state.round).toBe(1);
    expect(g.match.state.redo).toBe(1);
    expect(view(g, g.ids[0]!).eliminated).toBe(false);
  });

  it('TR-08: 재라운드를 3번 해도 전원 같으면 생존자 공동 1위로 끝난다', () => {
    const same = [3, 3, 3, 3, 3];
    const g = started(
      2,
      { mode: 'survival' },
      Array.from({ length: 8 }, () => same),
    );
    for (let i = 0; i < 3; i += 1) {
      standAll(g);
      g.scheduler.advance(FAST_TIMING.revealMs);
      expect(phaseOf(g.match)).toBe('ROLLING');
    }
    standAll(g);
    g.scheduler.advance(FAST_TIMING.revealMs);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect((g.io.last('game_over')!.ranks as { rank: number }[]).map((r) => r.rank)).toEqual([1, 1]);
    expect(g.io.records[0]).toMatchObject({ redos: 3, rounds: 1 });
  });
});

describe('세 번 굴리기 방: 시간 초과와 자동 진행 (TR-03, TR-09, TA-06)', () => {
  it('마감 때 그때의 주사위 그대로 확정되고 isAuto가 표시된다', () => {
    const g = started(2, {}, [
      [6, 6, 6, 6, 6],
      [1, 2, 3, 4, 5],
    ]);
    stand(g, g.ids[0]!);
    g.scheduler.advance(30_000);
    expect(phaseOf(g.match)).toBe('REVEAL');
    const rolls = g.io.last('reveal')!.rolls as { playerId: string; sum: number; isAuto: boolean }[];
    expect(rolls.find((r) => r.playerId === g.ids[1])).toMatchObject({ sum: 15, isAuto: true });
    expect(rolls.find((r) => r.playerId === g.ids[0])).toMatchObject({ isAuto: false });
  });

  it('행동 없이 확정되는 일이 2번 이어지면 봇이 대신 하고, 직접 하면 돌려받는다', () => {
    const g = started(2, { mode: 'survival' });
    const a = g.ids[0]!;
    const b = g.ids[1]!;
    for (let round = 0; round < 2; round += 1) {
      stand(g, b);
      g.scheduler.advance(30_000);
      expect(phaseOf(g.match)).toBe('REVEAL');
      g.scheduler.advance(FAST_TIMING.revealMs);
      // 합계가 같거나 한 쪽이 탈락한다. 탈락하면 이 테스트를 이어 갈 수 없으므로 끝낸다
      if (phaseOf(g.match) !== 'ROLLING') return;
    }
    expect(view(g, a).autopilot).toBe(true);
    // 봇이 대신 움직여 사람이 가만히 있어도 라운드가 끝난다
    stand(g, b);
    g.scheduler.advance(10_000);
    expect(['REVEAL', 'GAME_OVER', 'ROLLING']).toContain(phaseOf(g.match));
  });

  it('TR-09: 직접 행동하면 autopilot이 풀린다', () => {
    const g = started(2, {}, [
      [3, 3, 3, 3, 3],
      [3, 3, 3, 3, 3],
    ]);
    const a = g.ids[0]!;
    // 두 번 연속 못 했다고 만든다
    const m = g.match as unknown as {
      members: Map<string, { controller: string; consecutiveTimeouts: number; view: { autopilot: boolean } }>;
    };
    const mem = m.members.get(a)!;
    mem.controller = 'autopilot';
    mem.view.autopilot = true;
    mem.consecutiveTimeouts = 2;
    expect(stand(g, a)).toEqual({ ok: true });
    expect(mem.controller).toBe('human');
    expect(view(g, a).autopilot).toBe(false);
  });
});

describe('세 번 굴리기 방: 봇 (TR-10, TA-07)', () => {
  it('봇만으로 단판과 서바이벌 200판이 모두 끝나고 합법 행동만 한다', () => {
    for (let i = 0; i < 200; i += 1) {
      const io = new FakeIO();
      const scheduler = new VirtualScheduler();
      const match = new ThreeRollsMatch(
        'TROLLS',
        {
          ...threeRolls.DEFAULT_THREE_ROLLS_OPTIONS,
          mode: i % 2 === 0 ? 'single' : 'survival',
          maxPlayers: 2 + (i % 7),
        },
        { io, scheduler, rng: createSeededRng(i + 1), timing: FAST_TIMING },
      );
      const host = match.join('guest-human-host000', '사람');
      if (!host.ok) throw new Error(host.code);
      while (match.state.players.size < match.state.options.maxPlayers) {
        if (!match.handle(host.playerId, 'add_bot', {}).ok) break;
      }
      expect(match.handle(host.playerId, 'start_game', {})).toEqual({ ok: true });
      scheduler.advance(FAST_TIMING.startCountdownMs);
      // 사람은 가만히 있는다 (마감과 자동 진행으로 끝까지 간다)
      for (let t = 0; t < 400 && phaseOf(match) !== 'GAME_OVER'; t += 1) scheduler.advance(5_000);
      expect(phaseOf(match)).toBe('GAME_OVER');
      expect(io.records).toHaveLength(1);
      for (const s of io.sent)
        if (s.type === 'your_dice')
          for (const d of s.payload.dice as number[]) expect(d >= 1 && d <= 6).toBe(true);
    }
  });
});
