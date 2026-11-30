import { mountChallengeGame } from '../challenge/game.js';
import type { RunnerSession } from './session.js';
import { runnerAdapter } from './run.js';

/** 장애물 달리기 화면 (runner.md 7장). 화면 틀은 챌린지 공통이고, 달리기 진행과 그리기만 러너 것이다 */
export function mountRunnerGame(root: HTMLElement, session: RunnerSession, onExit: () => void): () => void {
  return mountChallengeGame(root, session, onExit, runnerAdapter);
}
