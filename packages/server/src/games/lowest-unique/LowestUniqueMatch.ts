import { lowestUnique } from '@wmg/rules';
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
import { LowestUniquePickState, LowestUniquePlayerState, LowestUniqueState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = lowestUnique.LowestUniqueRoomOptions;
type ServerMessages = lowestUnique.LowestUniqueServerMessages;
type ServerMessageType = lowestUnique.LowestUniqueServerMessageType;
type Phase = lowestUnique.LowestUniquePhase;

export const LOWEST_UNIQUE_SPECTATOR_LIMIT = 20;
const ROLL_SCALE = 1_000_000;

/** 엔진 → 네트워크. 방 어댑터(LowestUniqueRoom)가 구현한다 */
export interface LowestUniqueIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: LowestUniqueRecord): void;
}

export interface LowestUniqueRecord {
  readonly gameId: string;
  readonly roomCode: string;
  readonly startedAt: Date;
  readonly endedAt: Date;
  readonly options: Options;
  readonly players: readonly {
    readonly playerId: string;
    readonly guestId: string | null;
    readonly nickname: string;
    readonly seat: number;
    readonly isBot: boolean;
    readonly replaced: boolean;
    readonly rank: number;
  }[];
  /** 숫자 범위 (LU-01) */
  readonly range: number;
  /** 치른 라운드 수 (서든데스 포함) */
  readonly rounds: number;
  /** 승자 없는 라운드 수 (LU-04) */
  readonly noWinnerRounds: number;
  readonly suddenDeaths: number;
  /** 시간 초과로 서버가 무작위로 고른 횟수 (LU-03) */
  readonly autoChoices: number;
}

export interface LowestUniqueDeps {
  readonly io: LowestUniqueIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<LowestUniquePlayerState> {
  seat: number;
  /** LU-07: 이어진 "못 골라서 서버가 대신 고른" 횟수 */
  consecutiveTimeouts: number;
}

interface Choice {
  n: number;
  isAuto: boolean;
}

/**
 * 홀로 작은 수 한 방의 진행 (docs/specs/lowest-unique.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 동시 선택·확정, 공개와 판정, 점수, 서든데스, 시간 초과·봇, 판 기록만 다룬다.
 */
export class LowestUniqueMatch extends LobbyMatch<
  Options,
  LowestUniquePlayerState,
  Member,
  LowestUniqueState,
  LowestUniqueIO
> {
  #bySeat = new Map<number, Member>();
  #participants: number[] = [];
  #choices = new Map<number, Choice>();
  #scores = new Map<number, number>();
  #roundId = '';
  /** 이번 판의 숫자 범위 (LU-01). 판이 시작될 때 정해져 바뀌지 않는다 */
  #range = 0;
  #roundNo = 0;
  #sudden = 0;
  #noWinnerRounds = 0;
  #autoChoices = 0;
  #gameId = '';
  #startedAt = new Date(0);

  constructor(roomCode: string, options: Options, deps: LowestUniqueDeps) {
    super(new LowestUniqueState(), roomCode, options, deps);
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
    return LOWEST_UNIQUE_SPECTATOR_LIMIT;
  }

  /** LU-01: 3명 이상 */
  protected override minPlayers(): number {
    return lowestUnique.LU_MIN_PLAYERS;
  }

  /** 지금 앉은 인원보다 정원을 줄일 수 없다 */
  protected override checkOptions(next: Options): string | null {
    return next.maxPlayers < this.seated().length ? '지금 인원보다 적게 줄일 수 없습니다.' : null;
  }

  protected override rematchOrder(a: Member, b: Member): number {
    return Number(a.spectator) - Number(b.spectator) || a.joinOrder - b.joinOrder;
  }

  protected createView(init: NewView): LowestUniquePlayerState {
    return new LowestUniquePlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<LowestUniquePlayerState>): Member {
    return { ...base, seat: -1, consecutiveTimeouts: 0 };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return lowestUnique.parseLowestUniqueOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.rounds = v.rounds;
    o.roundSeconds = v.roundSeconds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'CHOOSING' || this.phase === 'REVEAL';
  }

  protected isGameOver(): boolean {
    return this.phase === 'GAME_OVER';
  }

  protected notifyReplaced(m: Member, reason: ReplaceReason): void {
    this.io.broadcast('player_replaced', { playerId: m.id, nickname: m.nickname, reason });
  }

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 이미 확정한 숫자와 점수는 그대로 둔다 (명세 6장) */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === 'CHOOSING') this.#scheduleBots();
  }

  /** 복귀하면 내 선택을 다시 보낸다 (명세 5장) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || this.phase !== 'CHOOSING' || m.seat < 0) return;
    const c = this.#choices.get(m.seat);
    if (c) this.io.sendTo(playerId, 'your_choice', { roundId: this.#roundId, n: c.n });
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'choose') return this.#choose(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.consecutiveTimeouts = 0;
    Object.assign(x.view, {
      seat: -1,
      inRound: false,
      locked: false,
      score: 0,
      rank: 0,
      autopilot: false,
    });
  }

  /** 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.#clearRound();
    this.state.hasReveal = false;
    this.state.round = 0;
    this.state.suddenDeath = 0;
    this.state.range = 0;
    this.state.roundId = '';
    this.state.deadline = 0;
  }

  // ───────────────────────── 진행 ─────────────────────────

  /** 좌석은 들어온 순서. LU-01: 숫자 범위는 이때의 인원 수로 정해진다 */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    this.#scores.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      Object.assign(p.view, { seat, inRound: true, locked: false, score: 0, rank: 0, autopilot: false });
      this.#bySeat.set(seat, p);
      this.#scores.set(seat, 0);
    });
    this.#range = seated.length;
    this.#roundNo = 0;
    this.#sudden = 0;
    this.#noWinnerRounds = 0;
    this.#autoChoices = 0;
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    this.state.phaseEndsAt = 0;
    this.state.hasReveal = false;
    this.state.range = this.#range;
    this.#startRound(seated.map((p) => p.seat));
  }

  #clearRound(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#participants = [];
    this.#choices = new Map();
  }

  /** 라운드 하나를 시작한다. 서든데스(this.#sudden > 0)는 범위가 `1 ~ 동점자 수`다 (LU-06) */
  #startRound(seats: number[]): void {
    this.#clearRound();
    this.#roundNo += 1;
    this.#participants = seats;
    this.#roundId = this.rng.id();
    const range = this.#sudden > 0 ? seats.length : this.#range;
    const deadline = this.scheduler.now() + this.opts.roundSeconds * this.timing.msPerTurnSecond;
    for (const m of this.#bySeat.values()) {
      m.view.inRound = seats.includes(m.seat);
      m.view.locked = false;
    }
    this.state.roundId = this.#roundId;
    this.state.round = this.#roundNo;
    this.state.suddenDeath = this.#sudden;
    this.state.range = range;
    this.state.deadline = deadline;
    this.state.hasReveal = false;
    this.state.reveal.picks.clear();
    this.state.reveal.counts = '';
    this.state.reveal.uniques = '';
    this.state.reveal.winnerId = '';
    this.setPhase('CHOOSING');
    this.io.broadcast('round_start', {
      roundId: this.#roundId,
      round: this.#roundNo,
      participants: seats.flatMap((s) => {
        const id = this.#bySeat.get(s)?.id;
        return id ? [id] : [];
      }),
      range,
      deadline,
      serverNow: this.scheduler.now(),
      suddenDeath: this.#sudden,
    });
    // 마감 하나 (원칙 7). 마감까지 확정하지 않은 사람의 숫자는 서버가 무작위로 고른다 (LU-03)
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.#onDeadline(this.#roundId));
    this.#scheduleBots();
  }

  #currentRange(): number {
    return this.state.range;
  }

  /** LU-08: 봇(과 봇이 이어받은 자리)은 1~3초 뒤 치우친 분포로 골라 확정한다 */
  #scheduleBots(): void {
    const roundId = this.#roundId;
    this.setBotTimer(() => {
      if (this.phase !== 'CHOOSING' || this.#roundId !== roundId) return;
      for (const seat of this.#participants) {
        const m = this.#bySeat.get(seat);
        if (!m || m.controller === 'human' || this.#choices.has(seat)) continue;
        const n = lowestUnique.botChoice(this.#currentRange(), this.rng.int(ROLL_SCALE) / ROLL_SCALE);
        this.#lock(m, n, m.controller === 'autopilot');
        if (this.phase !== 'CHOOSING' || this.#roundId !== roundId) return;
      }
    });
  }

  /** LU-02: 고르면 바로 확정이다 */
  #choose(m: Member, body: Record<string, unknown>): HandleResult {
    if (this.phase !== 'CHOOSING') return fail('INVALID_STATE', '고르는 단계가 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '이번 라운드에 참가하지 않았습니다.');
    if (!this.#participants.includes(m.seat))
      return fail('NOT_YOUR_TURN', '이번 라운드에 참가하지 않았습니다.');
    if (body.roundId !== this.#roundId) return fail('STALE_TURN', '이미 지난 라운드입니다.');
    if (this.#choices.has(m.seat)) return fail('INVALID_STATE', '이미 확정했습니다.');
    if (!lowestUnique.isValidChoice(body.n, this.#currentRange()))
      return fail('INVALID_MOVE', `1부터 ${this.#currentRange()} 사이의 숫자를 골라 주세요.`);
    // LU-07: 직접 하면 돌려받는다
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
    this.#lock(m, body.n, false);
    return OK;
  }

  #lock(m: Member, n: number, isAuto: boolean): void {
    if (this.#choices.has(m.seat)) return;
    this.#choices.set(m.seat, { n, isAuto });
    m.view.locked = true;
    this.io.sendTo(m.id, 'your_choice', { roundId: this.#roundId, n });
    if (this.#participants.every((s) => this.#choices.has(s))) this.#reveal();
  }

  /** LU-03, LU-07: 마감 */
  #onDeadline(roundId: string): void {
    if (this.phase !== 'CHOOSING' || this.#roundId !== roundId) return;
    for (const seat of this.#participants) {
      const m = this.#bySeat.get(seat);
      if (!m || this.#choices.has(seat)) continue;
      if (m.controller === 'human') {
        m.consecutiveTimeouts += 1;
        if (m.consecutiveTimeouts >= 2) {
          m.controller = 'autopilot';
          m.view.autopilot = true;
        }
      }
      this.#lock(m, this.rng.int(this.#currentRange()) + 1, true);
      if (this.phase !== 'CHOOSING' || this.#roundId !== roundId) return;
    }
    if (this.phase === 'CHOOSING' && this.#roundId === roundId) this.#reveal();
  }

  /** LU-04, LU-05: 공개하고 승자에게 1점 */
  #reveal(): void {
    if (this.phase !== 'CHOOSING') return;
    this.clearTurnTimers();
    const seats = [...this.#participants];
    const picks = seats.flatMap((seat) => {
      const c = this.#choices.get(seat);
      const m = this.#bySeat.get(seat);
      return c && m ? [{ seat, m, n: c.n, isAuto: c.isAuto }] : [];
    });
    if (picks.length === 0) return;
    const range = this.#currentRange();
    const result = lowestUnique.resolveRound(
      picks.map((p) => p.n),
      range,
    );
    const winner = result.winner >= 0 ? picks[result.winner] : undefined;
    if (!winner) this.#noWinnerRounds += 1;
    else {
      const score = (this.#scores.get(winner.seat) ?? 0) + 1;
      this.#scores.set(winner.seat, score);
      winner.m.view.score = score;
    }
    this.#autoChoices += picks.filter((p) => p.isAuto).length;
    this.state.reveal.picks.clear();
    for (const p of picks)
      this.state.reveal.picks.push(new LowestUniquePickState({ playerId: p.m.id, n: p.n, isAuto: p.isAuto }));
    this.state.reveal.counts = result.counts.join(',');
    this.state.reveal.uniques = result.uniques.join(',');
    this.state.reveal.winnerId = winner?.m.id ?? '';
    this.state.hasReveal = true;
    this.state.deadline = 0;
    this.setPhase('REVEAL');
    this.io.broadcast('reveal', {
      roundId: this.#roundId,
      round: this.#roundNo,
      range,
      picks: picks.map((p) => ({ playerId: p.m.id, n: p.n, isAuto: p.isAuto })),
      counts: result.counts,
      uniques: result.uniques,
      winnerId: winner?.m.id ?? '',
    });
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    this.setPhaseTimer(this.timing.revealMs, () => this.#afterReveal(!!winner));
  }

  /** LU-06: 라운드가 남았으면 다음 라운드, 끝났으면 1위 동점일 때 서든데스(최대 3번) */
  #afterReveal(hadWinner: boolean): void {
    if (this.phase !== 'REVEAL') return;
    const all = [...this.#bySeat.keys()].sort((a, b) => a - b);
    if (this.#sudden > 0) {
      // 서든데스는 승자가 나오면 끝, 못 가리면 최대 3번까지 다시
      if (hadWinner || this.#sudden >= lowestUnique.MAX_SUDDEN_DEATH) {
        this.#finish();
        return;
      }
      this.#sudden += 1;
      this.#startRound([...this.#participants]);
      return;
    }
    if (this.#roundNo < this.opts.rounds) {
      this.#startRound(all);
      return;
    }
    const tied = lowestUnique.tiedLeaders(all.map((s) => this.#scores.get(s) ?? 0));
    if (tied.length > 1) {
      this.#sudden = 1;
      this.#startRound(tied.flatMap((i) => (all[i] === undefined ? [] : [all[i] as number])));
      return;
    }
    this.#finish();
  }

  /** LU-06: 순위를 정하고 기록한다 */
  #finish(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const seats = [...this.#bySeat.keys()].sort((a, b) => a - b);
    const ranks = lowestUnique.rankByScore(seats.map((s) => this.#scores.get(s) ?? 0));
    const rankOf = new Map(seats.map((s, i) => [s, ranks[i] as number]));
    for (const m of this.#bySeat.values()) m.view.rank = rankOf.get(m.seat) ?? 0;
    this.state.deadline = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      ranks: seats.flatMap((s) => {
        const m = this.#bySeat.get(s);
        return m ? [{ playerId: m.id, score: this.#scores.get(s) ?? 0, rank: rankOf.get(s) ?? 0 }] : [];
      }),
    });
    this.io.onFinished?.({
      gameId: this.#gameId,
      roomCode: this.state.roomCode,
      startedAt: this.#startedAt,
      endedAt: new Date(this.scheduler.now()),
      options: this.opts,
      players: [...this.#bySeat.values()].map((p) => ({
        playerId: p.id,
        guestId: p.guestId,
        nickname: p.nickname,
        seat: p.seat,
        isBot: p.originallyBot,
        replaced: this.replacedIds.has(p.id),
        rank: rankOf.get(p.seat) ?? 0,
      })),
      range: this.#range,
      rounds: this.#roundNo,
      noWinnerRounds: this.#noWinnerRounds,
      suddenDeaths: this.#sudden,
      autoChoices: this.#autoChoices,
    });
  }
}
