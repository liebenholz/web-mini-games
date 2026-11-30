import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountTowerGame } from './game.js';
import { TowerSession } from './session.js';
import { renderTowerWaiting } from './waiting.js';

/** 탑 쌓기: 대기 중이면 대기실, 그 밖(시작 카운트다운, 쌓기, 결과)은 탑 화면 */
export const towerFlow: GameFlow<TowerSession> = {
  create: (n) => TowerSession.create(n),
  join: (c, n) => TowerSession.join(c, n),
  quickMatch: (n) => TowerSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderTowerWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountTowerGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
