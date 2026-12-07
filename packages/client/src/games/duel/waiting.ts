import { duel } from '@wmg/rules';
import { segmented, toggle } from '../../screens/waitingParts.js';
import { renderWaitingShell } from '../../screens/waitingShell.js';
import type { DuelOptionsView, DuelSession, DuelSnapshot } from './session.js';

const PLAYER_CHOICES = Array.from(
  { length: duel.DUEL_MAX_PLAYERS - duel.DUEL_MIN_PLAYERS + 1 },
  (_, i) => duel.DUEL_MIN_PLAYERS + i,
);

const BODY_NAMES: Record<duel.DuelBody, string> = { 25: '작게', 40: '보통', 60: '크게' };

/** "최대 4명 · 자유 위치 · 몸 보통 · 30초" / "최대 4명 · 9×9 · 30초" */
export function optionsSummary(o: DuelOptionsView): string {
  const where = o.mode === 'free' ? `자유 위치 · 몸 ${BODY_NAMES[o.body]}` : `${o.boardSize}×${o.boardSize}`;
  return `최대 ${o.maxPlayers}명 · ${where} · ${o.roundSeconds}초`;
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
        '판 방식 · 자유 위치는 판 위 아무 곳에 서요',
        duel.DUEL_MODES,
        o.mode,
        isHost,
        (v) => setOptions({ mode: v }),
        (v) => (v === 'free' ? '자유 위치' : '칸'),
      ),
      o.mode === 'free'
        ? segmented(
            '몸 크기 · 클수록 사선에 잘 맞아요',
            duel.DUEL_BODIES,
            o.body,
            isHost,
            (v) => setOptions({ body: v }),
            (v) => BODY_NAMES[v],
          )
        : segmented(
            '판 크기',
            duel.DUEL_BOARD_SIZES,
            o.boardSize,
            isHost,
            (v) => setOptions({ boardSize: v }),
            (v) => `${v}×${v}`,
          ),
      segmented('라운드 시간(초)', duel.DUEL_ROUND_SECONDS, o.roundSeconds, isHost, (v) =>
        setOptions({ roundSeconds: v }),
      ),
      segmented('라운드 상한 · 닿으면 남은 사람이 공동 1위', duel.DUEL_MAX_ROUNDS, o.maxRounds, isHost, (v) =>
        setOptions({ maxRounds: v }),
      ),
      segmented('최대 인원 · 3명 이상을 권해요', PLAYER_CHOICES, o.maxPlayers, isHost, (v) =>
        setOptions({ maxPlayers: v }),
      ),
      toggle('빈자리 봇으로 채우기', o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
      toggle('비공개 방', o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
    ],
    onLeave,
  });
}
