import { runner } from '@wmg/rules';
import { toChallengeSummary } from '../../framework/game/challengeRecord.js';
import type { GameSummaryRecord } from '../../persistence/types.js';
import type { RunnerRecord } from './RunnerMatch.js';

/** 장애물 달리기 한 판을 판 요약으로 바꾼다 (runner.md 10장). 공통 변환에 방 종류만 넘긴다 */
export function toRunnerSummary(record: RunnerRecord): GameSummaryRecord {
  return toChallengeSummary(runner.RUNNER_ROOM_TYPE, record);
}
