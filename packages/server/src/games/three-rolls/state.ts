import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 세 번 굴리기 공유 상태 (docs/specs/three-rolls.md 5장).
 * 주사위 눈은 REVEAL 전에는 본인 외 어디에도 넣지 않는다 (TA-05). 합계·남은 횟수·확정 여부는 공개 정보다 (TR-05).
 */
export const ThreeRollsPlayerState = schema(
  {
    id: t.string(),
    nickname: t.string(),
    isBot: t.boolean().default(false),
    isHost: t.boolean().default(false),
    ready: t.boolean().default(false),
    connected: t.boolean().default(true),
    spectator: t.boolean().default(false),
    /** -1 대기실, 0부터 게임 중 좌석 */
    seat: t.int8().default(-1),
    /** 이번 라운드에 굴린다 (서바이벌에서 탈락하면 false) */
    inRound: t.boolean().default(false),
    /** 지금 합계 (TR-05). 눈 자체는 없다 */
    sum: t.uint8().default(0),
    /** 남은 다시 굴리기 횟수 */
    rerollsLeft: t.uint8().default(0),
    /** 이번 라운드 합계를 확정했다 */
    confirmed: t.boolean().default(false),
    /** 서바이벌에서 탈락했다 (TR-07) */
    eliminated: t.boolean().default(false),
    /** 게임이 끝난 뒤 순위 (0 = 아직) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
    /** TR-09: 시간 초과 확정이 2번 이어져 봇이 대신 하는 중 */
    autopilot: t.boolean().default(false),
  },
  'ThreeRollsPlayerState',
);
export type ThreeRollsPlayerState = SchemaType<typeof ThreeRollsPlayerState>;

export const ThreeRollsOptionsState = schema(
  {
    maxPlayers: t.uint8().default(4),
    mode: t.string().default('single'),
    roundSeconds: t.uint8().default(30),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'ThreeRollsOptionsState',
);
export type ThreeRollsOptionsState = SchemaType<typeof ThreeRollsOptionsState>;

/** REVEAL 때 공개하는 한 사람의 주사위 */
export const ThreeRollsRollState = schema(
  {
    playerId: t.string(),
    dice: t.string(),
    sum: t.uint8(),
    isAuto: t.boolean().default(false),
  },
  'ThreeRollsRollState',
);
export type ThreeRollsRollState = SchemaType<typeof ThreeRollsRollState>;

/** 공개된 한 라운드. REVEAL 전에는 비어 있다 */
export const ThreeRollsRevealState = schema(
  {
    rolls: t.array(ThreeRollsRollState),
    /** 이번 라운드 탈락자 playerId를 쉼표로 이은 값 */
    out: t.string().default(''),
    redo: t.boolean().default(false),
  },
  'ThreeRollsRevealState',
);
export type ThreeRollsRevealState = SchemaType<typeof ThreeRollsRevealState>;

export const ThreeRollsState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(ThreeRollsOptionsState).default(() => new ThreeRollsOptionsState()),
    players: t.map(ThreeRollsPlayerState),
    roundId: t.string().default(''),
    /** 1부터. 같은 합계로 다시 하는 라운드는 번호가 그대로 */
    round: t.uint8().default(0),
    redo: t.uint8().default(0),
    deadline: t.float64().default(0),
    phaseEndsAt: t.float64().default(0),
    reveal: t.ref(ThreeRollsRevealState).default(() => new ThreeRollsRevealState()),
    hasReveal: t.boolean().default(false),
  },
  'ThreeRollsState',
);
export type ThreeRollsState = SchemaType<typeof ThreeRollsState>;
