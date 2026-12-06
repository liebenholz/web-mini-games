/** 높낮이 맞히기 상수 (docs/specs/highlow.md) */

export const HIGHLOW_ROOM_TYPE = 'highlow';
/** 규칙 버전. 룰을 바꾸면 올린다 (서버가 run_start로 알리고, 다르면 클라이언트가 안내한다) */
export const HIGHLOW_RULES_VERSION = 1;
/** 챌린지 게임은 8명까지 */
export const HIGHLOW_MAX_PLAYERS = 8;

export const HIGHLOW_LIMIT_SECONDS = [30, 45, 60] as const;
export const HIGHLOW_ROUNDS = [1, 3, 5] as const;

/** HL-02: 52장 한 벌 */
export const DECK_SIZE = 52;
/** HL-07: 52장을 다 열면 끝. 답할 수 있는 횟수는 51번 */
export const MAX_ANSWERS = DECK_SIZE - 1;
/** HL-06: 한 번 답한 뒤 이 틱 안의 입력은 무시한다 (0.2초) */
export const ANSWER_GAP_TICKS = 12;
/** 입력 기록 길이 상한 (HA-06) */
export const MAX_INPUT_LENGTH = 60;
/** 입력 값 인코딩: 틱 × 2 + (높음 1 / 낮음 0) */
export const CHOICE_HIGH = 1;
export const CHOICE_LOW = 0;

/** HL-11: 봇이 한 번 답하는 데 걸리는 시간 (틱, 0.8~2.5초) */
export const BOT_THINK_MIN_TICKS = 48;
export const BOT_THINK_MAX_TICKS = 150;
