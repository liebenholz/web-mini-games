/**
 * 부하 테스트: 방 하나를 진짜 WebSocket 접속으로 한 판 끝까지 진행한다.
 * 방장이 방을 만들고, 나머지가 방 코드로 들어와 준비하고, 빈자리는 서버 봇이 채운다.
 * 사람은 생각하는 시간(thinkMs)을 두고 자기 차례에 룰 봇 함수로 둔다.
 */
import { randomBytes } from 'node:crypto';
import { Client, type Room } from '@colyseus/sdk';
import { balloon, type DieFace, type gomoku, type oneCard, type reversi } from '@wmg/rules';
import {
  decideBalloon,
  decideBingoCall,
  decideBingoPlace,
  decideBulls,
  decideDoubt,
  decideGomoku,
  decideLiars,
  decideLowestUnique,
  decideDuel,
  decideOneCard,
  decideReversi,
  decideThief,
  decideThreeRolls,
  decideTreasure,
  decideUpdown,
  decideYacht,
  isMyTurn,
  type Action,
  type BullsView,
  type DoubtTurnView,
  type GomokuView,
  type LiarsView,
  type OneCardView,
  type ThiefTurnView,
  type YachtTurnView,
  type ChallengeGameType,
  planRun,
} from './agents.js';

export const GAME_TYPES = [
  'liars_dice',
  'gomoku',
  'one_card',
  'bulls_and_cows',
  'reversi',
  'updown_bomb',
  'balloon',
  'treasure',
  'yacht',
  'thief',
  'doubt',
  'bingo',
  'runner',
  'tower',
  'three_rolls',
  'lowest_unique',
  'highlow',
  'duel',
] as const;
export type GameType = (typeof GAME_TYPES)[number];

/** 게임마다 사람 수와 방 옵션. 남는 자리는 서버 봇이 채운다 */
export const ROOM_SHAPES: Record<GameType, { humans: number; options: Record<string, unknown> }> = {
  liars_dice: { humans: 3, options: { maxPlayers: 4, startingDice: 5, fillWithBots: true } },
  gomoku: { humans: 2, options: { fillWithBots: true } },
  one_card: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  bulls_and_cows: { humans: 2, options: { fillWithBots: true } },
  // 2026-11-29: v0.6 게임들. 사람 수는 방 정원보다 적게 두어 서버 봇도 함께 돌게 한다
  reversi: { humans: 2, options: { fillWithBots: true } },
  updown_bomb: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  balloon: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  treasure: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  yacht: { humans: 2, options: { maxPlayers: 3, fillWithBots: true } },
  thief: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  doubt: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  bingo: { humans: 3, options: { maxPlayers: 4, fillWithBots: true } },
  // 2026-11-30: 챌린지. 제한 시간 60초(가장 짧게)로 두고, 입력 기록 재계산 비용도 함께 잰다
  runner: { humans: 3, options: { maxPlayers: 4, limitSeconds: 60, fillWithBots: true } },
  tower: { humans: 3, options: { maxPlayers: 4, limitSeconds: 60, fillWithBots: true } },
  // 2026-12-01: 주사위. 기본 크기는 단판, --big은 서바이벌(라운드가 여러 번이라 같은 방 수에서도 부하가 다르다)
  three_rolls: { humans: 3, options: { maxPlayers: 4, roundSeconds: 20, fillWithBots: true } },
  // 2026-12-01: 숫자. 3명 이상이어야 시작한다
  lowest_unique: { humans: 3, options: { maxPlayers: 5, rounds: 3, roundSeconds: 10, fillWithBots: true } },
  // 2026-12-06: 챌린지 + 여러 라운드. 제한 30초(가장 짧게)
  highlow: { humans: 3, options: { maxPlayers: 4, limitSeconds: 30, rounds: 1, fillWithBots: true } },
  // 2026-12-06: 보드. 라운드 시간 20초(가장 짧게), 상한 8
  // 부하 시험 에이전트는 칸 모드 aim(x, y, dir)을 보낸다. 기본이 자유 위치로 바뀌어도 칸 모드로 고정한다
  duel: {
    humans: 3,
    options: { mode: 'grid', maxPlayers: 4, roundSeconds: 20, maxRounds: 8, fillWithBots: true },
  },
};

/**
 * 최대 크기 방 (`--big`, 2026-11-30 인원 확대: 파티 12명, 챌린지 8명). 사람은 정원의 절반쯤 두고 나머지는 서버 봇이 채운다.
 * 인원이 늘면 판당 메시지와 진행 표시가 늘어서, 같은 방 수라도 부하가 다르다. 나머지 게임은 기본 크기와 같다
 */
export const BIG_SHAPES: Partial<Record<GameType, { humans: number; options: Record<string, unknown> }>> = {
  updown_bomb: { humans: 6, options: { maxPlayers: 12, fillWithBots: true } },
  balloon: { humans: 6, options: { maxPlayers: 12, fillWithBots: true } },
  treasure: { humans: 6, options: { maxPlayers: 12, fillWithBots: true } },
  runner: { humans: 4, options: { maxPlayers: 8, limitSeconds: 60, fillWithBots: true } },
  tower: { humans: 4, options: { maxPlayers: 8, limitSeconds: 60, fillWithBots: true } },
  three_rolls: {
    humans: 4,
    options: { maxPlayers: 8, mode: 'survival', roundSeconds: 20, fillWithBots: true },
  },
  lowest_unique: { humans: 6, options: { maxPlayers: 12, rounds: 5, roundSeconds: 10, fillWithBots: true } },
  highlow: { humans: 4, options: { maxPlayers: 8, limitSeconds: 30, rounds: 3, fillWithBots: true } },
  duel: {
    humans: 4,
    options: { maxPlayers: 8, boardSize: 11, roundSeconds: 20, maxRounds: 8, fillWithBots: true },
  },
};

/** 부하용 게스트 ID 접두어. 끝난 뒤 이 접두어로 DB 기록을 지운다 */
export const LOADTEST_PREFIX = 'loadtest-';

export interface RoomStats {
  joinMs: number[];
  errors: Map<string, number>;
  disconnects: number;
  actions: number;
}

export function newStats(): RoomStats {
  return { joinMs: [], errors: new Map(), disconnects: 0, actions: 0 };
}

export interface PlayOptions {
  /** 최대 크기 방으로 돌린다 (BIG_SHAPES) */
  readonly big?: boolean;
  readonly endpoint: string;
  readonly game: GameType;
  readonly thinkMs: readonly [number, number];
  readonly stats: RoomStats;
  readonly signal: AbortSignal;
  /** 한 판이 이 시간보다 길면 포기하고 나간다 */
  readonly maxGameMs: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const between = ([lo, hi]: readonly [number, number]) => lo + Math.random() * (hi - lo);
const pick = (n: number) => Math.floor(Math.random() * n);

/** 한 사람. 상태가 바뀔 때마다 자기 차례인지 보고 한 번만 행동한다 */
class Player {
  readonly room: Room;
  myId = '';
  #acted = '';
  #busy = false;
  #dice: DieFace[] = [];
  /** 세 번 굴리기: 서버가 알려 준 내 주사위와 남은 횟수 */
  #rolls: { roundId: string; dice: number[]; rerollsLeft: number } | null = null;
  #hand: oneCard.Card[] = [];
  #drawn: oneCard.Card | null = null;
  /** 빙고: 내 판 (본인에게만 온다) */
  #board: number[] = [];
  /** 풍선: 이번 차례에 불 횟수 */
  #pumpWant = 1;
  #pumpTurn = '';
  #plannedSeed = -1;
  #timers: ReturnType<typeof setTimeout>[] = [];
  over = false;

  constructor(
    room: Room,
    readonly game: GameType,
    readonly opts: PlayOptions,
  ) {
    this.room = room;
    room.onMessage('*', (type, payload) => this.#onMessage(String(type), payload as Record<string, unknown>));
    room.onStateChange(() => this.#maybeAct());
    room.onLeave((code) => {
      if (!this.over && code !== 1000 && code !== 4000) opts.stats.disconnects += 1;
      this.over = true;
      this.stop();
    });
  }

  /** 보내려고 걸어 둔 타이머를 모두 푼다 */
  stop(): void {
    for (const t of this.#timers) clearTimeout(t);
    this.#timers = [];
  }

  get state(): Record<string, unknown> {
    return this.room.state as unknown as Record<string, unknown>;
  }

  #onMessage(type: string, p: Record<string, unknown>): void {
    switch (type) {
      case 'welcome':
        this.myId = String(p.playerId);
        break;
      case 'your_dice':
        this.#dice = p.dice as DieFace[];
        if (this.game === 'three_rolls')
          this.#rolls = {
            roundId: String(p.roundId),
            dice: p.dice as number[],
            rerollsLeft: Number(p.rerollsLeft),
          };
        break;
      case 'your_hand':
        this.#hand = p.cards as oneCard.Card[];
        this.#drawn = (p.drawn as oneCard.Card | null) ?? null;
        break;
      case 'your_board':
        this.#board = p.cells as number[];
        break;
      case 'one_card_window':
        if (p.playerId === this.myId) this.send('call_one_card', { windowId: p.windowId });
        break;
      case 'run_start':
        if (this.game === 'runner' || this.game === 'tower' || this.game === 'highlow') this.#startRun(p);
        break;
      case 'game_over':
        this.over = true;
        this.stop();
        break;
      case 'error': {
        const code = String(p.code);
        this.opts.stats.errors.set(code, (this.opts.stats.errors.get(code) ?? 0) + 1);
        // 거절당한 턴은 다시 고를 수 있게 한다
        this.#acted = '';
        break;
      }
    }
    this.#maybeAct();
  }

  /** 장애물 달리기: 입력 기록을 만들어 두고, 진행 표시와 finish를 시간에 맞춰 보낸다 (재접속하면 run_start가 또 오므로 한 번만) */
  #startRun(p: Record<string, unknown>): void {
    // 같은 라운드의 run_start가 또 오면(재접속) 무시하고, 새 라운드(새 시드)면 다시 계획한다
    if (this.#plannedSeed === Number(p.seed)) return;
    this.#plannedSeed = Number(p.seed);
    const plan = planRun(
      {
        seed: Number(p.seed),
        startAt: Number(p.startAt),
        serverNow: Number(p.serverNow),
        limitTicks: Number(p.limitTicks),
        tickMs: Number(p.tickMs),
      },
      0.5 + Math.random() * 0.4,
      Math.random,
      this.game as ChallengeGameType,
    );
    for (const pr of plan.progress) {
      this.#timers.push(
        setTimeout(() => {
          this.opts.stats.actions += 1;
          this.send('progress', { score: pr.score });
        }, pr.afterMs),
      );
    }
    this.#timers.push(
      setTimeout(() => {
        this.opts.stats.actions += 1;
        this.send('finish', { inputs: plan.inputs, endTick: plan.endTick });
      }, plan.finishAfterMs),
    );
  }

  send(type: string, payload: Record<string, unknown>): void {
    if (this.over) return;
    try {
      this.room.send(type, payload);
    } catch {
      // 이미 끊긴 방
    }
  }

  /**
   * 지금 상태에서 할 일 하나. key는 같은 일을 두 번 하지 않게 하는 표시다.
   * 차례제 게임은 내 차례일 때만, 동시 진행 게임(보물 찾기)과 준비 단계(빙고 배치, 도둑잡기 짝 내기, 숫자야구 비밀 숫자)는 단계에 맞춰
   */
  #plan(): { key: string; run: () => Action[] } | null {
    const s = this.state;
    const phase = String(s.phase);
    const players = s.players as Map<string, Record<string, unknown>> | undefined;
    const me = players?.get(this.myId);
    const one = (key: string, fn: () => Action | null) => ({
      key,
      run: () => {
        const a = fn();
        return a ? [a] : [];
      },
    });
    if (this.game === 'bulls_and_cows' && phase === 'SECRET') {
      return me && !me.secretSet
        ? { key: 'secret', run: () => [{ type: 'random_secret', payload: {} }] }
        : null;
    }
    if (this.game === 'bingo' && phase === 'PLACING')
      return me && !me.placed ? one('place', () => decideBingoPlace((items) => shuffled(items))) : null;
    if (this.game === 'thief' && phase === 'PAIRING')
      return me && !me.pairsDone
        ? { key: 'auto_pairs', run: () => [{ type: 'auto_pairs', payload: {} }] }
        : null;
    // 장애물 달리기는 run_start를 받을 때 한 번에 계획한다 (#startRun)
    if (this.game === 'runner' || this.game === 'tower' || this.game === 'highlow') return null;
    if (this.game === 'treasure') {
      if (phase !== 'PICKING' || !me || !me.inRound || me.locked) return null;
      const roundId = String(s.roundId);
      return { key: `pick:${roundId}`, run: () => decideTreasure(roundId, Math.random()) };
    }
    if (this.game === 'lowest_unique') {
      if (phase !== 'CHOOSING' || !me || !me.inRound || me.locked) return null;
      const roundId = String(s.roundId);
      return one(`choose:${roundId}`, () => decideLowestUnique(roundId, Number(s.range), Math.random()));
    }
    if (this.game === 'duel') {
      if (phase !== 'CHOOSING' || !me || !me.inRound || me.locked) return null;
      const roundId = String(s.roundId);
      const size = Number((s.options as { boardSize: number }).boardSize);
      return { key: `aim:${roundId}`, run: () => decideDuel(roundId, size, Math.random(), Math.random()) };
    }
    if (this.game === 'three_rolls') {
      const r = this.#rolls;
      if (phase !== 'ROLLING' || !me || !me.inRound || me.confirmed || !r || r.roundId !== String(s.roundId))
        return null;
      // 주사위가 바뀔 때마다(남은 횟수가 줄 때마다) 한 번씩 움직인다
      return one(`${r.roundId}:${r.rerollsLeft}`, () => decideThreeRolls(r.roundId, r.dice, r.rerollsLeft));
    }
    const view = s as unknown as { phase: string; currentTurn: string; turnId: string };
    if (!isMyTurn(view, this.myId)) return null;
    const base = view.turnId;
    switch (this.game) {
      case 'liars_dice':
        return one(base, () => decideLiars(s as unknown as LiarsView, this.#dice));
      case 'gomoku':
        return one(base, () =>
          decideGomoku(s as unknown as GomokuView, String(me?.color ?? 'black') as gomoku.GomokuColor),
        );
      case 'one_card':
        return one(`${base}:${this.#drawn ?? ''}`, () =>
          decideOneCard(s as unknown as OneCardView, this.#hand, this.#drawn),
        );
      case 'bulls_and_cows':
        return one(base, () =>
          decideBulls(s as unknown as BullsView, this.myId, me?.seat === 1 ? 1 : 0, pick),
        );
      case 'reversi':
        return one(base, () =>
          decideReversi(
            s as unknown as { phase: string; currentTurn: string; turnId: string; board: ArrayLike<number> },
            String(me?.color ?? 'black') as reversi.ReversiColor,
            Math.random(),
          ),
        );
      case 'updown_bomb':
        return one(base, () =>
          decideUpdown(
            s as unknown as { phase: string; currentTurn: string; turnId: string; low: number; high: number },
            Math.random(),
          ),
        );
      case 'balloon': {
        const turnPumps = Number(s.turnPumps ?? 0);
        if (this.#pumpTurn !== base) {
          this.#pumpTurn = base;
          this.#pumpWant = balloon.balloonPumps(Math.random());
        }
        return one(`${base}:${turnPumps}`, () =>
          decideBalloon(
            s as unknown as { phase: string; currentTurn: string; turnId: string; turnPumps: number },
            this.#pumpWant,
          ),
        );
      }
      case 'yacht':
        return one(`${base}:${Number(s.rollNo ?? 0)}`, () =>
          decideYacht(s as unknown as YachtTurnView, Array.from((me?.scores as ArrayLike<number>) ?? [])),
        );
      case 'thief': {
        const target = players?.get(String(s.targetId));
        return one(`${base}:${String(s.step)}`, () =>
          decideThief(
            s as unknown as ThiefTurnView,
            this.#hand,
            Number(target?.handCount ?? 0),
            Math.random(),
          ),
        );
      }
      case 'doubt': {
        const last = players?.get(String(s.lastPlayerId));
        return one(base, () =>
          decideDoubt(s as unknown as DoubtTurnView, this.#hand, Number(last?.handCount ?? 0), [
            Math.random(),
            Math.random(),
            Math.random(),
          ]),
        );
      }
      case 'bingo':
        return one(base, () =>
          decideBingoCall(
            s as unknown as { phase: string; currentTurn: string; turnId: string; called: ArrayLike<number> },
            this.#board,
            Math.random(),
          ),
        );
    }
  }

  #maybeAct(): void {
    if (this.over || this.#busy || this.myId === '') return;
    const plan = this.#plan();
    if (!plan || plan.key === this.#acted) return;
    this.#acted = plan.key;
    this.#busy = true;
    void sleep(between(this.opts.thinkMs)).then(() => {
      this.#busy = false;
      // 생각하는 동안 상황이 바뀌었으면(차례가 넘어갔거나 단계가 끝났으면) 보내지 않는다
      const now = this.#plan();
      if (this.over || !now || now.key !== plan.key) return;
      for (const action of now.run()) {
        this.opts.stats.actions += 1;
        this.send(action.type, action.payload);
      }
    });
  }
}

const shuffled = (items: readonly number[]): number[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = pick(i + 1);
    [a[i], a[j]] = [a[j] as number, a[i] as number];
  }
  return a;
};

function guestOptions(n: number): { guestId: string; nickname: string } {
  return { guestId: `${LOADTEST_PREFIX}${randomBytes(8).toString('hex')}`, nickname: `부하${n}` };
}

async function timed<T>(stats: RoomStats, fn: () => Promise<T>): Promise<T> {
  const t0 = performance.now();
  const out = await fn();
  stats.joinMs.push(performance.now() - t0);
  return out;
}

/** 방 하나에서 한 판을 끝까지 하고 모두 나간다. 오류는 호출한 쪽에서 센다 */
export async function playOneGame(opts: PlayOptions): Promise<void> {
  const shape = (opts.big ? BIG_SHAPES[opts.game] : undefined) ?? ROOM_SHAPES[opts.game];
  const client = new Client(opts.endpoint);
  const players: Player[] = [];
  try {
    const hostRoom = await timed(opts.stats, () =>
      client.create(opts.game, { ...guestOptions(1), options: shape.options }),
    );
    const host = new Player(hostRoom, opts.game, opts);
    players.push(host);
    for (let i = 2; i <= shape.humans; i += 1) {
      const room = await timed(opts.stats, () => client.joinById(hostRoom.roomId, guestOptions(i)));
      const p = new Player(room, opts.game, opts);
      players.push(p);
      await sleep(200);
      p.send('set_ready', { ready: true });
    }
    // 준비가 반영될 때까지 시작을 몇 번 시도한다 (NOT_ALL_READY는 무시)
    for (let i = 0; i < 20 && host.state.phase === 'WAITING' && !opts.signal.aborted; i += 1) {
      host.send('start_game', {});
      await sleep(500);
    }
    const deadline = Date.now() + opts.maxGameMs;
    while (!opts.signal.aborted && Date.now() < deadline && !players.every((p) => p.over)) {
      await sleep(500);
    }
  } finally {
    // 동의한 퇴장. 진행 중이면 서버 봇이 이어받고, 사람이 모두 나가면 방이 기록 없이 끝난다 (E-10)
    await Promise.allSettled(
      players.map((p) => {
        p.over = true;
        p.stop();
        return p.room.leave(true);
      }),
    );
  }
}
