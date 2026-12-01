import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountThreeRollsGame } from './game.js';
import { ThreeRollsSession } from './session.js';
import { renderThreeRollsWaiting } from './waiting.js';

/** 세 번 굴리기: 대기 중이면 대기실, 그 밖(시작 카운트다운, 대국, 결과)은 대국 화면 */
export const threeRollsFlow: GameFlow<ThreeRollsSession> = {
  create: (n) => ThreeRollsSession.create(n),
  join: (c, n) => ThreeRollsSession.join(c, n),
  quickMatch: (n) => ThreeRollsSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderThreeRollsWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountThreeRollsGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
