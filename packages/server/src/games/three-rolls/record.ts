import type { GameSummaryRecord } from '../../persistence/types.js';
import type { ThreeRollsRecord } from './ThreeRollsMatch.js';

/** 세 번 굴리기 한 판을 판 요약으로 바꾼다 (three-rolls.md 9장, ADR 0002). 눈 값은 저장하지 않는다 */
export function toThreeRollsSummary(record: ThreeRollsRecord): GameSummaryRecord {
  return {
    gameId: record.gameId,
    gameType: 'three_rolls',
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: record.options.mode === 'survival' ? 'last_survivor' : 'highest_sum',
    summary: {
      playerCount: record.players.length,
      // moveCount: 라운드 수 (평균 라운드 수)
      moveCount: record.rounds,
      rounds: record.rounds,
      mode: record.options.mode,
      autoMoveCount: record.autoStands,
      // forced: 같은 합계라 다시 한 라운드가 있었던 판
      forced: record.redos > 0,
      redos: record.redos,
      topSum: record.topSum,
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
