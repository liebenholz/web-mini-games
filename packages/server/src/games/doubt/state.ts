import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 다우트 공유 상태 (docs/specs/doubt.md 5장).
 * 패와 쌓인 카드의 번호는 넣지 않는다 (원칙 4). 장수와, 의심으로 공개된 카드만 공개한다.
 * finalHand는 판이 끝난 뒤에만 채운다.
 */
export const DoubtPlayerState = schema(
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
    handCount: t.uint8().default(0),
    /** 끝난 뒤 마지막 패 */
    finalHand: t.array('string'),
    /** 끝난 뒤 순위 (1부터, 아직이면 0) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
    /** DB-13: 시간 초과가 2번 이어져 봇이 대신 하는 중 */
    autopilot: t.boolean().default(false),
  },
  'DoubtPlayerState',
);
export type DoubtPlayerState = SchemaType<typeof DoubtPlayerState>;

export const DoubtOptionsState = schema(
  {
    maxPlayers: t.uint8().default(4),
    turnSeconds: t.uint8().default(30),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'DoubtOptionsState',
);
export type DoubtOptionsState = SchemaType<typeof DoubtOptionsState>;

export const DoubtState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(DoubtOptionsState).default(() => new DoubtOptionsState()),
    players: t.map(DoubtPlayerState),
    currentTurn: t.string().default(''),
    turnId: t.string().default(''),
    deadline: t.float64().default(0),
    phaseEndsAt: t.float64().default(0),
    /** 이번 차례에 말해야 하는 숫자 */
    rank: t.string().default(''),
    /** 쌓인 카드 수 (번호는 숨긴다) */
    pile: t.uint8().default(0),
    lastPlayerId: t.string().default(''),
    lastCount: t.uint8().default(0),
    /** 직전에 낸 숫자 (말한 내용) */
    lastRank: t.string().default(''),
    canDoubt: t.boolean().default(false),
    /** DB-08: 직전에 패를 다 낸 사람이 있어 의심 또는 인정만 가능 */
    mustDecide: t.boolean().default(false),
    /** 의심 결과 (3초 공개). 없으면 doubterId가 비어 있다 */
    doubterId: t.string().default(''),
    doubtedId: t.string().default(''),
    doubtCards: t.array('string'),
    doubtTruth: t.boolean().default(false),
    takerId: t.string().default(''),
    taken: t.uint8().default(0),
    turns: t.uint16().default(0),
    winnerId: t.string().default(''),
  },
  'DoubtState',
);
export type DoubtState = SchemaType<typeof DoubtState>;
