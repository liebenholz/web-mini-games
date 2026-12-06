/**
 * 높낮이 맞히기 방 옵션과 메시지 (docs/specs/highlow.md 3장, 5장).
 * 옵션과 메시지는 챌린지 공통(challenge)과 같고, 제한 시간(30/45/60초)과 라운드 수(1/3/5)의 선택지,
 * 끝난 이유(deck | time | no_record)만 정한다.
 */
import {
  parseChallengeOptions,
  type ChallengeClientMessages,
  type ChallengeOptionChoices,
  type ChallengeOptionsResult,
  type ChallengePhase,
  type ChallengeRanking,
  type ChallengeRoomOptions,
  type ChallengeServerMessages,
} from '../challenge/index.js';
import { HIGHLOW_LIMIT_SECONDS, HIGHLOW_MAX_PLAYERS, HIGHLOW_ROUNDS } from './constants.js';

export type HighlowRoomOptions = ChallengeRoomOptions;
export const HIGHLOW_CHOICES: ChallengeOptionChoices = {
  limitSeconds: HIGHLOW_LIMIT_SECONDS,
  rounds: HIGHLOW_ROUNDS,
};
export const DEFAULT_HIGHLOW_OPTIONS: HighlowRoomOptions = Object.freeze({
  maxPlayers: 4,
  limitSeconds: 45,
  rounds: 1,
  fillWithBots: true,
  isPrivate: true,
});
export type HighlowOptionsResult = ChallengeOptionsResult;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다 */
export function parseHighlowOptions(
  input: unknown,
  base: HighlowRoomOptions = DEFAULT_HIGHLOW_OPTIONS,
): HighlowOptionsResult {
  return parseChallengeOptions(input, base, HIGHLOW_MAX_PLAYERS, HIGHLOW_CHOICES);
}

export type HighlowPhase = ChallengePhase;
/** deck 52장을 모두 열었다, time 제한 시간까지 했다, no_record 기록을 못 받음 */
export type HighlowEndReason = 'deck' | 'time' | 'no_record';

export type HighlowClientMessages = ChallengeClientMessages;
export type HighlowClientMessageType = keyof HighlowClientMessages;
export type HighlowRanking = ChallengeRanking;
export type HighlowServerMessages = ChallengeServerMessages;
export type HighlowServerMessageType = keyof HighlowServerMessages;
