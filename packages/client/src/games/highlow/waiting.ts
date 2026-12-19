import { highlow } from '@wmg/rules';
import { renderChallengeWaiting } from '../challenge/waiting.js';
import type { HighlowSession, HighlowSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

/** 높낮이 맞히기 대기실 (highlow.md 3장). 공통 챌린지 대기실에 이름과 선택지만 넘긴다 */
export function renderHighlowWaiting(
  session: HighlowSession,
  snap: HighlowSnapshot,
  onLeave: () => void,
): HTMLElement {
  return renderChallengeWaiting(session, snap, onLeave, {
    gameId: 'highlow',
    maxPlayers: highlow.HIGHLOW_MAX_PLAYERS,
    limitLabel: t('highlow.waiting.01'),
    limitChoices: highlow.HIGHLOW_LIMIT_SECONDS,
    roundChoices: highlow.HIGHLOW_ROUNDS,
    roundsLabel: t('highlow.waiting.02'),
  });
}
