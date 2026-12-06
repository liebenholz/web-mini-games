import { schema, t, type SchemaType } from '@colyseus/schema';

/**
 * 챌린지 게임 공통 공유 상태 (docs/specs/runner.md 5장, tower.md 5장). 러너와 탑 쌓기가 함께 쓴다.
 * score는 게임마다 단위가 다르다 (러너 m, 탑 쌓기 층).
 * 숨긴 정보는 없다. 시드와 점수는 모두 공개다 (모두가 같은 코스를 달리는 게임).
 * 달리는 동안의 score는 표시용 진행 값이고, finished가 true가 되면 서버가 다시 계산한 확정 점수다 (RN-11, RN-14).
 */
export const ChallengePlayerState = schema(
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
    score: t.int32().default(0),
    /** 순위 비교의 보조 값 (높낮이 맞히기의 총 정답 수). 쓰지 않는 게임은 0 */
    detail: t.int32().default(0),
    /** 여러 라운드: 지난 라운드까지의 누적 (이번 라운드가 끝나면 더해진다) */
    total: t.int32().default(0),
    totalDetail: t.int32().default(0),
    finished: t.boolean().default(false),
    /** 끝난 이유: crash | time | no_record (끝나기 전에는 빈 문자열) */
    reason: t.string().default(''),
    /** 판이 끝난 뒤 순위 (공동 순위 포함, 그 전에는 0) */
    rank: t.uint8().default(0),
    replaced: t.boolean().default(false),
  },
  'ChallengePlayerState',
);
export type ChallengePlayerState = SchemaType<typeof ChallengePlayerState>;

export const ChallengeOptionsState = schema(
  {
    maxPlayers: t.uint8().default(4),
    limitSeconds: t.uint8().default(90),
    rounds: t.uint8().default(1),
    fillWithBots: t.boolean().default(true),
    isPrivate: t.boolean().default(true),
  },
  'ChallengeOptionsState',
);
export type ChallengeOptionsState = SchemaType<typeof ChallengeOptionsState>;

export const ChallengeState = schema(
  {
    phase: t.string().default('WAITING'),
    roomCode: t.string().default(''),
    hostId: t.string().default(''),
    options: t.ref(ChallengeOptionsState).default(() => new ChallengeOptionsState()),
    players: t.map(ChallengePlayerState),
    /** 지금 라운드 (1부터, 시작 전에는 0) */
    round: t.uint8().default(0),
    seed: t.uint32().default(0),
    startAt: t.float64().default(0),
    limitTicks: t.uint16().default(0),
    tickMs: t.float64().default(0),
    /** 시작 카운트다운 끝, 달리기 중에는 마감 (기록 대기 포함) */
    phaseEndsAt: t.float64().default(0),
  },
  'ChallengeState',
);
export type ChallengeState = SchemaType<typeof ChallengeState>;
