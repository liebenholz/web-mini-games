import { MIN_PLAYERS, threeRolls } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { ThreeRollsOptionsView, ThreeRollsSession, ThreeRollsSnapshot } from './session.js';

const PLAYER_CHOICES = Array.from(
  { length: threeRolls.THREE_ROLLS_MAX_PLAYERS - MIN_PLAYERS + 1 },
  (_, i) => MIN_PLAYERS + i,
);

const MODE_LABEL: Record<threeRolls.ThreeRollsMode, string> = { single: '단판', survival: '서바이벌' };

/** "최대 4명 · 단판 · 30초" */
export function optionsSummary(o: ThreeRollsOptionsView): string {
  return `최대 ${o.maxPlayers}명 · ${MODE_LABEL[o.mode]} · ${o.roundSeconds}초`;
}

/** 세 번 굴리기 대기실 (three-rolls.md 3장). 공통 대기실에 옵션(모드, 시간, 최대 인원)만 넘긴다 */
export function renderThreeRollsWaiting(
  session: ThreeRollsSession,
  snap: ThreeRollsSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<threeRolls.ThreeRollsRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'three-rolls',
    maxSeats: o.maxPlayers,
    optionsId: 'three-rolls-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        '모드 · 서바이벌은 매 라운드 가장 낮은 합이 탈락',
        ['single', 'survival'] as const,
        o.mode,
        isHost,
        (v) => setOptions({ mode: v }),
        (v) => MODE_LABEL[v],
      ),
      segmented('라운드 시간(초)', threeRolls.THREE_ROLLS_ROUND_SECONDS, o.roundSeconds, isHost, (v) =>
        setOptions({ roundSeconds: v }),
      ),
      segmented('최대 인원', PLAYER_CHOICES, o.maxPlayers, isHost, (v) => setOptions({ maxPlayers: v })),
      toggle('빈자리 봇으로 채우기', o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle('비공개 방', o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
