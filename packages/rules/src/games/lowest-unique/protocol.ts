/**
 * 홀로 작은 수 방 옵션과 메시지 타입 (docs/specs/lowest-unique.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import { LU_MIN_PLAYERS } from './game.js';

/** 서버 방 종류 (ADR 0002). 주소 이름은 lowest-unique */
export const LOWEST_UNIQUE_ROOM_TYPE = 'lowest_unique';
/** 파티 게임처럼 12명까지 */
export const LOWEST_UNIQUE_MAX_PLAYERS = 12;

export const LOWEST_UNIQUE_ROUNDS = [3, 5, 7] as const;
export type LowestUniqueRounds = (typeof LOWEST_UNIQUE_ROUNDS)[number];

export const LOWEST_UNIQUE_ROUND_SECONDS = [10, 15, 30] as const;
export type LowestUniqueRoundSeconds = (typeof LOWEST_UNIQUE_ROUND_SECONDS)[number];

export interface LowestUniqueRoomOptions {
  readonly maxPlayers: number;
  readonly rounds: LowestUniqueRounds;
  readonly roundSeconds: LowestUniqueRoundSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_LOWEST_UNIQUE_OPTIONS: LowestUniqueRoomOptions = Object.freeze({
  maxPlayers: 6,
  rounds: 5,
  roundSeconds: 15,
  fillWithBots: true,
  isPrivate: true,
});

export type LowestUniqueOptionsResult =
  | { readonly ok: true; readonly options: LowestUniqueRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof LowestUniqueRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다. 모르는 키는 무시하고, 범위 밖이면 전체를 거부한다 */
export function parseLowestUniqueOptions(
  input: unknown,
  base: LowestUniqueRoomOptions = DEFAULT_LOWEST_UNIQUE_OPTIONS,
): LowestUniqueOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof LowestUniqueRoomOptions]: LowestUniqueRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('rounds' in raw) {
    if (!LOWEST_UNIQUE_ROUNDS.some((r) => r === raw.rounds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'rounds' };
    next.rounds = raw.rounds as LowestUniqueRounds;
  }
  if ('roundSeconds' in raw) {
    if (!LOWEST_UNIQUE_ROUND_SECONDS.some((t) => t === raw.roundSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'roundSeconds' };
    next.roundSeconds = raw.roundSeconds as LowestUniqueRoundSeconds;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < LU_MIN_PLAYERS || (v as number) > LOWEST_UNIQUE_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

export type LowestUniquePhase = 'WAITING' | 'STARTING' | 'CHOOSING' | 'REVEAL' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface LowestUniqueClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<LowestUniqueRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** LU-02: 고르면 바로 확정이다 (되돌릴 수 없다) */
  choose: { readonly n: number; readonly roundId: string };
}
export type LowestUniqueClientMessageType = keyof LowestUniqueClientMessages;

export interface RevealedChoice {
  readonly playerId: string;
  readonly n: number;
  /** 시간 초과로 서버가 무작위로 골랐다 (LU-03) */
  readonly isAuto: boolean;
}

export interface LowestUniqueServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  round_start: {
    readonly roundId: string;
    /** 1부터. 서든데스는 일반 라운드 수 뒤에 이어진다 */
    readonly round: number;
    readonly participants: readonly string[];
    /** 숫자 범위 1 ~ range (LU-01) */
    readonly range: number;
    readonly deadline: number;
    readonly serverNow: number;
    readonly suddenDeath: number;
  };
  /** 본인에게만: 서버가 받아 둔 내 선택 (복귀할 때도 보낸다) */
  your_choice: { readonly roundId: string; readonly n: number };
  reveal: {
    readonly roundId: string;
    readonly round: number;
    readonly range: number;
    readonly picks: readonly RevealedChoice[];
    /** counts[n - 1] = n을 고른 사람 수 */
    readonly counts: readonly number[];
    readonly uniques: readonly number[];
    /** 라운드 승자. 없으면 빈 값 */
    readonly winnerId: string;
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: {
    readonly ranks: readonly { readonly playerId: string; readonly score: number; readonly rank: number }[];
  };
  error: { readonly code: string; readonly message: string };
}
export type LowestUniqueServerMessageType = keyof LowestUniqueServerMessages;
