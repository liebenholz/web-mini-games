import { doubt } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { DOUBT_SPECTATOR_LIMIT, DoubtMatch, type DoubtIO } from './DoubtMatch.js';
import { toDoubtSummary } from './record.js';

/**
 * 다우트 Colyseus 방 (docs/specs/doubt.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class DoubtRoom extends GameRoom<DoubtMatch, doubt.DoubtRoomOptions> {
  override maxClients = doubt.DOUBT_MAX_PLAYERS + DOUBT_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['play', 'doubt', 'accept'] as const;

  protected parseOptions(rawOptions: unknown): doubt.DoubtRoomOptions | null {
    const parsed = doubt.parseDoubtOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: doubt.DoubtRoomOptions, rng: Rng): DoubtMatch {
    const io: DoubtIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'doubt game finished', { roomCode: record.roomCode, turns: record.turns });
        // 판 요약만 저장한다 (ADR 0002). 저장소는 실패해도 던지지 않고 재시도한다
        void runtime.recorder.saveSummary(toDoubtSummary(record));
      },
    };
    return new DoubtMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
