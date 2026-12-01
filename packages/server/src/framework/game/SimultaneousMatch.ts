import {
  fail,
  LobbyMatch,
  type HandleResult,
  type LobbyIO,
  type LobbyMember,
  type LobbyOptions,
  type LobbyPlayerView,
  type LobbyState,
  type ReplaceReason,
} from './LobbyMatch.js';

/** 모두가 동시에 행동하는 게임(보물 찾기, 세 번 굴리기, 홀로 작은 수)의 참가자 공개 상태 */
export interface SimultaneousPlayerView extends LobbyPlayerView {
  /** -1 대기실, 0부터 게임 중 좌석 */
  seat: number;
  /** 이번 라운드에 행동한다 */
  inRound: boolean;
  replaced: boolean;
  /** 시간 초과가 이어져 봇이 대신 하는 중 */
  autopilot: boolean;
}

export interface SimultaneousOptions extends LobbyOptions {
  readonly maxPlayers: number;
}

export interface SimultaneousState<V> extends LobbyState<V> {
  roundId: string;
  deadline: number;
}

export interface SimultaneousMember<V> extends LobbyMember<V> {
  seat: number;
  /** 이어진 "행동 없이 마감을 넘긴" 횟수 (2번 이어지면 봇이 대신 한다) */
  consecutiveTimeouts: number;
}

/** 시간 초과가 이만큼 이어지면 봇이 대신 한다 (S-07과 같다) */
export const AUTOPILOT_AFTER_TIMEOUTS = 2;

/**
 * 동시 행동 게임의 공통 진행 (docs/specs/v07-overview.md 공통 조각). LobbyMatch 위에 얹어
 * 좌석 배정, 라운드 열기(마감 단발 타이머 하나), 참가자 검증, 시간 초과·autopilot, 봇 틱을 맡는다.
 * 게임은 "행동 한 번의 검증과 반영", "공개와 판정", "끝 판단", 봇의 행동만 구현한다.
 */
export abstract class SimultaneousMatch<
  O extends SimultaneousOptions,
  V extends SimultaneousPlayerView,
  S extends SimultaneousState<V>,
  IO extends LobbyIO,
> extends LobbyMatch<O, V, SimultaneousMember<V>, S, IO> {
  protected bySeat = new Map<number, SimultaneousMember<V>>();
  /** 이번 라운드에 행동하는 좌석 */
  protected participants: number[] = [];
  protected roundId = '';
  protected gameId = '';
  protected startedAt = new Date(0);

  /** 행동을 받는 단계 이름 (PICKING, ROLLING, CHOOSING). 공개 단계는 REVEAL */
  protected abstract actionPhase(): string;

  /** 지난 라운드의 게임별 자료(선택, 주사위 …)를 비운다 */
  protected abstract clearRoundData(): void;

  /** 봇이 이 자리에서 아직 할 일이 있는가 */
  protected abstract botNeedsAction(m: SimultaneousMember<V>): boolean;

  /** 봇이 한 번 행동한다 */
  protected abstract botAct(m: SimultaneousMember<V>): void;

  /** 마감 시각에 불린다. 아직 행동하지 않은 자리를 게임 규칙대로 채운다 */
  protected abstract onDeadline(roundId: string): void;

  /** 봇이 한 틱에 한 번이 아니라 끝날 때까지 이어서 행동하는가 (세 번 굴리기) */
  protected repeatBots(): boolean {
    return false;
  }

  /** 봇 지연 폭의 상한. 기본은 공통 값을 그대로 쓴다 */
  protected botDelaySpanCapMs(): number {
    return Number.POSITIVE_INFINITY;
  }

  /** 행동 단계가 아닐 때 거부 문구 */
  protected notActionPhaseText(): string {
    return '지금은 할 수 없습니다.';
  }

  /** 게임별 공개 상태 필드를 대기실 값으로 되돌린다 (좌석, 참가 여부, 자동 진행은 공통이 한다) */
  protected resetMemberView(_m: SimultaneousMember<V>): void {}

  /** 게임별 공유 상태를 대기실 값으로 되돌린다 */
  protected resetGameState(): void {}

  // ───────────── 대기실 훅 (공통 구현) ─────────────

  protected maxSeats(): number {
    return this.opts.maxPlayers;
  }

  /** 지금 앉은 인원보다 정원을 줄일 수 없다 */
  protected override checkOptions(next: O): string | null {
    return next.maxPlayers < this.seated().length ? '지금 인원보다 적게 줄일 수 없습니다.' : null;
  }

  protected override rematchOrder(a: SimultaneousMember<V>, b: SimultaneousMember<V>): number {
    return Number(a.spectator) - Number(b.spectator) || a.joinOrder - b.joinOrder;
  }

  protected createMember(base: LobbyMember<V>): SimultaneousMember<V> {
    return { ...base, seat: -1, consecutiveTimeouts: 0 };
  }

  protected isPlaying(): boolean {
    return this.phase === this.actionPhase() || this.phase === 'REVEAL';
  }

  protected isGameOver(): boolean {
    return this.phase === 'GAME_OVER';
  }

  protected override botDelay(): number {
    const { botDelayMinMs: min, botDelayMaxMs: max } = this.timing;
    const span = Math.max(0, Math.min(max - min, this.botDelaySpanCapMs()));
    return min + (span > 0 ? this.rng.int(span + 1) : 0);
  }

  /** 공통: 게임 중 나가면 봇이 이어서 한다. 이미 낸 행동은 그대로 둔다 */
  protected onSeatTakenOver(m: SimultaneousMember<V>): void {
    m.view.replaced = true;
    m.view.autopilot = false;
    this.notifyReplaced(m, 'left');
    if (this.phase === this.actionPhase()) this.scheduleBots();
  }

  protected abstract override notifyReplaced(m: SimultaneousMember<V>, reason: ReplaceReason): void;

  protected resetMemberForRematch(m: SimultaneousMember<V>): void {
    m.seat = -1;
    m.consecutiveTimeouts = 0;
    m.view.seat = -1;
    m.view.inRound = false;
    m.view.autopilot = false;
    this.resetMemberView(m);
  }

  /** 같은 방 대기실로 */
  protected resetGameForRematch(): void {
    this.clearRound();
    this.state.roundId = '';
    this.state.deadline = 0;
    this.resetGameState();
  }

  // ───────────── 판과 라운드 ─────────────

  /** 좌석은 들어온 순서. 게임별 초기 상태는 돌려준 참가자에게 직접 넣는다 */
  protected seatPlayers(): SimultaneousMember<V>[] {
    const seated = this.seated().sort((a, b) => a.joinOrder - b.joinOrder);
    this.bySeat.clear();
    seated.forEach((p, seat) => {
      p.seat = seat;
      p.consecutiveTimeouts = 0;
      p.view.seat = seat;
      p.view.autopilot = false;
      this.bySeat.set(seat, p);
    });
    this.gameId = this.rng.id();
    this.startedAt = new Date(this.scheduler.now());
    this.replacedIds.clear();
    return seated;
  }

  protected clearRound(): void {
    this.clearTurnTimers();
    this.clearPhaseTimer();
    this.participants = [];
    this.clearRoundData();
  }

  /** 라운드를 연다: 참가자와 roundId, 마감 시각을 정하고 공유 상태에 적는다. 마감 시각을 돌려준다 */
  protected openRound(seats: number[], seconds: number): number {
    this.clearRound();
    this.participants = seats;
    this.roundId = this.rng.id();
    const deadline = this.scheduler.now() + seconds * this.timing.msPerTurnSecond;
    for (const m of this.bySeat.values()) m.view.inRound = seats.includes(m.seat);
    this.state.roundId = this.roundId;
    this.state.deadline = deadline;
    return deadline;
  }

  /** 마감 하나(원칙 7)와 봇 틱을 건다. 게임이 단계를 바꾸고 round_start를 보낸 뒤에 부른다 */
  protected armRound(deadline: number): void {
    this.setTurnTimer(deadline - this.scheduler.now(), () => this.onDeadline(this.roundId));
    this.scheduleBots();
  }

  /** 참가자 id 목록 (round_start에 싣는다) */
  protected participantIds(seats: readonly number[] = this.participants): string[] {
    return seats.flatMap((s) => {
      const id = this.bySeat.get(s)?.id;
      return id ? [id] : [];
    });
  }

  // ───────────── 행동 검증, 시간 초과, 봇 ─────────────

  /** 행동 메시지의 공통 검증. 통과하면 null */
  protected guardAction(m: SimultaneousMember<V>, body: Record<string, unknown>): HandleResult | null {
    if (this.phase !== this.actionPhase()) return fail('INVALID_STATE', this.notActionPhaseText());
    if (m.spectator || m.seat < 0 || !this.participants.includes(m.seat) || m.controller === 'bot')
      return fail('NOT_YOUR_TURN', '이번 라운드에 참가하지 않았습니다.');
    if (body.roundId !== this.roundId) return fail('STALE_TURN', '이미 지난 라운드입니다.');
    return null;
  }

  /** 직접 행동하면 돌려받는다 */
  protected giveBack(m: SimultaneousMember<V>): void {
    m.consecutiveTimeouts = 0;
    if (m.controller === 'autopilot') {
      m.controller = 'human';
      m.view.autopilot = false;
    }
  }

  /** 사람이 행동 없이 마감을 넘겼다. 이어지면 봇이 대신 한다 */
  protected countTimeout(m: SimultaneousMember<V>): void {
    if (m.controller !== 'human') return;
    m.consecutiveTimeouts += 1;
    if (m.consecutiveTimeouts >= AUTOPILOT_AFTER_TIMEOUTS) {
      m.controller = 'autopilot';
      m.view.autopilot = true;
    }
  }

  /** 봇(과 봇이 이어받은 자리, autopilot)은 지연 뒤 행동한다 */
  protected scheduleBots(): void {
    const roundId = this.roundId;
    this.setBotTimer(() => {
      if (this.phase !== this.actionPhase() || this.roundId !== roundId) return;
      for (const seat of this.participants) {
        const m = this.bySeat.get(seat);
        if (!m || m.controller === 'human' || !this.botNeedsAction(m)) continue;
        this.botAct(m);
        if (this.phase !== this.actionPhase() || this.roundId !== roundId) return;
      }
      if (this.repeatBots()) {
        const pending = this.participants.some((s) => {
          const m = this.bySeat.get(s);
          return m && m.controller !== 'human' && this.botNeedsAction(m);
        });
        if (pending) this.scheduleBots();
      }
    });
  }
}
