import { gomoku, TURN_SECONDS_CHOICES } from '@wmg/rules';
import { h } from '../../dom.js';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { GomokuOptionsView, GomokuSession, GomokuSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const blackLabel = (p: gomoku.BlackPolicy): string =>
  p === 'host' ? t('board.policy.host') : p === 'guest' ? t('board.policy.guest') : t('board.policy.random');

/** "흑(선): 무작위 · 금수 3-3·4-4·장목 · 턴 30초" (옵션 요약, 시안 1-a) */
export function optionsSummary(o: GomokuOptionsView): string {
  const forbidden = [
    o.forbidDoubleThree && '3-3',
    o.forbidDoubleFour && '4-4',
    o.forbidOverline && t('gomoku.waiting.01'),
  ].filter(Boolean);
  const rules =
    forbidden.length > 0 ? t('gomoku.waiting.02', { join: forbidden.join('·') }) : t('gomoku.waiting.03');
  return t('gomoku.waiting.summary', { who: blackLabel(o.blackPolicy), rules, seconds: o.turnSeconds });
}

/**
 * 오목 대기실 (gomoku.md 8장). 옵션은 같은 화면 아래에 있다.
 * 처음 보이는 곳에는 현재 옵션 요약과 "아래로 내려 방 옵션 바꾸기"를 두고, 누르면 옵션으로 스크롤한다.
 * 넓은 화면에서는 참가자와 옵션이 좌우로 나란히 보인다.
 */
export function renderGomokuWaiting(
  session: GomokuSession,
  snap: GomokuSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<gomoku.GomokuRoomOptions>) => session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'gomoku',
    maxSeats: gomoku.GOMOKU_PLAYERS,
    optionsId: 'gomoku-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        t('gomoku.waiting.04'),
        gomoku.BLACK_POLICIES,
        o.blackPolicy,
        isHost,
        (v) => setOptions({ blackPolicy: v }),
        (v) => blackLabel(v),
      ),
      h(
        'div',
        { class: 'option-group', role: 'group', 'aria-labelledby': 'forbid-title' },
        h('span', { class: 'label', id: 'forbid-title' }, t('gomoku.waiting.05')),
        toggle(t('gomoku.waiting.06'), o.forbidDoubleThree, isHost, (v) =>
          setOptions({ forbidDoubleThree: v }),
        ),
        toggle(t('gomoku.waiting.07'), o.forbidDoubleFour, isHost, (v) =>
          setOptions({ forbidDoubleFour: v }),
        ),
        toggle(t('gomoku.waiting.08'), o.forbidOverline, isHost, (v) => setOptions({ forbidOverline: v })),
        h('p', { class: 'hint' }, t('gomoku.waiting.09')),
      ),
      segmented(t('gomoku.waiting.10'), TURN_SECONDS_CHOICES, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
