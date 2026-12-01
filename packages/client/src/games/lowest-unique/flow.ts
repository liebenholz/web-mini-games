import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountLowestUniqueGame } from './game.js';
import { LowestUniqueSession } from './session.js';
import { renderLowestUniqueWaiting } from './waiting.js';

/** 홀로 작은 수: 대기 중이면 대기실, 그 밖(시작 카운트다운, 대국, 결과)은 대국 화면 */
export const lowestUniqueFlow: GameFlow<LowestUniqueSession> = {
  create: (n) => LowestUniqueSession.create(n),
  join: (c, n) => LowestUniqueSession.join(c, n),
  quickMatch: (n) => LowestUniqueSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderLowestUniqueWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountLowestUniqueGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
