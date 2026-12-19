import { runner } from '@wmg/rules';
import { renderChallengeWaiting } from '../challenge/waiting.js';
import type { RunnerSession, RunnerSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

export { optionsSummary } from '../challenge/waiting.js';

/** 장애물 달리기 대기실 (runner.md 3장). 공통 챌린지 대기실에 이름과 제한 시간 설명만 넘긴다 */
export function renderRunnerWaiting(
  session: RunnerSession,
  snap: RunnerSnapshot,
  onLeave: () => void,
): HTMLElement {
  return renderChallengeWaiting(session, snap, onLeave, {
    gameId: 'runner',
    maxPlayers: runner.RUNNER_MAX_PLAYERS,
    limitLabel: t('runner.waiting.01'),
  });
}
