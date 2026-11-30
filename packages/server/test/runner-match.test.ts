import { runner } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { RunnerMatch, type RunnerIO, type RunnerRecord } from '../src/games/runner/RunnerMatch.js';
import { toRunnerSummary } from '../src/games/runner/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements RunnerIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly sent: { to: string; type: string; payload: Record<string, unknown> }[] = [];
  readonly records: RunnerRecord[] = [];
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
  onFinished(record: RunnerRecord): void {
    this.records.push(record);
  }
  all(type: string) {
    return this.broadcasts.filter((b) => b.type === type).map((b) => b.payload);
  }
  last(type: string) {
    return this.all(type).at(-1);
  }
}

function setup(options: Partial<runner.RunnerRoomOptions> = {}, seed = 7) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new RunnerMatch(
    'RUNNER',
    { ...runner.DEFAULT_RUNNER_OPTIONS, fillWithBots: false, ...options },
    { io, scheduler, rng: createSeededRng(seed), timing: FAST_TIMING },
  );
  return { io, scheduler, match };
}

function joinOk(match: RunnerMatch, guestId: string, nickname: string): string {
  const r = match.join(guestId, nickname);
  if (!r.ok) throw new Error(`join failed: ${r.code}`);
  return r.playerId;
}

const phaseOf = (m: RunnerMatch): string => m.phase;

/** 시작 버튼 → 카운트다운까지 (RUNNING 진입) */
function started(n = 2, options: Partial<runner.RunnerRoomOptions> = {}, seed = 7) {
  const ctx = setup(options, seed);
  const ids = Array.from({ length: n }, (_, i) => joinOk(ctx.match, `guest-player-${i}0000`, `사람${i}`));
  for (const id of ids.slice(1)) ctx.match.handle(id, 'set_ready', { ready: true });
  expect(ctx.match.handle(ids[0]!, 'start_game', {})).toEqual({ ok: true });
  const start = ctx.io.last('run_start') as unknown as runner.RunnerServerMessages['run_start'];
  ctx.scheduler.advance(FAST_TIMING.startCountdownMs);
  expect(ctx.match.phase).toBe('RUNNING');
  const course = new runner.Course(start.seed);
  return { ...ctx, ids, start, course };
}

const tickMs = (g: { start: { tickMs: number } }) => g.start.tickMs;
const perfect = (g: { course: runner.Course; start: { limitTicks: number } }) =>
  runner.planJumps(g.course, g.start.limitTicks);

describe('장애물 달리기 방: 시작 (RN-08)', () => {
  it('시작을 누르면 시드와 시작 시각을 모두에게 알리고, 시작 시각은 카운트다운이 끝나는 때다', () => {
    const ctx = setup();
    const a = joinOk(ctx.match, 'guest-player-a0000', '가나');
    const b = joinOk(ctx.match, 'guest-player-b0000', '다라');
    ctx.match.handle(b, 'set_ready', { ready: true });
    const before = ctx.scheduler.now();
    ctx.match.handle(a, 'start_game', {});
    expect(ctx.match.phase).toBe('STARTING');
    const msg = ctx.io.last('run_start') as unknown as runner.RunnerServerMessages['run_start'];
    expect(msg.startAt).toBe(before + FAST_TIMING.startCountdownMs);
    expect(msg.limitTicks).toBe(90 * 60);
    // 규칙 버전을 알려 클라이언트가 배포 시차를 알아챌 수 있게 한다
    expect(msg.rules).toBe(runner.RUNNER_RULES_VERSION);
    expect(Number.isInteger(msg.seed)).toBe(true);
    expect(ctx.match.state.seed).toBe(msg.seed);
    ctx.scheduler.advance(FAST_TIMING.startCountdownMs);
    expect(ctx.match.phase).toBe('RUNNING');
  });

  it('복귀한 사람에게 코스 정보를 다시 보낸다', () => {
    const g = started(2);
    g.match.disconnect(g.ids[1]!);
    g.match.reconnect(g.ids[1]!);
    expect(g.io.sent.some((s) => s.to === g.ids[1] && s.type === 'run_start')).toBe(true);
  });
});

describe('RN-11, RN-12 입력 기록 재계산', () => {
  it('RA-09: 완벽한 입력은 제한 시간까지 살아남은 점수로 확정되고, 서버 계산이 쓰인다', () => {
    const g = started(2);
    // 제한 시간까지 흘려 보낸다 (마감 전)
    g.scheduler.advance(g.start.limitTicks * tickMs(g));
    const r = g.match.handle(g.ids[0]!, 'finish', { inputs: perfect(g), endTick: g.start.limitTicks });
    expect(r).toEqual({ ok: true });
    const end = g.io.last('run_end')!;
    expect(end.reason).toBe('time');
    expect(end.score).toBe(runner.scoreAtTick(g.start.limitTicks));
  });

  it('RA-09: 클라이언트가 말한 점수나 틱이 달라도 서버 값이 쓰이고 불일치를 센다', () => {
    const g = started(2);
    g.scheduler.advance(1000 * (FAST_TIMING.msPerTurnSecond / 1000));
    // 점프 없이 부딪힌다. 클라이언트는 터무니없는 endTick을 말한다
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 99999 })).toEqual({ ok: true });
    const expected = runner.simulate(g.course, [], g.start.limitTicks);
    expect(g.io.last('run_end')!.score).toBe(expected.score);
    expect(g.io.last('run_end')!.reason).toBe('crash');
    g.scheduler.advance(g.start.limitTicks * tickMs(g) + 20_000);
    expect(g.io.records[0]!.mismatches).toBe(1);
  });

  it('RNE-03: 잘못된 입력 기록은 INVALID_MOVE이고 다시 보낼 수 있다', () => {
    const g = started(2);
    const id = g.ids[0]!;
    for (const inputs of [[5, 5], [5, 4], [-1], [1.5], 'x', [g.start.limitTicks]]) {
      const r = g.match.handle(id, 'finish', { inputs, endTick: 0 });
      expect(r).toMatchObject({ ok: false, code: 'INVALID_MOVE' });
    }
    expect(g.match.handle(id, 'finish', { inputs: [], endTick: 0 })).toEqual({ ok: true });
  });

  it('RNE-02: 두 번째 finish는 INVALID_STATE이고 첫 점수가 그대로다', () => {
    const g = started(3);
    const id = g.ids[0]!;
    expect(g.match.handle(id, 'finish', { inputs: [], endTick: 0 })).toEqual({ ok: true });
    const first = g.io.last('run_end')!.score;
    expect(g.match.handle(id, 'finish', { inputs: perfect(g), endTick: 1 })).toMatchObject({
      ok: false,
      code: 'INVALID_STATE',
    });
    expect(g.match.state.players.get(id)!.score).toBe(first);
  });

  it('RA-08, RN-12: 실제 시간보다 긴 달리기를 주장하면 허용 틱까지만 인정한다', () => {
    const g = started(2);
    // 시작 직후 제한 시간 전체를 달렸다고 주장한다
    expect(g.match.handle(g.ids[0]!, 'finish', { inputs: perfect(g), endTick: g.start.limitTicks })).toEqual({
      ok: true,
    });
    const end = g.io.last('run_end')!;
    const allowed = runner.TIME_SLACK_TICKS;
    expect(end.score).toBeLessThanOrEqual(runner.scoreAtTick(allowed + 1));
    expect(end.score).toBeLessThan(runner.scoreAtTick(g.start.limitTicks));
  });

  it('RNE-01, RNE-08: 달리는 중이 아니면 거부한다', () => {
    const ctx = setup();
    const a = joinOk(ctx.match, 'guest-player-a0000', '가나');
    expect(ctx.match.handle(a, 'finish', { inputs: [], endTick: 0 })).toMatchObject({
      ok: false,
      code: 'INVALID_STATE',
    });
    expect(ctx.match.handle(a, 'progress', { score: 0 })).toMatchObject({ ok: false, code: 'INVALID_STATE' });
  });

  it('관전자는 보낼 수 없다', () => {
    const g = started(2);
    const spec = joinOk(g.match, 'guest-spect-a0000', '구경');
    expect(g.match.handle(spec, 'finish', { inputs: [], endTick: 0 })).toMatchObject({
      ok: false,
      code: 'NOT_YOUR_TURN',
    });
  });
});

describe('RN-14 진행 표시', () => {
  it('RNE-06, RNE-07: 가능한 최댓값을 넘으면 줄이고, 너무 잦으면 무시한다', () => {
    const g = started(2);
    const id = g.ids[0]!;
    g.scheduler.advance(2000 * (FAST_TIMING.msPerTurnSecond / 1000));
    expect(g.match.handle(id, 'progress', { score: 99999 })).toEqual({ ok: true });
    const shown = g.io.all('progress').find((p) => p.playerId === id)!.score as number;
    expect(shown).toBeLessThan(99999);
    expect(shown).toBeLessThanOrEqual(runner.scoreAtTick(2 * 60 + runner.TIME_SLACK_TICKS + 2));
    const count = g.io.all('progress').length;
    // 바로 이어서 또 보내면 무시
    expect(g.match.handle(id, 'progress', { score: 1 })).toEqual({ ok: true });
    expect(g.io.all('progress').length).toBe(count);
    expect(g.match.handle(id, 'progress', { score: -1 })).toMatchObject({ ok: false, code: 'INVALID_MOVE' });
  });

  it('끝난 사람의 진행 표시는 조용히 무시한다', () => {
    const g = started(3);
    const id = g.ids[0]!;
    g.match.handle(id, 'finish', { inputs: [], endTick: 0 });
    const before = g.match.state.players.get(id)!.score;
    expect(g.match.handle(id, 'progress', { score: 5000 })).toEqual({ ok: true });
    expect(g.match.state.players.get(id)!.score).toBe(before);
  });
});

describe('RN-09, RN-10, RN-13 끝과 순위', () => {
  it('RA-11: 모두 끝나면 마감을 기다리지 않고 GAME_OVER, 타이머가 남지 않는다', () => {
    const g = started(2);
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('RUNNING');
    g.scheduler.advance(2000 * (FAST_TIMING.msPerTurnSecond / 1000));
    g.match.handle(g.ids[1]!, 'finish', { inputs: perfect(g).slice(0, 3), endTick: 0 });
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect(g.scheduler.pending).toBe(0);
    const ranking = g.io.last('game_over')!.ranking as { playerId: string; rank: number; score: number }[];
    expect(ranking.length).toBe(2);
    expect(ranking[0]!.score).toBeGreaterThanOrEqual(ranking[1]!.score);
    expect(g.match.state.players.get(ranking[0]!.playerId)!.rank).toBe(1);
  });

  it('RA-10, RN-13: 마감까지 기록을 못 보낸 사람은 0점, 맨 뒤다', () => {
    const g = started(3);
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('RUNNING');
    g.scheduler.advance(g.start.limitTicks * tickMs(g) + 20_000);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const last = (
      g.io.last('game_over')!.ranking as { playerId: string; reason: string; score: number }[]
    ).at(-1)!;
    expect(last.playerId).toBe(g.ids[2]);
    expect(last.reason).toBe('no_record');
    expect(last.score).toBe(0);
    expect(g.io.records[0]!.deadlineHit).toBe(true);
  });

  it('RA-10: 끊겼다가 마감 전에 돌아와 보낸 기록은 인정한다', () => {
    const g = started(2);
    const id = g.ids[1]!;
    g.match.disconnect(id);
    g.scheduler.advance(10 * (FAST_TIMING.msPerTurnSecond / 1000) * 1000);
    g.match.reconnect(id);
    expect(g.match.handle(id, 'finish', { inputs: [], endTick: 0 })).toEqual({ ok: true });
    expect(g.io.last('run_end')!.reason).toBe('crash');
  });

  it('RN-13: 달리는 중 나간 사람은 봇이 이어받지 않고 기록 없이 끝난다', () => {
    const g = started(3);
    g.match.leave(g.ids[2]!);
    const end = g.io.all('run_end').find((e) => e.playerId === g.ids[2])!;
    expect(end).toMatchObject({ score: 0, reason: 'no_record' });
    expect(g.match.state.players.get(g.ids[2]!)!.replaced).toBe(true);
    // 나머지 둘이 끝나면 판이 끝난다
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    expect(phaseOf(g.match)).toBe('GAME_OVER');
  });

  it('RN-13: 시작 카운트다운 중에 나간 사람도 기록 없이 끝난 것으로 센다', () => {
    const ctx = setup();
    const a = joinOk(ctx.match, 'guest-player-a0000', '가나');
    const b = joinOk(ctx.match, 'guest-player-b0000', '다라');
    const c = joinOk(ctx.match, 'guest-player-c0000', '마바');
    ctx.match.handle(b, 'set_ready', { ready: true });
    ctx.match.handle(c, 'set_ready', { ready: true });
    ctx.match.handle(a, 'start_game', {});
    ctx.match.leave(c);
    ctx.scheduler.advance(FAST_TIMING.startCountdownMs);
    expect(ctx.io.all('run_end').find((e) => e.playerId === c)).toMatchObject({ reason: 'no_record' });
    expect(ctx.match.phase).toBe('RUNNING');
  });

  it('사람이 모두 나가면 방을 닫고 기록하지 않는다 (E-10)', () => {
    const g = started(2);
    g.match.leave(g.ids[0]!);
    g.match.leave(g.ids[1]!);
    expect(g.io.abandoned).toBe(1);
    expect(g.io.records.length).toBe(0);
  });
});

describe('RN-15 봇', () => {
  it('RA-12: 사람 1명 + 봇으로 한 판이 끝까지 간다. 봇은 진행 표시를 하고 정해진 점수로 끝난다', () => {
    const g = started(1, { fillWithBots: true, maxPlayers: 4 });
    const bots = [...g.match.state.players.values()].filter((p) => p.isBot);
    expect(bots.length).toBe(3);
    // 1초 뒤 진행 표시가 나온다
    g.scheduler.advance(3 * (FAST_TIMING.msPerTurnSecond / 1000) * 1000);
    expect(g.io.all('progress').some((p) => bots.some((b) => b.id === p.playerId))).toBe(true);
    // 사람이 끝나고 마감까지 가면 봇은 모두 끝나 있다
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.scheduler.advance(g.start.limitTicks * tickMs(g) + 20_000);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const ranking = g.io.last('game_over')!.ranking as { playerId: string; reason: string }[];
    for (const b of bots) expect(ranking.find((r) => r.playerId === b.id)!.reason).not.toBe('no_record');
    expect(g.scheduler.pending).toBe(0);
  });

  it('봇만 있어도 사람이 끝나면 곧바로 끝나지 않고 봇이 끝날 때까지 기다린다', () => {
    const g = started(1, { fillWithBots: true, maxPlayers: 2 });
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    const bot = [...g.match.state.players.values()].find((p) => p.isBot)!;
    expect(bot.finished).toBe(false);
    expect(phaseOf(g.match)).toBe('RUNNING');
  });
});

describe('기록과 리매치', () => {
  it('판 요약에 시드, 점수, 입력 기록, 최고 점수가 들어간다', () => {
    const g = started(2);
    g.scheduler.advance(g.start.limitTicks * tickMs(g));
    g.match.handle(g.ids[0]!, 'finish', { inputs: perfect(g), endTick: g.start.limitTicks });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    const summary = toRunnerSummary(g.io.records[0]!);
    expect(summary.gameType).toBe('runner');
    expect(summary.endReason).toBe('all_finished');
    expect(summary.summary.moveCount).toBe(runner.scoreAtTick(g.start.limitTicks));
    expect(summary.summary.forced).toBe(true);
    expect(summary.summary.seed).toBe(g.start.seed);
    expect((summary.summary.inputs as number[][])[0]).toEqual(perfect(g));
    expect(summary.players.map((p) => p.finalRank).sort()).toEqual([1, 2]);
    // 저장된 시드와 입력으로 같은 점수를 다시 얻을 수 있다 (재현)
    const again = runner.simulate(
      new runner.Course(summary.summary.seed as number),
      (summary.summary.inputs as number[][])[0]!,
      g.start.limitTicks,
    );
    expect(again.score).toBe((summary.summary.scores as number[])[0]);
  });

  it('리매치하면 대기실로 돌아가고 점수와 순위가 지워진다', () => {
    const g = started(2);
    g.match.handle(g.ids[0]!, 'finish', { inputs: [], endTick: 0 });
    g.match.handle(g.ids[1]!, 'finish', { inputs: [], endTick: 0 });
    expect(g.match.handle(g.ids[0]!, 'rematch', {})).toEqual({ ok: true });
    expect(g.match.phase).toBe('WAITING');
    for (const p of g.match.state.players.values()) {
      expect(p).toMatchObject({ score: 0, finished: false, reason: '', rank: 0, seat: -1 });
    }
    expect(g.match.state.seed).toBe(0);
  });

  it('옵션: 제한 시간은 60/90/120만, 정원은 지금 인원보다 줄일 수 없다', () => {
    const ctx = setup();
    const a = joinOk(ctx.match, 'guest-player-a0000', '가나');
    joinOk(ctx.match, 'guest-player-b0000', '다라');
    expect(ctx.match.handle(a, 'set_options', { options: { limitSeconds: 60 } })).toEqual({ ok: true });
    expect(ctx.match.state.options.limitSeconds).toBe(60);
    expect(ctx.match.handle(a, 'set_options', { options: { limitSeconds: 45 } })).toMatchObject({
      ok: false,
    });
    expect(ctx.match.handle(a, 'set_options', { options: { maxPlayers: 2 } })).toEqual({ ok: true });
    expect(ctx.match.handle(a, 'set_options', { options: { maxPlayers: 6 } })).toEqual({ ok: true });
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
