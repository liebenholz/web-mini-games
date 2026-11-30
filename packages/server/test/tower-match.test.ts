import { tower } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { TowerMatch, type TowerIO, type TowerRecord } from '../src/games/tower/TowerMatch.js';
import { toTowerSummary } from '../src/games/tower/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements TowerIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: TowerRecord[] = [];
  abandoned = 0;
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(to: string, type: string, payload: object): void {
    this.sent.push({ to, type, payload: payload as Record<string, unknown> });
  }
  onAbandoned(): void {
    this.abandoned += 1;
  }
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: TowerRecord): void {
    this.records.push(record);
  }
  all(type: string) {
    return this.broadcasts.filter((b) => b.type === type).map((b) => b.payload);
  }
  last(type: string) {
    return this.all(type).at(-1);
  }
}

function setup(options: Partial<tower.TowerRoomOptions> = {}, seed = 7) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new TowerMatch(
    'TOWERR',
    { ...tower.DEFAULT_TOWER_OPTIONS, fillWithBots: false, ...options },
    { io, scheduler, rng: createSeededRng(seed), timing: FAST_TIMING },
  );
  return { io, scheduler, match };
}

function joinOk(match: TowerMatch, guestId: string, nickname: string): string {
  const r = match.join(guestId, nickname);
  if (!r.ok) throw new Error(`join failed: ${r.code}`);
  return r.playerId;
}

const phaseOf = (m: TowerMatch): string => m.phase;

function started(n = 2, options: Partial<tower.TowerRoomOptions> = {}, seed = 7) {
  const ctx = setup(options, seed);
  const ids = Array.from({ length: n }, (_, i) => joinOk(ctx.match, `guest-player-${i}0000`, `사람${i}`));
  for (const id of ids.slice(1)) ctx.match.handle(id, 'set_ready', { ready: true });
  expect(ctx.match.handle(ids[0]!, 'start_game', {})).toEqual({ ok: true });
  const start = ctx.io.last('run_start') as unknown as tower.TowerServerMessages['run_start'];
  ctx.scheduler.advance(FAST_TIMING.startCountdownMs);
  expect(ctx.match.phase).toBe('RUNNING');
  return { ...ctx, ids, start };
}

/** 시드로 코스를 만들어 봇(skill 1)이 쌓는 입력 기록과 결과 */
function bestRun(seed: number, limitTicks: number) {
  return tower.towerBot(new tower.TowerCourse(seed), limitTicks, 1, () => 0.5);
}

describe('탑 쌓기 방: 시작 (TW-10, RN-08)', () => {
  it('시작을 누르면 시드와 시작 시각을 알리고 제한 틱은 초 × 60이다', () => {
    const g = started(2, { limitSeconds: 60 });
    expect(g.start.limitTicks).toBe(60 * 60);
    expect(g.start.rules).toBe(tower.TOWER_RULES_VERSION);
    expect(g.match.state.seed).toBe(g.start.seed);
  });
});

describe('입력 기록 재계산 (TW-10)', () => {
  it('TA-09: 입력 기록을 서버가 다시 돌려 확정한 층 수가 룰과 같고, 제한 시간까지 쌓으면 time이다', () => {
    const g = started(2, { limitSeconds: 60 });
    const run = bestRun(g.start.seed, g.start.limitTicks);
    g.scheduler.advance(g.start.limitTicks * g.start.tickMs);
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: run.inputs, endTick: run.result.endTick })).toEqual({
      ok: true,
    });
    const end = g.io.last('run_end')!;
    expect(end.score).toBe(run.result.score);
    expect(end.reason).toBe(run.result.reason);
    expect(g.io.records.length).toBe(0);
  });

  it('TA-09: 클라이언트가 말한 틱이 달라도 서버 값이 쓰이고 불일치를 센다. 빗나가면 miss', () => {
    const g = started(2, { limitSeconds: 60 });
    g.scheduler.advance(1000 * (FAST_TIMING.msPerTurnSecond / 1000));
    // 첫 층 뒤 어느 틱에 놓으면 빗나가는지 룰로 찾는다
    let miss: number[] | null = null;
    for (let t = 1; t < 400 && !miss; t += 1) {
      const inputs = [0, t];
      if (tower.simulate(new tower.TowerCourse(g.start.seed), inputs, 1000).reason === 'miss') miss = inputs;
    }
    expect(miss).not.toBeNull();
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: miss, endTick: 99999 })).toEqual({ ok: true });
    expect(g.io.last('run_end')!.reason).toBe('miss');
    g.scheduler.advance(g.start.limitTicks * g.start.tickMs + 20_000);
    expect(g.io.records[0]!.mismatches).toBe(1);
  });

  it('TWE-02: 오름차순이 아니거나 범위 밖이면 INVALID_MOVE이고 다시 보낼 수 있다', () => {
    const g = started(2);
    const id = g.ids[0]!;
    for (const inputs of [[5, 5], [5, 4], [-1], [1.5], 'x', [g.start.limitTicks]]) {
      expect(g.match.handle(id, 'finish', { inputs, endTick: 0 })).toMatchObject({
        ok: false,
        code: 'INVALID_MOVE',
      });
    }
    expect(g.match.handle(id, 'finish', { inputs: [], endTick: 0 })).toEqual({ ok: true });
  });

  it('TWE-03: 입력이 1,000개를 넘으면 INVALID_MOVE', () => {
    const g = started(2);
    const many = Array.from({ length: 1001 }, (_, i) => i);
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: many, endTick: 0 })).toMatchObject({
      ok: false,
      code: 'INVALID_MOVE',
    });
  });

  it('RN-12: 실제 시간보다 긴 쌓기를 주장하면 허용 틱까지만 인정한다', () => {
    const g = started(2, { limitSeconds: 60 });
    const run = bestRun(g.start.seed, g.start.limitTicks);
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: run.inputs, endTick: run.result.endTick })).toEqual({
      ok: true,
    });
    const end = g.io.last('run_end')!;
    expect(end.score as number).toBeLessThanOrEqual(tower.scoreAtTick(tower.TIME_SLACK_TICKS + 1));
    expect(end.score as number).toBeLessThan(run.result.score);
  });

  it('진행 표시는 흐른 시간으로 가능한 층 수를 넘으면 줄여서 전달한다', () => {
    const g = started(2);
    g.scheduler.advance(2000 * (FAST_TIMING.msPerTurnSecond / 1000));
    expect(g.match.handle(g.ids[0]!, 'progress', { score: 9999 })).toEqual({ ok: true });
    const shown = g.io.all('progress').find((p) => p.playerId === g.ids[0])!.score as number;
    expect(shown).toBeLessThanOrEqual(tower.scoreAtTick(2 * 60 + tower.TIME_SLACK_TICKS + 2));
    expect(shown).toBeLessThan(9999);
  });
});

describe('끝과 순위 (RN-09, RN-10, RN-13)', () => {
  it('모두 끝나면 바로 GAME_OVER이고 타이머가 남지 않으며 순위는 층 수 내림차순이다', () => {
    const g = started(2, { limitSeconds: 60 });
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('RUNNING');
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect(g.scheduler.pending).toBe(0);
    const ranking = g.io.last('game_over')!.ranking as { rank: number; score: number }[];
    expect(ranking.length).toBe(2);
    expect(ranking[0]!.score).toBeGreaterThanOrEqual(ranking[1]!.score);
  });

  it('마감까지 기록을 못 보낸 사람은 0층, 맨 뒤이고 no_record다', () => {
    const g = started(3, { limitSeconds: 60 });
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    g.scheduler.advance(g.start.limitTicks * g.start.tickMs + 20_000);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const last = (g.io.last('game_over')!.ranking as { playerId: string; reason: string }[]).at(-1)!;
    expect(last.playerId).toBe(g.ids[2]);
    expect(last.reason).toBe('no_record');
    expect(g.io.records[0]!.deadlineHit).toBe(true);
  });

  it('나간 사람은 기록 없이 끝나고, 사람이 모두 나가면 방이 닫히며 기록하지 않는다 (E-10)', () => {
    const g = started(3);
    g.match.leave(g.ids[2]!);
    expect(g.io.all('run_end').find((e) => e.playerId === g.ids[2])).toMatchObject({ reason: 'no_record' });
    g.match.leave(g.ids[0]!);
    g.match.leave(g.ids[1]!);
    expect(g.io.abandoned).toBe(1);
    expect(g.io.records.length).toBe(0);
  });
});

describe('봇 (TW-11)', () => {
  it('사람 1명 + 봇으로 한 판이 끝까지 가고 봇은 진행 표시를 하며 miss 또는 time으로 끝난다', () => {
    const g = started(1, { fillWithBots: true, maxPlayers: 4, limitSeconds: 60 });
    const bots = [...g.match.state.players.values()].filter((p) => p.isBot);
    expect(bots.length).toBe(3);
    g.scheduler.advance(3 * (FAST_TIMING.msPerTurnSecond / 1000) * 1000);
    expect(g.io.all('progress').some((p) => bots.some((b) => b.id === p.playerId))).toBe(true);
    // 봇의 진행 표시는 실제로 쌓은 층 수라서, 끝날 때의 점수를 넘지 않는다 (시간에 비례해 치솟지 않는다)
    g.scheduler.advance(10 * 1000 * (FAST_TIMING.msPerTurnSecond / 1000));
    const shown = g.io.all('progress').filter((p) => bots.some((b) => b.id === p.playerId));
    expect(shown.every((p) => (p.score as number) <= 20)).toBe(true);
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.scheduler.advance(g.start.limitTicks * g.start.tickMs + 20_000);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const ranking = g.io.last('game_over')!.ranking as { playerId: string; reason: string }[];
    for (const b of bots)
      expect(['miss', 'time']).toContain(ranking.find((r) => r.playerId === b.id)!.reason);
    expect(g.scheduler.pending).toBe(0);
  });
});

describe('기록 (tower.md 10장)', () => {
  it('판 요약에 시드, 층 수, 입력 기록이 들어가고 저장된 기록으로 같은 점수가 다시 나온다', () => {
    const g = started(2, { limitSeconds: 60 });
    const run = bestRun(g.start.seed, g.start.limitTicks);
    g.scheduler.advance(g.start.limitTicks * g.start.tickMs);
    g.match.handle(g.ids[0]!, 'finish', { inputs: run.inputs, endTick: run.result.endTick });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    const summary = toTowerSummary(g.io.records[0]!);
    expect(summary.gameType).toBe('tower');
    expect(summary.summary.forced).toBe(true);
    expect(summary.summary.moveCount).toBe(run.result.score);
    const again = tower.simulate(
      new tower.TowerCourse(summary.summary.seed as number),
      (summary.summary.inputs as number[][])[0]!,
      g.start.limitTicks,
    );
    expect(again.score).toBe((summary.summary.scores as number[])[0]);
  });

  it('리매치하면 대기실로 돌아가고 점수와 시드가 지워진다', () => {
    const g = started(2);
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    expect(g.match.handle(g.ids[0]!, 'rematch', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('WAITING');
    expect(g.match.state.seed).toBe(0);
    for (const p of g.match.state.players.values())
      expect(p).toMatchObject({ score: 0, finished: false, rank: 0 });
  });
});

describe('8명 (2026-11-30, 챌린지 최대 인원 6 → 8)', () => {
  it('8명이 앉아 모두 기록을 보내면 끝나고, 9번째는 관전이다', () => {
    const g = started(8, { maxPlayers: 8 });
    expect(g.match.state.players.size).toBe(8);
    expect(g.match.join('guest-late-0000000', '아홉째')).toMatchObject({ ok: true, role: 'spectator' });
    for (const id of g.ids) g.match.handle(id, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect((g.io.last('game_over')!.ranking as unknown[]).length).toBe(8);
    expect(g.scheduler.pending).toBe(0);
  });
});
