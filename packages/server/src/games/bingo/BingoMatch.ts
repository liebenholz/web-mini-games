import { bingo } from '@wmg/rules';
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
import { BingoPlayerState, BingoState } from './state.js';

export type { HandleResult, JoinResult } from '../../framework/game/LobbyMatch.js';

type Options = bingo.BingoRoomOptions;
type ServerMessages = bingo.BingoServerMessages;
type ServerMessageType = bingo.BingoServerMessageType;
type Phase = bingo.BingoPhase;

export const BINGO_SPECTATOR_LIMIT = 20;
/** BG-11: 봇은 1~2초 뒤에 행동한다 (공통 기본값은 최대 3초) */
const BOT_DELAY_SPAN_MS = 1000;
const ROLL_SCALE = 1_000_000;

export interface BingoIO extends LobbyIO {
  broadcast<T extends ServerMessageType>(type: T, payload: ServerMessages[T]): void;
  sendTo<T extends ServerMessageType>(playerId: string, type: T, payload: ServerMessages[T]): void;
  onFinished?(record: BingoRecord): void;
}

export interface BingoRecord {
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
    readonly lines: number;
  }[];
  /** 부른 횟수 */
  readonly turns: number;
  readonly autoTurns: number;
  readonly winnerSeats: readonly number[];
}

export interface BingoDeps {
  readonly io: BingoIO;
  readonly rng: Rng;
  readonly scheduler: Scheduler;
  readonly timing: Timing;
}

interface Member extends LobbyMember<BingoPlayerState> {
  seat: number;
  /** BG-10: 이어진 시간 초과 수 */
  consecutiveTimeouts: number;
  /** 배치 중인 판 (0 = 빈 칸), 완료 뒤에는 확정된 판 (서버 메모리에만, 원칙 4) */
  board: number[];
  placed: boolean;
}

interface How {
  readonly isBot: boolean;
  readonly isAuto: boolean;
}

/**
 * 빙고 한 방의 진행 (docs/specs/bingo.md). 대기실·좌석·이탈·리매치는 LobbyMatch(ADR 0003)가 하고,
 * 여기서는 배치, 숫자 부르기, 시간 초과·봇, 판 전송(본인에게만), 판 기록만 다룬다.
 */
export class BingoMatch extends LobbyMatch<Options, BingoPlayerState, Member, BingoState, BingoIO> {
  #game: bingo.BingoState | null = null;
  #bySeat = new Map<number, Member>();
  #turnId = '';
  #turns = 0;
  #autoTurns = 0;
  #gameId = '';
  #startedAt = new Date(0);

  constructor(roomCode: string, options: Options, deps: BingoDeps) {
    super(new BingoState(), roomCode, options, deps);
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
    return BINGO_SPECTATOR_LIMIT;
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

  protected createView(init: NewView): BingoPlayerState {
    return new BingoPlayerState({ ...init });
  }

  protected createMember(base: LobbyMember<BingoPlayerState>): Member {
    return { ...base, seat: -1, consecutiveTimeouts: 0, board: bingo.emptyDraft(), placed: false };
  }

  protected parseOptions(input: unknown): { ok: true; options: Options } | { ok: false } {
    return bingo.parseBingoOptions(input, this.opts);
  }

  protected writeOptions(): void {
    const o = this.state.options;
    const v = this.opts;
    o.maxPlayers = v.maxPlayers;
    o.turnSeconds = v.turnSeconds;
    o.placeSeconds = v.placeSeconds;
    o.targetLines = v.targetLines;
    o.fillWithBots = v.fillWithBots;
    o.isPrivate = v.isPrivate;
  }

  protected isPlaying(): boolean {
    return this.phase === 'PLACING' || this.phase === 'PLAYING';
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

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 판은 그대로 이어받는다 */
  protected onSeatTakenOver(m: Member): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === 'PLACING') {
      // 배치 중 나간 자리: 남은 칸을 무작위로 채우고 완료한다
      this.#completeBoard(m);
      this.#checkAllPlaced();
    } else if (this.phase === 'PLAYING' && this.#game?.turn === m.seat) this.#scheduleBot(this.#turnId);
  }

  /** 복귀하면 내 판과 현재 단계를 다시 보낸다 (원칙 4: 본인에게만) */
  resendPrivate(playerId: string): void {
    const m = this.members.get(playerId);
    if (!m || m.seat < 0 || m.spectator) return;
    if (this.phase === 'PLACING') {
      this.io.sendTo(playerId, 'your_board', { cells: [...m.board], done: m.placed });
      this.io.sendTo(playerId, 'placement_start', {
        deadline: this.state.phaseEndsAt,
        serverNow: this.scheduler.now(),
        targetLines: this.opts.targetLines,
      });
    } else if (this.phase === 'PLAYING' && this.#game) {
      this.io.sendTo(playerId, 'your_board', { cells: [...m.board], done: true });
      if (this.state.currentTurn)
        this.io.sendTo(playerId, 'turn_start', {
          playerId: this.state.currentTurn,
          turnId: this.#turnId,
          deadline: this.state.deadline,
          serverNow: this.scheduler.now(),
          called: [...this.#game.called],
        });
    }
  }

  protected handleGame(m: Member, type: string, body: Record<string, unknown>): HandleResult {
    if (type === 'place') return this.#place(m, body);
    if (type === 'random_board') return this.#randomBoard(m);
    if (type === 'call') return this.#act(m, body);
    return fail('INVALID_MESSAGE', '알 수 없는 요청입니다.');
  }

  protected resetMemberForRematch(x: Member): void {
    x.seat = -1;
    x.consecutiveTimeouts = 0;
    x.board = bingo.emptyDraft();
    x.placed = false;
    Object.assign(x.view, { seat: -1, placed: false, lines: 0, rank: 0, autopilot: false });
    x.view.finalBoard.clear();
  }

  /** 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.#game = null;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.#clearPublic();
    this.state.turns = 0;
  }

  #clearPublic(): void {
    const s = this.state;
    s.currentTurn = '';
    s.turnId = '';
    s.deadline = 0;
    s.phaseEndsAt = 0;
    s.called.clear();
    s.lastCallerId = '';
  }

  // ───────────────────────── 배치 (PLACING) ─────────────────────────

  /** 좌석은 들어온 순서. 모두 배치 단계로 들어간다 (BG-02) */
  protected beginGame(): void {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.#bySeat.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      p.board = bingo.emptyDraft();
      p.placed = false;
      Object.assign(p.view, { seat, placed: false, lines: 0, rank: 0, autopilot: false });
      p.view.finalBoard.clear();
      this.#bySeat.set(seat, p);
    });
    this.#turns = 0;
    this.#autoTurns = 0;
    this.#gameId = this.rng.id();
    this.#startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    this.#clearPublic();
    this.state.turns = 0;
    this.state.targetLines = this.opts.targetLines;
    this.#game = null;
    this.setPhase('PLACING');
    const placeMs = this.opts.placeSeconds * this.timing.msPerTurnSecond;
    this.state.phaseEndsAt = this.scheduler.now() + placeMs;
    this.io.broadcast('placement_start', {
      deadline: this.state.phaseEndsAt,
      serverNow: this.scheduler.now(),
      targetLines: this.opts.targetLines,
    });
    // BG-03: 봇은 곧바로 완료한다
    for (const p of seated) {
      if (p.controller === 'bot') this.#completeBoard(p);
      else this.io.sendTo(p.id, 'your_board', { cells: [...p.board], done: false });
    }
    this.setPhaseTimer(placeMs, () => this.#endPlacement());
    this.#checkAllPlaced();
  }

  /** 빈 칸을 남은 숫자로 채워 완료한다 (BG-03) */
  #completeBoard(m: Member): void {
    if (m.placed) return;
    m.board = bingo.fillBoard(m.board, (items) => shuffle(items, this.rng));
    this.#markPlaced(m);
  }

  #markPlaced(m: Member): void {
    m.placed = true;
    m.view.placed = true;
    this.io.broadcast('placed', { playerId: m.id });
    if (!m.originallyBot) this.io.sendTo(m.id, 'your_board', { cells: [...m.board], done: true });
  }

  #place(m: Member, body: Record<string, unknown>): HandleResult {
    if (this.phase !== 'PLACING') return fail('INVALID_STATE', '배치 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('INVALID_STATE', '배치할 수 없습니다.');
    if (m.placed) return fail('INVALID_STATE', '이미 완료했습니다.');
    const parsed = bingo.parseDraft(body.cells);
    if (!parsed.ok || typeof body.done !== 'boolean') return fail('INVALID_MOVE', '숫자가 잘못되었습니다.');
    if (body.done && !bingo.isValidBoard(parsed.cells))
      return fail('INVALID_MOVE', '모든 칸을 채워야 합니다.');
    m.board = parsed.cells;
    if (body.done) {
      this.#markPlaced(m);
      this.#checkAllPlaced();
    }
    return OK;
  }

  #randomBoard(m: Member): HandleResult {
    if (this.phase !== 'PLACING') return fail('INVALID_STATE', '배치 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('INVALID_STATE', '배치할 수 없습니다.');
    if (m.placed) return fail('INVALID_STATE', '이미 완료했습니다.');
    m.board = bingo.randomBoard((items) => shuffle(items, this.rng));
    this.io.sendTo(m.id, 'board_draft', { cells: [...m.board] });
    return OK;
  }

  #checkAllPlaced(): void {
    if (this.phase !== 'PLACING') return;
    if ([...this.#bySeat.values()].every((p) => p.placed)) this.#endPlacement();
  }

  /** BG-03: 모두 완료했거나 배치 시간이 끝났다 */
  #endPlacement(): void {
    if (this.phase !== 'PLACING') return;
    this.clearPhaseTimer();
    for (const p of this.#bySeat.values()) this.#completeBoard(p);
    const seated = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    this.#game = bingo.createBingo(
      seated.map((p) => p.board),
      this.rng.int(seated.length),
      this.opts.targetLines,
    );
    this.state.phaseEndsAt = 0;
    this.setPhase('PLAYING');
    this.#startTurn();
  }

  // ───────────────────────── 부르기 (PLAYING) ─────────────────────────

  #syncViews(): void {
    const g = this.#game;
    if (!g) return;
    const lines = bingo.lineCounts(g);
    for (const [seat, m] of this.#bySeat) m.view.lines = lines[seat] ?? 0;
    const s = this.state;
    // 마지막으로 부른 숫자 하나만 덧붙인다 (clear 후 전체 재작성은 패치가 커진다)
    while (s.called.length < g.called.length) s.called.push(g.called[s.called.length] as number);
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
    this.io.broadcast('turn_start', {
      playerId: player.id,
      turnId: this.#turnId,
      deadline,
      serverNow: this.scheduler.now(),
      called: [...g.called],
    });
    const turnId = this.#turnId;
    // BG-10: 한 차례에 마감 하나. 봇 자리는 시간 초과가 없다
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.#onTimeout(turnId));
    if (player.controller !== 'human') this.#scheduleBot(turnId);
  }

  /** BG-10 */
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
    const rest = bingo.uncalled(g);
    const pick = rest[this.rng.int(rest.length)] ?? 0;
    this.#doCall(m, pick, { isBot: false, isAuto: true });
  }

  /** BG-11: 1~2초 뒤 봇이 행동한다 */
  #scheduleBot(turnId: string): void {
    this.setBotTimer(() => {
      const g = this.#game;
      if (!g || this.phase !== 'PLAYING' || this.#turnId !== turnId) return;
      const m = this.#bySeat.get(g.turn);
      if (!m || m.controller === 'human') return;
      const how: How = { isBot: m.controller === 'bot', isAuto: m.controller === 'autopilot' };
      const n = bingo.botPick(m.board, g.called, this.rng.int(ROLL_SCALE) / ROLL_SCALE);
      this.#doCall(m, n, how);
    });
  }

  /** BG-05 */
  #act(m: Member, body: Record<string, unknown>): HandleResult {
    const g = this.#game;
    if (!g || this.phase !== 'PLAYING') return fail('INVALID_STATE', '게임 중이 아닙니다.');
    if (m.spectator || m.seat < 0 || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    // BE-04, BE-05: 이미 처리한 차례의 입력은 차례가 넘어간 뒤에도 STALE_TURN
    if (body.turnId !== this.#turnId) return fail('STALE_TURN', '이미 지난 차례입니다.');
    if (g.turn !== m.seat) return fail('NOT_YOUR_TURN', '내 차례가 아닙니다.');
    const probe = bingo.call(g, m.seat, body.number);
    if (!probe.ok) return fail('INVALID_MOVE', '이미 나왔거나 잘못된 숫자입니다.');
    // BG-10: 직접 하면 돌려받는다
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
    this.#doCall(m, body.number as number, { isBot: false, isAuto: false });
    return OK;
  }

  #doCall(m: Member, number: number, how: How): void {
    const g = this.#game;
    if (!g) return;
    const r = bingo.call(g, m.seat, number);
    if (!r.ok) return;
    this.#turns += 1;
    this.state.turns = this.#turns;
    if (how.isAuto) this.#autoTurns += 1;
    this.#game = r.state;
    this.clearTurnTimers();
    this.#syncViews();
    this.state.lastCallerId = m.id;
    const seats = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    this.io.broadcast('called', {
      playerId: m.id,
      number,
      ...how,
      lines: seats.map((p) => ({ playerId: p.id, lines: r.lines[p.seat] ?? 0 })),
    });
    if (r.winners) this.#finish();
    else this.#startTurn();
  }

  /** BG-07, BG-08 */
  #finish(): void {
    const g = this.#game;
    if (!g || !g.winners) return;
    this.clearTurnTimers();
    this.clearPhaseTimer();
    const ranks = bingo.finalRanks(g);
    const lines = bingo.lineCounts(g);
    const seats = [...this.#bySeat.values()].sort((a, b) => a.seat - b.seat);
    for (const p of seats) {
      p.view.rank = ranks[p.seat] ?? 1;
      p.view.finalBoard.clear();
      for (const c of p.board) p.view.finalBoard.push(c);
    }
    const winners = g.winners.map((s) => this.#bySeat.get(s)?.id ?? '').filter((id) => id !== '');
    this.state.currentTurn = '';
    this.state.turnId = '';
    this.state.deadline = 0;
    this.setPhase('GAME_OVER');
    this.io.broadcast('game_over', {
      winners,
      ranking: seats
        .map((p) => ({ playerId: p.id, lines: lines[p.seat] ?? 0, rank: ranks[p.seat] ?? 1 }))
        .sort((a, b) => a.rank - b.rank),
      boards: seats.map((p) => ({ playerId: p.id, cells: [...p.board] })),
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
        rank: ranks[p.seat] ?? 1,
        lines: lines[p.seat] ?? 0,
      })),
      turns: this.#turns,
      autoTurns: this.#autoTurns,
      winnerSeats: g.winners,
    });
  }
}
