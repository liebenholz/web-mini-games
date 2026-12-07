import type { GameSummaryRecord } from '../../persistence/types.js';
import type { DuelRecord } from './DuelMatch.js';

/** 사선 결투 한 판을 판 요약으로 바꾼다 (duel.md 9장, ADR 0002). 칸·방향은 저장하지 않는다 */
export function toDuelSummary(record: DuelRecord): GameSummaryRecord {
  return {
    gameId: record.gameId,
    gameType: 'duel',
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: record.forced ? 'round_cap' : 'last_standing',
    summary: {
      playerCount: record.players.length,
      mode: record.options.mode,
      boardSize: record.options.boardSize,
      // moveCount: 치른 라운드 수 (무효 포함)
      moveCount: record.rounds,
      rounds: record.rounds,
      autoMoveCount: record.autoAims,
      voidRounds: record.voidRounds,
      forced: record.forced,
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
