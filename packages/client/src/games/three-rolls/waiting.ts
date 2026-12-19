import { MIN_PLAYERS, threeRolls } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { ThreeRollsOptionsView, ThreeRollsSession, ThreeRollsSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: threeRolls.THREE_ROLLS_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

const modeLabel = (mode: threeRolls.ThreeRollsMode): string =>
  mode === 'single' ? t('threeRolls.mode.single') : t('threeRolls.mode.survival');

/** "최대 4명 · 단판 · 30초" */
export function optionsSummary(o: ThreeRollsOptionsView): string {
  return t('threeRolls.waiting.01', {
    maxPlayers: o.maxPlayers,
    mode: modeLabel(o.mode),
    roundSeconds: o.roundSeconds,
  });
}

/** 세 번 굴리기 대기실 (three-rolls.md 3장). 공통 대기실에 옵션(모드, 시간, 최대 인원)만 넘긴다 */
export function renderThreeRollsWaiting(
  session: ThreeRollsSession,
  snap: ThreeRollsSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<threeRolls.ThreeRollsRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'three-rolls',
    maxSeats: o.maxPlayers,
    optionsId: 'three-rolls-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        t('threeRolls.waiting.02'),
        ['single', 'survival'] as const,
        o.mode,
        isHost,
        (v) => setOptions({ mode: v }),
        (v) => modeLabel(v),
      ),
      segmented(
        t('threeRolls.waiting.03'),
        threeRolls.THREE_ROLLS_ROUND_SECONDS,
        o.roundSeconds,
        isHost,
        (v) => setOptions({ roundSeconds: v }),
      ),
      segmented(t('waiting.maxPlayers'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
