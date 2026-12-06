import { highlow } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { HIGHLOW_SPECTATOR_LIMIT, HighlowMatch, type HighlowIO } from './HighlowMatch.js';
import { toHighlowSummary } from './record.js';

/**
 * 높낮이 맞히기 Colyseus 방 (docs/specs/highlow.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class HighlowRoom extends GameRoom<HighlowMatch, highlow.HighlowRoomOptions> {
  override maxClients = highlow.HIGHLOW_MAX_PLAYERS + HIGHLOW_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['progress', 'finish'] as const;

  protected parseOptions(rawOptions: unknown): highlow.HighlowRoomOptions | null {
    const parsed = highlow.parseHighlowOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: highlow.HighlowRoomOptions, rng: Rng): HighlowMatch {
    const io: HighlowIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'highlow game finished', {
          roomCode: record.roomCode,
          players: record.players.length,
          rounds: record.rounds,
          mismatches: record.mismatches,
        });
        void runtime.recorder.saveSummary(toHighlowSummary(record));
      },
    };
    return new HighlowMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
