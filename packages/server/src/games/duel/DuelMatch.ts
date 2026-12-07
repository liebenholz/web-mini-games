import { duel } from '@wmg/rules';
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
import { DuelAimState, DuelHitState, DuelPlayerState, DuelState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = duel.DuelRoomOptions;
type ServerMessages = duel.DuelServerMessages;
type ServerMessageType = duel.DuelServerMessageType;
type Phase = duel.DuelPhase;

export const DUEL_SPECTATOR_LIMIT = 20;
const ROLL_SCALE = 1_000_000;

/** 엔진 → 네트워크. 방 어댑터(DuelRoom)가 구현한다 */
export interface DuelIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: DuelRecord): void;
}

export interface DuelRecord {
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
  /** 치른 라운드 수 (무효 라운드 포함) */
  readonly rounds: number;
  /** 무효 라운드 수 (DU-07) */
  readonly voidRounds: number;
  /** 시간 초과로 서버가 채워 확정한 선택 수 (DU-08) */
  readonly autoAims: number;
  /** 라운드 상한에 닿아 생존자가 공동 1위로 끝난 판 (DU-09) */
  readonly forced: boolean;
}

export interface DuelDeps {
  readonly io: DuelIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

type Member = SimultaneousMember<DuelPlayerState>;

/** 칸 모드는 x·y·dir(tx·ty는 -1), 자유 모드는 x·y·tx·ty(dir은 -1) */
interface Pick {
  x: number;
  y: number;
  dir: number;
  tx: number;
  ty: number;
  locked: boolean;
  isAuto: boolean;
}

/** 확정 전 선택의 값 부분 */
type AimValue = Pick;

/**
 * 사선 결투 한 방의 진행 (docs/specs/duel.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가,
 * 동시 행동의 공통 진행(좌석, 라운드 열기, 마감, 시간 초과, 봇 틱)은 SimultaneousMatch가 하고,
 * 여기서는 칸·방향 접수와 확정, 동시 판정, 순위, 판 기록만 다룬다.
 */
export class DuelMatch extends SimultaneousMatch<Options, DuelPlayerState, DuelState, DuelIO> {
  /** 좌석별 이번 라운드 선택 (확정 전 임시값 포함). REVEAL 전에는 본인 외 아무에게도 보내지 않는다 */
  #picks = new Map<number, Pick>();
  #out = new Map<number, number>();
  #roundNo = 0;
  #voidRounds = 0;
  #autoAims = 0;
  #forced = false;

  constructor(roomCode: string, options: Options, deps: DuelDeps) {
    super(new DuelState(), roomCode, options, deps);
    this.writeOptions();
    this.updateListing();
  }

  override get phase(): Phase {
    return this.state.phase as Phase;
  }

  // ───────────────────────── 대기실 훅 ─────────────────────────

  protected spectatorLimit(): number {
    return DUEL_SPECTATOR_LIMIT;
  }

  protected override minPlayers(): number {
    return duel.DUEL_MIN_PLAYERS;
  }

  protected createView(init: NewView): DuelPlayerState {
    return new DuelPlayerState({ ...init });
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return duel.parseDuelOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.mode = v.mode;
    o.body = v.body;
    o.maxPlayers = v.maxPlayers;
    o.boardSize = v.boardSize;
    o.roundSeconds = v.roundSeconds;
    o.maxRounds = v.maxRounds;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected notifyReplaced(m: Member, reason: ReplaceReason): void {
    this.io.broadcast('player_replaced', { playerId: m.id, nickname: m.nickname, reason });
  }

  /** 복귀하면 내 선택을 다시 보낸다 (명세 5장) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || this.phase !== 'CHOOSING' || m.seat < 0 || !this.participants.includes(m.seat)) return;
    this.#sendAim(m);
  }

  #sendAim(m: Member): void {
    const p = this.#picks.get(m.seat);
    this.io.sendTo(m.id, 'your_aim', {
      roundId: this.roundId,
      x: p?.x ?? -1,
      y: p?.y ?? -1,
      dir: p?.dir ?? -1,
      tx: p?.tx ?? -1,
      ty: p?.ty ?? -1,
      locked: p?.locked ?? false,
    });
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'aim') return this.#aim(m, body);
    if (type === 'lock_aim') return this.#lockAim(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected override resetMemberView(x: Member): void {
    Object.assign(x.view, { locked: false, outRound: 0, rank: 0 });
  }

  protected override resetGameState(): void {
    this.state.hasReveal = false;
    this.state.round = 0;
    this.state.forced = false;
  }

  // ───────────────────────── 공통 진행 훅 ─────────────────────────

  protected actionPhase(): string {
    return 'CHOOSING';
  }

  protected override notActionPhaseText(): string {
    return '고르는 단계가 아닙니다.';
  }

  protected clearRoundData(): void {
    this.#picks = new Map();
  }

  protected botNeedsAction(m: Member): boolean {
    return !this.#picks.get(m.seat)?.locked;
  }

  /** DU-11: 봇(과 봇이 이어받은 자리)은 지연 뒤 합법 선택을 하고 확정한다 */
  protected botAct(m: Member): void {
    this.#lock(m, this.#randomAim(), m.controller === 'autopilot');
  }

  /** DU-11, DU-39: 모드에 맞는 무작위 합법 선택 (봇과 시간 초과 채우기) */
  #randomAim(): AimValue {
    const roll = () => this.rng.int(ROLL_SCALE) / ROLL_SCALE;
    if (this.opts.mode === 'free') {
      const a = duel.botFreeAim(roll(), roll(), roll(), roll());
      return { x: a.x, y: a.y, dir: -1, tx: a.tx, ty: a.ty, locked: false, isAuto: false };
    }
    const a = duel.botAim(this.opts.boardSize, roll(), roll());
    return { x: a.x, y: a.y, dir: a.dir, tx: -1, ty: -1, locked: false, isAuto: false };
  }

  // ───────────────────────── 진행 ─────────────────────────

  protected beginGame(): void {
    const seated = this.seatPlayers();
    this.#out.clear();
    for (const p of seated) {
      Object.assign(p.view, { inRound: true, locked: false, outRound: 0, rank: 0 });
      this.#out.set(p.seat, 0);
    }
    this.#roundNo = 0;
    this.#voidRounds = 0;
    this.#autoAims = 0;
    this.#forced = false;
    this.state.phaseEndsAt = 0;
    this.state.hasReveal = false;
    this.state.forced = false;
    this.#startRound(seated.map((p) => p.seat));
  }

  #startRound(seats: number[]): void {
    this.#roundNo += 1;
    const deadline = this.openRound(seats, this.opts.roundSeconds);
    for (const m of this.bySeat.values()) m.view.locked = false;
    this.state.round = this.#roundNo;
    this.state.hasReveal = false;
    this.state.reveal.aims.clear();
    this.state.reveal.hits.clear();
    this.state.reveal.voided = false;
    this.setPhase('CHOOSING');
    this.io.broadcast('round_start', {
      roundId: this.roundId,
      round: this.#roundNo,
      participants: this.participantIds(),
      mode: this.opts.mode,
      body: this.opts.body,
      deadline,
      serverNow: this.scheduler.now(),
    });
    // 마감 하나 (원칙 7). 마감까지 확정하지 않은 사람은 서버가 채워 확정한다 (DU-08)
    this.armRound(deadline);
  }

  /** DU-02: 칸과 방향을 정한다. 확정 전에는 몇 번이든 바꿀 수 있다 */
  #aim(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.guardAction(m, body);
    if (guard) return guard;
    if (this.#picks.get(m.seat)?.locked) return fail('INVALID_STATE', '이미 확정했습니다.');
    const { x, y, dir, tx, ty } = body;
    let pick: Pick;
    if (this.opts.mode === 'free') {
      // DU-31, DU-32: 자유 모드는 x·y·tx·ty (칸 모드의 dir은 보내지 않는다)
      if (dir !== undefined || !duel.isValidFreeAim(x, y, tx, ty))
        return fail('INVALID_MOVE', '판 안의 위치와 방향을 골라 주세요.');
      pick = {
        x: x as number,
        y: y as number,
        dir: -1,
        tx: tx as number,
        ty: ty as number,
        locked: false,
        isAuto: false,
      };
    } else {
      if (
        tx !== undefined ||
        ty !== undefined ||
        !duel.isValidCell(x, y, this.opts.boardSize) ||
        !duel.isValidDir(dir)
      )
        return fail('INVALID_MOVE', '판 안의 칸과 방향을 골라 주세요.');
      pick = { x: x as number, y: y as number, dir, tx: -1, ty: -1, locked: false, isAuto: false };
    }
    this.giveBack(m);
    this.#picks.set(m.seat, pick);
    this.#sendAim(m);
    return OK;
  }

  /** DU-02: 확정하면 잠긴다. 먼저 aim이 있어야 한다 */
  #lockAim(m: Member, body: Record<string, unknown>): HandleResult {
    const guard = this.guardAction(m, body);
    if (guard) return guard;
    const p = this.#picks.get(m.seat);
    if (p?.locked) return fail('INVALID_STATE', '이미 확정했습니다.');
    if (!p) return fail('INVALID_MOVE', '먼저 칸과 방향을 골라 주세요.');
    this.giveBack(m);
    this.#lock(m, p, false);
    return OK;
  }

  #lock(m: Member, a: AimValue, isAuto: boolean): void {
    if (this.#picks.get(m.seat)?.locked) return;
    this.#picks.set(m.seat, { x: a.x, y: a.y, dir: a.dir, tx: a.tx, ty: a.ty, locked: true, isAuto });
    m.view.locked = true;
    this.#sendAim(m);
    this.io.broadcast('aim_locked', { playerId: m.id });
    if (this.participants.every((s) => this.#picks.get(s)?.locked)) this.#reveal();
  }

  /** DU-04, DU-08: 마감. 고른 것이 있으면 그대로, 없으면 무작위로 채워 확정한다 */
  protected onDeadline(roundId: string): void {
    if (this.phase !== 'CHOOSING' || this.roundId !== roundId) return;
    for (const seat of [...this.participants]) {
      const m = this.bySeat.get(seat);
      if (!m || this.#picks.get(seat)?.locked) continue;
      this.countTimeout(m);
      const draft = this.#picks.get(seat);
      this.#lock(m, draft ?? this.#randomAim(), true);
      if (this.phase !== 'CHOOSING' || this.roundId !== roundId) return;
    }
    if (this.phase === 'CHOOSING' && this.roundId === roundId) this.#reveal();
  }

  /** DU-05~DU-07: 동시 판정 후 공개 */
  #reveal(): void {
    if (this.phase !== 'CHOOSING') return;
    this.clearTurnTimers();
    const seats = [...this.participants];
    const rows = seats.flatMap((seat) => {
      const p = this.#picks.get(seat);
      const m = this.bySeat.get(seat);
      return p && m ? [{ seat, m, p }] : [];
    });
    if (rows.length === 0) return;
    const result =
      this.opts.mode === 'free'
        ? duel.resolveFreeRound(
            rows.map((r) => ({ x: r.p.x, y: r.p.y, tx: r.p.tx, ty: r.p.ty })),
            this.opts.body,
          )
        : duel.resolveRound(
            rows.map((r) => ({ x: r.p.x, y: r.p.y, dir: r.p.dir })),
            this.opts.boardSize,
          );
    const hits = result.pairs.flatMap((pr) => {
      const by = rows[pr.by]?.m.id;
      const target = rows[pr.target]?.m.id;
      return by && target ? [{ by, target }] : [];
    });
    if (result.voided) this.#voidRounds += 1;
    this.#autoAims += rows.filter((r) => r.p.isAuto).length;
    const eliminated: string[] = [];
    rows.forEach((r, i) => {
      if (!result.hit[i]) return;
      this.#out.set(r.seat, this.#roundNo);
      r.m.view.outRound = this.#roundNo;
      eliminated.push(r.m.id);
    });
    this.state.reveal.aims.clear();
    rows.forEach((r, i) =>
      this.state.reveal.aims.push(
        new DuelAimState({
          playerId: r.m.id,
          x: r.p.x,
          y: r.p.y,
          dir: r.p.dir,
          tx: r.p.tx,
          ty: r.p.ty,
          isAuto: r.p.isAuto,
          hit: result.hit[i] ?? false,
        }),
      ),
    );
    this.state.reveal.hits.clear();
    for (const hp of hits) this.state.reveal.hits.push(new DuelHitState(hp));
    this.state.reveal.voided = result.voided;
    this.state.hasReveal = true;
    this.state.deadline = 0;
    this.setPhase('REVEAL');
    this.io.broadcast('reveal', {
      roundId: this.roundId,
      round: this.#roundNo,
      aims: rows.map((r, i) => ({
        playerId: r.m.id,
        x: r.p.x,
        y: r.p.y,
        dir: r.p.dir,
        tx: r.p.tx,
        ty: r.p.ty,
        isAuto: r.p.isAuto,
        hit: result.hit[i] ?? false,
      })),
      eliminated,
      hits,
      voided: result.voided,
    });
    this.state.phaseEndsAt = this.scheduler.now() + this.timing.revealMs;
    this.setPhaseTimer(this.timing.revealMs, () => this.#afterReveal());
  }

  /** DU-09: 한 명이 남으면 끝, 라운드 상한이면 생존자 공동 1위, 아니면 다음 라운드 */
  #afterReveal(): void {
    if (this.phase !== 'REVEAL') return;
    const alive = [...this.bySeat.keys()].filter((s) => (this.#out.get(s) ?? 0) === 0).sort((a, b) => a - b);
    for (const m of this.bySeat.values()) m.view.inRound = alive.includes(m.seat);
    if (alive.length <= 1) {
      this.#finish();
      return;
    }
    if (this.#roundNo >= this.opts.maxRounds) {
      this.#forced = true;
      this.#finish();
      return;
    }
    this.#startRound(alive);
  }

  /** DU-10: 순위를 정하고 기록한다 */
  #finish(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const seats = [...this.bySeat.keys()].sort((a, b) => a - b);
    const ranks = duel.rankByElimination(seats.map((s) => this.#out.get(s) ?? 0));
    const rankOf = new Map(seats.map((s, i) => [s, ranks[i] as number]));
    for (const m of this.bySeat.values()) {
      m.view.rank = rankOf.get(m.seat) ?? 0;
      m.view.inRound = false;
    }
    this.state.deadline = 0;
    this.state.forced = this.#forced;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      ranks: seats.flatMap((s) => {
        const m = this.bySeat.get(s);
        return m ? [{ playerId: m.id, rank: rankOf.get(s) ?? 0, outRound: this.#out.get(s) ?? 0 }] : [];
      }),
      forced: this.#forced,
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
        rank: rankOf.get(p.seat) ?? 0,
      })),
      rounds: this.#roundNo,
      voidRounds: this.#voidRounds,
      autoAims: this.#autoAims,
      forced: this.#forced,
    });
  }
}
