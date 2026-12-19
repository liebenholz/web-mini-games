import { MIN_PLAYERS, balloon } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { BalloonOptionsView, BalloonSession, BalloonSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: balloon.BALLOON_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

/** "최대 6명 · 턴 15초" */
export function optionsSummary(o: BalloonOptionsView): string {
  return t('balloon.opt.summary', { max: o.maxPlayers, sec: o.turnSeconds });
}

/** 풍선 대기실 (balloon.md 8장). 공통 대기실에 옵션(최대 인원, 턴 시간)만 넘긴다 */
export function renderBalloonWaiting(
  session: BalloonSession,
  snap: BalloonSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<balloon.BalloonRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'balloon',
    maxSeats: o.maxPlayers,
    optionsId: 'balloon-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(t('waiting.maxPlayers'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      segmented(t('balloon.opt.turn'), balloon.BALLOON_TURN_SECONDS, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
