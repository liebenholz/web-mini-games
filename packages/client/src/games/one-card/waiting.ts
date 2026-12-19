import { MAX_PLAYERS, MIN_PLAYERS, TURN_SECONDS_CHOICES, type oneCard } from '@wmg/rules';
import { h } from '../../dom.js';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { OneCardOptionsView, OneCardSession, OneCardSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);

/** "최대 4명 · 턴 30초 · 빈자리 봇" (옵션 요약) */
export function optionsSummary(o: OneCardOptionsView): string {
  return [
    t('oneCard.waiting.01', { maxPlayers: o.maxPlayers }),
    t('oneCard.waiting.02', { turnSeconds: o.turnSeconds }),
    o.fillWithBots ? t('oneCard.waiting.03') : t('oneCard.waiting.04'),
  ].join(' · ');
}

/**
 * 원카드 대기실 (one-card.md 7장, 11장, 시안). 오목 대기실과 같은 틀이고 옵션과 고정 규칙 안내만 다르다.
 */
export function renderOneCardWaiting(
  session: OneCardSession,
  snap: OneCardSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<oneCard.OneCardRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'one-card',
    maxSeats: o.maxPlayers,
    optionsId: 'one-card-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(t('waiting.maxPlayers'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      segmented(t('oneCard.waiting.05'), TURN_SECONDS_CHOICES, o.turnSeconds, isHost, (v) =>
        setOptions({ turnSeconds: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
      // 원카드는 지역마다 규칙이 달라서 이 방의 고정 규칙을 시작 전에 보여 준다 (시안)
      h(
        'div',
        { class: 'fixed-rules', 'data-testid': 'fixed-rules' },
        h('b', {}, t('oneCard.waiting.06')),
        h('span', {}, t('oneCard.waiting.07')),
        h('span', {}, t('oneCard.waiting.08')),
        h('span', {}, t('oneCard.waiting.09')),
      ),
    ],
    onLeave,
  });
}
