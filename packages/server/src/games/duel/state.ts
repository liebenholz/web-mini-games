import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 사선 결투 공유 상태 (docs/specs/duel.md 5장).
 * 칸과 방향은 REVEAL 전에는 본인 외 어디에도 넣지 않는다 (DA-06). 생존 여부, 확정 여부, 탈락 라운드만 보인다.
 */
export const DuelPlayerState = schema(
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
    /** 이번 라운드에 고른다 (살아 있다) */
    inRound: t.boolean().default(false),
    /** 이번 라운드를 확정했다 (칸·방향은 보이지 않는다) */
    locked: t.boolean().default(false),
    /** 탈락한 라운드 (0 = 살아 있다) */
    outRound: t.uint8().default(0),
    /** 게임이 끝난 뒤 순위 (0 = 아직) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
    /** DU-08: 시간 초과 확정이 2번 이어져 봇이 대신 하는 중 */
    autopilot: t.boolean().default(false),
  },
  'DuelPlayerState',
);
export type DuelPlayerState = SchemaType<typeof DuelPlayerState>;

export const DuelOptionsState = schema(
  {
    /** DU-30: free / grid */
    mode: t.string().default('free'),
    /** DU-36: 몸 반지름 (자유 모드) */
    body: t.uint8().default(40),
    maxPlayers: t.uint8().default(4),
    boardSize: t.uint8().default(9),
    roundSeconds: t.uint8().default(30),
    maxRounds: t.uint8().default(12),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'DuelOptionsState',
);
export type DuelOptionsState = SchemaType<typeof DuelOptionsState>;

/** REVEAL 때 공개하는 선택 하나 */
export const DuelAimState = schema(
  {
    playerId: t.string(),
    /** 칸 모드는 0~10, 자유 모드는 0~1000 (범위는 모드가 정한다) */
    x: t.uint16(),
    y: t.uint16(),
    /** 칸 모드의 방향 (자유 모드는 -1) */
    dir: t.int8(),
    /** 자유 모드의 겨냥점 (칸 모드는 -1) */
    tx: t.int16(),
    ty: t.int16(),
    isAuto: t.boolean().default(false),
    hit: t.boolean().default(false),
  },
  'DuelAimState',
);
export type DuelAimState = SchemaType<typeof DuelAimState>;

/** 누가 누구를 맞혔는가 (연출용) */
export const DuelHitState = schema(
  {
    by: t.string(),
    target: t.string(),
  },
  'DuelHitState',
);
export type DuelHitState = SchemaType<typeof DuelHitState>;

/** 공개된 한 라운드. REVEAL 전에는 비어 있다 */
export const DuelRevealState = schema(
  {
    aims: t.array(DuelAimState),
    hits: t.array(DuelHitState),
    voided: t.boolean().default(false),
  },
  'DuelRevealState',
);
export type DuelRevealState = SchemaType<typeof DuelRevealState>;

export const DuelState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(DuelOptionsState).default(() => new DuelOptionsState()),
    players: t.map(DuelPlayerState),
    roundId: t.string().default(''),
    /** 1부터 */
    round: t.uint8().default(0),
    deadline: t.float64().default(0),
    phaseEndsAt: t.float64().default(0),
    reveal: t.ref(DuelRevealState).default(() => new DuelRevealState()),
    hasReveal: t.boolean().default(false),
    /** 라운드 상한에 닿아 생존자가 공동 1위로 끝났다 (DU-09) */
    forced: t.boolean().default(false),
  },
  'DuelState',
);
export type DuelState = SchemaType<typeof DuelState>;
