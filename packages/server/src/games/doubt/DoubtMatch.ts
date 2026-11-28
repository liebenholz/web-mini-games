import { doubt } from '@wmg/rules';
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
import { DoubtPlayerState, DoubtState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = doubt.DoubtRoomOptions;
type ServerMessages = doubt.DoubtServerMessages;
type ServerMessageType = doubt.DoubtServerMessageType;
type Phase = doubt.DoubtPhase;

export const DOUBT_SPECTATOR_LIMIT = 20;
/** DB-14: 봇은 1~2초 뒤에 행동한다 (공통 기본값은 최대 3초) */
const BOT_DELAY_SPAN_MS = 1000;
const ROLL_SCALE = 1_000_000;
/** 의심 결과를 모두에게 보여 주는 시간은 공통 timing.revealMs (기본 3초) */

export interface DoubtIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: DoubtRecord): void;
}

export interface DoubtRecord {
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
    readonly cardsLeft: number;
  }[];
  /** 차례 수 (내기 + 의심 + 인정) */
  readonly turns: number;
  readonly autoTurns: number;
  readonly doubts: number;
  readonly doubtsCorrect: number;
  readonly winnerSeat: number;
}

export interface DoubtDeps {
  readonly io: DoubtIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<DoubtPlayerState> {
  seat: number;
  /** DB-13: 이어진 시간 초과 수 */
  consecutiveTimeouts: number;
}

interface How {
  readonly isBot: boolean;
  readonly isAuto: boolean;
}

/**
 * 다우트 한 방의 진행 (docs/specs/doubt.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 섞기·나누기, 내기·의심·인정, 시간 초과·봇, 패 전송(본인에게만), 판 기록만 다룬다.
 */
export class DoubtMatch extends LobbyMatch<Options, DoubtPlayerState, Member, DoubtState, DoubtIO> {
  #game: doubt.DoubtState | null = null;
  #bySeat = new Map<number, Member>();
  #turnId = '';
  /** 의심 결과를 보여 주는 동안은 입력을 받지 않는다 (DE-08) */
  #revealing = false;
  #turns = 0;
  #autoTurns = 0;
  #gameId = '';
  #startedAt = new Date(0);

  constructor(roomCode: string, options: Options, deps: DoubtDeps) {
    super(new DoubtState(), roomCode, options, deps);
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
    return DOUBT_SPECTATOR_LIMIT;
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

  protected createView(init: NewView): DoubtPlayerState {
    return new DoubtPlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<DoubtPlayerState>): Member {
    return { ...base, seat: -1, consecutiveTimeouts: 0 };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return doubt.parseDoubtOptions(input, this.opts);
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
    return this.phase === 'PLAYING';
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

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 패는 그대로 이어받고, 그 사람 차례였다면 봇이 이어서 한다 */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === 'PLAYING' && !this.#revealing && this.#game?.turn === m.seat)
      this.#scheduleBot(this.#turnId);
  }

  /** 복귀하면 내 패와 현재 차례를 다시 보낸다 (원칙 4: 본인에게만) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || this.phase !== 'PLAYING' || m.seat < 0) return;
    this.#sendHand(m);
    const g = this.#game;
    if (g && this.state.currentTurn)
      this.io.sendTo(playerId, 'turn_start', {
        playerId: this.state.currentTurn,
        rank: this.state.rank,
        turnId: this.#turnId,
        deadline: this.state.deadline,
        serverNow: this.scheduler.now(),
        pile: this.state.pile,
        canDoubt: doubt.canDoubt(g),
        mustDecide: doubt.mustDecide(g),
      });
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'play' || type === 'doubt' || type === 'accept') return this.#act(m, type, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.consecutiveTimeouts = 0;
    Object.assign(x.view, { seat: -1, handCount: 0, rank: 0, autopilot: false });
    x.view.finalHand.clear();
  }

  /** 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.#game = null;
    this.#revealing = false;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#clearPublic();
    this.state.winnerId = '';
    this.state.turns = 0;
  }

  #clearPublic(): void {
    const s = this.state;
    s.currentTurn = '';
    s.turnId = '';
    s.deadline = 0;
    s.phaseEndsAt = 0;
    s.rank = '';
    s.pile = 0;
    s.lastPlayerId = '';
    s.lastCount = 0;
    s.lastRank = '';
    s.canDoubt = false;
    s.mustDecide = false;
    this.#clearReveal();
  }

  #clearReveal(): void {
    const s = this.state;
    s.doubterId = '';
    s.doubtedId = '';
    s.doubtCards.clear();
    s.doubtTruth = false;
    s.takerId = '';
    s.taken = 0;
  }

  // ───────────────────────── 진행 ─────────────────────────

  /** DB-01~DB-03: 좌석은 들어온 순서, 섞기·나누기는 서버가 한다 */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      Object.assign(p.view, { seat, handCount: 0, rank: 0, autopilot: false });
      p.view.finalHand.clear();
      this.#bySeat.set(seat, p);
    });
    this.#turns = 0;
    this.#autoTurns = 0;
    this.#revealing = false;
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    this.#clearPublic();
    this.state.winnerId = '';
    this.state.turns = 0;
    this.#game = doubt.createDoubt(
      shuffle(doubt.fullDeck(), this.rng),
      seated.length,
      this.rng.int(seated.length),
    );
    this.#syncViews();
    this.setPhase('PLAYING');
    for (const m of this.#bySeat.values()) this.#sendHand(m);
    this.#startTurn();
  }

  /** 공유 상태에는 장수와 쌓인 카드 수만 (원칙 4) */
  #syncViews(): void {
    const g = this.#game;
    if (!g) return;
    for (const [seat, m] of this.#bySeat) m.view.handCount = g.hands[seat]?.length ?? 0;
    const s = this.state;
    s.pile = g.pile.length;
    s.rank = doubt.requiredRank(g);
    const last = g.last;
    s.lastPlayerId = last ? (this.#bySeat.get(last.seat)?.id ?? '') : '';
    s.lastCount = last?.count ?? 0;
    s.lastRank = last?.rank ?? '';
    s.canDoubt = doubt.canDoubt(g);
    s.mustDecide = doubt.mustDecide(g);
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
    if (!player) return;
    this.#turnId = this.rng.id();
    this.#syncViews();
    const deadline = this.scheduler.now() + this.opts.turnSeconds * this.timing.msPerTurnSecond;
    this.state.currentTurn = player.id;
    this.state.turnId = this.#turnId;
    this.state.deadline = deadline;
    this.state.phaseEndsAt = 0;
    this.io.broadcast('turn_start', {
      playerId: player.id,
      rank: doubt.requiredRank(g),
      turnId: this.#turnId,
      deadline,
      serverNow: this.scheduler.now(),
      pile: g.pile.length,
      canDoubt: doubt.canDoubt(g),
      mustDecide: doubt.mustDecide(g),
    });
    const turnId = this.#turnId;
    // DB-13: 한 차례에 마감 하나. 봇 자리는 시간 초과가 없다
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.#onTimeout(turnId));
    if (player.controller !== 'human') this.#scheduleBot(turnId);
  }

  #rolls(): [number, number, number] {
    const r = () => this.rng.int(ROLL_SCALE) / ROLL_SCALE;
    return [r(), r(), r()];
  }

  /** DB-13 */
  #onTimeout(turnId: string): void {
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING' || this.#revealing || this.#turnId !== turnId) return;
    const m = this.#bySeat.get(g.turn);
    if (!m || m.controller !== 'human') return;
    m.consecutiveTimeouts += 1;
    if (m.consecutiveTimeouts >= 2) {
      m.controller = 'autopilot';
      m.view.autopilot = true;
    }
    const how: How = { isBot: false, isAuto: true };
    if (doubt.mustDecide(g)) this.#doAccept(m, how);
    else
      this.#doPlay(
        m,
        doubt.autoCards(g.hands[m.seat] ?? [], doubt.requiredRank(g), this.rng.int(ROLL_SCALE) / ROLL_SCALE),
        how,
      );
  }

  /** DB-14: 1~2초 뒤 봇이 행동한다 */
  #scheduleBot(turnId: string): void {
    this.setBotTimer(() => {
      const g = this.#game;
      if (!g || this.phase !== 'PLAYING' || this.#revealing || this.#turnId !== turnId) return;
      const m = this.#bySeat.get(g.turn);
      if (!m || m.controller === 'human') return;
      const how: How = { isBot: m.controller === 'bot', isAuto: m.controller === 'autopilot' };
      const lastSeat = g.last?.seat;
      const act = doubt.botAct(
        {
          hand: g.hands[m.seat] ?? [],
          rank: doubt.requiredRank(g),
          last: doubt.summarizeLast(g.last, lastSeat === undefined ? 0 : (g.hands[lastSeat]?.length ?? 0)),
          mustDecide: doubt.mustDecide(g),
        },
        this.#rolls(),
      );
      if (act.type === 'doubt') this.#doDoubt(m, how);
      else if (act.type === 'accept') this.#doAccept(m, how);
      else this.#doPlay(m, act.cards, how);
    });
  }

  /** DB-04, DB-05, DB-09 */
  #act(m: Member, type: 'play' | 'doubt' | 'accept', body: Record<string, unknown>): HandleResult {
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING') return fail('INVALID_STATE', '게임 중이 아닙니다.');
    if (this.#revealing) return fail('INVALID_STATE', '결과를 보여 주는 중입니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    // DE-06, DE-07: 이미 처리한 차례의 입력은 차례가 넘어간 뒤에도 STALE_TURN
    if (body.turnId !== this.#turnId) return fail('STALE_TURN', '이미 지난 차례입니다.');
    if (g.turn !== m.seat) return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    const probe =
      type === 'play'
        ? doubt.play(g, m.seat, body.cards)
        : type === 'doubt'
          ? doubt.doubt(g, m.seat)
          : doubt.accept(g, m.seat);
    if (!probe.ok) return fail('INVALID_MOVE', '할 수 없는 행동입니다.');
    // DB-13: 직접 하면 돌려받는다
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
    const how: How = { isBot: false, isAuto: false };
    if (type === 'play') this.#doPlay(m, body.cards as string[], how);
    else if (type === 'doubt') this.#doDoubt(m, how);
    else this.#doAccept(m, how);
    return OK;
  }

  #count(how: How): void {
    this.#turns += 1;
    this.state.turns = this.#turns;
    if (how.isAuto) this.#autoTurns += 1;
  }

  #doPlay(m: Member, cards: readonly string[], how: How): void {
    const g = this.#game;
    if (!g) return;
    const r = doubt.play(g, m.seat, cards);
    if (!r.ok) return;
    this.#count(how);
    this.#game = r.state;
    this.clearTurnTimers();
    this.#clearReveal();
    this.#syncViews();
    // 낸 카드가 무엇인지는 보내지 않는다 (원칙 4)
    this.io.broadcast('played', {
      playerId: m.id,
      count: r.count,
      rank: r.rank,
      emptied: r.emptied,
      ...how,
    });
    this.#sendHand(m);
    this.#startTurn();
  }

  #doDoubt(m: Member, how: How): void {
    const g = this.#game;
    if (!g) return;
    const r = doubt.doubt(g, m.seat);
    if (!r.ok) return;
    this.#count(how);
    this.#game = r.state;
    this.clearTurnTimers();
    const played = this.#bySeat.get(r.playerSeat);
    const taker = r.taker === null ? undefined : this.#bySeat.get(r.taker);
    this.#syncViews();
    const s = this.state;
    s.doubterId = m.id;
    s.doubtedId = played?.id ?? '';
    s.doubtCards.clear();
    for (const c of r.revealed) s.doubtCards.push(c);
    s.doubtTruth = r.truth;
    s.takerId = taker?.id ?? '';
    s.taken = r.taken;
    this.io.broadcast('doubted', {
      doubterId: m.id,
      playerId: played?.id ?? '',
      cards: [...r.revealed],
      rank: g.last?.rank ?? '',
      truth: r.truth,
      takerId: taker?.id ?? '',
      taken: r.taken,
      ...how,
    });
    if (taker) this.#sendHand(taker);
    // DE-08: 결과를 모두에게 보여 주는 동안은 입력을 받지 않는다
    this.#revealing = true;
    this.state.currentTurn = '';
    this.state.deadline = 0;
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    const done = r.state.winner !== null;
    this.setPhaseTimer(this.timing.revealMs, () => {
      this.#revealing = false;
      if (done) this.#finish();
      else {
        this.#clearReveal();
        this.#startTurn();
      }
    });
  }

  #doAccept(m: Member, how: How): void {
    const g = this.#game;
    if (!g) return;
    const r = doubt.accept(g, m.seat);
    if (!r.ok) return;
    this.#count(how);
    this.#game = r.state;
    this.clearTurnTimers();
    const winner = this.#bySeat.get(r.winner);
    this.io.broadcast('accepted', { playerId: m.id, winnerId: winner?.id ?? '', ...how });
    this.#finish();
  }

  /** DB-08, DB-12 */
  #finish(): void {
    const g = this.#game;
    if (!g || g.winner === null) return;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const winner = this.#bySeat.get(g.winner);
    const ranks = doubt.finalRanks(g);
    const seats = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    for (const p of seats) {
      p.view.rank = ranks[p.seat] ?? 1;
      p.view.finalHand.clear();
      for (const c of g.hands[p.seat] ?? []) p.view.finalHand.push(c);
    }
    this.#clearPublic();
    this.state.winnerId = winner?.id ?? '';
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      winnerId: winner?.id ?? '',
      ranking: seats
        .map((p) => ({ playerId: p.id, cards: g.hands[p.seat]?.length ?? 0, rank: ranks[p.seat] ?? 1 }))
        .sort((a, b) => a.rank - b.rank),
      hands: seats.map((p) => ({ playerId: p.id, cards: [...(g.hands[p.seat] ?? [])] })),
    });
    this.io.onFinished?.({
      gameId: this.#gameId,
      roomCode: this.state.roomCode,
      startedAt: this.#startedAt,
      endedAt: new Date(this.scheduler.now()),
      options: this.opts,
      players: seats.map((p) => ({
        playerId: p.id,
        guestId: p.guestId,
        nickname: p.nickname,
        seat: p.seat,
        isBot: p.originallyBot,
        replaced: this.replacedIds.has(p.id),
        cardsLeft: g.hands[p.seat]?.length ?? 0,
      })),
      turns: this.#turns,
      autoTurns: this.#autoTurns,
      doubts: g.doubts,
      doubtsCorrect: g.doubtsCorrect,
      winnerSeat: g.winner,
    });
  }
}
