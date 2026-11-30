/**
 * 장애물 달리기 방 옵션과 메시지 타입 (docs/specs/runner.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 */
import { MIN_PLAYERS } from '../../room.js';
import { RUNNER_LIMIT_SECONDS, RUNNER_MAX_PLAYERS, type RunnerLimitSeconds } from './constants.js';

export interface RunnerRoomOptions {
  readonly maxPlayers: number;
  readonly limitSeconds: RunnerLimitSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export const DEFAULT_RUNNER_OPTIONS: RunnerRoomOptions = Object.freeze({
  maxPlayers: 4,
  limitSeconds: 90,
  fillWithBots: true,
  isPrivate: true,
});

export type RunnerOptionsResult =
  | { readonly ok: true; readonly options: RunnerRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof RunnerRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다. 모르는 키는 무시하고, 범위 밖이면 전체를 거부한다 */
export function parseRunnerOptions(
  input: unknown,
  base: RunnerRoomOptions = DEFAULT_RUNNER_OPTIONS,
): RunnerOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof RunnerRoomOptions]: RunnerRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('limitSeconds' in raw) {
    if (!RUNNER_LIMIT_SECONDS.some((t) => t === raw.limitSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'limitSeconds' };
    next.limitSeconds = raw.limitSeconds as RunnerLimitSeconds;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < MIN_PLAYERS || (v as number) > RUNNER_MAX_PLAYERS)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

export type RunnerPhase = 'WAITING' | 'STARTING' | 'RUNNING' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';
/** crash 부딪힘, time 제한 시간까지 달림, no_record 기록을 못 받음 (RN-13) */
export type RunnerEndReason = 'crash' | 'time' | 'no_record';

export interface RunnerClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<RunnerRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** RN-14: 표시용 지금 점수 (1초에 한 번) */
  progress: { readonly score: number };
  /** RN-11: 점프를 누른 틱 목록. 서버가 다시 돌려 점수를 정한다 */
  finish: { readonly inputs: readonly number[]; readonly endTick: number };
}
export type RunnerClientMessageType = keyof RunnerClientMessages;

export interface RunnerRanking {
  readonly playerId: string;
  readonly score: number;
  readonly rank: number;
  readonly reason: RunnerEndReason;
}

export interface RunnerServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  /** RN-08: 시드와 시작 시각. tickMs는 한 틱의 실제 길이(운영은 1000/60) */
  run_start: {
    readonly seed: number;
    readonly startAt: number;
    readonly serverNow: number;
    readonly limitTicks: number;
    readonly tickMs: number;
  };
  progress: { readonly playerId: string; readonly score: number };
  run_end: { readonly playerId: string; readonly score: number; readonly reason: RunnerEndReason };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: { readonly ranking: readonly RunnerRanking[] };
  error: { readonly code: string; readonly message: string };
}
export type RunnerServerMessageType = keyof RunnerServerMessages;
