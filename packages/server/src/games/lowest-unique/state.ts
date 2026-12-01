import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 홀로 작은 수 공유 상태 (docs/specs/lowest-unique.md 5장).
 * 고른 숫자는 REVEAL 전에는 본인 외 어디에도 넣지 않는다 (LA-04). 확정 여부(locked)와 점수만 보인다.
 */
export const LowestUniquePlayerState = schema(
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
    /** 이번 라운드에 고른다 (서든데스에서는 동점자만 true) */
    inRound: t.boolean().default(false),
    /** 이번 라운드 숫자를 확정했다 (숫자는 보이지 않는다) */
    locked: t.boolean().default(false),
    score: t.uint8().default(0),
    /** 게임이 끝난 뒤 순위 (0 = 아직) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
    /** LU-07: 시간 초과 확정이 2번 이어져 봇이 대신 하는 중 */
    autopilot: t.boolean().default(false),
  },
  'LowestUniquePlayerState',
);
export type LowestUniquePlayerState = SchemaType<typeof LowestUniquePlayerState>;

export const LowestUniqueOptionsState = schema(
  {
    maxPlayers: t.uint8().default(6),
    rounds: t.uint8().default(5),
    roundSeconds: t.uint8().default(15),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'LowestUniqueOptionsState',
);
export type LowestUniqueOptionsState = SchemaType<typeof LowestUniqueOptionsState>;

/** REVEAL 때 공개하는 선택 하나 */
export const LowestUniquePickState = schema(
  {
    playerId: t.string(),
    n: t.uint8(),
    isAuto: t.boolean().default(false),
  },
  'LowestUniquePickState',
);
export type LowestUniquePickState = SchemaType<typeof LowestUniquePickState>;

/** 공개된 한 라운드. REVEAL 전에는 비어 있다 */
export const LowestUniqueRevealState = schema(
  {
    picks: t.array(LowestUniquePickState),
    /** 숫자별 사람 수를 쉼표로 이은 값 ("2,1,2,0,1,0") */
    counts: t.string().default(''),
    /** 혼자 고른 숫자들을 쉼표로 이은 값 */
    uniques: t.string().default(''),
    winnerId: t.string().default(''),
  },
  'LowestUniqueRevealState',
);
export type LowestUniqueRevealState = SchemaType<typeof LowestUniqueRevealState>;

export const LowestUniqueState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(LowestUniqueOptionsState).default(() => new LowestUniqueOptionsState()),
    players: t.map(LowestUniquePlayerState),
    roundId: t.string().default(''),
    /** 1부터 (서든데스는 일반 라운드 수 뒤에 이어서 센다) */
    round: t.uint8().default(0),
    /** 0이면 일반 라운드, 1~3은 서든데스 번호 */
    suddenDeath: t.uint8().default(0),
    /** 이번 판의 숫자 범위 1 ~ range (LU-01) */
    range: t.uint8().default(0),
    deadline: t.float64().default(0),
    phaseEndsAt: t.float64().default(0),
    reveal: t.ref(LowestUniqueRevealState).default(() => new LowestUniqueRevealState()),
    hasReveal: t.boolean().default(false),
  },
  'LowestUniqueState',
);
export type LowestUniqueState = SchemaType<typeof LowestUniqueState>;
