/**
 * 장애물 달리기 상수 (docs/specs/runner.md 2장). 수치는 초기값이고 구조가 확정 대상이다.
 * 위치와 속도는 정수(1/1000 유닛, "밀리")로 계산해서 어느 기기에서도 결과가 같다 (RN-01).
 */
export const RUNNER_ROOM_TYPE = 'runner';
export const RUNNER_MAX_PLAYERS = 6;

/** RN-01: 고정 틱. 화면 주사위율과 상관없다 */
export const TICK_RATE = 60;
export const TICK_MS = 1000 / TICK_RATE;

/** RN-02: 속도(밀리 유닛/틱). 틱마다 1씩 늘어 SPEED_MAX에서 멈춘다 */
export const SPEED_START = 5000;
export const SPEED_MAX = 8000;
export const SPEED_RAMP_TICKS = SPEED_MAX - SPEED_START;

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

export const RUNNER_LIMIT_SECONDS = [60, 90, 120] as const;
export type RunnerLimitSeconds = (typeof RUNNER_LIMIT_SECONDS)[number];

/** RN-09, RN-13: 마감 뒤 기록을 기다리는 시간 */
export const SUBMIT_GRACE_MS = 10_000;
/** RN-12: 실제 흐른 시간에 더해 주는 여유 */
export const TIME_SLACK_TICKS = 2 * TICK_RATE;
/** RN-14: 진행 표시 간격 */
export const PROGRESS_INTERVAL_MS = 1000;
/** finish 입력 배열 길이 상한 (한 번 점프에 36틱이라 실제로는 훨씬 적다) */
export const MAX_INPUTS = 400;
