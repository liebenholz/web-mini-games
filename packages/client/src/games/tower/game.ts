import { mountChallengeGame } from '../challenge/game.js';
import { towerAdapter } from './run.js';
import type { TowerSession } from './session.js';

/** 탑 쌓기 화면 (tower.md 7장). 화면 틀은 챌린지 공통이고, 쌓기 진행과 그리기만 탑 쌓기 것이다 */
export function mountTowerGame(root: HTMLElement, session: TowerSession, onExit: () => void): () => void {
  return mountChallengeGame(root, session, onExit, towerAdapter);
}
