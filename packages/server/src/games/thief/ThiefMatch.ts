import { thief } from '@wmg/rules';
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
import { shuffle, type Rng } from '../../framework/rng.js';
import type { Scheduler } from '../../framework/scheduler.js';
import type { Timing } from '../liars-dice/LiarsDiceMatch.js';
import { ThiefPlayerState, ThiefState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = thief.ThiefRoomOptions;
type ServerMessages = thief.ThiefServerMessages;
type ServerMessageType = thief.ThiefServerMessageType;
type Phase = thief.ThiefPhase;

export const THIEF_SPECTATOR_LIMIT = 20;
/** TF-13: 봇은 1~2초 뒤에 뽑는다 (공통 기본값은 최대 3초) */
const BOT_DELAY_SPAN_MS = 1000;
const ROLL_SCALE = 1_000_000;

export interface ThiefIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: ThiefRecord): void;
}

export interface ThiefRecord {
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
    /** 빠진 순서 (1부터). 당첨자는 가장 큰 값 */
    readonly outOrder: number;
  }[];
  readonly draws: number;
  readonly autoDraws: number;
  /** 내려놓은 짝 수 */
  readonly pairs: number;
  readonly loserSeat: number;
}

export interface ThiefDeps {
  readonly io: ThiefIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<ThiefPlayerState> {
  seat: number;
  /** TF-12: 이어진 시간 초과 수 */
  consecutiveTimeouts: number;
}

interface How {
  readonly isBot: boolean;
  readonly isAuto: boolean;
}

/**
 * 도둑잡기 한 방의 진행 (docs/specs/thief.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 섞기·나누기, 뽑기, 시간 초과·봇, 패 전송(본인에게만), 판 기록만 다룬다.
 */
export class ThiefMatch extends LobbyMatch<Options, ThiefPlayerState, Member, ThiefState, ThiefIO> {
  #game: thief.ThiefState | null = null;
  #bySeat = new Map<number, Member>();
  #turnId = '';
  #autoDraws = 0;
  #gameId = '';
  #startedAt = new Date(0);

  constructor(roomCode: string, options: Options, deps: ThiefDeps) {
    super(new ThiefState(), roomCode, options, deps);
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
    return THIEF_SPECTATOR_LIMIT;
  }

  protected override notEnoughPlayersMessage(): string {
    return '2명 이상이 필요합니다.';
  }

  protected override checkOptions(next: Options): string | null {
    return next.maxPlayers < this.seated().length ? '지금 인원보다 적게 줄일 수 없습니다.' : null;
  }

  protected override rematchOrder(a: Member, b: Member): number {
    return Number(a.spectator) - Number(b.spectator) || a.joinOrder - b.joinOrder;
  }

  protected createView(init: NewView): ThiefPlayerState {
    return new ThiefPlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<ThiefPlayerState>): Member {
    return { ...base, seat: -1, consecutiveTimeouts: 0 };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return thief.parseThiefOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.turnSeconds = v.turnSeconds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'PAIRING' || this.phase === 'PLAYING';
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

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 패는 그대로 이어받고, 그 사람 차례였다면 봇이 이어서 뽑는다 */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === 'PAIRING') {
      // 처음 짝 내기 중 나간 자리: 남은 짝을 봇이 대신 낸다
      this.#autoPairSeat(m, { isBot: true, isAuto: false });
      this.#checkPairingDone();
    } else if (this.phase === 'PLAYING' && this.#game?.turn === m.seat) this.#scheduleBot(this.#turnId);
  }

  /** 복귀하면 내 패와 현재 차례를 다시 보낸다 (원칙 4: 본인에게만) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || m.seat < 0 || (this.phase !== 'PLAYING' && this.phase !== 'PAIRING')) return;
    this.#sendHand(m);
    if (this.phase === 'PAIRING') {
      this.io.sendTo(playerId, 'pairing_start', {
        deadline: this.state.phaseEndsAt,
        serverNow: this.scheduler.now(),
      });
      return;
    }
    if (this.state.currentTurn)
      this.io.sendTo(playerId, 'turn_start', {
        playerId: this.state.currentTurn,
        targetId: this.state.targetId,
        turnId: this.#turnId,
        deadline: this.state.deadline,
        serverNow: this.scheduler.now(),
      });
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'draw') return this.#draw(m, body);
    if (type === 'pair') return this.#pair(m, body);
    if (type === 'auto_pairs') return this.#autoPairs(m);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.consecutiveTimeouts = 0;
    Object.assign(x.view, {
      seat: -1,
      handCount: 0,
      out: false,
      outOrder: 0,
      autopilot: false,
      pairsDone: false,
    });
    x.view.finalHand.clear();
  }

  /** TF: 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.#game = null;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const s = this.state;
    s.step = '';
    s.pairRank = '';
    s.phaseEndsAt = 0;
    s.currentTurn = '';
    s.targetId = '';
    s.turnId = '';
    s.deadline = 0;
    s.loserId = '';
    s.draws = 0;
    s.pairs.clear();
  }

  // ───────────────────────── 진행 ─────────────────────────

  /** TF-01~TF-03: 좌석은 들어온 순서, 섞기·나누기는 서버가 한다. 짝은 각자 직접 낸다 (처음 짝 내기 단계) */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      Object.assign(p.view, {
        seat,
        handCount: 0,
        out: false,
        outOrder: 0,
        autopilot: false,
        pairsDone: false,
      });
      p.view.finalHand.clear();
      this.#bySeat.set(seat, p);
    });
    this.#autoDraws = 0;
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    const s = this.state;
    s.draws = 0;
    s.loserId = '';
    s.pairs.clear();
    s.step = '';
    s.pairRank = '';
    s.currentTurn = '';
    s.targetId = '';
    s.turnId = '';
    s.deadline = 0;
    this.#game = thief.dealThief(
      shuffle(thief.fullDeck(), this.rng),
      seated.length,
      this.rng.int(seated.length),
    );
    this.#syncViews();
    this.setPhase('PAIRING');
    const ms = thief.THIEF_PAIRING_SECONDS * this.timing.msPerTurnSecond;
    s.phaseEndsAt = this.scheduler.now() + ms;
    this.io.broadcast('pairing_start', { deadline: s.phaseEndsAt, serverNow: this.scheduler.now() });
    for (const m of this.#bySeat.values()) this.#sendHand(m);
    // 봇 자리는 곧바로 남은 짝을 모두 낸다. 사람은 직접 고른다 (TF-03)
    for (const m of this.#bySeat.values())
      if (m.controller !== 'human')
        this.#autoPairSeat(m, { isBot: m.controller === 'bot', isAuto: m.controller !== 'bot' });
    this.setPhaseTimer(ms, () => this.#endPairing());
    this.#checkPairingDone();
  }

  // ───────────────────────── 처음 짝 내기 (PAIRING) ─────────────────────────

  /** 그 자리의 남은 짝을 모두 서버가 내려놓는다 (봇, 시간 초과, 자동으로 내기) */
  #autoPairSeat(m: Member, how: How): void {
    const g = this.#game;
    if (!g || !g.setup) return;
    const r = thief.autoPairs(g, m.seat);
    if (!r) return;
    this.#game = r.state;
    for (const rank of r.ranks) {
      this.state.pairs.push(rank);
      this.io.broadcast('paired', { playerId: m.id, rank, playerOut: false, ...how });
    }
    this.#syncViews();
    this.#sendHand(m);
    m.view.pairsDone = true;
  }

  /** TF-03: 같은 숫자 두 장을 직접 내려놓는다 (처음 짝 내기 중에는 몇 번이든) */
  #pairSetup(m: Member, cards: unknown): HandleResult {
    const g = this.#game;
    if (!g) return fail('INVALID_STATE', '게임 중이 아닙니다.');
    if (m.view.pairsDone) return fail('INVALID_STATE', '이미 짝 내기를 마쳤습니다.');
    const r = thief.discardPair(g, m.seat, cards);
    if (!r.ok)
      return fail(r.code === 'INVALID_STATE' ? 'INVALID_STATE' : 'INVALID_MOVE', '낼 수 없는 짝입니다.');
    this.#game = r.state;
    this.state.pairs.push(r.rank);
    this.io.broadcast('paired', {
      playerId: m.id,
      rank: r.rank,
      playerOut: false,
      isBot: false,
      isAuto: false,
    });
    this.#syncViews();
    this.#sendHand(m);
    if (!r.morePairs) m.view.pairsDone = true;
    this.#checkPairingDone();
    return OK;
  }

  #autoPairs(m: Member): HandleResult {
    if (this.phase !== 'PAIRING' || !this.#game) return fail('INVALID_STATE', '짝 내기 단계가 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot') return fail('INVALID_STATE', '낼 수 없습니다.');
    if (m.view.pairsDone) return fail('INVALID_STATE', '이미 짝 내기를 마쳤습니다.');
    this.#autoPairSeat(m, { isBot: false, isAuto: false });
    this.#checkPairingDone();
    return OK;
  }

  /** 모두 낼 짝이 없으면 마감을 기다리지 않고 시작한다 */
  #checkPairingDone(): void {
    const g = this.#game;
    if (!g || this.phase !== 'PAIRING') return;
    for (const m of this.#bySeat.values())
      if (!m.view.pairsDone && !thief.hasPair(g.hands[m.seat] ?? [])) m.view.pairsDone = true;
    if ([...this.#bySeat.values()].every((m) => m.view.pairsDone)) this.#startPlay();
  }

  /** 마감: 못 낸 짝은 서버가 대신 낸다 (isAuto) */
  #endPairing(): void {
    if (this.phase !== 'PAIRING') return;
    for (const m of this.#bySeat.values())
      if (!m.view.pairsDone) this.#autoPairSeat(m, { isBot: false, isAuto: true });
    this.#startPlay();
  }

  #startPlay(): void {
    const g = this.#game;
    if (!g || this.phase !== 'PAIRING') return;
    this.clearPhaseTimer();
    this.#game = thief.startPlay(g);
    this.state.phaseEndsAt = 0;
    this.#game.outOrder.forEach((seat, i) => {
      const m = this.#bySeat.get(seat);
      if (m) m.view.outOrder = i + 1;
    });
    this.#syncViews();
    this.setPhase('PLAYING');
    if (thief.isFinished(this.#game)) this.#finish();
    else this.#startTurn();
  }

  /** 공유 상태에는 장수와 안전 여부만 (원칙 4) */
  #syncViews(): void {
    const g = this.#game;
    if (!g) return;
    for (const [seat, m] of this.#bySeat) {
      m.view.handCount = g.hands[seat]?.length ?? 0;
      m.view.out = g.out[seat] === true;
    }
  }

  #sendHand(m: Member): void {
    const g = this.#game;
    if (!g || m.originallyBot) return;
    this.io.sendTo(m.id, 'your_hand', { cards: [...(g.hands[m.seat] ?? [])] });
  }

  #startTurn(): void {
    this.clearTurnTimers();
    const g = this.#game;
    if (!g) return;
    const player = this.#bySeat.get(g.turn);
    const target = this.#bySeat.get(thief.targetOf(g, g.turn));
    if (!player || !target) return;
    this.#turnId = this.rng.id();
    const deadline = this.scheduler.now() + this.opts.turnSeconds * this.timing.msPerTurnSecond;
    this.state.currentTurn = player.id;
    this.state.targetId = target.id;
    this.state.turnId = this.#turnId;
    this.state.deadline = deadline;
    this.state.step = 'draw';
    this.state.pairRank = '';
    this.io.broadcast('turn_start', {
      playerId: player.id,
      targetId: target.id,
      turnId: this.#turnId,
      deadline,
      serverNow: this.scheduler.now(),
    });
    const turnId = this.#turnId;
    // TF-12: 한 차례에 마감 하나(뽑기와 짝 내기가 이 마감을 같이 쓴다). 봇 자리는 시간 초과가 없다
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.#onTimeout(turnId));
    if (player.controller !== 'human') this.#scheduleBot(turnId);
  }

  #randomIndex(count: number): number {
    return thief.thiefBotIndex(count, this.rng.int(ROLL_SCALE) / ROLL_SCALE);
  }

  /** 뽑은 뒤 낼 짝 (뽑은 카드의 숫자). 서버가 대신 낼 때 쓴다 */
  #pendingPair(m: Member): [string, string] | null {
    const g = this.#game;
    if (!g || g.pending !== m.seat) return null;
    return thief.findPair(g.hands[m.seat] ?? [], this.state.pairRank as thief.Rank);
  }

  /** TF-12 */
  #onTimeout(turnId: string): void {
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING' || this.#turnId !== turnId) return;
    const m = this.#bySeat.get(g.turn);
    if (!m || m.controller !== 'human') return;
    m.consecutiveTimeouts += 1;
    if (m.consecutiveTimeouts >= 2) {
      m.controller = 'autopilot';
      m.view.autopilot = true;
    }
    const how: How = { isBot: false, isAuto: true };
    if (g.pending === m.seat) {
      // 뽑은 뒤 짝을 못 냈다: 서버가 대신 낸다
      this.#doPair(m, this.#pendingPair(m), how);
      return;
    }
    this.#doDraw(m, this.#randomIndex(g.hands[thief.targetOf(g, m.seat)]?.length ?? 0), how, true);
  }

  /** TF-13: 1~2초 뒤 무작위 위치를 뽑고, 짝이 생기면 1~2초 뒤 그 짝을 낸다 */
  #scheduleBot(turnId: string): void {
    this.setBotTimer(() => {
      const g = this.#game;
      if (!g || this.phase !== 'PLAYING' || this.#turnId !== turnId) return;
      const m = this.#bySeat.get(g.turn);
      if (!m || m.controller === 'human') return;
      const how: How = { isBot: m.controller === 'bot', isAuto: m.controller === 'autopilot' };
      if (g.pending === m.seat) {
        this.#doPair(m, this.#pendingPair(m), how);
        return;
      }
      this.#doDraw(m, this.#randomIndex(g.hands[thief.targetOf(g, m.seat)]?.length ?? 0), how, false);
    });
  }

  /** 사람이 직접 하면 시간 초과 연속 횟수를 되돌리고 봇 대신 하기를 푼다 (TF-12) */
  #humanActed(m: Member): void {
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
  }

  /** TF-05 */
  #draw(m: Member, body: Record<string, unknown>): HandleResult {
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING') return fail('INVALID_STATE', '게임 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    // TE-04, TE-05: 이미 뽑은 차례의 입력은 차례가 넘어간 뒤에도 STALE_TURN
    if (body.turnId !== this.#turnId) return fail('STALE_TURN', '이미 지난 차례입니다.');
    if (g.turn !== m.seat) return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    if (g.pending !== null) return fail('INVALID_STATE', '먼저 짝을 내야 합니다.');
    const probe = thief.draw(g, m.seat, body.index, (c) => [...c]);
    if (!probe.ok) return fail('INVALID_MOVE', '뽑을 수 없는 위치입니다.');
    this.#humanActed(m);
    this.#doDraw(m, body.index as number, { isBot: false, isAuto: false }, false);
    return OK;
  }

  /** TF-03(처음 짝 내기), TF-07(뽑은 뒤 짝 내기) */
  #pair(m: Member, body: Record<string, unknown>): HandleResult {
    if (this.phase === 'PAIRING') {
      if (m.spectator || m.seat < 0 || m.controller === 'bot')
        return fail('INVALID_STATE', '낼 수 없습니다.');
      return this.#pairSetup(m, body.cards);
    }
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING') return fail('INVALID_STATE', '게임 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    if (body.turnId !== this.#turnId) return fail('STALE_TURN', '이미 지난 차례입니다.');
    if (g.turn !== m.seat) return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    if (g.pending !== m.seat) return fail('INVALID_STATE', '지금은 짝을 낼 때가 아닙니다.');
    const probe = thief.discardPair(g, m.seat, body.cards);
    if (!probe.ok) return fail('INVALID_MOVE', '낼 수 없는 짝입니다.');
    this.#humanActed(m);
    this.#doPair(m, body.cards as [string, string], { isBot: false, isAuto: false });
    return OK;
  }

  /** autoFinish: 시간이 끝나 뽑은 뒤의 짝도 바로 서버가 낸다 */
  #doDraw(m: Member, index: number, how: How, autoFinish: boolean): void {
    const g = this.#game;
    if (!g) return;
    const r = thief.draw(g, m.seat, index, (c) => shuffle(c, this.rng));
    if (!r.ok) return;
    if (how.isAuto) this.#autoDraws += 1;
    this.#game = r.state;
    const target = this.#bySeat.get(r.target);
    this.state.draws = r.state.draws;
    this.#syncViews();
    // 뽑았다는 사실만 공개한다. 뽑은 카드는 짝으로 내려놓을 때 숫자만 공개된다 (원칙 4)
    this.io.broadcast('drawn', {
      fromId: target?.id ?? '',
      toId: m.id,
      pending: r.pending,
      targetOut: r.targetOut,
      ...how,
    });
    // 뽑은 카드가 무엇인지는 뽑은 사람에게만 (본인 화면에서 "뽑은 카드"로 강조)
    if (!m.originallyBot) this.io.sendTo(m.id, 'your_draw', { card: r.card });
    this.#sendHand(m);
    if (target) this.#sendHand(target);
    if (r.targetOut && target) {
      const n = r.state.outOrder.indexOf(r.target) + 1;
      target.view.outOrder = n;
      this.io.broadcast('player_out', { playerId: target.id, order: n });
    }
    if (r.matched) {
      // 이 뽑기로 마지막 한 명이 되었다: 짝은 서버가 대신 내려놓아 조커 한 장만 남긴다 (TF-10)
      this.state.pairs.push(r.matched);
      this.io.broadcast('paired', {
        playerId: m.id,
        rank: r.matched,
        playerOut: false,
        isBot: how.isBot,
        isAuto: true,
      });
    }
    if (thief.isFinished(r.state)) {
      this.#finish();
      return;
    }
    if (r.pending) {
      // 짝 내기: 같은 차례 마감 안에서 직접 낸다. 마감 타이머는 그대로 둔다
      this.state.step = 'pair';
      this.state.pairRank = thief.rankOf(r.card) ?? '';
      if (autoFinish) this.#doPair(m, this.#pendingPair(m), how);
      else if (m.controller !== 'human') this.#scheduleBot(this.#turnId);
      return;
    }
    this.clearTurnTimers();
    this.#startTurn();
  }

  #doPair(m: Member, cards: readonly string[] | null, how: How): void {
    const g = this.#game;
    if (!g || !cards) return;
    const r = thief.discardPair(g, m.seat, cards);
    if (!r.ok) return;
    this.#game = r.state;
    this.state.pairs.push(r.rank);
    this.io.broadcast('paired', { playerId: m.id, rank: r.rank, playerOut: r.out, ...how });
    this.#syncViews();
    this.#sendHand(m);
    if (r.out) {
      const n = r.state.outOrder.indexOf(m.seat) + 1;
      m.view.outOrder = n;
      this.io.broadcast('player_out', { playerId: m.id, order: n });
    }
    this.clearTurnTimers();
    if (thief.isFinished(r.state)) this.#finish();
    else this.#startTurn();
  }

  /** TF-10, TF-11 */
  #finish(): void {
    const g = this.#game;
    if (!g) return;
    this.clearTurnTimers();
    const loserSeat = thief.loserSeat(g) ?? -1;
    const loser = this.#bySeat.get(loserSeat);
    const order = g.outOrder.length + 1;
    if (loser) loser.view.outOrder = order;
    const hands = [...this.#bySeat.values()].map((p) => ({
      playerId: p.id,
      cards: [...(g.hands[p.seat] ?? [])],
    }));
    for (const p of this.#bySeat.values()) {
      p.view.finalHand.clear();
      for (const c of g.hands[p.seat] ?? []) p.view.finalHand.push(c);
    }
    const s = this.state;
    s.loserId = loser?.id ?? '';
    s.currentTurn = '';
    s.targetId = '';
    s.turnId = '';
    s.deadline = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', { loserId: loser?.id ?? '', hands });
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
        outOrder: p.view.outOrder,
      })),
      draws: g.draws,
      autoDraws: this.#autoDraws,
      pairs: g.pairs.length,
      loserSeat,
    });
  }
}
