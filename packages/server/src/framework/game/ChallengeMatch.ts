import { challenge } from '@wmg/rules';
import type { Timing } from '../../games/liars-dice/LiarsDiceMatch.js';
import type { Rng } from '../rng.js';
import type { Scheduler } from '../scheduler.js';
import { ChallengePlayerState, ChallengeState } from './challengeState.js';
import {
  fail,
  LobbyMatch,
  OK,
  type HandleResult,
  type LobbyIO,
  type LobbyMember,
  type NewView,
  type ReplaceReason,
} from './LobbyMatch.js';

export type { HandleResult, JoinResult } from './LobbyMatch.js';

type Options = challenge.ChallengeRoomOptions;
type ServerMessages = challenge.ChallengeServerMessages;
type ServerMessageType = challenge.ChallengeServerMessageType;
type Phase = challenge.ChallengePhase;

export const CHALLENGE_SPECTATOR_LIMIT = 20;
const RNG_SCALE = 1_000_000;
/** RN-15: 봇 실력은 이 범위에서 판마다 정한다 (사람 점수 분포 근처, 플레이 테스트로 조정) */
const BOT_SKILL_MIN = 0.55;
const BOT_SKILL_SPAN = 0.25;

/** 한 사람의 달리기 결과 */
export interface ChallengeRunResult {
  /** 끝난 틱 (실패한 틱 또는 제한 틱) */
  readonly endTick: number;
  readonly score: number;
  /** 순위 비교의 보조 값 (높낮이 맞히기의 총 정답 수). 없으면 0 */
  readonly detail?: number;
  /** 게임마다 정한 실패 이유 또는 time */
  readonly reason: string;
  /** 봇의 진행 표시용: 틱까지 실제로 낸 점수. 없으면 scoreAtTick(부딪히지 않고 간 최댓값)을 쓴다 (러너처럼 점수가 시간에 비례할 때) */
  readonly scoreAt?: (tick: number) => number;
}

/**
 * 챌린지 게임이 정하는 것 (docs/specs/runner.md 9장). 코스(시드로 정해지는 장애물, 블록 움직임 …)와
 * 그것을 입력 기록으로 다시 돌리는 룰은 게임 것이고, 나머지(시작, 진행 표시, 마감, 순위, 기록)는 ChallengeMatch가 한다.
 */
export interface ChallengeGame<C> {
  /** 서버 방 종류 (DB game_type) */
  readonly gameType: string;
  /** 규칙 버전 (run_start로 알린다. 클라이언트와 다르면 화면에 안내한다) */
  readonly rulesVersion: number;
  readonly maxPlayers: number;
  readonly createCourse: (seed: number) => C;
  /** RNE-03: 입력 기록 형식 검사 */
  readonly validateInputs: (input: unknown, limitTicks: number) => input is number[];
  /** RN-11: 시드와 입력 기록으로 다시 돌려 점수를 정한다. limitTicks까지 살아남으면 reason은 time */
  readonly simulate: (course: C, inputs: readonly number[], limitTicks: number) => ChallengeRunResult;
  /** 부딪히거나 빗나가지 않고 틱까지 갔을 때의 점수. 진행 표시의 최댓값 (RN-14) */
  readonly scoreAtTick: (tick: number) => number;
  /** 이 게임이 받는 제한 시간·라운드 수 선택지. 없으면 챌린지 기본(60/90/120초, 1라운드) */
  readonly optionChoices?: challenge.ChallengeOptionChoices;
  /** RN-15: 봇 달리기를 한 번에 계산한다 (rand는 [0, 1)) */
  readonly planBot: (course: C, limitTicks: number, skill: number, rand: () => number) => ChallengeRunResult;
}

/** 엔진 → 네트워크. 방 어댑터가 구현한다 */
export interface ChallengeIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: ChallengeRecord): void;
}

export interface ChallengeRecord {
  readonly gameId: string;
  readonly roomCode: string;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly options: Options;
  /** 마지막 라운드의 시드 */
  readonly seed: number;
  /** 라운드별 시드 (한 라운드면 하나) */
  readonly seeds: readonly number[];
  readonly limitTicks: number;
  /** 마감까지 기다려서 끝난 판 (모두 끝나기 전에 마감) */
  readonly deadlineHit: boolean;
  /** 치른 라운드 수 */
  readonly rounds: number;
  /** 클라이언트가 말한 끝난 틱과 서버 계산이 달랐던 횟수 (RNE-04) */
  readonly mismatches: number;
  readonly players: readonly {
    readonly playerId: string;
    readonly guestId: string | null;
    readonly nickname: string;
    readonly seat: number;
    readonly isBot: boolean;
    readonly replaced: boolean;
    /** 여러 라운드면 누적 점수 */
    readonly score: number;
    readonly detail: number;
    readonly rank: number;
    /** 마지막 라운드의 끝난 이유 */
    readonly reason: string;
    /** 마지막 라운드 사람의 입력 기록 (RN-11 재현용). 봇과 기록을 못 받은 사람은 빈 배열 */
    readonly inputs: readonly number[];
    /** 라운드별 입력 기록과 점수 (한 라운드면 하나) */
    readonly roundInputs: readonly (readonly number[])[];
    readonly roundScores: readonly number[];
  }[];
}

export interface ChallengeDeps {
  readonly io: ChallengeIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<ChallengePlayerState> {
  seat: number;
  finished: boolean;
  score: number;
  detail: number;
  /** 지난 라운드까지의 누적 */
  total: number;
  totalDetail: number;
  reason: string | null;
  inputs: readonly number[];
  roundInputs: (readonly number[])[];
  roundScores: number[];
  lastProgressAt: number;
  /** 봇이 달릴 결과 (시작 때 한 번에 계산한다, RN-15) */
  plan: ChallengeRunResult | null;
}

/**
 * 챌린지 게임 한 방의 진행 (docs/specs/runner.md, tower.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 시드와 시작 시각, 진행 표시 중계, 입력 기록 재계산(RN-11), 봇 달리기, 마감, 판 기록만 다룬다.
 * 달리는 동안 서버는 메시지를 받을 뿐이고 틱 루프가 없다 (원칙 7). 봇의 1초 간격 진행 표시만 단발 타이머를 이어 건다.
 */
export class ChallengeMatch<C> extends LobbyMatch<
  Options,
  ChallengePlayerState,
  Member,
  ChallengeState,
  ChallengeIO
> {
  #bySeat = new Map<number, Member>();
  #course: C | null = null;
  #seed = 0;
  #startAt = 0;
  #limitTicks = 0;
  #tickMs: number = challenge.TICK_MS;
  #deadline = 0;
  #gameId = '';
  #startedAt = new Date(0);
  #mismatches = 0;
  #deadlineHit = false;
  #round = 0;
  #seeds: number[] = [];
  readonly #game: ChallengeGame<C>;

  constructor(roomCode: string, options: Options, deps: ChallengeDeps, game: ChallengeGame<C>) {
    super(new ChallengeState(), roomCode, options, deps);
    this.#game = game;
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
    return CHALLENGE_SPECTATOR_LIMIT;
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

  protected createView(init: NewView): ChallengePlayerState {
    return new ChallengePlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<ChallengePlayerState>): Member {
    return {
      ...base,
      seat: -1,
      finished: false,
      score: 0,
      detail: 0,
      total: 0,
      totalDetail: 0,
      reason: null,
      inputs: [],
      roundInputs: [],
      roundScores: [],
      lastProgressAt: -Infinity,
      plan: null,
    };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return challenge.parseChallengeOptions(input, this.opts, this.#game.maxPlayers, this.#game.optionChoices);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.limitSeconds = v.limitSeconds;
    o.rounds = v.rounds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'RUNNING' || this.phase === 'ROUND_RESULT';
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
    if (this.phase === 'RUNNING' && !m.finished && humanLeft) this.#finishMember(m, 0, 'no_record', [], 0);
  }

  /** 복귀하면 코스 정보를 다시 보낸다 (RN-13: 같은 탭이면 이어서 진행하고 기록을 보낼 수 있다) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || (this.phase !== 'STARTING' && this.phase !== 'RUNNING' && this.phase !== 'ROUND_RESULT'))
      return;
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
    x.detail = 0;
    x.total = 0;
    x.totalDetail = 0;
    x.reason = null;
    x.inputs = [];
    x.roundInputs = [];
    x.roundScores = [];
    x.lastProgressAt = -Infinity;
    x.plan = null;
    Object.assign(x.view, {
      seat: -1,
      score: 0,
      detail: 0,
      total: 0,
      totalDetail: 0,
      finished: false,
      reason: '',
      rank: 0,
    });
  }

  protected resetGameForRematch(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#course = null;
    this.#bySeat.clear();
    this.state.round = 0;
    this.state.seed = 0;
    this.state.startAt = 0;
    this.state.limitTicks = 0;
    this.state.tickMs = 0;
    this.state.phaseEndsAt = 0;
  }

  // ───────────────────────── 진행 ─────────────────────────

  #runStartPayload(): ServerMessages['run_start'] {
    return {
      rules: this.#game.rulesVersion,
      seed: this.#seed,
      startAt: this.#startAt,
      serverNow: this.scheduler.now(),
      limitTicks: this.#limitTicks,
      tickMs: this.#tickMs,
      round: this.#round,
      rounds: this.opts.rounds,
    };
  }

  /** RN-08: 시작을 누르면 시드와 시작 시각을 정해 바로 알린다. 시작 시각 = 카운트다운이 끝나는 때 */
  protected override onStarting(): void {
    this.#round = 1;
    this.#prepareRound();
  }

  /** 라운드마다 시드와 시작 시각을 새로 정해 알린다. 시작 시각 = 지금 + 카운트다운 */
  #prepareRound(): void {
    this.#seed = this.rng.int(2 ** 32);
    this.#limitTicks = this.opts.limitSeconds * challenge.TICK_RATE;
    // 테스트용 시간 배율은 틱 길이에도 적용한다 (운영은 1000/60ms)
    this.#tickMs = (challenge.TICK_MS * this.timing.msPerTurnSecond) / 1000;
    this.#startAt = this.scheduler.now() + this.timing.startCountdownMs;
    this.state.round = this.#round;
    this.state.seed = this.#seed;
    this.state.startAt = this.#startAt;
    this.state.limitTicks = this.#limitTicks;
    this.state.tickMs = this.#tickMs;
    this.state.phaseEndsAt = this.#startAt;
    this.io.broadcast('run_start', this.#runStartPayload());
  }

  /** 카운트다운이 끝났다: 판 전체 초기화(첫 라운드) 뒤 첫 라운드를 연다 */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.#mismatches = 0;
    this.#deadlineHit = false;
    this.#seeds = [];
    this.replacedIds.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.total = 0;
      p.totalDetail = 0;
      p.roundInputs = [];
      p.roundScores = [];
      Object.assign(p.view, { seat, total: 0, totalDetail: 0, rank: 0 });
      this.#bySeat.set(seat, p);
    });
    this.#beginRound();
  }

  /** 한 라운드를 연다 (RN-08~RN-09, RN-15). 같은 시드로 모두가 진행한다 */
  #beginRound(): void {
    const seated = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    const course = this.#game.createCourse(this.#seed);
    this.#course = course;
    const rand = () => this.rng.int(RNG_SCALE) / RNG_SCALE;
    for (const p of seated) {
      p.finished = false;
      p.score = 0;
      p.detail = 0;
      p.reason = null;
      p.inputs = [];
      p.lastProgressAt = -Infinity;
      p.plan = null;
      Object.assign(p.view, { score: 0, detail: 0, finished: false, reason: '' });
      if (p.originallyBot) {
        // RN-15: 봇의 달리기는 시작 때 한 번에 계산해 둔다
        const skill = BOT_SKILL_MIN + rand() * BOT_SKILL_SPAN;
        p.plan = this.#game.planBot(course, this.#limitTicks, skill, rand);
      }
    }
    this.state.phaseEndsAt = 0;
    this.setPhase('RUNNING');
    // RN-09: 마감은 방 전체에 단발 타이머 하나. 시작 + 제한 시간 + 기록 대기
    const scale = this.timing.msPerTurnSecond / 1000;
    this.#deadline = this.#startAt + this.#limitTicks * this.#tickMs + challenge.SUBMIT_GRACE_MS * scale;
    this.state.phaseEndsAt = this.#deadline;
    this.setPhaseTimer(this.#deadline - this.scheduler.now(), () => this.#onDeadline());
    // RN-13: 카운트다운 중에 나간 사람은 기록 없이 끝난 것으로 센다
    for (const p of seated) {
      if (p.controller === 'bot' && !p.originallyBot) this.#finishMember(p, 0, 'no_record', [], 0);
      if (this.phase !== 'RUNNING') return;
    }
    this.#scheduleBotStep(challenge.PROGRESS_INTERVAL_MS * scale);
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
    let nextDelay = challenge.PROGRESS_INTERVAL_MS * scale;
    for (const m of this.#bySeat.values()) {
      if (!m.originallyBot || m.finished || !m.plan) continue;
      if (tickNow >= m.plan.endTick) {
        this.#finishMember(m, m.plan.score, m.plan.reason, [], m.plan.detail ?? 0);
        if (this.phase !== 'RUNNING') return;
      } else {
        const at = Math.floor(Math.max(0, tickNow));
        this.#setProgress(m, m.plan.scoreAt ? m.plan.scoreAt(at) : this.#game.scoreAtTick(at));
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
    if (this.phase !== 'RUNNING') return fail('INVALID_STATE', '진행 중이 아닙니다.');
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
    if (now - m.lastProgressAt < challenge.PROGRESS_INTERVAL_MS * scale * 0.8) return OK;
    const elapsed = Math.floor((now - this.#startAt) / this.#tickMs);
    if (elapsed < 0) return OK;
    m.lastProgressAt = now;
    this.#setProgress(m, Math.min(score, this.#game.scoreAtTick(elapsed + challenge.TIME_SLACK_TICKS)));
    return OK;
  }

  /** RN-11, RN-12: 입력 기록을 서버가 다시 돌려 점수를 정한다. 실제 흐른 시간보다 긴 진행은 인정하지 않는다 */
  #finishRequest(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.#guard(m);
    if (guard) return guard;
    if (m.finished) return fail('INVALID_STATE', '이미 기록을 보냈습니다.');
    if (!this.#game.validateInputs(body.inputs, this.#limitTicks))
      return fail('INVALID_MOVE', '입력 기록이 올바르지 않습니다.');
    const now = this.scheduler.now();
    const elapsed =
      Math.max(0, Math.floor((now - this.#startAt) / this.#tickMs)) + challenge.TIME_SLACK_TICKS;
    const allowed = Math.min(this.#limitTicks, elapsed);
    const result = this.#game.simulate(this.#course as C, body.inputs, allowed);
    if (typeof body.endTick !== 'number' || body.endTick !== result.endTick) this.#mismatches += 1;
    this.#finishMember(m, result.score, result.reason, body.inputs, result.detail ?? 0);
    return OK;
  }

  #finishMember(m: Member, score: number, reason: string, inputs: readonly number[], detail: number): void {
    if (m.finished) return;
    m.finished = true;
    m.score = score;
    m.detail = detail;
    m.reason = reason;
    m.inputs = inputs;
    m.view.score = score;
    m.view.detail = detail;
    m.view.finished = true;
    m.view.reason = reason;
    this.io.broadcast('run_end', { playerId: m.id, score, detail, reason });
    if ([...this.#bySeat.values()].every((x) => x.finished)) this.#end();
  }

  /** RN-09, RN-13: 마감까지 기록을 못 받은 사람은 0점으로 끝낸다 */
  #onDeadline(): void {
    if (this.phase !== 'RUNNING') return;
    this.#deadlineHit = true;
    for (const m of this.#bySeat.values()) {
      if (m.finished) continue;
      if (m.originallyBot && m.plan)
        this.#finishMember(m, m.plan.score, m.plan.reason, [], m.plan.detail ?? 0);
      else this.#finishMember(m, 0, 'no_record', [], 0);
      if (this.phase !== 'RUNNING') return;
    }
    this.#end();
  }

  /** 한 라운드가 끝났다: 라운드 점수를 누적하고, 라운드가 남았으면 결과를 보여 준 뒤 다음 라운드, 아니면 판을 끝낸다 */
  #end(): void {
    if (this.phase !== 'RUNNING') return;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const members = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    this.#seeds.push(this.#seed);
    for (const m of members) {
      m.roundScores.push(m.score);
      m.roundInputs.push(m.inputs);
      m.total += m.score;
      m.totalDetail += m.detail;
      m.view.total = m.total;
      m.view.totalDetail = m.totalDetail;
    }
    if (this.#round < this.opts.rounds) {
      this.#roundResult(members);
      return;
    }
    this.#finishGame(members);
  }

  /** 여러 라운드: 라운드 순위와 누적을 알리고, 결과 3초 + 카운트다운 뒤 다음 라운드를 시작한다 */
  #roundResult(members: Member[]): void {
    const ranked = challenge.rankScoresWithDetail(
      members.map((m) => ({
        id: m.id,
        score: m.score,
        detail: m.detail,
        reason: m.reason ?? 'no_record',
        total: m.total,
        totalDetail: m.totalDetail,
      })),
    );
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    this.setPhase('ROUND_RESULT');
    this.io.broadcast('round_end', {
      round: this.#round,
      rounds: this.opts.rounds,
      ranking: ranked.map((r) => ({
        playerId: r.id,
        score: r.score,
        detail: r.detail,
        rank: r.rank,
        reason: r.reason,
        total: r.total,
        totalDetail: r.totalDetail,
      })),
    });
    this.setPhaseTimer(this.timing.revealMs, () => this.#nextRound());
  }

  #nextRound(): void {
    if (this.phase !== 'ROUND_RESULT') return;
    this.#round += 1;
    this.#prepareRound();
    // 카운트다운이 끝나면(시작 시각) 라운드를 연다. 그 동안은 ROUND_RESULT 그대로이고 클라이언트는 새 run_start로 안다
    this.setPhaseTimer(this.timing.startCountdownMs, () => this.#beginRound());
  }

  /** RN-10, HL-09: 최종 순위 (여러 라운드는 누적 점수, 같으면 누적 보조 값) */
  #finishGame(members: Member[]): void {
    const ranked = challenge.rankScoresWithDetail(
      members.map((m) => ({
        id: m.id,
        score: m.total,
        detail: m.totalDetail,
        reason: m.reason ?? 'no_record',
      })),
    );
    const rankOf = new Map(ranked.map((r) => [r.id, r.rank]));
    for (const m of members) m.view.rank = rankOf.get(m.id) ?? 0;
    this.state.phaseEndsAt = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      ranking: ranked.map((r) => ({
        playerId: r.id,
        score: r.score,
        detail: r.detail,
        rank: r.rank,
        reason: r.reason,
      })),
    });
    this.io.onFinished?.({
      gameId: this.#gameId,
      roomCode: this.state.roomCode,
      startedAt: this.#startedAt,
      endedAt: new Date(this.scheduler.now()),
      options: this.opts,
      seed: this.#seed,
      seeds: [...this.#seeds],
      limitTicks: this.#limitTicks,
      deadlineHit: this.#deadlineHit,
      rounds: this.#round,
      mismatches: this.#mismatches,
      players: members.map((m) => ({
        playerId: m.id,
        guestId: m.guestId,
        nickname: m.nickname,
        seat: m.seat,
        isBot: m.originallyBot,
        replaced: this.replacedIds.has(m.id),
        score: m.total,
        detail: m.totalDetail,
        rank: rankOf.get(m.id) ?? 0,
        reason: m.reason ?? 'no_record',
        inputs: m.inputs,
        roundInputs: m.roundInputs,
        roundScores: m.roundScores,
      })),
    });
  }
}
