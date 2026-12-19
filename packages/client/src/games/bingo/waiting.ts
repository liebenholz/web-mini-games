import { MIN_PLAYERS, bingo } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { BingoOptionsView, BingoSession, BingoSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: bingo.BINGO_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

/** "최대 4명 · 3줄 · 턴 30초" */
export function optionsSummary(o: BingoOptionsView): string {
  return t('bingo.waiting.01', {
    maxPlayers: o.maxPlayers,
    targetLines: o.targetLines,
    turnSeconds: o.turnSeconds,
  });
}

/** 빙고 대기실 (bingo.md 3장). 공통 대기실에 옵션만 넘긴다 */
export function renderBingoWaiting(
  session: BingoSession,
  snap: BingoSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<bingo.BingoRoomOptions>) => session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'bingo',
    maxSeats: o.maxPlayers,
    optionsId: 'bingo-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(t('waiting.maxPlayers'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      segmented(t('bingo.waiting.02'), bingo.BINGO_TARGET_LINES, o.targetLines, isHost, (v) =>
        setOptions({ targetLines: v }),
      ),
      segmented(t('bingo.waiting.03'), bingo.BINGO_PLACE_SECONDS, o.placeSeconds, isHost, (v) =>
        setOptions({ placeSeconds: v }),
      ),
      segmented(t('bingo.waiting.04'), bingo.BINGO_TURN_SECONDS, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
