import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountHighlowGame } from './game.js';
import { HighlowSession } from './session.js';
import { renderHighlowWaiting } from './waiting.js';

/** 높낮이 맞히기: 대기 중이면 대기실, 그 밖(카운트다운, 진행, 라운드 결과, 결과)은 게임 화면 */
export const highlowFlow: GameFlow<HighlowSession> = {
  create: (n) => HighlowSession.create(n),
  join: (c, n) => HighlowSession.join(c, n),
  quickMatch: (n) => HighlowSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderHighlowWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountHighlowGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
