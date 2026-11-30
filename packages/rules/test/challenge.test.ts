import { describe, expect, it } from 'vitest';
import { challenge, runner } from '../src/index.js';

describe('챌린지 공통 (runner.md 9장)', () => {
  it('RN-10: 순위는 점수 내림차순이고 같은 점수는 공동 순위다 (러너와 같은 함수)', () => {
    const ranked = challenge.rankScores([
      { id: 'a', score: 3 },
      { id: 'b', score: 9 },
      { id: 'c', score: 3 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
    ]);
    expect(runner.rankScores).toBe(challenge.rankScores);
  });

  it('옵션은 게임이 넘긴 최대 인원까지만 받는다', () => {
    expect(
      challenge.parseChallengeOptions({ maxPlayers: 8 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 8).ok,
    ).toBe(true);
    expect(
      challenge.parseChallengeOptions({ maxPlayers: 8 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 6).ok,
    ).toBe(false);
    expect(
      challenge.parseChallengeOptions({ limitSeconds: 45 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 6).ok,
    ).toBe(false);
    expect(
      challenge.parseChallengeOptions({ limitSeconds: 120 }, challenge.DEFAULT_CHALLENGE_OPTIONS, 6).ok,
    ).toBe(true);
  });

  it('러너의 옵션과 상수는 공통 것과 같다 (이름만 다르다)', () => {
    expect(runner.DEFAULT_RUNNER_OPTIONS).toBe(challenge.DEFAULT_CHALLENGE_OPTIONS);
    expect(runner.TICK_RATE).toBe(challenge.TICK_RATE);
    expect(runner.SUBMIT_GRACE_MS).toBe(challenge.SUBMIT_GRACE_MS);
    expect(runner.RUNNER_LIMIT_SECONDS).toBe(challenge.CHALLENGE_LIMIT_SECONDS);
  });
});
