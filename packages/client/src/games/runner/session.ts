import type { Room } from '@colyseus/sdk';
import { runner } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface RunnerPlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly score: number;
  readonly finished: boolean;
  /** crash | time | no_record (끝나기 전에는 빈 문자열) */
  readonly reason: string;
  readonly rank: number;
  readonly replaced: boolean;
}

export interface RunnerOptionsView {
  readonly maxPlayers: number;
  readonly limitSeconds: runner.RunnerLimitSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface RunnerView {
  readonly phase: runner.RunnerPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: RunnerOptionsView;
  readonly players: readonly RunnerPlayerView[];
  readonly seed: number;
  readonly startAt: number;
  readonly limitTicks: number;
  readonly tickMs: number;
  readonly phaseEndsAt: number;
}

export type RunnerSnapshot = BaseSnapshot<RunnerView>;

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): RunnerView {
  const raw = state.toJSON() as Omit<RunnerView, 'players'> & { players?: Record<string, RunnerPlayerView> };
  return { ...raw, players: Object.values(raw.players ?? {}) };
}

/** 장애물 달리기 방 하나와의 연결 (docs/specs/runner.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class RunnerSession extends RoomSession<RunnerView, RunnerSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), {});
  }

  static create(nickname: string, options: Partial<runner.RunnerRoomOptions> = {}): Promise<RunnerSession> {
    return connectSession(
      runner.RUNNER_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new RunnerSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<RunnerSession> {
    return connectSession(
      runner.RUNNER_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new RunnerSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<RunnerSession> {
    return connectSession(runner.RUNNER_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new RunnerSession(r));
  }

  send<T extends runner.RunnerClientMessageType>(type: T, payload: runner.RunnerClientMessages[T]): void {
    this.room.send(type, payload);
  }

  /** 시작 시각은 서버 시계 기준이라 run_start로 시계를 맞춘다 (RN-08) */
  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type === 'run_start') this.update({ clockOffset: Number(p.serverNow) - Date.now() });
  }

  /** 달리는 중 늦게 온 progress/run_end 경합으로 생기는 거절은 알림 없이 넘긴다 */
  protected override onError(p: Record<string, unknown>): void {
    if (p.code === 'INVALID_STATE' && this.snapshot.view.phase === 'GAME_OVER') return;
    super.onError(p);
  }
}
