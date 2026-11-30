import type { Room } from '@colyseus/sdk';
import { tower } from '@wmg/rules';
import { ChallengeSession } from '../challenge/session.js';
import { connectSession } from '../roomSession.js';

export type {
  ChallengeOptionsView as TowerOptionsView,
  ChallengePlayerView as TowerPlayerView,
  ChallengeSnapshot as TowerSnapshot,
  ChallengeView as TowerView,
} from '../challenge/session.js';

/** 탑 쌓기 방 하나와의 연결 (docs/specs/tower.md 5장). 공통 부분은 ChallengeSession */
export class TowerSession extends ChallengeSession {
  private constructor(room: Room) {
    super(room);
  }

  static create(nickname: string, options: Partial<tower.TowerRoomOptions> = {}): Promise<TowerSession> {
    return connectSession(
      tower.TOWER_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new TowerSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<TowerSession> {
    return connectSession(
      tower.TOWER_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new TowerSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<TowerSession> {
    return connectSession(tower.TOWER_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new TowerSession(r));
  }
}
