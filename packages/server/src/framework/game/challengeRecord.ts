import type { GameSummaryRecord } from '../../persistence/types.js';
import type { ChallengeRecord } from './ChallengeMatch.js';

/**
 * 챌린지 게임 한 판을 판 요약으로 바꾼다 (runner.md 10장, ADR 0002).
 * 통계 공통 열을 다음과 같이 쓴다: moveCount = 그 판의 최고 점수, forced = 제한 시간까지 간 사람이 있는 판,
 * autoMoveCount = 기록을 못 받은 사람 수. 사람별 입력 기록(inputs)과 시드가 있어 판을 다시 돌려 검증할 수 있다.
 */
export function toChallengeSummary(gameType: string, record: ChallengeRecord): GameSummaryRecord {
  const players = [...record.players].sort((a, b) => a.seat - b.seat);
  return {
    gameId: record.gameId,
    gameType,
    roomCode: record.roomCode,
    options: record.options,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    endReason: record.deadlineHit ? 'deadline' : 'all_finished',
    summary: {
      playerCount: players.length,
      moveCount: Math.max(0, ...players.map((p) => p.score)),
      forced: players.some((p) => p.reason === 'time'),
      autoMoveCount: players.filter((p) => p.reason === 'no_record').length,
      seed: record.seed,
      limitTicks: record.limitTicks,
      scores: players.map((p) => p.score),
      reasons: players.map((p) => p.reason),
      inputs: players.map((p) => [...p.inputs]),
      // 여러 라운드(높낮이 맞히기): 라운드별 시드·입력·점수와 보조 값(총 정답 수)으로 판을 다시 돌릴 수 있다
      ...(record.rounds > 1
        ? {
            rounds: record.rounds,
            seeds: [...record.seeds],
            roundInputs: players.map((p) => p.roundInputs.map((r) => [...r])),
            roundScores: players.map((p) => [...p.roundScores]),
          }
        : {}),
      details: players.map((p) => p.detail),
      mismatches: record.mismatches,
      hasBot: players.some((p) => p.isBot),
    },
    players: players.map((p) => ({
      seat: p.seat,
      guestId: p.guestId,
      nickname: p.nickname,
      isBot: p.isBot,
      replaced: p.replaced,
      finalRank: p.rank,
    })),
  };
}
