import { lowestUnique } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { LowestUniqueOptionsView, LowestUniqueSession, LowestUniqueSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: lowestUnique.LOWEST_UNIQUE_MAX_PLAYERS - lowestUnique.LU_MIN_PLAYERS + 1 },
  (_, i) => lowestUnique.LU_MIN_PLAYERS + i,
);

/** "최대 6명 · 5라운드 · 15초" */
export function optionsSummary(o: LowestUniqueOptionsView): string {
  return t('lowestUnique.waiting.01', {
    maxPlayers: o.maxPlayers,
    rounds: o.rounds,
    roundSeconds: o.roundSeconds,
  });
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
      segmented(t('lowestUnique.waiting.02'), lowestUnique.LOWEST_UNIQUE_ROUNDS, o.rounds, isHost, (v) =>
        setOptions({ rounds: v }),
      ),
      segmented(
        t('lowestUnique.waiting.03'),
        lowestUnique.LOWEST_UNIQUE_ROUND_SECONDS,
        o.roundSeconds,
        isHost,
        (v) => setOptions({ roundSeconds: v }),
      ),
      segmented(t('lowestUnique.waiting.04'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
