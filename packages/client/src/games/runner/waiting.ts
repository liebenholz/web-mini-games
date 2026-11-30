import { MIN_PLAYERS, runner } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { RunnerOptionsView, RunnerSession, RunnerSnapshot } from './session.js';

const PLAYER_CHOICES = Array.from(
  { length: runner.RUNNER_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

/** "최대 4명 · 제한 90초" */
export function optionsSummary(o: RunnerOptionsView): string {
  return `최대 ${o.maxPlayers}명 · 제한 ${o.limitSeconds}초`;
}

/** 장애물 달리기 대기실 (runner.md 3장). 공통 대기실에 옵션(최대 인원, 제한 시간)만 넘긴다 */
export function renderRunnerWaiting(
  session: RunnerSession,
  snap: RunnerSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<runner.RunnerRoomOptions>) => session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'runner',
    maxSeats: o.maxPlayers,
    optionsId: 'runner-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented('최대 인원', PLAYER_CHOICES, o.maxPlayers, isHost, (v) => setOptions({ maxPlayers: v })),
      segmented(
        '제한 시간(초) · 속도가 빨라져서 보통 그 전에 끝나요',
        runner.RUNNER_LIMIT_SECONDS,
        o.limitSeconds,
        isHost,
        (v) => setOptions({ limitSeconds: v }),
      ),
      toggle('빈자리 봇으로 채우기', o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle('비공개 방', o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
