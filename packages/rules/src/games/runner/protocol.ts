/**
 * 장애물 달리기 방 옵션과 메시지 타입 (docs/specs/runner.md 3장, 5장).
 * 옵션과 메시지는 챌린지 공통(challenge)과 같고, 러너는 이름과 끝난 이유(crash | time | no_record)만 정한다.
 */
import {
  DEFAULT_CHALLENGE_OPTIONS,
  parseChallengeOptions,
  type ChallengeClientMessages,
  type ChallengeOptionsResult,
  type ChallengePhase,
  type ChallengeRanking,
  type ChallengeRoomOptions,
  type ChallengeServerMessages,
  type ReplaceReason,
} from '../challenge/index.js';
import { RUNNER_MAX_PLAYERS } from './constants.js';

export type { ReplaceReason };
export type RunnerRoomOptions = ChallengeRoomOptions;
export const DEFAULT_RUNNER_OPTIONS: RunnerRoomOptions = DEFAULT_CHALLENGE_OPTIONS;
export type RunnerOptionsResult = ChallengeOptionsResult;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다 */
export function parseRunnerOptions(
  input: unknown,
  base: RunnerRoomOptions = DEFAULT_RUNNER_OPTIONS,
): RunnerOptionsResult {
  return parseChallengeOptions(input, base, RUNNER_MAX_PLAYERS);
}

export type RunnerPhase = ChallengePhase;
/** crash 부딪힘, time 제한 시간까지 달림, no_record 기록을 못 받음 (RN-13) */
export type RunnerEndReason = 'crash' | 'time' | 'no_record';

export type RunnerClientMessages = ChallengeClientMessages;
export type RunnerClientMessageType = keyof RunnerClientMessages;
export type RunnerRanking = ChallengeRanking;
export type RunnerServerMessages = ChallengeServerMessages;
export type RunnerServerMessageType = keyof RunnerServerMessages;
