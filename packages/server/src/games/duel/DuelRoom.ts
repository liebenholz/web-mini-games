import { duel } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { DUEL_SPECTATOR_LIMIT, DuelMatch, type DuelIO } from './DuelMatch.js';
import { toDuelSummary } from './record.js';

/**
 * 사선 결투 Colyseus 방 (docs/specs/duel.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class DuelRoom extends GameRoom<DuelMatch, duel.DuelRoomOptions> {
  override maxClients = duel.DUEL_MAX_PLAYERS + DUEL_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['aim', 'lock_aim'] as const;

  protected parseOptions(rawOptions: unknown): duel.DuelRoomOptions | null {
    const parsed = duel.parseDuelOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: duel.DuelRoomOptions, rng: Rng): DuelMatch {
    const io: DuelIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'duel game finished', {
          roomCode: record.roomCode,
          rounds: record.rounds,
          forced: record.forced,
        });
        void runtime.recorder.saveSummary(toDuelSummary(record));
      },
    };
    return new DuelMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
