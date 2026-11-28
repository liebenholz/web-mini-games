import { bingo } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { BINGO_SPECTATOR_LIMIT, BingoMatch, type BingoIO } from './BingoMatch.js';
import { toBingoSummary } from './record.js';

/**
 * 빙고 Colyseus 방 (docs/specs/bingo.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class BingoRoom extends GameRoom<BingoMatch, bingo.BingoRoomOptions> {
  override maxClients = bingo.BINGO_MAX_PLAYERS + BINGO_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['place', 'random_board', 'call'] as const;

  protected parseOptions(rawOptions: unknown): bingo.BingoRoomOptions | null {
    const parsed = bingo.parseBingoOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: bingo.BingoRoomOptions, rng: Rng): BingoMatch {
    const io: BingoIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'bingo game finished', { roomCode: record.roomCode, turns: record.turns });
        // 판 요약만 저장한다 (ADR 0002). 저장소는 실패해도 던지지 않고 재시도한다
        void runtime.recorder.saveSummary(toBingoSummary(record));
      },
    };
    return new BingoMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
