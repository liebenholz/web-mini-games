import { highlow } from '@wmg/rules';
import {
  CHALLENGE_SPECTATOR_LIMIT,
  ChallengeMatch,
  type ChallengeDeps,
  type ChallengeGame,
  type ChallengeIO,
  type ChallengeRecord,
} from '../../framework/game/ChallengeMatch.js';

export type { HandleResult, JoinResult } from '../../framework/game/ChallengeMatch.js';

export const HIGHLOW_SPECTATOR_LIMIT = CHALLENGE_SPECTATOR_LIMIT;
export type HighlowIO = ChallengeIO;
export type HighlowRecord = ChallengeRecord;
export type HighlowDeps = ChallengeDeps;

/** 높낮이 맞히기가 정하는 것: 카드 순서, 룰 다시 돌리기, 봇, 옵션 선택지 (docs/specs/highlow.md) */
export const HIGHLOW_GAME: ChallengeGame<highlow.HighlowCourse> = {
  gameType: highlow.HIGHLOW_ROOM_TYPE,
  rulesVersion: highlow.HIGHLOW_RULES_VERSION,
  maxPlayers: highlow.HIGHLOW_MAX_PLAYERS,
  optionChoices: highlow.HIGHLOW_CHOICES,
  createCourse: (seed) => new highlow.HighlowCourse(seed),
  validateInputs: highlow.validateInputs,
  simulate: (course, inputs, limitTicks) => highlow.simulate(course, inputs, limitTicks),
  scoreAtTick: highlow.scoreAtTick,
  planBot: (course, limitTicks, skill, rand) => {
    const run = highlow.highlowBot(course, limitTicks, skill, rand);
    const { score, detail, reason, endTick } = run.result;
    // 봇의 진행 표시는 그때까지의 최장 연속이다
    return { endTick, score, detail, reason, scoreAt: run.bestAt };
  },
};

/**
 * 높낮이 맞히기 한 방의 진행. 시작, 라운드 반복, 진행 표시, 마감, 순위, 기록은 ChallengeMatch(공통)가 하고
 * 여기서는 카드 순서와 룰만 넘긴다.
 */
export class HighlowMatch extends ChallengeMatch<highlow.HighlowCourse> {
  constructor(roomCode: string, options: highlow.HighlowRoomOptions, deps: ChallengeDeps) {
    super(roomCode, options, deps, HIGHLOW_GAME);
  }
}
