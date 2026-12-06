import { highlow } from '@wmg/rules';
import { toChallengeSummary } from '../../framework/game/challengeRecord.js';
import type { GameSummaryRecord } from '../../persistence/types.js';
import type { HighlowRecord } from './HighlowMatch.js';

/** 높낮이 맞히기 한 판을 판 요약으로 바꾼다 (highlow.md 9장). 공통 변환에 방 종류만 넘긴다 */
export function toHighlowSummary(record: HighlowRecord): GameSummaryRecord {
  return toChallengeSummary(highlow.HIGHLOW_ROOM_TYPE, record);
}
