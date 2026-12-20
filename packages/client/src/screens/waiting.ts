import { MAX_PLAYERS, MIN_PLAYERS, TURN_SECONDS_CHOICES, type RoomOptions } from '@wmg/rules';
import { h, svg } from '../dom.js';
import { icons } from '../icons.js';
import type { Session, SessionSnapshot } from '../net.js';
import { invitePath } from '../routes.js';
import { confirmKick, copy, roomCodeView, seatItem, segmented, toggle } from './waitingParts.js';
import { t } from '../i18n/t.js';

function inviteUrl(code: string): string {
  return `${location.origin}${invitePath({ id: 'liars-dice' }, code)}`;
}

/** 대기실 (명세 8장): 좌석, 준비, 옵션(방장만), 코드·링크 복사, 봇 추가, 시작 */
export function renderWaiting(session: Session, snap: SessionSnapshot, onLeave: () => void): HTMLElement {
  const { view, me } = snap;
  const isHost = view.hostId === me;
  const self = view.players.find((p) => p.id === me);
  const seated = view.players.filter((p) => !p.spectator).sort((a, b) => a.seat - b.seat);
  const humansNotReady = seated.filter((p) => !p.isBot && !p.isHost && !p.ready);
  const setOptions = (options: Partial<RoomOptions>) => session.send('set_options', { options });

  const seats = h('ul', { class: 'seats', 'aria-label': t('waiting.seats') });
  seated.forEach((p, i) => {
    const kickable = isHost && !p.isBot && p.id !== me;
    const onKick = kickable
      ? (trigger: HTMLElement) =>
          confirmKick(p.nickname, trigger, () => session.send('kick_player', { playerId: p.id }))
      : null;
    seats.append(
      seatItem(p, i, me, isHost && p.isBot, () => session.send('remove_bot', { playerId: p.id }), onKick),
    );
  });
  for (let i = seated.length; i < view.options.maxPlayers; i += 1) {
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
        h(
          'li',
          { class: 'seat empty' },
          view.options.fillWithBots ? t('waiting.emptyFill') : t('waiting.empty'),
        ),
      );
    }
  }

  const copyCode = h('button', { class: 'btn', type: 'button' }, svg(icons.copy), t('waiting.copyCode'));
  copyCode.addEventListener('click', () => void copy(view.roomCode, t('waiting.codeCopied')));
  const copyLink = h(
    'button',
    { class: 'btn btn-primary', type: 'button' },
    svg(icons.link),
    t('waiting.copyLink'),
  );
  copyLink.addEventListener('click', () => void copy(inviteUrl(view.roomCode), t('waiting.linkCopied')));

  const back = h('button', { class: 'btn btn-ghost', type: 'button' }, svg(icons.back), t('waiting.leave'));
  back.addEventListener('click', onLeave);

  const o = view.options;
  const options = h(
    'section',
    { class: 'card options', 'aria-labelledby': 'options-title' },
    h(
      'div',
      { class: 'section-head' },
      h('h2', { id: 'options-title' }, t('waiting.options')),
      !isHost ? h('span', { class: 'hint' }, t('waiting.hostOnly')) : null,
    ),
    segmented(t('waiting.maxPlayers'), range(MIN_PLAYERS, MAX_PLAYERS), o.maxPlayers, isHost, (v) =>
      setOptions({ maxPlayers: v }),
    ),
    segmented(t('waiting.turnSeconds'), TURN_SECONDS_CHOICES, o.turnSeconds, isHost, (v) =>
      setOptions({ turnSeconds: v }),
    ),
    segmented(t('waiting.startingDice'), range(3, 5), o.startingDice, isHost, (v) =>
      setOptions({ startingDice: v }),
    ),
    toggle(t('waiting.fillBots'), o.fillWithBots, isHost, (v) => setOptions({ fillWithBots: v })),
    toggle(t('waiting.private'), o.isPrivate, isHost, (v) => setOptions({ isPrivate: v })),
  );

  let action: HTMLElement;
  if (snap.role === 'spectator' || self?.spectator) {
    action = h('p', { class: 'muted' }, t('waiting.spectating'));
  } else if (isHost) {
    const count = o.fillWithBots ? o.maxPlayers : seated.length;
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
          ? t('waiting.needMin')
          : o.fillWithBots && seated.length < o.maxPlayers
            ? t('waiting.botsFillCount', { count: o.maxPlayers - seated.length })
            : null;
    action = h('div', { class: 'dock-inner' }, note ? h('p', { class: 'hint' }, note) : null, start);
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
          h('div', {}, h('span', { class: 'label' }, t('waiting.codeLabel')), roomCodeView(view.roomCode)),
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
              h('span', { class: 'hint' }, `${seated.length} / ${o.maxPlayers}`),
            ),
            seats,
          ),
          options,
        ),
      ),
    ),
    h('div', { class: 'dock' }, action),
  );
}

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}
