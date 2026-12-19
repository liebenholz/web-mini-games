import { reversi, TURN_SECONDS_CHOICES } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { ReversiOptionsView, ReversiSession, ReversiSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const blackLabel = (p: reversi.BlackPolicy): string =>
  p === 'host' ? t('board.policy.host') : p === 'guest' ? t('board.policy.guest') : t('board.policy.random');

/** "흑(선): 무작위 · 턴 30초" (옵션 요약) */
export function optionsSummary(o: ReversiOptionsView): string {
  return t('reversi.waiting.summary', { who: blackLabel(o.blackPolicy), seconds: o.turnSeconds });
}

/** 리버시 대기실 (reversi.md 6장). 공통 대기실에 옵션(흑 정하기, 턴 시간)만 넘긴다 */
export function renderReversiWaiting(
  session: ReversiSession,
  snap: ReversiSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<reversi.ReversiRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'reversi',
    maxSeats: reversi.REVERSI_PLAYERS,
    optionsId: 'reversi-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        t('reversi.waiting.01'),
        reversi.BLACK_POLICIES,
        o.blackPolicy,
        isHost,
        (v) => setOptions({ blackPolicy: v }),
        (v) => blackLabel(v),
      ),
      segmented(t('reversi.waiting.02'), TURN_SECONDS_CHOICES, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
