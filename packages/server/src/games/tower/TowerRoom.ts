import { tower } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { TOWER_SPECTATOR_LIMIT, TowerMatch, type TowerIO } from './TowerMatch.js';
import { toTowerSummary } from './record.js';

/**
 * 탑 쌓기 Colyseus 방 (docs/specs/tower.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class TowerRoom extends GameRoom<TowerMatch, tower.TowerRoomOptions> {
  override maxClients = tower.TOWER_MAX_PLAYERS + TOWER_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['progress', 'finish'] as const;

  protected parseOptions(rawOptions: unknown): tower.TowerRoomOptions | null {
    const parsed = tower.parseTowerOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: tower.TowerRoomOptions, rng: Rng): TowerMatch {
    const io: TowerIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'tower game finished', {
          roomCode: record.roomCode,
          players: record.players.length,
          mismatches: record.mismatches,
        });
        // 판 요약만 저장한다 (ADR 0002). 저장소는 실패해도 던지지 않고 재시도한다
        void runtime.recorder.saveSummary(toTowerSummary(record));
      },
    };
    return new TowerMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
