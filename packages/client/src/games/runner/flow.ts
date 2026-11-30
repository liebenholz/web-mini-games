import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountRunnerGame } from './game.js';
import { RunnerSession } from './session.js';
import { renderRunnerWaiting } from './waiting.js';

/** 장애물 달리기: 대기 중이면 대기실, 그 밖(시작 카운트다운, 달리기, 결과)은 달리기 화면 */
export const runnerFlow: GameFlow<RunnerSession> = {
  create: (n) => RunnerSession.create(n),
  join: (c, n) => RunnerSession.join(c, n),
  quickMatch: (n) => RunnerSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderRunnerWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountRunnerGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
