import { MIN_PLAYERS, treasure } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { TreasureOptionsView, TreasureSession, TreasureSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: treasure.TREASURE_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

const modeText = (m: treasure.TreasureMode): string =>
  m === 'grid' ? t('treasure.mode.grid') : t('treasure.mode.free');

/** "최대 6명 · 선택 15초 · 자유 위치" */
export function optionsSummary(o: TreasureOptionsView): string {
  return t('treasure.waiting.01', {
    maxPlayers: o.maxPlayers,
    pickSeconds: o.pickSeconds,
    free: modeText(o.mode),
  });
}

/** 보물 찾기 대기실 (treasure.md 8장). 공통 대기실에 옵션(최대 인원, 선택 시간)만 넘긴다 */
export function renderTreasureWaiting(
  session: TreasureSession,
  snap: TreasureSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<treasure.TreasureRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'treasure',
    maxSeats: o.maxPlayers,
    optionsId: 'treasure-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(t('waiting.maxPlayers'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      segmented(t('treasure.waiting.02'), treasure.TREASURE_PICK_SECONDS, o.pickSeconds, isHost, (v) =>
        setOptions({ pickSeconds: v }),
      ),
      segmented(
        t('treasure.waiting.03'),
        treasure.TREASURE_MODES,
        o.mode,
        isHost,
        (v) => setOptions({ mode: v }),
        (v) => modeText(v),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
