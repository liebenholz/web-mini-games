import type { Room } from '@colyseus/sdk';
import type { challenge } from '@wmg/rules';
import { RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface ChallengePlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly score: number;
  /** 순위 비교의 보조 값 (높낮이 맞히기의 총 정답 수). 쓰지 않는 게임은 0 */
  readonly detail: number;
  /** 여러 라운드: 지난 라운드까지의 누적 (라운드가 끝나면 그 라운드가 더해진다) */
  readonly total: number;
  readonly totalDetail: number;
  readonly finished: boolean;
  /** 게임마다 정한 끝난 이유 | time | no_record (끝나기 전에는 빈 문자열) */
  readonly reason: string;
  readonly rank: number;
  readonly replaced: boolean;
}

export interface ChallengeOptionsView {
  readonly maxPlayers: number;
  readonly limitSeconds: number;
  readonly rounds: number;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface ChallengeView {
  readonly phase: challenge.ChallengePhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: ChallengeOptionsView;
  readonly players: readonly ChallengePlayerView[];
  /** 지금 라운드 (1부터) */
  readonly round: number;
  readonly seed: number;
  readonly startAt: number;
  readonly limitTicks: number;
  readonly tickMs: number;
  readonly phaseEndsAt: number;
}

export interface ChallengeSnapshot extends BaseSnapshot<ChallengeView> {
  /** 서버가 알린 게임 규칙 버전. run_start 전에는 null, 옛 서버(버전을 안 보냄)는 0 */
  readonly serverRules: number | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): ChallengeView {
  const raw = state.toJSON() as Omit<ChallengeView, 'players'> & {
    players?: Record<string, ChallengePlayerView>;
  };
  return { ...raw, players: Object.values(raw.players ?? {}) };
}

/**
 * 챌린지 게임 방 하나와의 연결 (docs/specs/runner.md 5장, tower.md 5장). 연결 공통 부분은 RoomSession (ADR 0003).
 * 게임마다 만들기·입장·빠른 매칭 함수(방 종류)만 더한다.
 */
export class ChallengeSession extends RoomSession<ChallengeView, ChallengeSnapshot> {
  protected constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), { serverRules: null });
  }

  send<T extends challenge.ChallengeClientMessageType>(
    type: T,
    payload: challenge.ChallengeClientMessages[T],
  ): void {
    this.room.send(type, payload);
  }

  /** 시작 시각은 서버 시계 기준이라 run_start로 시계를 맞춘다 (RN-08) */
  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type === 'run_start')
      this.update({
        clockOffset: Number(p.serverNow) - Date.now(),
        serverRules: typeof p.rules === 'number' ? p.rules : 0,
      });
  }

  /** 끝난 뒤 늦게 온 progress/run_end 경합으로 생기는 거절은 알림 없이 넘긴다 */
  protected override onError(p: Record<string, unknown>): void {
    if (p.code === 'INVALID_STATE' && this.snapshot.view.phase === 'GAME_OVER') return;
    super.onError(p);
  }
}
