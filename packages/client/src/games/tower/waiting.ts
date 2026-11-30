import { tower } from '@wmg/rules';
import { renderChallengeWaiting } from '../challenge/waiting.js';
import type { TowerSession, TowerSnapshot } from './session.js';

/** 탑 쌓기 대기실 (tower.md 3장). 공통 챌린지 대기실에 이름과 제한 시간 설명만 넘긴다 */
export function renderTowerWaiting(
  session: TowerSession,
  snap: TowerSnapshot,
  onLeave: () => void,
): HTMLElement {
  return renderChallengeWaiting(session, snap, onLeave, {
    gameId: 'tower',
    maxPlayers: tower.TOWER_MAX_PLAYERS,
    limitLabel: '제한 시간(초) · 끝나면 그때까지 쌓은 층이 기록돼요',
  });
}
