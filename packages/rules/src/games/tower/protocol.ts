/**
 * 탑 쌓기 방 옵션과 메시지 타입 (docs/specs/tower.md 3장, 5장).
 * 옵션과 메시지는 챌린지 공통(challenge)과 같고, 탑 쌓기는 이름과 끝난 이유(miss | time | no_record)만 정한다.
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
} from '../challenge/index.js';
import { TOWER_MAX_PLAYERS } from './constants.js';

export type TowerRoomOptions = ChallengeRoomOptions;
export const DEFAULT_TOWER_OPTIONS: TowerRoomOptions = DEFAULT_CHALLENGE_OPTIONS;
export type TowerOptionsResult = ChallengeOptionsResult;

/** 신뢰할 수 없는 부분 객체를 base 위에 덮어써서 검증한다 */
export function parseTowerOptions(
  input: unknown,
  base: TowerRoomOptions = DEFAULT_TOWER_OPTIONS,
): TowerOptionsResult {
  return parseChallengeOptions(input, base, TOWER_MAX_PLAYERS);
}

export type TowerPhase = ChallengePhase;
/** miss 블록이 하나도 걸치지 못함, time 제한 시간까지 쌓음, no_record 기록을 못 받음 */
export type TowerEndReason = 'miss' | 'time' | 'no_record';

export type TowerClientMessages = ChallengeClientMessages;
export type TowerClientMessageType = keyof TowerClientMessages;
export type TowerRanking = ChallengeRanking;
export type TowerServerMessages = ChallengeServerMessages;
export type TowerServerMessageType = keyof TowerServerMessages;
