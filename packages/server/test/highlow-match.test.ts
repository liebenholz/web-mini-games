import { highlow, type challenge } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { createSeededRng } from '../src/framework/rng.js';
import { VirtualScheduler } from '../src/framework/scheduler.js';
import { HighlowMatch, type HighlowIO, type HighlowRecord } from '../src/games/highlow/HighlowMatch.js';
import { toHighlowSummary } from '../src/games/highlow/record.js';
import { FAST_TIMING } from './helpers.js';

class FakeIO implements HighlowIO {
  readonly broadcasts: { type: string; payload: Record<string, unknown> }[] = [];
  readonly records: HighlowRecord[] = [];
  broadcast(type: string, payload: object): void {
    this.broadcasts.push({ type, payload: payload as Record<string, unknown> });
  }
  sendTo(): void {}
  onAbandoned(): void {}
  onListingChange(): void {}
  onKick(): void {}
  onFinished(record: HighlowRecord): void {
    this.records.push(record);
  }
  all(type: string) {
    return this.broadcasts.filter((b) => b.type === type).map((b) => b.payload);
  }
  last(type: string) {
    return this.all(type).at(-1);
  }
}

function started(n = 2, options: Partial<highlow.HighlowRoomOptions> = {}, seed = 9) {
  const io = new FakeIO();
  const scheduler = new VirtualScheduler();
  const match = new HighlowMatch(
    'HIGHLO',
    { ...highlow.DEFAULT_HIGHLOW_OPTIONS, fillWithBots: false, ...options },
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
const phaseOf = (m: HighlowMatch): string => m.phase;

/** 지금 라운드의 시드로 만든 코스에서 k번 답한 기록. 맞는 쪽을 고르고, 같은 숫자면 일부러 틀린다 */
function play(g: G, k: number, wrongAt: readonly number[] = []): number[] {
  // 서버는 실제로 흐른 시간(+여유 2초)보다 앞선 입력을 인정하지 않는다 (RN-12). 답한 만큼 시간을 보낸다
  g.scheduler.advance(k * 200);
  const course = new highlow.HighlowCourse(g.match.state.seed);
  const run = new highlow.HighlowRun(course);
  const inputs: number[] = [];
  for (let i = 0; i < k; i += 1) {
    const cur = run.current;
    const next = course.rankAt(run.index + 1);
    let high = next > cur || (next === cur && true);
    if (wrongAt.includes(i)) high = next > cur ? false : true;
    run.answer(i * 12, high);
    inputs.push(highlow.encodeInput(i * 12, high));
  }
  return inputs;
}

const finish = (g: G, i: number, inputs: number[], endTick = 0) =>
  g.match.handle(g.ids[i]!, 'finish', { inputs, endTick });
const score = (g: G, i: number) => g.match.state.players.get(g.ids[i]!)!;

describe('높낮이 맞히기 방: 시작과 한 판 (HL-10, HA-07, HA-09)', () => {
  it('run_start에 규칙 버전, 라운드, 제한 틱이 있고 시드로 모두가 같은 카드를 본다', () => {
    const g = started(2, { limitSeconds: 30, rounds: 3 });
    const rs = g.io.all('run_start')[0] as challenge.ChallengeServerMessages['run_start'];
    expect(rs).toMatchObject({ rules: highlow.HIGHLOW_RULES_VERSION, round: 1, rounds: 3, limitTicks: 1800 });
    expect(g.match.state.round).toBe(1);
  });

  it('서버가 입력 기록을 다시 돌려 최장 연속과 총 정답을 정하고 보조 값으로 순위를 정한다', () => {
    const g = started(3);
    const a = play(g, 12);
    const b = play(g, 6);
    expect(finish(g, 0, a)).toEqual({ ok: true });
    expect(finish(g, 1, b)).toEqual({ ok: true });
    const expectA = highlow.simulate(new highlow.HighlowCourse(g.match.state.seed), a, 1_000_000);
    expect([score(g, 0).score, score(g, 0).detail]).toEqual([expectA.score, expectA.detail]);
    expect(phaseOf(g.match)).toBe('RUNNING');
    expect(finish(g, 2, [])).toEqual({ ok: true });
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const go = g.io.last('game_over')!.ranking as {
      playerId: string;
      score: number;
      detail: number;
      rank: number;
    }[];
    expect(go.map((r) => r.rank)).toEqual([...go.map((r) => r.rank)].sort((x, y) => x - y));
    expect(go.at(-1)).toMatchObject({ score: 0, detail: 0 });
    // 순위 비교: 점수, 같으면 보조 값
    const byId = Object.fromEntries(go.map((r) => [r.playerId, r]));
    const ra = byId[g.ids[0]!]!;
    const rb = byId[g.ids[1]!]!;
    if (ra.score !== rb.score) expect(ra.rank < rb.rank).toBe(ra.score > rb.score);
  });

  it('HA-06: 올바르지 않은 입력 기록은 INVALID_MOVE, 두 번 보내면 INVALID_STATE', () => {
    const g = started(2);
    expect(finish(g, 0, [5, 3])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(finish(g, 0, [1.5])).toMatchObject({ code: 'INVALID_MOVE' });
    expect(finish(g, 0, [])).toEqual({ ok: true });
    expect(finish(g, 0, [])).toMatchObject({ code: 'INVALID_STATE' });
  });

  it('HL-06: 12틱 안의 중복 입력은 룰이 무시해 점수가 늘지 않는다', () => {
    const g = started(2);
    const spam = Array.from({ length: 10 }, (_, i) => highlow.encodeInput(i, true));
    finish(g, 0, spam);
    expect(score(g, 0).score).toBeLessThanOrEqual(1);
  });

  it('RN-12: 실제 흐른 시간보다 앞선 입력은 인정하지 않는다', () => {
    const g = started(2);
    // 방금 시작했는데 20초치(1200틱) 입력을 한꺼번에 보낸다
    const fast = Array.from({ length: 40 }, (_, i) => highlow.encodeInput(i * 12 + 600, true));
    finish(g, 0, fast);
    expect(score(g, 0).detail).toBe(0);
  });

  it('RN-09: 마감까지 기록을 못 받은 사람은 0점 no_record', () => {
    const g = started(2);
    finish(g, 0, play(g, 5));
    g.scheduler.advance(60_000 + 20_000);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect(score(g, 1)).toMatchObject({ score: 0, reason: 'no_record' });
  });
});

describe('높낮이 맞히기 방: 여러 라운드 (HL-09, 13장)', () => {
  it('라운드가 끝나면 라운드 순위와 누적을 알리고, 새 시드로 다음 라운드를 시작해 합으로 최종 순위를 정한다', () => {
    const g = started(2, { rounds: 3 });
    const seeds: number[] = [g.match.state.seed];
    const totals: number[] = [0, 0];
    const detail: number[] = [0, 0];
    for (let round = 1; round <= 3; round += 1) {
      expect(g.match.state.round).toBe(round);
      const inputs = [play(g, 8 + round), play(g, 4)];
      for (let i = 0; i < 2; i += 1) {
        finish(g, i, inputs[i]!);
        const r = highlow.simulate(new highlow.HighlowCourse(g.match.state.seed), inputs[i]!, 1_000_000);
        totals[i] = (totals[i] ?? 0) + r.score;
        detail[i] = (detail[i] ?? 0) + r.detail;
      }
      if (round < 3) {
        expect(phaseOf(g.match)).toBe('ROUND_RESULT');
        const re = g.io.last('round_end') as {
          round: number;
          rounds: number;
          ranking: { total: number; totalDetail: number; playerId: string }[];
        };
        expect(re).toMatchObject({ round, rounds: 3 });
        const mine = re.ranking.find((r) => r.playerId === g.ids[0]);
        expect([mine?.total, mine?.totalDetail]).toEqual([totals[0], detail[0]]);
        g.scheduler.advance(FAST_TIMING.revealMs);
        // 새 run_start가 오고, 카운트다운이 끝나면 다음 라운드가 열린다
        const rs = g.io.last('run_start') as challenge.ChallengeServerMessages['run_start'];
        expect(rs.round).toBe(round + 1);
        expect(seeds).not.toContain(rs.seed);
        seeds.push(rs.seed);
        expect(phaseOf(g.match)).toBe('ROUND_RESULT');
        g.scheduler.advance(FAST_TIMING.startCountdownMs);
        expect(phaseOf(g.match)).toBe('RUNNING');
        expect(score(g, 0)).toMatchObject({ finished: false, score: 0, detail: 0, total: totals[0] });
      }
    }
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    const go = g.io.last('game_over')!.ranking as { playerId: string; score: number; detail: number }[];
    const me = go.find((r) => r.playerId === g.ids[0])!;
    expect([me.score, me.detail]).toEqual([totals[0], detail[0]]);
    const rec = g.io.records[0]!;
    expect(rec.rounds).toBe(3);
    expect(rec.seeds).toEqual(seeds);
    const sum = toHighlowSummary(rec);
    expect(sum.summary).toMatchObject({ rounds: 3, seeds });
    expect((sum.summary.roundInputs as number[][][])[0]).toHaveLength(3);
  });

  it('라운드 사이에 나간 사람은 다음 라운드부터 기록 없이(0점) 끝난 것으로 센다', () => {
    const g = started(3, { rounds: 3 });
    for (let i = 0; i < 3; i += 1) finish(g, i, play(g, 5));
    expect(phaseOf(g.match)).toBe('ROUND_RESULT');
    g.match.leave(g.ids[2]!);
    g.scheduler.advance(FAST_TIMING.revealMs + FAST_TIMING.startCountdownMs);
    expect(phaseOf(g.match)).toBe('RUNNING');
    expect(score(g, 2)).toMatchObject({ finished: true, reason: 'no_record', score: 0 });
  });

  it('러너·탑 쌓기처럼 한 라운드면 round_end 없이 바로 끝난다', () => {
    const g = started(2, { rounds: 1 });
    finish(g, 0, []);
    finish(g, 1, []);
    expect(phaseOf(g.match)).toBe('GAME_OVER');
    expect(g.io.all('round_end')).toHaveLength(0);
  });
});

describe('높낮이 맞히기 방: 봇 (HL-11)', () => {
  it('봇과 함께 여러 라운드를 사람 없이 마감으로 끝까지 진행한다 (30판)', () => {
    for (let i = 0; i < 30; i += 1) {
      const io = new FakeIO();
      const scheduler = new VirtualScheduler();
      const rounds = ([1, 3, 5] as const)[i % 3] as 1 | 3 | 5;
      const match = new HighlowMatch(
        'HIGHLO',
        { ...highlow.DEFAULT_HIGHLOW_OPTIONS, limitSeconds: 30, rounds, maxPlayers: 2 + (i % 7) },
        { io, scheduler, rng: createSeededRng(i + 1), timing: FAST_TIMING },
      );
      const host = match.join('guest-human-host000', '사람');
      if (!host.ok) throw new Error(host.code);
      while (match.state.players.size < match.state.options.maxPlayers)
        if (!match.handle(host.playerId, 'add_bot', {}).ok) break;
      expect(match.handle(host.playerId, 'start_game', {})).toEqual({ ok: true });
      for (let t = 0; t < 2000 && phaseOf(match) !== 'GAME_OVER'; t += 1) scheduler.advance(5_000);
      expect(phaseOf(match)).toBe('GAME_OVER');
      const rec = io.records[0]!;
      expect(rec.rounds).toBe(rounds);
      for (const p of rec.players) {
        expect(p.score).toBeGreaterThanOrEqual(0);
        if (p.isBot) expect(p.score).toBeGreaterThan(0);
      }
    }
  });
});
