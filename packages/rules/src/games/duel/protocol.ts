/**
 * 사선 결투 방 옵션과 메시지 타입 (docs/specs/duel.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import {
  DUEL_BOARD_SIZES,
  DUEL_BODIES,
  DUEL_MIN_PLAYERS,
  DUEL_MODES,
  type DuelBody,
  type DuelBoardSize,
  type DuelMode,
} from './game.js';

/** 서버 방 종류 (ADR 0002). 주소 이름은 duel */
export const DUEL_ROOM_TYPE = 'duel';
export const DUEL_MAX_PLAYERS = 8;

export const DUEL_ROUND_SECONDS = [20, 30, 45] as const;
export type DuelRoundSeconds = (typeof DUEL_ROUND_SECONDS)[number];

/** DU-09: 라운드 상한 */
export const DUEL_MAX_ROUNDS = [8, 12, 20] as const;
export type DuelMaxRounds = (typeof DUEL_MAX_ROUNDS)[number];

export interface DuelRoomOptions {
  /** DU-30: 자유 위치(free, 기본) / 칸(grid) */
  readonly mode: DuelMode;
  /** DU-36: 몸 반지름 (자유 모드에서만 쓴다) */
  readonly body: DuelBody;
  readonly maxPlayers: number;
  readonly boardSize: DuelBoardSize;
  readonly roundSeconds: DuelRoundSeconds;
  readonly maxRounds: DuelMaxRounds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_DUEL_OPTIONS: DuelRoomOptions = Object.freeze({
  mode: 'free',
  body: 40,
  maxPlayers: 4,
  boardSize: 9,
  roundSeconds: 30,
  maxRounds: 12,
  fillWithBots: true,
  isPrivate: true,
});

export type DuelOptionsResult =
  | { readonly ok: true; readonly options: DuelRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof DuelRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;
const CHOICE_FIELDS = [
  ['mode', DUEL_MODES],
  ['body', DUEL_BODIES],
  ['boardSize', DUEL_BOARD_SIZES],
  ['roundSeconds', DUEL_ROUND_SECONDS],
  ['maxRounds', DUEL_MAX_ROUNDS],
] as const;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다. 모르는 키는 무시하고, 범위 밖이면 전체를 거부한다 */
export function parseDuelOptions(
  input: unknown,
  base: DuelRoomOptions = DEFAULT_DUEL_OPTIONS,
): DuelOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: Record<string, unknown> = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    if (typeof raw[field] !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = raw[field];
  }
  for (const [field, choices] of CHOICE_FIELDS) {
    if (!(field in raw)) continue;
    if (!(choices as readonly unknown[]).includes(raw[field]))
      return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = raw[field];
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < DUEL_MIN_PLAYERS || (v as number) > DUEL_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v;
  }
  return { ok: true, options: Object.freeze(next) as unknown as DuelRoomOptions };
}

export type DuelPhase = 'WAITING' | 'STARTING' | 'CHOOSING' | 'REVEAL' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface DuelClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<DuelRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** DU-02: 확정 전에는 몇 번이든 바꿀 수 있다 */
  aim: {
    readonly x: number;
    readonly y: number;
    /** 칸 모드: 방향 0~7 */
    readonly dir?: number;
    /** 자유 모드: 겨냥점 (DU-31) */
    readonly tx?: number;
    readonly ty?: number;
    readonly roundId: string;
  };
  /** DU-02: 확정하면 잠긴다 */
  lock_aim: { readonly roundId: string };
}
export type DuelClientMessageType = keyof DuelClientMessages;

export interface RevealedAim {
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  /** 칸 모드의 방향 (자유 모드는 -1) */
  readonly dir: number;
  /** 자유 모드의 겨냥점 (칸 모드는 -1) */
  readonly tx: number;
  readonly ty: number;
  /** 시간 초과로 서버가 채워 확정했다 (DU-08) */
  readonly isAuto: boolean;
  /** 이번 판정에서 맞았다 (무효 라운드면 모두 false) */
  readonly hit: boolean;
}

export interface DuelServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  round_start: {
    readonly roundId: string;
    readonly round: number;
    readonly participants: readonly string[];
    readonly mode: DuelMode;
    /** 자유 모드의 몸 반지름 */
    readonly body: number;
    readonly deadline: number;
    readonly serverNow: number;
  };
  /** 본인에게만: 서버가 받아 둔 내 선택 (복귀할 때도 보낸다). x·y·dir은 아직 안 골랐으면 -1 */
  your_aim: {
    readonly roundId: string;
    readonly x: number;
    readonly y: number;
    readonly dir: number;
    readonly tx: number;
    readonly ty: number;
    readonly locked: boolean;
  };
  aim_locked: { readonly playerId: string };
  reveal: {
    readonly roundId: string;
    readonly round: number;
    readonly aims: readonly RevealedAim[];
    readonly eliminated: readonly string[];
    /** 누가 누구를 맞혔는가 (연출용, 무효 라운드에서도 보낸다) */
    readonly hits: readonly { readonly by: string; readonly target: string }[];
    readonly voided: boolean;
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: {
    readonly ranks: readonly {
      readonly playerId: string;
      readonly rank: number;
      /** 탈락한 라운드. 끝까지 남았으면 0 */
      readonly outRound: number;
    }[];
    /** DU-09: 라운드 상한에 닿아 생존자가 공동 1위 */
    readonly forced: boolean;
  };
  error: { readonly code: string; readonly message: string };
}
export type DuelServerMessageType = keyof DuelServerMessages;
