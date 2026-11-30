/**
 * 챌린지 카테고리 공통 상수 (docs/specs/runner.md RN-08~RN-14, tower.md TW-10).
 * 같은 시드를 각자 로컬에서 진행하고 서버가 입력 기록을 다시 돌려 점수를 정하는 게임이 함께 쓴다.
 */

/** RN-01: 고정 틱. 화면 주사율과 상관없다 */
export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;

export const CHALLENGE_LIMIT_SECONDS = [60, 90, 120] as const;
export type ChallengeLimitSeconds = (typeof CHALLENGE_LIMIT_SECONDS)[number];
/** 챌린지 게임은 8명까지 (2026-11-30, 이전 6명). 기본 인원 4명은 그대로 */
export const CHALLENGE_MAX_PLAYERS = 8;

/** RN-09, RN-13: 마감 뒤 기록을 기다리는 시간 */
export const SUBMIT_GRACE_MS = 10_000;
/** RN-12: 실제 흐른 시간에 더해 주는 여유 */
export const TIME_SLACK_TICKS = 2 * TICK_RATE;
/** RN-14: 진행 표시 간격 */
export const PROGRESS_INTERVAL_MS = 1000;
