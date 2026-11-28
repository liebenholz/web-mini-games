import { doubt } from '@wmg/rules';
import type { GameSummaryRecord } from '../../persistence/types.js';
import type { DoubtRecord } from './DoubtMatch.js';

/**
 * 다우트 한 판을 판 요약으로 바꾼다 (doubt.md 9장, ADR 0002).
 * 순위는 승자 1위, 나머지는 남은 패가 적은 순 (같으면 공동 순위, DB-12)
 */
export function toDoubtSummary(record: DoubtRecord): GameSummaryRecord {
  const seats = [...record.players].sort((a, b) => a.seat - b.seat);
  const counts = seats.map((p) => p.cardsLeft);
  const winnerIdx = seats.findIndex((p) => p.seat === record.winnerSeat);
  const rank = doubt.finalRanks({
    players: seats.length,
    hands: counts.map((n) => new Array<string>(n).fill('')),
    pile: [],
    last: null,
    turn: 0,
    rankIdx: 0,
    winner: winnerIdx,
    plays: 0,
    doubts: 0,
    doubtsCorrect: 0,
  });
  return {
    gameId: record.gameId,
    gameType: 'doubt',
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: 'emptied',
    summary: {
      playerCount: seats.length,
      moveCount: record.turns,
      autoMoveCount: record.autoTurns,
      doubts: record.doubts,
      doubtsCorrect: record.doubtsCorrect,
      hasBot: seats.some((p) => p.isBot),
      winnerOrder: winnerIdx,
    },
    players: seats.map((p, i) => ({
      seat: p.seat,
      guestId: p.guestId,
      nickname: p.nickname,
      isBot: p.isBot,
      replaced: p.replaced,
      finalRank: rank[i] ?? 1,
    })),
  };
}
