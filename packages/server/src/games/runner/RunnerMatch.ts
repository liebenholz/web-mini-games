import { runner } from '@wmg/rules';
import {
  fail,
  LobbyMatch,
  OK,
  type HandleResult,
  type LobbyIO,
  type LobbyMember,
  type NewView,
  type ReplaceReason,
} from '../../framework/game/LobbyMatch.js';
import type { Rng } from '../../framework/rng.js';
import type { Scheduler } from '../../framework/scheduler.js';
import type { Timing } from '../liars-dice/LiarsDiceMatch.js';
import { RunnerPlayerState, RunnerState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = runner.RunnerRoomOptions;
type ServerMessages = runner.RunnerServerMessages;
type ServerMessageType = runner.RunnerServerMessageType;
type Phase = runner.RunnerPhase;
type EndReason = runner.RunnerEndReason;

export const RUNNER_SPECTATOR_LIMIT = 20;
const RNG_SCALE = 1_000_000;
/** RN-15: 봇 실력은 이 범위에서 판마다 정한다 (사람 점수 분포 근처, 플레이 테스트로 조정) */
const BOT_SKILL_MIN = 0.55;
const BOT_SKILL_SPAN = 0.25;

/** 엔진 → 네트워크. 방 어댑터(RunnerRoom)가 구현한다 */
export interface RunnerIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: RunnerRecord): void;
}

export interface RunnerRecord {
  readonly gameId: string;
  readonly roomCode: string;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly options: Options;
  readonly seed: number;
  readonly limitTicks: number;
  /** 마감까지 기다려서 끝난 판 (모두 끝나기 전에 마감) */
  readonly deadlineHit: boolean;
  /** 클라이언트가 말한 끝난 틱과 서버 계산이 달랐던 횟수 (RNE-04) */
  readonly mismatches: number;
  readonly players: readonly {
    readonly playerId: string;
    readonly guestId: string | null;
    readonly nickname: string;
    readonly seat: number;
    readonly isBot: boolean;
    readonly replaced: boolean;
    readonly score: number;
    readonly rank: number;
    readonly reason: EndReason;
    /** 사람의 입력 기록 (RN-11 재현용). 봇과 기록을 못 받은 사람은 빈 배열 */
    readonly inputs: readonly number[];
  }[];
}

export interface RunnerDeps {
  readonly io: RunnerIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<RunnerPlayerState> {
  seat: number;
  finished: boolean;
  score: number;
  reason: EndReason | null;
  inputs: readonly number[];
  lastProgressAt: number;
  /** 봇이 달릴 결과 (시작 때 한 번에 계산한다, RN-15) */
  plan: runner.RunResult | null;
}

/**
 * 장애물 달리기 한 방의 진행 (docs/specs/runner.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 시드와 시작 시각, 진행 표시 중계, 입력 기록 재계산(RN-11), 봇 달리기, 마감, 판 기록만 다룬다.
 * 달리는 동안 서버는 메시지를 받을 뿐이고 틱 루프가 없다 (원칙 7). 봇의 1초 간격 진행 표시만 단발 타이머를 이어 건다.
 */
export class RunnerMatch extends LobbyMatch<Options, RunnerPlayerState, Member, RunnerState, RunnerIO> {
  #bySeat = new Map<number, Member>();
  #course: runner.Course | null = null;
  #seed = 0;
  #startAt = 0;
  #limitTicks = 0;
  #tickMs: number = runner.TICK_MS;
  #deadline = 0;
  #gameId = '';
  #startedAt = new Date(0);
  #mismatches = 0;
  #deadlineHit = false;

  constructor(roomCode: string, options: Options, deps: RunnerDeps) {
    super(new RunnerState(), roomCode, options, deps);
    this.writeOptions();
    this.updateListing();
  }

  override get phase(): Phase {
    return this.state.phase as Phase;
  }

  // ───────────────────────── 대기실 훅 ─────────────────────────

  protected maxSeats(): number {
    return this.opts.maxPlayers;
  }

  protected spectatorLimit(): number {
    return RUNNER_SPECTATOR_LIMIT;
  }

  protected override notEnoughPlayersMessage(): string {
    return '2명 이상이 필요합니다.';
  }

  /** 지금 앉은 인원보다 정원을 줄일 수 없다 */
  protected override checkOptions(next: Options): string | null {
    return next.maxPlayers < this.seated().length ? '지금 인원보다 적게 줄일 수 없습니다.' : null;
  }

  protected override rematchOrder(a: Member, b: Member): number {
    return Number(a.spectator) - Number(b.spectator) || a.joinOrder - b.joinOrder;
  }

  protected createView(init: NewView): RunnerPlayerState {
    return new RunnerPlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<RunnerPlayerState>): Member {
    return {
      ...base,
      seat: -1,
      finished: false,
      score: 0,
      reason: null,
      inputs: [],
      lastProgressAt: -Infinity,
      plan: null,
    };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return runner.parseRunnerOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.limitSeconds = v.limitSeconds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'RUNNING';
  }

  protected isGameOver(): boolean {
    return this.phase === 'GAME_OVER';
  }

  protected notifyReplaced(m: Member, reason: ReplaceReason): void {
    this.io.broadcast('player_replaced', { playerId: m.id, nickname: m.nickname, reason });
  }

  /**
   * RN-13: 나간 사람은 봇이 이어서 달리지 않고 기록 없이 끝난 것으로 센다 (이어받을 의미가 없고 점수가 섞인다).
   * 시작 카운트다운 중에 나갔다면 beginGame에서 같은 처리를 한다.
   */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    this.notifyReplaced(m, 'left');
    // 사람이 모두 나갔다면 곧 방이 닫힌다 (E-10, 기록 없음). 그 전에 판을 끝내 기록하면 안 된다
    const humanLeft = [...this.members.values()].some(
      (x) => x.present && !x.spectator && x.controller !== 'bot',
    );
    if (this.phase === 'RUNNING' && !m.finished && humanLeft) this.#finishMember(m, 0, 'no_record', []);
  }

  /** 복귀하면 코스 정보를 다시 보낸다 (RN-13: 같은 탭이면 이어서 달리고 기록을 보낼 수 있다) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || (this.phase !== 'STARTING' && this.phase !== 'RUNNING')) return;
    this.io.sendTo(playerId, 'run_start', this.#runStartPayload());
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'progress') return this.#progress(m, body);
    if (type === 'finish') return this.#finishRequest(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.finished = false;
    x.score = 0;
    x.reason = null;
    x.inputs = [];
    x.lastProgressAt = -Infinity;
    x.plan = null;
    Object.assign(x.view, { seat: -1, score: 0, finished: false, reason: '', rank: 0 });
  }

  protected resetGameForRematch(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#course = null;
    this.#bySeat.clear();
    this.state.seed = 0;
    this.state.startAt = 0;
    this.state.limitTicks = 0;
    this.state.tickMs = 0;
    this.state.phaseEndsAt = 0;
  }

  // ───────────────────────── 진행 ─────────────────────────

  #runStartPayload(): ServerMessages['run_start'] {
    return {
      seed: this.#seed,
      startAt: this.#startAt,
      serverNow: this.scheduler.now(),
      limitTicks: this.#limitTicks,
      tickMs: this.#tickMs,
    };
  }

  /** RN-08: 시작을 누르면 시드와 시작 시각을 정해 바로 알린다. 시작 시각 = 카운트다운이 끝나는 때 */
  protected override onStarting(): void {
    this.#seed = this.rng.int(2 ** 32);
    this.#limitTicks = this.opts.limitSeconds * runner.TICK_RATE;
    // 테스트용 시간 배율은 틱 길이에도 적용한다 (운영은 1000/60ms)
    this.#tickMs = (runner.TICK_MS * this.timing.msPerTurnSecond) / 1000;
    this.#startAt = this.scheduler.now() + this.timing.startCountdownMs;
    this.state.seed = this.#seed;
    this.state.startAt = this.#startAt;
    this.state.limitTicks = this.#limitTicks;
    this.state.tickMs = this.#tickMs;
    this.state.phaseEndsAt = this.#startAt;
    this.io.broadcast('run_start', this.#runStartPayload());
  }

  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    this.#course = new runner.Course(this.#seed);
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.#mismatches = 0;
    this.#deadlineHit = false;
    this.replacedIds.clear();
    const rand = () => this.rng.int(RNG_SCALE) / RNG_SCALE;
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.finished = false;
      p.score = 0;
      p.reason = null;
      p.inputs = [];
      p.lastProgressAt = -Infinity;
      p.plan = null;
      Object.assign(p.view, { seat, score: 0, finished: false, reason: '', rank: 0 });
      this.#bySeat.set(seat, p);
      if (p.originallyBot) {
        // RN-15: 봇의 달리기는 시작 때 한 번에 계산해 둔다
        const skill = BOT_SKILL_MIN + rand() * BOT_SKILL_SPAN;
        p.plan = runner.botRun(this.#course as runner.Course, this.#limitTicks, skill, rand).result;
      }
    });
    this.state.phaseEndsAt = 0;
    this.setPhase('RUNNING');
    // RN-09: 마감은 방 전체에 단발 타이머 하나. 시작 + 제한 시간 + 기록 대기
    const scale = this.timing.msPerTurnSecond / 1000;
    this.#deadline = this.#startAt + this.#limitTicks * this.#tickMs + runner.SUBMIT_GRACE_MS * scale;
    this.state.phaseEndsAt = this.#deadline;
    this.setPhaseTimer(this.#deadline - this.scheduler.now(), () => this.#onDeadline());
    // RN-13: 카운트다운 중에 나간 사람은 기록 없이 끝난 것으로 센다
    for (const p of seated) {
      if (p.controller === 'bot' && !p.originallyBot) this.#finishMember(p, 0, 'no_record', []);
      if (this.phase !== 'RUNNING') return;
    }
    this.#scheduleBotStep(runner.PROGRESS_INTERVAL_MS * scale);
  }

  /** RN-14, RN-15: 봇의 진행 표시. 1초 간격 단발 타이머를 이어 걸고, 봇이 끝나는 때에 맞춰 당겨 건다 */
  #scheduleBotStep(delayMs: number): void {
    const bots = [...this.#bySeat.values()].filter((m) => m.originallyBot && !m.finished);
    if (bots.length === 0) return;
    this.setBotTimer(() => this.#botStep(), Math.max(1, Math.ceil(delayMs)));
  }

  #botStep(): void {
    if (this.phase !== 'RUNNING') return;
    const now = this.scheduler.now();
    const tickNow = (now - this.#startAt) / this.#tickMs;
    const scale = this.timing.msPerTurnSecond / 1000;
    let nextDelay = runner.PROGRESS_INTERVAL_MS * scale;
    for (const m of this.#bySeat.values()) {
      if (!m.originallyBot || m.finished || !m.plan) continue;
      if (tickNow >= m.plan.endTick) {
        this.#finishMember(m, m.plan.score, m.plan.reason, []);
        if (this.phase !== 'RUNNING') return;
      } else {
        this.#setProgress(m, runner.scoreAtTick(Math.floor(Math.max(0, tickNow))));
        nextDelay = Math.min(nextDelay, (m.plan.endTick - tickNow) * this.#tickMs);
      }
    }
    this.#scheduleBotStep(nextDelay);
  }

  #setProgress(m: Member, score: number): void {
    m.score = score;
    m.view.score = score;
    this.io.broadcast('progress', { playerId: m.id, score });
  }

  #guard(m: Member): HandleResult | null {
    if (this.phase !== 'RUNNING') return fail('INVALID_STATE', '달리는 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '이번 판에 참가하지 않았습니다.');
    return null;
  }

  /** RN-14: 표시용 점수. 흐른 시간으로 가능한 최댓값을 넘으면 줄이고, 너무 잦으면 무시한다 */
  #progress(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.#guard(m);
    if (guard) return guard;
    if (m.finished) return OK;
    const score = body.score;
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 0)
      return fail('INVALID_MOVE', '점수가 올바르지 않습니다.');
    const now = this.scheduler.now();
    const scale = this.timing.msPerTurnSecond / 1000;
    if (now - m.lastProgressAt < runner.PROGRESS_INTERVAL_MS * scale * 0.8) return OK;
    const elapsed = Math.floor((now - this.#startAt) / this.#tickMs);
    if (elapsed < 0) return OK;
    m.lastProgressAt = now;
    this.#setProgress(m, Math.min(score, runner.scoreAtTick(elapsed + runner.TIME_SLACK_TICKS)));
    return OK;
  }

  /** RN-11, RN-12: 입력 기록을 서버가 다시 돌려 점수를 정한다. 실제 흐른 시간보다 긴 달리기는 인정하지 않는다 */
  #finishRequest(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.#guard(m);
    if (guard) return guard;
    if (m.finished) return fail('INVALID_STATE', '이미 기록을 보냈습니다.');
    if (!runner.validateInputs(body.inputs, this.#limitTicks))
      return fail('INVALID_MOVE', '입력 기록이 올바르지 않습니다.');
    const now = this.scheduler.now();
    const elapsed = Math.max(0, Math.floor((now - this.#startAt) / this.#tickMs)) + runner.TIME_SLACK_TICKS;
    const allowed = Math.min(this.#limitTicks, elapsed);
    const result = runner.simulate(this.#course as runner.Course, body.inputs, allowed);
    if (typeof body.endTick !== 'number' || body.endTick !== result.endTick) this.#mismatches += 1;
    this.#finishMember(m, result.score, result.reason, body.inputs);
    return OK;
  }

  #finishMember(m: Member, score: number, reason: EndReason, inputs: readonly number[]): void {
    if (m.finished) return;
    m.finished = true;
    m.score = score;
    m.reason = reason;
    m.inputs = inputs;
    m.view.score = score;
    m.view.finished = true;
    m.view.reason = reason;
    this.io.broadcast('run_end', { playerId: m.id, score, reason });
    if ([...this.#bySeat.values()].every((x) => x.finished)) this.#end();
  }

  /** RN-09, RN-13: 마감까지 기록을 못 받은 사람은 0점으로 끝낸다 */
  #onDeadline(): void {
    if (this.phase !== 'RUNNING') return;
    this.#deadlineHit = true;
    for (const m of this.#bySeat.values()) {
      if (m.finished) continue;
      if (m.originallyBot && m.plan) this.#finishMember(m, m.plan.score, m.plan.reason, []);
      else this.#finishMember(m, 0, 'no_record', []);
      if (this.phase !== 'RUNNING') return;
    }
    this.#end();
  }

  #end(): void {
    if (this.phase !== 'RUNNING') return;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const members = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    const ranked = runner.rankScores(
      members.map((m) => ({ id: m.id, score: m.score, reason: (m.reason ?? 'no_record') as EndReason })),
    );
    const rankOf = new Map(ranked.map((r) => [r.id, r.rank]));
    for (const m of members) m.view.rank = rankOf.get(m.id) ?? 0;
    this.state.phaseEndsAt = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      ranking: ranked.map((r) => ({ playerId: r.id, score: r.score, rank: r.rank, reason: r.reason })),
    });
    this.io.onFinished?.({
      gameId: this.#gameId,
      roomCode: this.state.roomCode,
      startedAt: this.#startedAt,
      endedAt: new Date(this.scheduler.now()),
      options: this.opts,
      seed: this.#seed,
      limitTicks: this.#limitTicks,
      deadlineHit: this.#deadlineHit,
      mismatches: this.#mismatches,
      players: members.map((m) => ({
        playerId: m.id,
        guestId: m.guestId,
        nickname: m.nickname,
        seat: m.seat,
        isBot: m.originallyBot,
        replaced: this.replacedIds.has(m.id),
        score: m.score,
        rank: rankOf.get(m.id) ?? 0,
        reason: (m.reason ?? 'no_record') as EndReason,
        inputs: m.inputs,
      })),
    });
  }
}
