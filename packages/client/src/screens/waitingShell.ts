import { h, svg } from '../dom.js';
import { icons } from '../icons.js';
import { invitePath } from '../routes.js';
import { confirmKick, copy, roomCodeView, seatItem } from './waitingParts.js';
import { t } from '../i18n/t.js';
import { reduceMotion } from '../prefs.js';

/** 대기실 틀이 보는 참가자 값 (게임마다 공유 상태에서 같은 이름으로 온다) */
export interface WaitingPlayer {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
}

/** 대기실에서 보내는 공통 메시지 */
export interface WaitingSender {
  send(type: 'set_ready', payload: { ready: boolean }): void;
  send(type: 'start_game' | 'add_bot', payload: Record<string, never>): void;
  send(type: 'remove_bot' | 'kick_player', payload: { playerId: string }): void;
}

export interface WaitingShell {
  readonly session: WaitingSender;
  readonly me: string;
  readonly role: 'player' | 'spectator';
  readonly roomCode: string;
  readonly hostId: string;
  readonly players: readonly WaitingPlayer[];
  readonly fillWithBots: boolean;
  /** 주소에 쓰는 게임 이름 (초대 링크) */
  readonly gameId: string;
  /** 앉을 수 있는 자리 수 */
  readonly maxSeats: number;
  /** 옵션 칸 id (요약을 누르면 이리로 스크롤) */
  readonly optionsId: string;
  /** 처음 보이는 곳의 옵션 한 줄 요약 */
  readonly summary: string;
  /** 게임 옵션 조작들. 방장이 아니면 각 조작이 스스로 잠긴다 */
  readonly optionControls: readonly (HTMLElement | null)[];
  readonly onLeave: () => void;
}

/**
 * 게임 공통 대기실 (ADR 0003). 좌석, 방 코드·초대 링크, 옵션 요약, 준비·시작은 같고
 * 게임은 옵션 조작과 요약만 넘긴다. 넓은 화면에서는 참가자와 옵션이 좌우로 나란히 보인다
 */
export function renderWaitingShell(w: WaitingShell): HTMLElement {
  const { session, me } = w;
  const isHost = w.hostId === me;
  const self = w.players.find((p) => p.id === me);
  const seated = w.players.filter((p) => !p.spectator);
  const humansNotReady = seated.filter((p) => !p.isBot && !p.isHost && !p.ready);

  const seats = h('ul', { class: 'seats', 'aria-label': t('waiting.seats') });
  seated.forEach((p, i) => {
    const onKick =
      isHost && !p.isBot && p.id !== me
        ? (trigger: HTMLElement) =>
            confirmKick(p.nickname, trigger, () => session.send('kick_player', { playerId: p.id }))
        : null;
    seats.append(
      seatItem(p, i, me, isHost && p.isBot, () => session.send('remove_bot', { playerId: p.id }), onKick),
    );
  });
  for (let i = seated.length; i < w.maxSeats; i += 1) {
    if (isHost && i === seated.length) {
      const add = h(
        'button',
        { class: 'btn btn-soft', type: 'button' },
        svg(icons.plus),
        t('waiting.addBot'),
      );
      add.addEventListener('click', () => session.send('add_bot', {}));
      seats.append(h('li', { class: 'seat empty' }, add));
    } else {
      seats.append(
        h('li', { class: 'seat empty' }, w.fillWithBots ? t('waiting.emptyFill') : t('waiting.empty')),
      );
    }
  }

  const copyCode = h('button', { class: 'btn', type: 'button' }, svg(icons.copy), t('waiting.copyCode'));
  copyCode.addEventListener('click', () => void copy(w.roomCode, t('waiting.codeCopied')));
  const copyLink = h(
    'button',
    { class: 'btn btn-primary', type: 'button' },
    svg(icons.link),
    t('waiting.copyLink'),
  );
  copyLink.addEventListener(
    'click',
    () => void copy(`${location.origin}${invitePath({ id: w.gameId }, w.roomCode)}`, t('waiting.linkCopied')),
  );
  const back = h('button', { class: 'btn btn-ghost', type: 'button' }, svg(icons.back), t('waiting.leave'));
  back.addEventListener('click', w.onLeave);

  const options = h(
    'section',
    { class: 'card options', id: w.optionsId, 'aria-labelledby': 'options-title' },
    h(
      'div',
      { class: 'section-head' },
      h('h2', { id: 'options-title' }, t('waiting.options')),
      !isHost ? h('span', { class: 'hint' }, t('waiting.hostOnly')) : null,
    ),
    ...w.optionControls,
  );

  // 처음 보이는 곳의 옵션 요약 (누르면 옵션으로)
  const summary = h(
    'button',
    { class: 'options-summary', type: 'button', 'data-testid': 'options-summary' },
    h('span', {}, w.summary),
    h(
      'span',
      { class: 'options-jump' },
      svg(icons.chevronDown),
      isHost ? t('waiting.jumpHost') : t('waiting.jumpGuest'),
    ),
  );
  summary.addEventListener('click', () => {
    options.scrollIntoView({
      behavior: reduceMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
    options.querySelector<HTMLElement>('button:not(:disabled)')?.focus({ preventScroll: true });
  });

  let action: HTMLElement;
  if (w.role === 'spectator' || self?.spectator) {
    action = h('p', { class: 'muted' }, t('waiting.spectating'));
  } else if (isHost) {
    const count = w.fillWithBots ? w.maxSeats : seated.length;
    const start = h(
      'button',
      {
        class: 'btn btn-primary btn-block',
        type: 'button',
        disabled: humansNotReady.length > 0 || count < 2,
      },
      t('waiting.start'),
    );
    start.addEventListener('click', () => session.send('start_game', {}));
    const note =
      humansNotReady.length > 0
        ? t('waiting.waitingFor', { names: humansNotReady.map((p) => p.nickname).join(', ') })
        : count < 2
          ? w.maxSeats === 2
            ? t('waiting.needTwo')
            : t('waiting.needTwoPlus')
          : seated.length < w.maxSeats
            ? t('waiting.botsFillSome')
            : t('waiting.allReady');
    action = h('div', { class: 'dock-inner' }, h('p', { class: 'hint' }, note), start);
  } else {
    const ready = Boolean(self?.ready);
    const btn = h(
      'button',
      { class: `btn btn-block ${ready ? '' : 'btn-primary'}`, type: 'button' },
      ready ? t('waiting.readyCancel') : t('waiting.readyDone'),
    );
    btn.addEventListener('click', () => session.send('set_ready', { ready: !ready }));
    action = h(
      'div',
      { class: 'dock-inner' },
      h('p', { class: 'hint' }, ready ? t('waiting.waitHost') : t('waiting.pressReady')),
      btn,
    );
  }

  return h(
    'div',
    { class: 'dock-shell' },
    h(
      'div',
      { class: 'dock-scroll' },
      h(
        'main',
        { class: 'page' },
        h('div', { class: 'topbar' }, back),
        h(
          'section',
          { class: 'room-code', 'aria-label': t('waiting.codeLabel') },
          h('div', {}, h('span', { class: 'label' }, t('waiting.codeLabel')), roomCodeView(w.roomCode)),
          h('div', { class: 'actions-inline' }, copyCode, copyLink),
        ),
        h(
          'div',
          { class: 'waiting-grid' },
          h(
            'section',
            { class: 'card', 'aria-labelledby': 'seats-title' },
            h(
              'div',
              { class: 'section-head' },
              h('h2', { id: 'seats-title' }, t('waiting.players')),
              h('span', { class: 'hint' }, `${seated.length} / ${w.maxSeats}`),
            ),
            seats,
            summary,
          ),
          options,
        ),
      ),
    ),
    h('div', { class: 'dock' }, action),
  );
}
