import { runner } from '@wmg/rules';
import {
  CHALLENGE_SPECTATOR_LIMIT,
  ChallengeMatch,
  type ChallengeDeps,
  type ChallengeGame,
  type ChallengeIO,
  type ChallengeRecord,
} from '../../framework/game/ChallengeMatch.js';

export type { HandleResult, JoinResult } from '../../framework/game/ChallengeMatch.js';

export const RUNNER_SPECTATOR_LIMIT = CHALLENGE_SPECTATOR_LIMIT;
export type RunnerIO = ChallengeIO;
export type RunnerRecord = ChallengeRecord;
export type RunnerDeps = ChallengeDeps;

/** 장애물 달리기가 정하는 것: 코스, 룰 다시 돌리기, 봇 (docs/specs/runner.md) */
export const RUNNER_GAME: ChallengeGame<runner.Course> = {
  gameType: runner.RUNNER_ROOM_TYPE,
  rulesVersion: runner.RUNNER_RULES_VERSION,
  maxPlayers: runner.RUNNER_MAX_PLAYERS,
  createCourse: (seed) => new runner.Course(seed),
  validateInputs: runner.validateInputs,
  simulate: (course, inputs, limitTicks) => runner.simulate(course, inputs, limitTicks),
  scoreAtTick: runner.scoreAtTick,
  planBot: (course, limitTicks, skill, rand) => runner.botRun(course, limitTicks, skill, rand).result,
};

/**
 * 장애물 달리기 한 방의 진행. 시작, 진행 표시, 마감, 순위, 기록은 ChallengeMatch(공통)가 하고
 * 여기서는 러너 코스와 룰만 넘긴다.
 */
export class RunnerMatch extends ChallengeMatch<runner.Course> {
  constructor(roomCode: string, options: runner.RunnerRoomOptions, deps: ChallengeDeps) {
    super(roomCode, options, deps, RUNNER_GAME);
  }
}
