import type { GameSummaryRecord } from '../../persistence/types.js';
import type { BingoRecord } from './BingoMatch.js';

/**
 * 빙고 한 판을 판 요약으로 바꾼다 (bingo.md 9장, ADR 0002).
 * 순위는 승자 모두 1위, 나머지는 줄 수가 많은 순 (BG-08). 각자의 판은 저장하지 않는다.
 */
export function toBingoSummary(record: BingoRecord): GameSummaryRecord {
  const seats = [...record.players].sort((a, b) => a.seat - b.seat);
  return {
    gameId: record.gameId,
    gameType: 'bingo',
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: 'bingo',
    summary: {
      playerCount: seats.length,
      moveCount: record.turns,
      autoMoveCount: record.autoTurns,
      targetLines: record.options.targetLines,
      // 공동 승리 여부: stats의 forcedGames에 모은다
      forced: record.winnerSeats.length > 1,
      hasBot: seats.some((p) => p.isBot),
    },
    players: seats.map((p) => ({
      seat: p.seat,
      guestId: p.guestId,
      nickname: p.nickname,
      isBot: p.isBot,
      replaced: p.replaced,
      finalRank: p.rank,
    })),
  };
}
