import { tower } from '@wmg/rules';
import {
  CHALLENGE_SPECTATOR_LIMIT,
  ChallengeMatch,
  type ChallengeDeps,
  type ChallengeGame,
  type ChallengeIO,
  type ChallengeRecord,
} from '../../framework/game/ChallengeMatch.js';

export type { HandleResult, JoinResult } from '../../framework/game/ChallengeMatch.js';

export const TOWER_SPECTATOR_LIMIT = CHALLENGE_SPECTATOR_LIMIT;
export type TowerIO = ChallengeIO;
export type TowerRecord = ChallengeRecord;
export type TowerDeps = ChallengeDeps;

/** 탑 쌓기가 정하는 것: 코스, 룰 다시 돌리기, 봇 (docs/specs/tower.md) */
export const TOWER_GAME: ChallengeGame<tower.TowerCourse> = {
  gameType: tower.TOWER_ROOM_TYPE,
  rulesVersion: tower.TOWER_RULES_VERSION,
  maxPlayers: tower.TOWER_MAX_PLAYERS,
  createCourse: (seed) => new tower.TowerCourse(seed),
  validateInputs: tower.validateInputs,
  simulate: (course, inputs, limitTicks) => tower.simulate(course, inputs, limitTicks),
  scoreAtTick: tower.scoreAtTick,
  planBot: (course, limitTicks, skill, rand) => {
    const run = tower.towerBot(course, limitTicks, skill, rand);
    const drops = run.dropTicks;
    // 봇의 진행 표시는 실제로 쌓은 층 수다 (시간에 비례하지 않는다)
    return { ...run.result, scoreAt: (tick) => drops.filter((t) => t <= tick).length };
  },
};

/**
 * 탑 쌓기 한 방의 진행. 시작, 진행 표시, 마감, 순위, 기록은 ChallengeMatch(공통)가 하고
 * 여기서는 탑 쌓기 코스와 룰만 넘긴다.
 */
export class TowerMatch extends ChallengeMatch<tower.TowerCourse> {
  constructor(roomCode: string, options: tower.TowerRoomOptions, deps: ChallengeDeps) {
    super(roomCode, options, deps, TOWER_GAME);
  }
}
