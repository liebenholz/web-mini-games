import type { GameSummaryRecord } from '../../persistence/types.js';
import type { LowestUniqueRecord } from './LowestUniqueMatch.js';

/** 홀로 작은 수 한 판을 판 요약으로 바꾼다 (lowest-unique.md 9장, ADR 0002). 고른 숫자는 저장하지 않는다 */
export function toLowestUniqueSummary(record: LowestUniqueRecord): GameSummaryRecord {
  return {
    gameId: record.gameId,
    gameType: 'lowest_unique',
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: record.suddenDeaths > 0 ? 'sudden_death' : 'rounds_done',
    summary: {
      playerCount: record.players.length,
      range: record.range,
      // moveCount: 치른 라운드 수 (서든데스 포함)
      moveCount: record.rounds,
      rounds: record.rounds,
      autoMoveCount: record.autoChoices,
      noWinnerRounds: record.noWinnerRounds,
      // forced: 서든데스까지 간 판
      forced: record.suddenDeaths > 0,
      suddenDeaths: record.suddenDeaths,
      hasBot: record.players.some((p) => p.isBot),
    },
    players: [...record.players]
      .sort((a, b) => a.seat - b.seat)
      .map((p) => ({
        seat: p.seat,
        guestId: p.guestId,
        nickname: p.nickname,
        isBot: p.isBot,
        replaced: p.replaced,
        finalRank: p.rank,
      })),
  };
}
