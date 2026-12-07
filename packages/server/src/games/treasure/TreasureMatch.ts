import { treasure } from '@wmg/rules';
import {
  fail,
  OK,
  type HandleResult,
  type LobbyIO,
  type NewView,
  type ReplaceReason,
} from '../../framework/game/LobbyMatch.js';
import { SimultaneousMatch, type SimultaneousMember } from '../../framework/game/SimultaneousMatch.js';
import type { Rng } from '../../framework/rng.js';
import type { Scheduler } from '../../framework/scheduler.js';
import type { Timing } from '../liars-dice/LiarsDiceMatch.js';
import { TreasurePickState, TreasurePlayerState, TreasureState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = treasure.TreasureRoomOptions;
type ServerMessages = treasure.TreasureServerMessages;
type ServerMessageType = treasure.TreasureServerMessageType;
type Phase = treasure.TreasurePhase;

export const TREASURE_SPECTATOR_LIMIT = 20;
/** BH-13: 봇은 1~2초 뒤에 고르고 바로 확정한다 (공통 기본값은 최대 3초) */
const BOT_DELAY_SPAN_MS = 1000;
const ROLL_SCALE = 1_000_000;

/** 엔진 → 네트워크. 방 어댑터(TreasureRoom)가 구현한다 */
export interface TreasureIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: TreasureRecord): void;
}

export interface TreasureRecord {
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
  }[];
  /** 동점 재대결 횟수 */
  readonly replays: number;
  /** 시간 초과로 서버가 대신 무작위로 고른 칸 수 (모든 단계 합) */
  readonly autoPicks: number;
  readonly winDistSq: number;
  readonly tieBreak: boolean;
  readonly loserSeat: number;
}

export interface TreasureDeps {
  readonly io: TreasureIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

type Member = SimultaneousMember<TreasurePlayerState>;

interface PickEntry {
  x: number;
  y: number;
  locked: boolean;
  isAuto: boolean;
}

/**
 * 보물 찾기 한 방의 진행 (docs/specs/treasure.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가,
 * 동시 행동의 공통 진행(좌석, 라운드 열기, 마감, 시간 초과, 봇 틱)은 SimultaneousMatch가 하고,
 * 여기서는 보물 뽑기, 칸 선택·확정, 공개, 동점 재대결, 판 기록만 다룬다.
 */
export class TreasureMatch extends SimultaneousMatch<
  Options,
  TreasurePlayerState,
  TreasureState,
  TreasureIO
> {
  #picks = new Map<number, PickEntry>();
  #treasure: treasure.Cell = { x: 0, y: 0 };
  #replays = 0;
  #autoPicks = 0;
  #winDistSq = 0;
  #tieBreak = false;
  #loserSeat = -1;

  constructor(roomCode: string, options: Options, deps: TreasureDeps) {
    super(new TreasureState(), roomCode, options, deps);
    this.writeOptions();
    this.updateListing();
  }

  override get phase(): Phase {
    return this.state.phase as Phase;
  }

  // ───────────────────────── 대기실 훅 ─────────────────────────

  protected spectatorLimit(): number {
    return TREASURE_SPECTATOR_LIMIT;
  }

  protected override notEnoughPlayersMessage(): string {
    return '2명 이상이 필요합니다.';
  }

  protected createView(init: NewView): TreasurePlayerState {
    return new TreasurePlayerState({ ...init });
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return treasure.parseTreasureOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.pickSeconds = v.pickSeconds;
    o.mode = v.mode;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected notifyReplaced(m: Member, reason: ReplaceReason): void {
    this.io.broadcast('player_replaced', { playerId: m.id, nickname: m.nickname, reason });
  }

  /** 복귀하면 내 선택을 다시 보낸다 (BH-21) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || this.phase !== 'PICKING' || m.seat < 0) return;
    const p = this.#picks.get(m.seat);
    if (p) this.io.sendTo(playerId, 'your_pick', { roundId: this.roundId, x: p.x, y: p.y, locked: p.locked });
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'pick') return this.#pick(m, body);
    if (type === 'lock_pick') return this.#lock(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected override resetMemberView(x: Member): void {
    x.view.locked = false;
  }

  /** BH-08: 같은 방 대기실로 */
  protected override resetGameState(): void {
    this.state.hasReveal = false;
    this.state.loserId = '';
    this.state.tieBreak = false;
    this.state.replay = 0;
  }

  // ───────────────────────── 공통 진행 훅 ─────────────────────────

  protected actionPhase(): string {
    return 'PICKING';
  }

  protected override notActionPhaseText(): string {
    return '선택 단계가 아닙니다.';
  }

  /** BH-13: 봇은 1~2초 뒤에 고르고 바로 확정한다 (공통 기본값은 최대 3초) */
  protected override botDelaySpanCapMs(): number {
    return BOT_DELAY_SPAN_MS;
  }

  protected clearRoundData(): void {
    this.#picks = new Map();
  }

  protected botNeedsAction(m: Member): boolean {
    return !this.#picks.get(m.seat)?.locked;
  }

  /** BH-13: 봇이 맡은 자리는 무작위 칸을 골라 바로 확정한다. 사람이 나가기 전에 골라 둔 칸이 있으면 그대로 확정한다 (BH-11) */
  protected botAct(m: Member): void {
    const entry = this.#picks.get(m.seat);
    const c = entry ?? this.#randomPoint();
    // 자동 진행(autopilot)은 서버가 대신 고르는 것이라 isAuto, 봇은 아니다
    this.#picks.set(m.seat, {
      x: c.x,
      y: c.y,
      locked: false,
      isAuto: entry ? entry.isAuto : m.controller === 'autopilot',
    });
    this.#lockSeat(m);
  }

  // ───────────────────────── 진행 ─────────────────────────

  /** BH-12, BH-13, BH-36, BH-37: 시간 초과와 봇이 대신 고르는 무작위 위치 (모드에 맞게) */
  #randomPoint(): treasure.Cell {
    const rx = this.rng.int(ROLL_SCALE) / ROLL_SCALE;
    if (this.opts.mode === 'grid') return treasure.randomCell(rx);
    return treasure.randomPoint(rx, this.rng.int(ROLL_SCALE) / ROLL_SCALE);
  }

  /** BH-01: 좌석은 들어온 순서. 첫 선택 단계를 시작한다 */
  protected beginGame(): void {
    const seated = this.seatPlayers();
    for (const p of seated) Object.assign(p.view, { locked: false, inRound: true });
    this.#replays = 0;
    this.#autoPicks = 0;
    this.#tieBreak = false;
    this.#loserSeat = -1;
    this.state.phaseEndsAt = 0;
    this.state.hasReveal = false;
    this.state.loserId = '';
    this.state.tieBreak = false;
    this.#startRound(seated.map((p) => p.seat));
  }

  /** 선택 단계를 시작한다 (처음 또는 동점 재대결). 보물을 새로 뽑는다 (BH-01, BH-07) */
  #startRound(seats: number[]): void {
    // 난수 순서(보물 → roundId)는 그대로 둔다. BH-32: 자유 모드는 0~1000 포함 두 값
    const target =
      this.opts.mode === 'free'
        ? { x: this.rng.int(treasure.FREE_MAX + 1), y: this.rng.int(treasure.FREE_MAX + 1) }
        : treasure.cellOf(this.rng.int(treasure.GRID_CELLS));
    const deadline = this.openRound(seats, this.opts.pickSeconds);
    this.#treasure = target;
    for (const m of this.bySeat.values()) m.view.locked = false;
    this.state.replay = this.#replays;
    this.state.hasReveal = false;
    this.state.reveal.picks.clear();
    this.state.reveal.near = '';
    this.state.reveal.tie = false;
    this.setPhase('PICKING');
    this.io.broadcast('round_start', {
      roundId: this.roundId,
      participants: this.participantIds(),
      deadline,
      serverNow: this.scheduler.now(),
      replay: this.#replays,
      mode: this.opts.mode,
    });
    // BH-10, BH-12: 마감 하나. 마감까지 확정하지 않은 사람은 그 시점의 선택으로 확정한다
    this.armRound(deadline);
  }

  /** BH-02: 마감 전에는 바꿀 수 있다 */
  #pick(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.guardAction(m, body);
    if (guard) return guard;
    // BH-31, BH-35: 모드에 맞는 정수 좌표만 (자유 0~1000, 칸 0~8)
    if (!treasure.inBoard(this.opts.mode, body.x, body.y))
      return fail('INVALID_MOVE', '판 안의 위치를 골라 주세요.');
    const entry = this.#picks.get(m.seat);
    if (entry?.locked) return fail('INVALID_STATE', '이미 확정했습니다.');
    // BH-12: 직접 고르면 돌려받는다
    this.giveBack(m);
    this.#picks.set(m.seat, { x: body.x as number, y: body.y as number, locked: false, isAuto: false });
    this.io.sendTo(m.id, 'your_pick', {
      roundId: this.roundId,
      x: body.x as number,
      y: body.y as number,
      locked: false,
    });
    return OK;
  }

  /** BH-03: 확정하면 잠기고, 모두 확정하면 마감을 기다리지 않고 공개한다 */
  #lock(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.guardAction(m, body);
    if (guard) return guard;
    const entry = this.#picks.get(m.seat);
    if (!entry) return fail('INVALID_MOVE', '먼저 칸을 골라 주세요.');
    if (entry.locked) return fail('INVALID_STATE', '이미 확정했습니다.');
    this.giveBack(m);
    this.#lockSeat(m);
    return OK;
  }

  #lockSeat(m: Member): void {
    const entry = this.#picks.get(m.seat);
    if (!entry || entry.locked) return;
    entry.locked = true;
    m.view.locked = true;
    this.io.sendTo(m.id, 'your_pick', { roundId: this.roundId, x: entry.x, y: entry.y, locked: true });
    this.io.broadcast('pick_locked', { playerId: m.id });
    if (this.participants.every((s) => this.#picks.get(s)?.locked)) this.#reveal();
  }

  /** BH-12: 마감 */
  protected onDeadline(roundId: string): void {
    if (this.phase !== 'PICKING' || this.roundId !== roundId) return;
    for (const seat of this.participants) {
      const m = this.bySeat.get(seat);
      const entry = this.#picks.get(seat);
      if (!m || entry?.locked) continue;
      if (!entry) {
        // 못 골랐다: 무작위 칸을 대신 고른다. 사람이 이러면 연속 횟수를 센다
        const c = this.#randomPoint();
        this.#picks.set(seat, { x: c.x, y: c.y, locked: false, isAuto: true });
        this.countTimeout(m);
      }
      // 골라 둔 칸은 그대로 확정한다
      this.#lockSeat(m);
      if (this.phase !== 'PICKING' || this.roundId !== roundId) return;
    }
    // 아무도 남지 않았는데 reveal이 안 됐다면 (참가자가 비어 있는 경우) 공개한다
    if (this.phase === 'PICKING' && this.roundId === roundId) this.#reveal();
  }

  /** BH-04: 보물과 모든 선택을 한꺼번에 공개한다 */
  #reveal(): void {
    if (this.phase !== 'PICKING') return;
    this.clearTurnTimers();
    const picks = this.participants.flatMap((seat) => {
      const e = this.#picks.get(seat);
      return e ? [{ seat, x: e.x, y: e.y }] : [];
    });
    if (picks.length === 0) return;
    const result = treasure.resolveRound(this.#treasure, picks);
    this.#winDistSq = result.minSq;
    this.#autoPicks += result.ranked.filter((r) => this.#picks.get(r.seat)?.isAuto).length;
    const idOf = (seat: number) => this.bySeat.get(seat)?.id ?? '';
    const revealed = result.ranked.map((r) => ({
      playerId: idOf(r.seat),
      x: r.x,
      y: r.y,
      distSq: r.distSq,
      isAuto: this.#picks.get(r.seat)?.isAuto ?? false,
    }));
    const tie = result.near.length > 1;
    this.state.reveal.treasureX = this.#treasure.x;
    this.state.reveal.treasureY = this.#treasure.y;
    this.state.reveal.picks.clear();
    for (const p of revealed) this.state.reveal.picks.push(new TreasurePickState(p));
    this.state.reveal.near = result.near.map(idOf).join(',');
    this.state.reveal.tie = tie;
    this.state.hasReveal = true;
    this.state.deadline = 0;
    this.setPhase('REVEAL');
    this.io.broadcast('reveal', {
      roundId: this.roundId,
      treasure: { x: this.#treasure.x, y: this.#treasure.y },
      picks: revealed,
      near: result.near.map(idOf),
      tie,
      replay: this.#replays,
    });
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    this.setPhaseTimer(this.timing.revealMs, () => this.#afterReveal(result.near));
  }

  /** BH-06, BH-07: 한 명이면 끝, 동점이면 동점자끼리 재대결 (최대 5번 뒤에는 무작위) */
  #afterReveal(near: readonly number[]): void {
    if (this.phase !== 'REVEAL') return;
    if (near.length === 1) {
      this.#finish(near[0] as number, false);
      return;
    }
    if (this.#replays >= treasure.MAX_REPLAYS) {
      this.#finish(near[this.rng.int(near.length)] as number, true);
      return;
    }
    this.#replays += 1;
    this.#startRound([...near]);
  }

  #finish(loserSeat: number, tieBreak: boolean): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#loserSeat = loserSeat;
    this.#tieBreak = tieBreak;
    const loser = this.bySeat.get(loserSeat);
    this.state.loserId = loser?.id ?? '';
    this.state.tieBreak = tieBreak;
    this.state.deadline = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      loserId: loser?.id ?? '',
      treasure: { x: this.#treasure.x, y: this.#treasure.y },
      tieBreak,
    });
    this.io.onFinished?.({
      gameId: this.gameId,
      roomCode: this.state.roomCode,
      startedAt: this.startedAt,
      endedAt: new Date(this.scheduler.now()),
      options: this.opts,
      players: [...this.bySeat.values()].map((p) => ({
        playerId: p.id,
        guestId: p.guestId,
        nickname: p.nickname,
        seat: p.seat,
        isBot: p.originallyBot,
        replaced: this.replacedIds.has(p.id),
      })),
      replays: this.#replays,
      autoPicks: this.#autoPicks,
      winDistSq: this.#winDistSq,
      tieBreak: this.#tieBreak,
      loserSeat: this.#loserSeat,
    });
  }
}
