import type { Room } from '@colyseus/sdk';
import { runner } from '@wmg/rules';
import { connectSession } from '../roomSession.js';
import { ChallengeSession } from '../challenge/session.js';

export type {
  ChallengeOptionsView as RunnerOptionsView,
  ChallengePlayerView as RunnerPlayerView,
  ChallengeSnapshot as RunnerSnapshot,
  ChallengeView as RunnerView,
} from '../challenge/session.js';

/** 장애물 달리기 방 하나와의 연결 (docs/specs/runner.md 5장). 공통 부분은 ChallengeSession */
export class RunnerSession extends ChallengeSession {
  private constructor(room: Room) {
    super(room);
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
}
