/**
 * 다우트 방 옵션과 메시지 타입 (docs/specs/doubt.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import { MIN_PLAYERS } from '../../room.js';

export const DOUBT_ROOM_TYPE = 'doubt';
/** 2~6명, 기본 4명 (2026-11-29) */
export const DOUBT_MAX_PLAYERS = 6;

export const DOUBT_TURN_SECONDS = [20, 30, 45] as const;
export type DoubtTurnSeconds = (typeof DOUBT_TURN_SECONDS)[number];

export interface DoubtRoomOptions {
  readonly maxPlayers: number;
  readonly turnSeconds: DoubtTurnSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_DOUBT_OPTIONS: DoubtRoomOptions = Object.freeze({
  maxPlayers: 4,
  turnSeconds: 30,
  fillWithBots: true,
  isPrivate: true,
});

export type DoubtOptionsResult =
  | { readonly ok: true; readonly options: DoubtRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof DoubtRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

export function parseDoubtOptions(
  input: unknown,
  base: DoubtRoomOptions = DEFAULT_DOUBT_OPTIONS,
): DoubtOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof DoubtRoomOptions]: DoubtRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('turnSeconds' in raw) {
    if (!DOUBT_TURN_SECONDS.some((t) => t === raw.turnSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'turnSeconds' };
    next.turnSeconds = raw.turnSeconds as DoubtTurnSeconds;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < MIN_PLAYERS || (v as number) > DOUBT_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

export type DoubtPhase = 'WAITING' | 'STARTING' | 'PLAYING' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface DoubtClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<DoubtRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** cards: 내 패의 카드 1~4장 (DB-04) */
  play: { readonly cards: readonly string[]; readonly turnId: string };
  doubt: { readonly turnId: string };
  accept: { readonly turnId: string };
}
export type DoubtClientMessageType = keyof DoubtClientMessages;

export interface DoubtServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  /** 본인에게만 (원칙 4) */
  your_hand: { readonly cards: readonly string[] };
  turn_start: {
    readonly playerId: string;
    readonly rank: string;
    readonly turnId: string;
    readonly deadline: number;
    readonly serverNow: number;
    readonly pile: number;
    readonly canDoubt: boolean;
    readonly mustDecide: boolean;
  };
  /** 낸 카드가 무엇인지는 보내지 않는다 */
  played: {
    readonly playerId: string;
    readonly count: number;
    readonly rank: string;
    readonly emptied: boolean;
    readonly isAuto: boolean;
    readonly isBot: boolean;
  };
  doubted: {
    readonly doubterId: string;
    readonly playerId: string;
    readonly cards: readonly string[];
    readonly rank: string;
    readonly truth: boolean;
    readonly takerId: string;
    readonly taken: number;
    readonly isAuto: boolean;
    readonly isBot: boolean;
  };
  accepted: {
    readonly playerId: string;
    readonly winnerId: string;
    readonly isAuto: boolean;
    readonly isBot: boolean;
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: {
    readonly winnerId: string;
    readonly ranking: readonly { readonly playerId: string; readonly cards: number; readonly rank: number }[];
    readonly hands: readonly { readonly playerId: string; readonly cards: readonly string[] }[];
  };
  error: { readonly code: string; readonly message: string };
}
export type DoubtServerMessageType = keyof DoubtServerMessages;
