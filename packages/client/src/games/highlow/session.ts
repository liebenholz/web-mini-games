import type { Room } from '@colyseus/sdk';
import { highlow } from '@wmg/rules';
import { ChallengeSession } from '../challenge/session.js';
import { connectSession } from '../roomSession.js';

export type {
  ChallengeOptionsView as HighlowOptionsView,
  ChallengePlayerView as HighlowPlayerView,
  ChallengeSnapshot as HighlowSnapshot,
  ChallengeView as HighlowView,
} from '../challenge/session.js';

/** 높낮이 맞히기 방 하나와의 연결 (docs/specs/highlow.md 5장). 공통 부분은 ChallengeSession */
export class HighlowSession extends ChallengeSession {
  private constructor(room: Room) {
    super(room);
  }

  static create(
    nickname: string,
    options: Partial<highlow.HighlowRoomOptions> = {},
  ): Promise<HighlowSession> {
    return connectSession(
      highlow.HIGHLOW_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new HighlowSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<HighlowSession> {
    return connectSession(
      highlow.HIGHLOW_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new HighlowSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<HighlowSession> {
    return connectSession(
      highlow.HIGHLOW_ROOM_TYPE,
      nickname,
      { kind: 'quick' },
      (r) => new HighlowSession(r),
    );
  }
}
