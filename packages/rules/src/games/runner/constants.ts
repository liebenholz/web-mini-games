/**
 * 장애물 달리기 상수 (docs/specs/runner.md 2장). 수치는 초기값이고 구조가 확정 대상이다.
 * 위치와 속도는 정수(1/1000 유닛, "밀리")로 계산해서 어느 기기에서도 결과가 같다 (RN-01).
 */
import { CHALLENGE_LIMIT_SECONDS, CHALLENGE_MAX_PLAYERS } from '../challenge/constants.js';

export {
  PROGRESS_INTERVAL_MS,
  SUBMIT_GRACE_MS,
  TICK_MS,
  TICK_RATE,
  TIME_SLACK_TICKS,
} from '../challenge/constants.js';

export const RUNNER_ROOM_TYPE = 'runner';
/** 규칙 버전. 점수가 달라지는 규칙(속도, 점프, 코스)을 바꿀 때 올린다. 1 = 첫 출시, 2 = 가속 상향 (2026-11-30) */
export const RUNNER_RULES_VERSION = 2;
export const RUNNER_MAX_PLAYERS = CHALLENGE_MAX_PLAYERS;

/**
 * RN-02: 속도(밀리 유닛/틱). 틱마다 SPEED_ACCEL씩 늘어 SPEED_MAX에서 멈춘다.
 * 5.0 → 11.0유닛/틱, 50초에 최고 속도 (2026-11-30 가속 상향: 이전은 5.0 → 8.0, 틱마다 1)
 */
export const SPEED_START = 5000;
export const SPEED_MAX = 11000;
export const SPEED_ACCEL = 2;
export const SPEED_RAMP_TICKS = (SPEED_MAX - SPEED_START) / SPEED_ACCEL;

/** RN-03: 점프. 36틱 포물선, 최고 56유닛. 착지 5틱 전 입력은 착지 즉시 이어서 한다 */
export const JUMP_TICKS = 36;
export const JUMP_HEIGHT = 56;
export const JUMP_BUFFER_TICKS = 5;

/** RN-05: 캐릭터는 달리는 방향 기준 x=PLAYER_X에 서 있고, 상자는 보이는 것보다 FORGIVE만큼 작다 */
export const PLAYER_X = 60;
export const PLAYER_W = 26;
export const FORGIVE = 2;

/** RN-07: 점수 1점 = 100유닛 */
export const SCORE_UNIT = 100;

/** RN-06: 코스 생성 */
export const START_CLEAR = 560;
export const START_JITTER = 120;
export const LANDING_MARGIN = 34;
export const GAP_RANDOM_SPAN = 240;

export const RUNNER_LIMIT_SECONDS = CHALLENGE_LIMIT_SECONDS;
export type RunnerLimitSeconds = (typeof RUNNER_LIMIT_SECONDS)[number];

/** finish 입력 배열 길이 상한 (한 번 점프에 36틱이라 실제로는 훨씬 적다) */
export const MAX_INPUTS = 400;
