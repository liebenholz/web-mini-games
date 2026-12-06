import { highlow } from '@wmg/rules';
import { renderChallengeWaiting } from '../challenge/waiting.js';
import type { HighlowSession, HighlowSnapshot } from './session.js';

/** 높낮이 맞히기 대기실 (highlow.md 3장). 공통 챌린지 대기실에 이름과 선택지만 넘긴다 */
export function renderHighlowWaiting(
  session: HighlowSession,
  snap: HighlowSnapshot,
  onLeave: () => void,
): HTMLElement {
  return renderChallengeWaiting(session, snap, onLeave, {
    gameId: 'highlow',
    maxPlayers: highlow.HIGHLOW_MAX_PLAYERS,
    limitLabel: '라운드 시간(초) · 끝나면 그때까지의 기록이 정해져요',
    limitChoices: highlow.HIGHLOW_LIMIT_SECONDS,
    roundChoices: highlow.HIGHLOW_ROUNDS,
    roundsLabel: '라운드 수 · 여러 라운드는 최장 연속의 합으로 비교',
  });
}
