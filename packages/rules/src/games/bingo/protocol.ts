/**
 * 빙고 방 옵션과 메시지 타입 (docs/specs/bingo.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import { MIN_PLAYERS } from '../../room.js';

export const BINGO_ROOM_TYPE = 'bingo';
/** 2~6명, 기본 4명 (2026-11-29) */
export const BINGO_MAX_PLAYERS = 6;

export const BINGO_TURN_SECONDS = [20, 30, 45] as const;
export const BINGO_PLACE_SECONDS = [30, 45, 60] as const;
export const BINGO_TARGET_LINES = [3, 5] as const;
export type BingoTurnSeconds = (typeof BINGO_TURN_SECONDS)[number];
export type BingoPlaceSeconds = (typeof BINGO_PLACE_SECONDS)[number];
export type BingoTargetLines = (typeof BINGO_TARGET_LINES)[number];

export interface BingoRoomOptions {
  readonly maxPlayers: number;
  readonly turnSeconds: BingoTurnSeconds;
  readonly placeSeconds: BingoPlaceSeconds;
  readonly targetLines: BingoTargetLines;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_BINGO_OPTIONS: BingoRoomOptions = Object.freeze({
  maxPlayers: 4,
  turnSeconds: 30,
  placeSeconds: 45,
  targetLines: 3,
  fillWithBots: true,
  isPrivate: true,
});

export type BingoOptionsResult =
  | { readonly ok: true; readonly options: BingoRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof BingoRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

export function parseBingoOptions(
  input: unknown,
  base: BingoRoomOptions = DEFAULT_BINGO_OPTIONS,
): BingoOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof BingoRoomOptions]: BingoRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('turnSeconds' in raw) {
    if (!BINGO_TURN_SECONDS.some((t) => t === raw.turnSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'turnSeconds' };
    next.turnSeconds = raw.turnSeconds as BingoTurnSeconds;
  }
  if ('placeSeconds' in raw) {
    if (!BINGO_PLACE_SECONDS.some((t) => t === raw.placeSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'placeSeconds' };
    next.placeSeconds = raw.placeSeconds as BingoPlaceSeconds;
  }
  if ('targetLines' in raw) {
    if (!BINGO_TARGET_LINES.some((t) => t === raw.targetLines))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'targetLines' };
    next.targetLines = raw.targetLines as BingoTargetLines;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < MIN_PLAYERS || (v as number) > BINGO_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

export type BingoPhase = 'WAITING' | 'STARTING' | 'PLACING' | 'PLAYING' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface BingoClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<BingoRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** cells: 길이 25(0 = 빈 칸). done이면 25칸이 모두 차 있어야 한다 (BG-02) */
  place: { readonly cells: readonly number[]; readonly done: boolean };
  random_board: Record<string, never>;
  call: { readonly number: number; readonly turnId: string };
}
export type BingoClientMessageType = keyof BingoClientMessages;

export interface BingoServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  /** 본인에게만 (원칙 4). 배치 중에는 지금까지 올린 판(0 = 빈 칸), done이면 확정된 판 */
  your_board: { readonly cells: readonly number[]; readonly done: boolean };
  board_draft: { readonly cells: readonly number[] };
  placement_start: {
    readonly deadline: number;
    readonly serverNow: number;
    readonly targetLines: number;
  };
  placed: { readonly playerId: string };
  turn_start: {
    readonly playerId: string;
    readonly turnId: string;
    readonly deadline: number;
    readonly serverNow: number;
    readonly called: readonly number[];
  };
  called: {
    readonly playerId: string;
    readonly number: number;
    readonly isAuto: boolean;
    readonly isBot: boolean;
    readonly lines: readonly { readonly playerId: string; readonly lines: number }[];
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: {
    readonly winners: readonly string[];
    readonly ranking: readonly { readonly playerId: string; readonly lines: number; readonly rank: number }[];
    readonly boards: readonly { readonly playerId: string; readonly cells: readonly number[] }[];
  };
  error: { readonly code: string; readonly message: string };
}
export type BingoServerMessageType = keyof BingoServerMessages;
