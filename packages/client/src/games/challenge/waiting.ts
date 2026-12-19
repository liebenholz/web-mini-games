import { challenge, MIN_PLAYERS } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { ChallengeOptionsView, ChallengeSession, ChallengeSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

/** 게임마다 다른 것: 주소 이름과 제한 시간 칸의 설명 */
export interface ChallengeWaitingConfig {
  readonly gameId: string;
  readonly maxPlayers: number;
  readonly limitLabel: string;
  /** 제한 시간 선택지 (기본 60/90/120초) */
  readonly limitChoices?: readonly number[];
  /** 라운드 수 선택지. 없으면 라운드 칸을 보여 주지 않는다 (한 판 = 한 번) */
  readonly roundChoices?: readonly number[];
  readonly roundsLabel?: string;
}

/** "최대 4명 · 제한 90초" */
export function optionsSummary(o: ChallengeOptionsView, showRounds = false): string {
  return showRounds
    ? t('challenge.options.summaryRounds', { max: o.maxPlayers, seconds: o.limitSeconds, rounds: o.rounds })
    : t('challenge.options.summary', { max: o.maxPlayers, seconds: o.limitSeconds });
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
    summary: optionsSummary(o, Boolean(cfg.roundChoices)),
    optionControls: [
      segmented(t('waiting.maxPlayers'), choices, o.maxPlayers, isHost, (v) => setOptions({ maxPlayers: v })),
      segmented(
        cfg.limitLabel,
        cfg.limitChoices ?? challenge.CHALLENGE_LIMIT_SECONDS,
        o.limitSeconds,
        isHost,
        (v) => setOptions({ limitSeconds: v }),
      ),
      ...(cfg.roundChoices
        ? [
            segmented(cfg.roundsLabel ?? t('challenge.waiting.01'), cfg.roundChoices, o.rounds, isHost, (v) =>
              setOptions({ rounds: v }),
            ),
          ]
        : []),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
