import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 빙고 공유 상태 (docs/specs/bingo.md 5장).
 * 각자의 판(칸 배치)은 넣지 않는다 (원칙 4). 완료 여부, 줄 수, 나온 숫자만 공개한다.
 * finalBoard는 판이 끝난 뒤에만 채운다.
 */
export const BingoPlayerState = schema(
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
    /** BG-03: 배치를 완료했는지 */
    placed: t.boolean().default(false),
    /** BG-06: 완성된 줄 수 (공개 정보) */
    lines: t.uint8().default(0),
    /** 끝난 뒤 판 */
    finalBoard: t.array('uint8'),
    /** 끝난 뒤 순위 (1부터, 아직이면 0) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
    /** BG-10: 시간 초과가 2번 이어져 봇이 대신 하는 중 */
    autopilot: t.boolean().default(false),
  },
  'BingoPlayerState',
);
export type BingoPlayerState = SchemaType<typeof BingoPlayerState>;

export const BingoOptionsState = schema(
  {
    maxPlayers: t.uint8().default(4),
    turnSeconds: t.uint8().default(30),
    placeSeconds: t.uint8().default(45),
    targetLines: t.uint8().default(3),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'BingoOptionsState',
);
export type BingoOptionsState = SchemaType<typeof BingoOptionsState>;

export const BingoState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(BingoOptionsState).default(() => new BingoOptionsState()),
    players: t.map(BingoPlayerState),
    currentTurn: t.string().default(''),
    turnId: t.string().default(''),
    deadline: t.float64().default(0),
    /** 배치 마감 시각 (PLACING) */
    phaseEndsAt: t.float64().default(0),
    /** 부른 순서대로 */
    called: t.array('uint8'),
    /** 마지막으로 부른 사람 */
    lastCallerId: t.string().default(''),
    targetLines: t.uint8().default(3),
    turns: t.uint16().default(0),
  },
  'BingoState',
);
export type BingoState = SchemaType<typeof BingoState>;
