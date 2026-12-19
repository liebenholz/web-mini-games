import { bulls } from '@wmg/rules';
import { h } from '../../dom.js';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { BullsOptionsView, BullsSession, BullsSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const attemptsLabel = (n: bulls.MaxAttempts) => (n === 0 ? t('bullsAndCows.waiting.01') : String(n));

/** "3자리 · 시도 10번 · 턴 60초" (옵션 요약) */
export function optionsSummary(o: BullsOptionsView): string {
  return [
    t('bullsAndCows.waiting.02', { digits: o.digits }),
    o.maxAttempts === 0
      ? t('bullsAndCows.waiting.03')
      : t('bullsAndCows.waiting.04', { maxAttempts: o.maxAttempts }),
    t('bullsAndCows.waiting.05', { turnSeconds: o.turnSeconds }),
  ].join(' · ');
}

/**
 * 숫자야구 대기실 (bulls-and-cows.md 4장, 8장, 시안 2). 다른 게임 대기실과 같은 틀이고 옵션과 규칙 안내만 다르다.
 */
export function renderBullsWaiting(
  session: BullsSession,
  snap: BullsSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<bulls.BullsRoomOptions>) => session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'bulls-and-cows',
    maxSeats: bulls.BULLS_PLAYERS,
    optionsId: 'bulls-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        t('bullsAndCows.waiting.06'),
        bulls.DIGIT_CHOICES,
        o.digits,
        isHost,
        (v) => setOptions({ digits: v }),
        (v) => t('bullsAndCows.waiting.07', { v }),
      ),
      segmented(
        t('bullsAndCows.waiting.08'),
        bulls.MAX_ATTEMPT_CHOICES,
        o.maxAttempts,
        isHost,
        (v) => setOptions({ maxAttempts: v }),
        attemptsLabel,
      ),
      segmented(t('bullsAndCows.waiting.09'), bulls.BULLS_TURN_SECONDS_CHOICES, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
      h(
        'div',
        { class: 'fixed-rules', 'data-testid': 'fixed-rules' },
        h('b', {}, t('bullsAndCows.waiting.10')),
        h('span', {}, t('bullsAndCows.waiting.11')),
        h('span', {}, t('bullsAndCows.waiting.12')),
        h('span', {}, t('bullsAndCows.waiting.13')),
        h('span', {}, t('bullsAndCows.waiting.14')),
      ),
    ],
    onLeave,
  });
}
