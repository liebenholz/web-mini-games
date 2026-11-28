import { h, mount } from '../../dom.js';
import type { GameFlow } from '../flow.js';
import { mountBingoGame } from './game.js';
import { BingoSession } from './session.js';
import { renderBingoWaiting } from './waiting.js';

/** 빙고: 대기 중이면 대기실, 그 밖(시작 카운트다운, 배치, 대국, 결과)은 대국 화면 */
export const bingoFlow: GameFlow<BingoSession> = {
  create: (n) => BingoSession.create(n),
  join: (c, n) => BingoSession.join(c, n),
  quickMatch: (n) => BingoSession.quickMatch(n),
  mount(session, { exit }) {
    let screen: 'waiting' | 'game' | null = null;
    let teardown: (() => void) | null = null;
    const off = session.subscribe((snap) => {
      if (snap.view.phase === 'WAITING') {
        teardown?.();
        teardown = null;
        screen = 'waiting';
        mount(renderBingoWaiting(session, snap, exit));
      } else if (screen !== 'game') {
        teardown?.();
        screen = 'game';
        const root = h('div');
        mount(root);
        teardown = mountBingoGame(root, session, exit);
      }
    });
    return () => {
      off();
      teardown?.();
      teardown = null;
    };
  },
};
