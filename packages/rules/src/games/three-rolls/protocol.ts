/**
 * 세 번 굴리기 방 옵션과 메시지 타입 (docs/specs/three-rolls.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import { MIN_PLAYERS } from '../../room.js';

/** 서버 방 종류 (ADR 0002). 주소 이름은 three-rolls */
export const THREE_ROLLS_ROOM_TYPE = 'three_rolls';
/** 주사위 게임은 8명까지 */
export const THREE_ROLLS_MAX_PLAYERS = 8;

export const THREE_ROLLS_MODES = ['single', 'survival'] as const;
export type ThreeRollsMode = (typeof THREE_ROLLS_MODES)[number];

export const THREE_ROLLS_ROUND_SECONDS = [20, 30, 45] as const;
export type ThreeRollsRoundSeconds = (typeof THREE_ROLLS_ROUND_SECONDS)[number];

export interface ThreeRollsRoomOptions {
  readonly maxPlayers: number;
  readonly mode: ThreeRollsMode;
  readonly roundSeconds: ThreeRollsRoundSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_THREE_ROLLS_OPTIONS: ThreeRollsRoomOptions = Object.freeze({
  maxPlayers: 4,
  mode: 'single',
  roundSeconds: 30,
  fillWithBots: true,
  isPrivate: true,
});

export type ThreeRollsOptionsResult =
  | { readonly ok: true; readonly options: ThreeRollsRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof ThreeRollsRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다. 모르는 키는 무시하고, 범위 밖이면 전체를 거부한다 */
export function parseThreeRollsOptions(
  input: unknown,
  base: ThreeRollsRoomOptions = DEFAULT_THREE_ROLLS_OPTIONS,
): ThreeRollsOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof ThreeRollsRoomOptions]: ThreeRollsRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('mode' in raw) {
    if (!THREE_ROLLS_MODES.some((m) => m === raw.mode))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'mode' };
    next.mode = raw.mode as ThreeRollsMode;
  }
  if ('roundSeconds' in raw) {
    if (!THREE_ROLLS_ROUND_SECONDS.some((t) => t === raw.roundSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'roundSeconds' };
    next.roundSeconds = raw.roundSeconds as ThreeRollsRoundSeconds;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < MIN_PLAYERS || (v as number) > THREE_ROLLS_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

export type ThreeRollsPhase = 'WAITING' | 'STARTING' | 'ROLLING' | 'REVEAL' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface ThreeRollsClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<ThreeRollsRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** TR-02: held[i]가 true인 주사위는 그대로 두고 나머지를 다시 굴린다 */
  reroll: { readonly held: readonly boolean[]; readonly roundId: string };
  /** TR-03 */
  stand: { readonly roundId: string };
}
export type ThreeRollsClientMessageType = keyof ThreeRollsClientMessages;

export interface RevealedRoll {
  readonly playerId: string;
  /** 주사위 5개 눈을 쉼표로 이은 값 ("6,6,5,6,4") */
  readonly dice: string;
  readonly sum: number;
  /** 시간 초과로 서버가 확정해 줬다 (TR-03) */
  readonly isAuto: boolean;
}

export interface ThreeRollsServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  round_start: {
    readonly roundId: string;
    readonly round: number;
    readonly participants: readonly string[];
    readonly deadline: number;
    readonly serverNow: number;
    /** 같은 합계라 다시 하는 횟수 (TR-07) */
    readonly redo: number;
  };
  /** 본인에게만: 내 주사위 (TR-01, 복귀할 때도 보낸다) */
  your_dice: {
    readonly roundId: string;
    readonly dice: readonly number[];
    readonly rerollsLeft: number;
    readonly confirmed: boolean;
  };
  /** 전체: 모든 주사위 공개 (TR-06) */
  reveal: {
    readonly roundId: string;
    readonly round: number;
    readonly rolls: readonly RevealedRoll[];
    /** 서바이벌: 이번 라운드 탈락자 */
    readonly out: readonly string[];
    /** 서바이벌: 전원 같은 합계라 다시 한다 */
    readonly redo: boolean;
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: { readonly ranks: readonly { readonly playerId: string; readonly rank: number }[] };
  error: { readonly code: string; readonly message: string };
}
export type ThreeRollsServerMessageType = keyof ThreeRollsServerMessages;
