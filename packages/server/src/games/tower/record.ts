import { tower } from '@wmg/rules';
import { toChallengeSummary } from '../../framework/game/challengeRecord.js';
import type { GameSummaryRecord } from '../../persistence/types.js';
import type { TowerRecord } from './TowerMatch.js';

/** 탑 쌓기 한 판을 판 요약으로 바꾼다 (tower.md 10장). 공통 변환에 방 종류만 넘긴다 */
export function toTowerSummary(record: TowerRecord): GameSummaryRecord {
  return toChallengeSummary(tower.TOWER_ROOM_TYPE, record);
}
