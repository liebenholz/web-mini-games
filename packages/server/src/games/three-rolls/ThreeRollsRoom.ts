import { threeRolls } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { THREE_ROLLS_SPECTATOR_LIMIT, ThreeRollsMatch, type ThreeRollsIO } from './ThreeRollsMatch.js';
import { toThreeRollsSummary } from './record.js';

/**
 * 세 번 굴리기 Colyseus 방 (docs/specs/three-rolls.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class ThreeRollsRoom extends GameRoom<ThreeRollsMatch, threeRolls.ThreeRollsRoomOptions> {
  override maxClients = threeRolls.THREE_ROLLS_MAX_PLAYERS + THREE_ROLLS_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['reroll', 'stand'] as const;

  protected parseOptions(rawOptions: unknown): threeRolls.ThreeRollsRoomOptions | null {
    const parsed = threeRolls.parseThreeRollsOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: threeRolls.ThreeRollsRoomOptions, rng: Rng): ThreeRollsMatch {
    const io: ThreeRollsIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'three-rolls game finished', {
          roomCode: record.roomCode,
          mode: record.options.mode,
          rounds: record.rounds,
        });
        void runtime.recorder.saveSummary(toThreeRollsSummary(record));
      },
    };
    return new ThreeRollsMatch(code, options, {
      io,
      rng,
      scheduler: this.scheduler,
      timing: runtime.timing,
    });
  }
}
