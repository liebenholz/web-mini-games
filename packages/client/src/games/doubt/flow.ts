import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountDoubtGame } from './game.js';
import { DoubtSession } from './session.js';
import { renderDoubtWaiting } from './waiting.js';

/** 다우트: 대기 중이면 대기실, 그 밖(시작 카운트다운, 대국, 결과)은 대국 화면 */
export const doubtFlow: GameFlow<DoubtSession> = {
  create: (n) => DoubtSession.create(n),
  join: (c, n) => DoubtSession.join(c, n),
  quickMatch: (n) => DoubtSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderDoubtWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountDoubtGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
