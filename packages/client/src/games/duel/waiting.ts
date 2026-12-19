import { duel } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { DuelOptionsView, DuelSession, DuelSnapshot } from './session.js';
import { t } from '../../i18n/t.js';

const PLAYER_CHOICES = Array.from(
  { length: duel.DUEL_MAX_PLAYERS - duel.DUEL_MIN_PLAYERS + 1 },
  (_, i) => duel.DUEL_MIN_PLAYERS + i,
);

const bodyName = (b: duel.DuelBody): string =>
  b === 25 ? t('duel.body.25') : b === 40 ? t('duel.body.40') : t('duel.body.60');

/** "최대 4명 · 자유 위치 · 몸 보통 · 30초" / "최대 4명 · 9×9 · 30초" */
export function optionsSummary(o: DuelOptionsView): string {
  const where =
    o.mode === 'free' ? t('duel.waiting.01', { body: bodyName(o.body) }) : `${o.boardSize}×${o.boardSize}`;
  return t('duel.waiting.02', { maxPlayers: o.maxPlayers, where, roundSeconds: o.roundSeconds });
}

/** 사선 결투 대기실 (duel.md 3장). 공통 대기실에 옵션(판 크기, 시간, 라운드 상한, 최대 인원)만 넘긴다 */
export function renderDuelWaiting(
  session: DuelSession,
  snap: DuelSnapshot,
  onLeave: () => void,
): HTMLElement {
  const { view, me } = snap;
  const o = view.options;
  const isHost = view.hostId === me;
  const setOptions = (options: Partial<duel.DuelRoomOptions>) => session.send('set_options', { options });
  return renderWaitingShell({
    session,
    me,
    role: snap.role,
    roomCode: view.roomCode,
    hostId: view.hostId,
    players: view.players,
    fillWithBots: o.fillWithBots,
    gameId: 'duel',
    maxSeats: o.maxPlayers,
    optionsId: 'duel-options',
    summary: optionsSummary(o),
    optionControls: [
      segmented(
        t('duel.waiting.03'),
        duel.DUEL_MODES,
        o.mode,
        isHost,
        (v) => setOptions({ mode: v }),
        (v) => (v === 'free' ? t('duel.waiting.04') : t('duel.waiting.05')),
      ),
      o.mode === 'free'
        ? segmented(
            t('duel.waiting.06'),
            duel.DUEL_BODIES,
            o.body,
            isHost,
            (v) => setOptions({ body: v }),
            (v) => bodyName(v),
          )
        : segmented(
            t('duel.waiting.07'),
            duel.DUEL_BOARD_SIZES,
            o.boardSize,
            isHost,
            (v) => setOptions({ boardSize: v }),
            (v) => `${v}×${v}`,
          ),
      segmented(t('duel.waiting.08'), duel.DUEL_ROUND_SECONDS, o.roundSeconds, isHost, (v) =>
        setOptions({ roundSeconds: v }),
      ),
      segmented(t('duel.waiting.09'), duel.DUEL_MAX_ROUNDS, o.maxRounds, isHost, (v) =>
        setOptions({ maxRounds: v }),
      ),
      segmented(t('duel.waiting.10'), PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
