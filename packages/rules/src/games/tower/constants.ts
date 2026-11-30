/**
 * 탑 쌓기 상수 (docs/specs/tower.md 2장). 수치는 초기값이고 구조가 확정 대상이다.
 * 길이는 밀리 유닛(1/1000 유닛, 정수)으로 계산해서 어느 기기에서도 결과가 같다 (TW-01).
 */
import { CHALLENGE_MAX_PLAYERS } from '../challenge/constants.js';

export {
  PROGRESS_INTERVAL_MS,
  SUBMIT_GRACE_MS,
  TICK_MS,
  TICK_RATE,
  TIME_SLACK_TICKS,
} from '../challenge/constants.js';

export const TOWER_ROOM_TYPE = 'tower';
/** 규칙 버전. 점수가 달라지는 규칙(속도, 움직임, 허용 오차)을 바꿀 때 올린다. 1 = 첫 출시, 2 = 속도 상향·가감속 (2026-11-30) */
export const TOWER_RULES_VERSION = 2;
export const TOWER_MAX_PLAYERS = CHALLENGE_MAX_PLAYERS;

/** 1유닛 = 1000밀리 */
export const UNIT = 1000;

/** TW-02: 판 가로, 바닥 판의 폭과 왼쪽 끝 (유닛) */
export const SCREEN_W = 360;
export const BASE_W = 140;
export const BASE_X = 110;

/**
 * TW-04: 블록의 평균 속도 (밀리 유닛/틱). k층은 3.0 + 0.15 × (k − 1), 25층부터 최고 6.5.
 * 움직임은 양 끝에서 느려지고 가운데서 가장 빠른 부드러운 가감속이라(TW-03), 가운데 순간 속도는 평균의 1.5배다
 * (2026-11-30 상향: 이전은 3.0 + 0.1 × (k − 1), 최고 7.0, 일정한 속도)
 */
export const SPEED_START = 3000;
export const SPEED_STEP = 150;
export const SPEED_MAX = 6500;
/** 가운데 순간 속도 ÷ 평균 속도 (부드러운 가감속의 최댓값) */
export const PEAK_FACTOR = 1.5;

/** TW-05: 놓은 뒤 다음 블록이 출발하기까지 (틱) */
export const SPAWN_DELAY = 10;

/**
 * TW-08: 완벽 정렬 허용 오차 최소값 (유닛). 속도가 빨라지면 가운데 순간 속도의 절반까지 넓어진다 (perfectTolMilli).
 * 그래서 어느 속도에서나 한 틱 안에 완벽 위치를 지나갈 수 있다
 */
export const PERFECT_TOL = 4;

/** TW-06: 새 폭이 이보다 좁으면 끝 (유닛) */
export const MIN_W = 2;

/** TWE-03: finish 입력 배열 길이 상한 */
export const MAX_INPUTS = 1000;

/** RN-14: 한 층에 걸리는 최소 틱. 진행 표시의 최댓값을 줄이는 데 쓴다 */
export const MIN_TICKS_PER_FLOOR = SPAWN_DELAY;
