import { challenge, MIN_PLAYERS } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { ChallengeOptionsView, ChallengeSession, ChallengeSnapshot } from './session.js';

/** 게임마다 다른 것: 주소 이름과 제한 시간 칸의 설명 */
export interface ChallengeWaitingConfig {
  readonly gameId: string;
  readonly maxPlayers: number;
  readonly limitLabel: string;
}

/** "최대 4명 · 제한 90초" */
export function optionsSummary(o: ChallengeOptionsView): string {
  return `최대 ${o.maxPlayers}명 · 제한 ${o.limitSeconds}초`;
}

/** 챌린지 대기실 (runner.md 3장). 공통 대기실에 옵션(최대 인원, 제한 시간)만 넘긴다 */
export function renderChallengeWaiting(
  session: ChallengeSession,
  snap: ChallengeSnapshot,
  onLeave: () => void,
  cfg: ChallengeWaitingConfig,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const choices = Array.from({ length: cfg.maxPlayers - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i);
  const setOptions = (options: Partial<challenge.ChallengeRoomOptions>) =>
    session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: cfg.gameId,
    maxSeats: o.maxPlayers,
    optionsId: `${cfg.gameId}-options`,
    summary: optionsSummary(o),
    optionControls: [
      segmented('최대 인원', choices, o.maxPlayers, isHost, (v) => setOptions({ maxPlayers: v })),
      segmented(cfg.limitLabel, challenge.CHALLENGE_LIMIT_SECONDS, o.limitSeconds, isHost, (v) =>
        setOptions({ limitSeconds: v }),
      ),
      toggle('빈자리 봇으로 채우기', o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle('비공개 방', o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
