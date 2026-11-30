import { runner } from '@wmg/rules';
import { GameRoom } from '../../framework/game/GameRoom.js';
import type { Rng } from '../../framework/rng.js';
import { runtime } from '../liars-dice/runtime.js';
import { RUNNER_SPECTATOR_LIMIT, RunnerMatch, type RunnerIO } from './RunnerMatch.js';
import { toRunnerSummary } from './record.js';

/**
 * 장애물 달리기 Colyseus 방 (docs/specs/runner.md). 연결·세션·전송은 GameRoom(ADR 0003)이 하고,
 * 여기서는 옵션 검증과 판 기록 저장만 정한다.
 */
export class RunnerRoom extends GameRoom<RunnerMatch, runner.RunnerRoomOptions> {
  override maxClients = runner.RUNNER_MAX_PLAYERS + RUNNER_SPECTATOR_LIMIT;
  protected readonly gameMessages = ['progress', 'finish'] as const;

  protected parseOptions(rawOptions: unknown): runner.RunnerRoomOptions | null {
    const parsed = runner.parseRunnerOptions(rawOptions);
    return parsed.ok ? parsed.options : null;
  }

  protected createMatch(code: string, options: runner.RunnerRoomOptions, rng: Rng): RunnerMatch {
    const io: RunnerIO = {
      ...this.io,
      onFinished: (record) => {
        runtime.log('info', 'runner game finished', {
          roomCode: record.roomCode,
          players: record.players.length,
          mismatches: record.mismatches,
        });
        // 판 요약만 저장한다 (ADR 0002). 저장소는 실패해도 던지지 않고 재시도한다
        void runtime.recorder.saveSummary(toRunnerSummary(record));
      },
    };
    return new RunnerMatch(code, options, { io, rng, scheduler: this.scheduler, timing: runtime.timing });
  }
}
