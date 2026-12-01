import { lowestUnique } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import {
  LOWEST_UNIQUE_SPECTATOR_LIMIT,
  LowestUniqueMatch,
  type LowestUniqueIO,
} from './LowestUniqueMatch.js';
import { toLowestUniqueSummary } from './record.js';

/**
 * 홀로 작은 수 Colyseus 방 (docs/specs/lowest-unique.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class LowestUniqueRoom extends GameRoom<LowestUniqueMatch, lowestUnique.LowestUniqueRoomOptions> {
  override maxClients = lowestUnique.LOWEST_UNIQUE_MAX_PLAYERS + LOWEST_UNIQUE_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['choose'] as const;

  protected parseOptions(rawOptions: unknown): lowestUnique.LowestUniqueRoomOptions | null {
    const parsed = lowestUnique.parseLowestUniqueOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(
    code: string,
    options: lowestUnique.LowestUniqueRoomOptions,
    rng: Rng,
  ): LowestUniqueMatch {
    const io: LowestUniqueIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'lowest-unique game finished', {
          roomCode: record.roomCode,
          rounds: record.rounds,
          suddenDeaths: record.suddenDeaths,
        });
        void runtime.recorder.saveSummary(toLowestUniqueSummary(record));
      },
    };
    return new LowestUniqueMatch(code, options, {
      io,
      rng,
      scheduler: this.scheduler,
      timing: runtime.timing,
    });
  }
}
