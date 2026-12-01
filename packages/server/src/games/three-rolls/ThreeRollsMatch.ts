import { threeRolls } from '@wmg/rules';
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
import { rollDie, type Rng } from '../../framework/rng.js';
import type { Scheduler } from '../../framework/scheduler.js';
import type { Timing } from '../liars-dice/LiarsDiceMatch.js';
import { ThreeRollsPlayerState, ThreeRollsRollState, ThreeRollsState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = threeRolls.ThreeRollsRoomOptions;
type ServerMessages = threeRolls.ThreeRollsServerMessages;
type ServerMessageType = threeRolls.ThreeRollsServerMessageType;
type Phase = threeRolls.ThreeRollsPhase;

export const THREE_ROLLS_SPECTATOR_LIMIT = 20;
/** TR-10: 봇은 행동마다 1~2초 뒤에 한다 (공통 기본값은 최대 3초) */
const BOT_DELAY_SPAN_MS = 1000;

/** 엔진 → 네트워크. 방 어댑터(ThreeRollsRoom)가 구현한다 */
export interface ThreeRollsIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: ThreeRollsRecord): void;
}

export interface ThreeRollsRecord {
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
  /** 라운드 수 (같은 합계 재라운드는 포함하지 않는다) */
  readonly rounds: number;
  /** 같은 합계라 다시 한 라운드 수 (TR-07) */
  readonly redos: number;
  /** 시간 초과로 서버가 확정해 준 횟수 (TR-03) */
  readonly autoStands: number;
  /** 마지막 라운드의 가장 큰 합계 */
  readonly topSum: number;
}

export interface ThreeRollsDeps {
  readonly io: ThreeRollsIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<ThreeRollsPlayerState> {
  seat: number;
  /** TR-09: 이어진 "행동 없이 서버가 확정해 준" 횟수 */
  consecutiveTimeouts: number;
}

/** 이번 라운드 한 사람의 비공개 주사위 */
interface Hand {
  dice: number[];
  rerollsLeft: number;
  confirmed: boolean;
  isAuto: boolean;
  /** 이번 라운드에 사람이 직접 한 번이라도 행동했다 */
  acted: boolean;
}

/**
 * 세 번 굴리기 한 방의 진행 (docs/specs/three-rolls.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 주사위 굴림, 고정·다시 굴리기·멈추기, 공개, 서바이벌 탈락, 시간 초과·봇, 판 기록만 다룬다.
 */
export class ThreeRollsMatch extends LobbyMatch<
  Options,
  ThreeRollsPlayerState,
  Member,
  ThreeRollsState,
  ThreeRollsIO
> {
  #bySeat = new Map<number, Member>();
  /** 이번 라운드를 굴리는 좌석 */
  #participants: number[] = [];
  #hands = new Map<number, Hand>();
  /** 서바이벌: 탈락한 라운드 번호 (생존자는 없다) */
  #outRound = new Map<number, number>();
  #roundId = '';
  #round = 0;
  #redos = 0;
  #autoStands = 0;
  #topSum = 0;
  #lastSums = new Map<number, number>();
  #gameId = '';
  #startedAt = new Date(0);

  constructor(roomCode: string, options: Options, deps: ThreeRollsDeps) {
    super(new ThreeRollsState(), roomCode, options, deps);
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
    return THREE_ROLLS_SPECTATOR_LIMIT;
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

  protected createView(init: NewView): ThreeRollsPlayerState {
    return new ThreeRollsPlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<ThreeRollsPlayerState>): Member {
    return { ...base, seat: -1, consecutiveTimeouts: 0 };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return threeRolls.parseThreeRollsOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.mode = v.mode;
    o.roundSeconds = v.roundSeconds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'ROLLING' || this.phase === 'REVEAL';
  }

  protected isGameOver(): boolean {
    return this.phase === 'GAME_OVER';
  }

  protected override botDelay(): number {
    const { botDelayMinMs: min, botDelayMaxMs: max } = this.timing;
    const span = Math.max(0, Math.min(max - min, BOT_DELAY_SPAN_MS));
    return min + (span > 0 ? this.rng.int(span + 1) : 0);
  }

  protected notifyReplaced(m: Member, reason: ReplaceReason): void {
    this.io.broadcast('player_replaced', { playerId: m.id, nickname: m.nickname, reason });
  }

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 이미 확정한 합계는 그대로 둔다 (명세 6장) */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === 'ROLLING') this.#scheduleBots();
  }

  /** 복귀하면 내 주사위와 남은 횟수를 다시 보낸다 (명세 6장) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || this.phase !== 'ROLLING' || m.seat < 0) return;
    this.#sendDice(m);
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'reroll') return this.#reroll(m, body);
    if (type === 'stand') return this.#stand(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.consecutiveTimeouts = 0;
    Object.assign(x.view, {
      seat: -1,
      inRound: false,
      sum: 0,
      rerollsLeft: 0,
      confirmed: false,
      eliminated: false,
      rank: 0,
      autopilot: false,
    });
  }

  /** 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.#clearRound();
    this.state.hasReveal = false;
    this.state.round = 0;
    this.state.redo = 0;
    this.state.roundId = '';
    this.state.deadline = 0;
  }

  // ───────────────────────── 진행 ─────────────────────────

  /** 좌석은 들어온 순서. 첫 라운드를 시작한다 */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      Object.assign(p.view, {
        seat,
        inRound: true,
        sum: 0,
        rerollsLeft: 0,
        confirmed: false,
        eliminated: false,
        rank: 0,
        autopilot: false,
      });
      this.#bySeat.set(seat, p);
    });
    this.#round = 0;
    this.#redos = 0;
    this.#autoStands = 0;
    this.#topSum = 0;
    this.#outRound.clear();
    this.#lastSums.clear();
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    this.state.phaseEndsAt = 0;
    this.state.hasReveal = false;
    this.#startRound(
      seated.map((p) => p.seat),
      true,
    );
  }

  #clearRound(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#participants = [];
    this.#hands = new Map();
  }

  /** TR-01: 라운드를 시작하고 모두의 주사위를 굴려 본인에게만 보낸다. 같은 합계 재라운드(newRound=false)는 번호가 그대로다 */
  #startRound(seats: number[], newRound: boolean): void {
    this.#clearRound();
    if (newRound) this.#round += 1;
    this.#participants = seats;
    this.#roundId = this.rng.id();
    const deadline = this.scheduler.now() + this.opts.roundSeconds * this.timing.msPerTurnSecond;
    for (const m of this.#bySeat.values()) {
      const inRound = seats.includes(m.seat);
      m.view.inRound = inRound;
      m.view.confirmed = false;
      if (!inRound) {
        m.view.sum = 0;
        m.view.rerollsLeft = 0;
      }
    }
    for (const seat of seats) {
      const dice = Array.from({ length: threeRolls.DICE_COUNT }, () => rollDie(this.rng));
      this.#hands.set(seat, {
        dice,
        rerollsLeft: threeRolls.MAX_REROLLS,
        confirmed: false,
        isAuto: false,
        acted: false,
      });
      this.#syncView(seat);
    }
    this.state.roundId = this.#roundId;
    this.state.round = this.#round;
    this.state.redo = this.#redos;
    this.state.deadline = deadline;
    this.state.hasReveal = false;
    this.state.reveal.rolls.clear();
    this.state.reveal.out = '';
    this.state.reveal.redo = false;
    this.setPhase('ROLLING');
    this.io.broadcast('round_start', {
      roundId: this.#roundId,
      round: this.#round,
      participants: seats.flatMap((s) => {
        const id = this.#bySeat.get(s)?.id;
        return id ? [id] : [];
      }),
      deadline,
      serverNow: this.scheduler.now(),
      redo: this.#redos,
    });
    for (const seat of seats) {
      const m = this.#bySeat.get(seat);
      if (m) this.#sendDice(m);
    }
    // 마감 하나 (원칙 7). 마감까지 확정하지 않은 사람은 그때의 주사위 그대로 확정한다 (TR-03)
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.#onDeadline(this.#roundId));
    this.#scheduleBots();
  }

  #syncView(seat: number): void {
    const m = this.#bySeat.get(seat);
    const hand = this.#hands.get(seat);
    if (!m || !hand) return;
    m.view.sum = threeRolls.sumOf(hand.dice);
    m.view.rerollsLeft = hand.rerollsLeft;
    m.view.confirmed = hand.confirmed;
  }

  #sendDice(m: Member): void {
    const hand = this.#hands.get(m.seat);
    if (!hand) return;
    this.io.sendTo(m.id, 'your_dice', {
      roundId: this.#roundId,
      dice: [...hand.dice],
      rerollsLeft: hand.rerollsLeft,
      confirmed: hand.confirmed,
    });
  }

  /** TR-10: 봇(과 봇이 이어받은 자리)은 1~2초마다 한 번씩 행동한다. 확정하지 못한 자리가 남으면 다시 건다 */
  #scheduleBots(): void {
    const roundId = this.#roundId;
    this.setBotTimer(() => {
      if (this.phase !== 'ROLLING' || this.#roundId !== roundId) return;
      for (const seat of this.#participants) {
        const m = this.#bySeat.get(seat);
        const hand = this.#hands.get(seat);
        if (!m || !hand || hand.confirmed || m.controller === 'human') continue;
        const action = threeRolls.botAction(hand.dice, hand.rerollsLeft);
        if (action.kind === 'reroll') this.#applyReroll(m, hand, action.held);
        else this.#confirm(m, hand, m.controller === 'autopilot');
        if (this.phase !== 'ROLLING' || this.#roundId !== roundId) return;
      }
      const pending = this.#participants.some((s) => {
        const m = this.#bySeat.get(s);
        return m && m.controller !== 'human' && !this.#hands.get(s)?.confirmed;
      });
      if (pending) this.#scheduleBots();
    });
  }

  /** TR-02 */
  #reroll(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.#guard(m, body);
    if (guard) return guard;
    const hand = this.#hands.get(m.seat) as Hand;
    if (hand.confirmed) return fail('INVALID_STATE', '이미 확정했습니다.');
    const held = threeRolls.parseHeld(body.held);
    if (!held) return fail('INVALID_MOVE', '고정할 주사위 5개를 보내 주세요.');
    if (hand.rerollsLeft <= 0) return fail('INVALID_MOVE', '다시 굴릴 수 있는 횟수를 모두 썼습니다.');
    if (threeRolls.freeCount(held) === 0) return fail('INVALID_MOVE', '굴릴 주사위가 없습니다.');
    this.#giveBack(m, hand);
    this.#applyReroll(m, hand, held);
    return OK;
  }

  /** 서버가 고정하지 않은 주사위만 굴린다 (S-03). 횟수를 다 쓰면 그대로 확정한다 (TR-03) */
  #applyReroll(m: Member, hand: Hand, held: readonly boolean[]): void {
    const rolls = Array.from({ length: threeRolls.freeCount(held) }, () => rollDie(this.rng));
    const next = threeRolls.applyReroll(hand.dice, held, rolls);
    if (!next) return;
    hand.dice = next;
    hand.rerollsLeft -= 1;
    this.#syncView(m.seat);
    this.#sendDice(m);
    if (hand.rerollsLeft === 0) this.#confirm(m, hand, false);
  }

  /** TR-03: 되돌릴 수 없다 */
  #stand(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.#guard(m, body);
    if (guard) return guard;
    const hand = this.#hands.get(m.seat) as Hand;
    if (hand.confirmed) return fail('INVALID_STATE', '이미 확정했습니다.');
    this.#giveBack(m, hand);
    this.#confirm(m, hand, false);
    return OK;
  }

  #guard(m: Member, body: Record<string, unknown>): HandleResult | null {
    if (this.phase !== 'ROLLING') return fail('INVALID_STATE', '굴리는 단계가 아닙니다.');
    if (m.spectator || m.seat < 0 || !this.#participants.includes(m.seat) || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '이번 라운드에 참가하지 않았습니다.');
    if (body.roundId !== this.#roundId) return fail('STALE_TURN', '이미 지난 라운드입니다.');
    return null;
  }

  /** TR-09: 직접 행동하면 돌려받는다 */
  #giveBack(m: Member, hand: Hand): void {
    hand.acted = true;
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
  }

  #confirm(m: Member, hand: Hand, isAuto: boolean): void {
    if (hand.confirmed) return;
    hand.confirmed = true;
    hand.isAuto = isAuto;
    this.#syncView(m.seat);
    this.#sendDice(m);
    if (this.#participants.every((s) => this.#hands.get(s)?.confirmed)) this.#reveal();
  }

  /** TR-03, TR-09: 마감 */
  #onDeadline(roundId: string): void {
    if (this.phase !== 'ROLLING' || this.#roundId !== roundId) return;
    for (const seat of this.#participants) {
      const m = this.#bySeat.get(seat);
      const hand = this.#hands.get(seat);
      if (!m || !hand || hand.confirmed) continue;
      if (!hand.acted && m.controller === 'human') {
        m.consecutiveTimeouts += 1;
        if (m.consecutiveTimeouts >= 2) {
          m.controller = 'autopilot';
          m.view.autopilot = true;
        }
      }
      this.#confirm(m, hand, true);
      if (this.phase !== 'ROLLING' || this.#roundId !== roundId) return;
    }
    if (this.phase === 'ROLLING' && this.#roundId === roundId) this.#reveal();
  }

  /** TR-06: 모든 주사위를 한꺼번에 공개한다 */
  #reveal(): void {
    if (this.phase !== 'ROLLING') return;
    this.clearTurnTimers();
    const entries = this.#participants.flatMap((seat) => {
      const hand = this.#hands.get(seat);
      const m = this.#bySeat.get(seat);
      return hand && m ? [{ seat, m, hand, sum: threeRolls.sumOf(hand.dice) }] : [];
    });
    if (entries.length === 0) return;
    this.#autoStands += entries.filter((e) => e.hand.isAuto).length;
    this.#lastSums = new Map(entries.map((e) => [e.seat, e.sum]));
    this.#topSum = Math.max(...entries.map((e) => e.sum));
    const sorted = [...entries].sort((a, b) => b.sum - a.sum || a.seat - b.seat);

    let out: Member[] = [];
    let redo = false;
    if (this.opts.mode === 'survival') {
      const outcome = threeRolls.survivalOutcome(entries.map((e) => e.sum));
      if (outcome.kind === 'redo') redo = true;
      else out = outcome.out.flatMap((i) => (entries[i] ? [entries[i].m] : []));
    }

    this.state.reveal.rolls.clear();
    for (const e of sorted)
      this.state.reveal.rolls.push(
        new ThreeRollsRollState({
          playerId: e.m.id,
          dice: e.hand.dice.join(','),
          sum: e.sum,
          isAuto: e.hand.isAuto,
        }),
      );
    this.state.reveal.out = out.map((m) => m.id).join(',');
    this.state.reveal.redo = redo;
    this.state.hasReveal = true;
    this.state.deadline = 0;
    this.setPhase('REVEAL');
    this.io.broadcast('reveal', {
      roundId: this.#roundId,
      round: this.#round,
      rolls: sorted.map((e) => ({
        playerId: e.m.id,
        dice: e.hand.dice.join(','),
        sum: e.sum,
        isAuto: e.hand.isAuto,
      })),
      out: out.map((m) => m.id),
      redo,
    });
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    this.setPhaseTimer(this.timing.revealMs, () => this.#afterReveal(out, redo));
  }

  /** TR-06~TR-08: 단판이면 끝, 서바이벌이면 탈락 처리 뒤 다음 라운드 또는 끝 */
  #afterReveal(out: readonly Member[], redo: boolean): void {
    if (this.phase !== 'REVEAL') return;
    if (this.opts.mode === 'single') {
      this.#finish();
      return;
    }
    if (redo) {
      if (this.#redos >= threeRolls.MAX_REDO) {
        this.#finish();
        return;
      }
      this.#redos += 1;
      this.#startRound([...this.#participants], false);
      return;
    }
    for (const m of out) {
      this.#outRound.set(m.seat, this.#round);
      m.view.eliminated = true;
    }
    const alive = this.#participants.filter((s) => !this.#outRound.has(s));
    if (alive.length <= 1) {
      this.#finish();
      return;
    }
    this.#startRound(alive, true);
  }

  /** TR-06, TR-08: 순위를 정하고 기록한다 */
  #finish(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const seats = [...this.#bySeat.keys()].sort((a, b) => a - b);
    const ranks =
      this.opts.mode === 'single'
        ? threeRolls.rankBySum(seats.map((s) => this.#lastSums.get(s) ?? 0))
        : threeRolls.survivalRanks(seats.map((s) => this.#outRound.get(s) ?? null));
    const rankOf = new Map(seats.map((s, i) => [s, ranks[i] as number]));
    for (const m of this.#bySeat.values()) m.view.rank = rankOf.get(m.seat) ?? 0;
    this.state.deadline = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      ranks: seats.flatMap((s) => {
        const m = this.#bySeat.get(s);
        return m ? [{ playerId: m.id, rank: rankOf.get(s) ?? 0 }] : [];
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
      rounds: this.#round,
      redos: this.#redos,
      autoStands: this.#autoStands,
      topSum: this.#topSum,
    });
  }
}
