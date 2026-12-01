import { lowestUnique } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { LowestUniqueOptionsView, LowestUniqueSession, LowestUniqueSnapshot } from './session.js';

const PLAYER_CHOICES = Array.from(
  { length: lowestUnique.LOWEST_UNIQUE_MAX_PLAYERS - lowestUnique.LU_MIN_PLAYERS + 1 },
  (_, i) => lowestUnique.LU_MIN_PLAYERS + i,
);

/** "최대 6명 · 5라운드 · 15초" */
export function optionsSummary(o: LowestUniqueOptionsView): string {
  return `최대 ${o.maxPlayers}명 · ${o.rounds}라운드 · ${o.roundSeconds}초`;
}

/** 홀로 작은 수 대기실 (lowest-unique.md 3장). 공통 대기실에 옵션(라운드 수, 시간, 최대 인원)만 넘긴다 */
export function renderLowestUniqueWaiting(
  session: LowestUniqueSession,
  snap: LowestUniqueSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<lowestUnique.LowestUniqueRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'lowest-unique',
    maxSeats: o.maxPlayers,
    optionsId: 'lowest-unique-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented('라운드 수 · 라운드 승자가 1점', lowestUnique.LOWEST_UNIQUE_ROUNDS, o.rounds, isHost, (v) =>
        setOptions({ rounds: v }),
      ),
      segmented('라운드 시간(초)', lowestUnique.LOWEST_UNIQUE_ROUND_SECONDS, o.roundSeconds, isHost, (v) =>
        setOptions({ roundSeconds: v }),
      ),
      segmented('최대 인원 · 숫자 범위는 1~인원 수', PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      toggle('빈자리 봇으로 채우기', o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle('비공개 방', o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
