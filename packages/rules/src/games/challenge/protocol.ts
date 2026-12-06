/**
 * 챌린지 게임 공통 방 옵션과 메시지 타입 (docs/specs/runner.md 3장, 5장).
 * 공통 대기실 메시지(set_ready … leave_room)는 다른 게임과 같은 이름과 형태를 쓴다.
 * 게임마다 다른 것은 끝난 이유(reason) 문자열뿐이다: 러너 crash, 탑 쌓기 miss. time과 no_record는 공통이다.
 */
import { MIN_PLAYERS } from '../../room.js';
import {
  CHALLENGE_LIMIT_SECONDS,
  CHALLENGE_ROUNDS_DEFAULT,
  type ChallengeLimitSeconds,
} from './constants.js';

export interface ChallengeRoomOptions {
  readonly maxPlayers: number;
  readonly limitSeconds: ChallengeLimitSeconds;
  /** 라운드 수. 러너·탑 쌓기는 1 고정 (다른 값은 거부) */
  readonly rounds: number;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

/** 게임이 받는 옵션 선택지 */
export interface ChallengeOptionChoices {
  readonly limitSeconds: readonly number[];
  readonly rounds: readonly number[];
}

export const DEFAULT_CHALLENGE_CHOICES: ChallengeOptionChoices = {
  limitSeconds: CHALLENGE_LIMIT_SECONDS,
  rounds: CHALLENGE_ROUNDS_DEFAULT,
};

export const DEFAULT_CHALLENGE_OPTIONS: ChallengeRoomOptions = Object.freeze({
  maxPlayers: 4,
  limitSeconds: 90,
  rounds: 1,
  fillWithBots: true,
  isPrivate: true,
});

export type ChallengeOptionsResult =
  | { readonly ok: true; readonly options: ChallengeRoomOptions }
  | {
      readonly ok: false;
      readonly code: 'INVALID_OPTIONS';
      readonly field: keyof ChallengeRoomOptions | 'input';
    };

const BOOLEAN_FIELDS = ['fillWithBots', 'isPrivate'] as const;

/**
 * 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다. 모르는 키는 무시하고, 범위 밖이면 전체를 거부한다.
 * maxPlayersLimit은 게임이 받을 수 있는 최대 인원이다.
 */
export function parseChallengeOptions(
  input: unknown,
  base: ChallengeRoomOptions,
  maxPlayersLimit: number,
  choices: ChallengeOptionChoices = DEFAULT_CHALLENGE_CHOICES,
): ChallengeOptionsResult {
  if (input === undefined || input === null) return { ok: true, options: base };
  if (typeof input !== 'object' || Array.isArray(input))
    return { ok: false, code: 'INVALID_OPTIONS', field: 'input' };
  const raw = input as Record<string, unknown>;
  const next: { -readonly [K in keyof ChallengeRoomOptions]: ChallengeRoomOptions[K] } = { ...base };
  for (const field of BOOLEAN_FIELDS) {
    if (!(field in raw)) continue;
    const value = raw[field];
    if (typeof value !== 'boolean') return { ok: false, code: 'INVALID_OPTIONS', field };
    next[field] = value;
  }
  if ('limitSeconds' in raw) {
    if (!choices.limitSeconds.some((t) => t === raw.limitSeconds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'limitSeconds' };
    next.limitSeconds = raw.limitSeconds as ChallengeLimitSeconds;
  }
  if ('rounds' in raw) {
    if (!choices.rounds.some((r) => r === raw.rounds))
      return { ok: false, code: 'INVALID_OPTIONS', field: 'rounds' };
    next.rounds = raw.rounds as number;
  }
  if ('maxPlayers' in raw) {
    const v = raw.maxPlayers;
    if (!Number.isInteger(v) || (v as number) < MIN_PLAYERS || (v as number) > maxPlayersLimit)
      return { ok: false, code: 'INVALID_OPTIONS', field: 'maxPlayers' };
    next.maxPlayers = v as number;
  }
  return { ok: true, options: Object.freeze(next) };
}

/** ROUND_RESULT: 여러 라운드 게임에서 라운드가 끝나고 다음 라운드가 시작될 때까지 (결과 3초 + 카운트다운) */
export type ChallengePhase = 'WAITING' | 'STARTING' | 'RUNNING' | 'ROUND_RESULT' | 'GAME_OVER';
export type ReplaceReason = 'left' | 'disconnected' | 'returned';

export interface ChallengeClientMessages {
  set_ready: { readonly ready: boolean };
  start_game: Record<string, never>;
  set_options: { readonly options: Partial<ChallengeRoomOptions> };
  add_bot: Record<string, never>;
  remove_bot: { readonly playerId: string };
  kick_player: { readonly playerId: string };
  rematch: Record<string, never>;
  leave_room: Record<string, never>;
  /** RN-14: 표시용 지금 점수 (1초에 한 번) */
  progress: { readonly score: number };
  /** RN-11: 점프나 놓기 같은 입력을 누른 틱 목록. 서버가 다시 돌려 점수를 정한다 */
  finish: { readonly inputs: readonly number[]; readonly endTick: number };
}
export type ChallengeClientMessageType = keyof ChallengeClientMessages;

export interface ChallengeRanking {
  readonly playerId: string;
  readonly score: number;
  /** 순위 비교의 보조 값 (높낮이 맞히기의 총 정답 수). 쓰지 않는 게임은 0 */
  readonly detail: number;
  readonly rank: number;
  /** 게임마다 정한 끝난 이유 | time | no_record */
  readonly reason: string;
}

/** 라운드가 끝났을 때 한 사람의 라운드 결과와 누적 */
export interface ChallengeRoundEntry {
  readonly playerId: string;
  readonly score: number;
  readonly detail: number;
  readonly rank: number;
  readonly reason: string;
  readonly total: number;
  readonly totalDetail: number;
}

export interface ChallengeServerMessages {
  welcome: { readonly playerId: string; readonly role: 'player' | 'spectator' };
  /**
   * RN-08: 시드와 시작 시각. tickMs는 한 틱의 실제 길이(운영은 1000/60).
   * rules는 서버가 쓰는 게임 규칙 버전이다. 클라이언트가 알고 있는 버전과 다르면(배포 시차) 점수가 다르게 확정될 수 있다고 알린다
   */
  run_start: {
    readonly rules: number;
    readonly seed: number;
    readonly startAt: number;
    readonly serverNow: number;
    readonly limitTicks: number;
    readonly tickMs: number;
    /** 지금 라운드 번호(1부터)와 전체 라운드 수 */
    readonly round: number;
    readonly rounds: number;
  };
  progress: { readonly playerId: string; readonly score: number };
  run_end: {
    readonly playerId: string;
    readonly score: number;
    readonly detail: number;
    readonly reason: string;
  };
  /** 여러 라운드: 라운드가 끝났다. 라운드 순위와 누적 (다음 라운드는 새 run_start로 온다) */
  round_end: {
    readonly round: number;
    readonly rounds: number;
    readonly ranking: readonly ChallengeRoundEntry[];
  };
  player_replaced: { readonly playerId: string; readonly nickname: string; readonly reason: ReplaceReason };
  game_over: { readonly ranking: readonly ChallengeRanking[] };
  error: { readonly code: string; readonly message: string };
}
export type ChallengeServerMessageType = keyof ChallengeServerMessages;
