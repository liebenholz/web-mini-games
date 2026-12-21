import { NICKNAME_MAX, normalizeNickname, normalizeRoomCode } from '@wmg/rules';
import { h, svg } from '../dom.js';
import type { GameInfo } from '../games/registry.js';
import { boardStonesSvg, cardTileSvg, dieSvg, icons, textTileSvg } from '../icons.js';
import type { GameSession } from '../games/flow.js';
import { describeError, JoinError } from '../joinErrors.js';
import { saveNickname, savedNickname } from '../identity.js';
import { rulesButton } from './rulesSheet.js';
import { NICKNAME_SAVED_EVENT, settingsButton } from './settingsSheet.js';
import type { Locale } from '../i18n/locale.js';
import { t } from '../i18n/t.js';

export interface LobbyActions {
  create(nickname: string): Promise<GameSession>;
  join(code: string, nickname: string): Promise<GameSession>;
  quickMatch(nickname: string): Promise<GameSession>;
  entered(session: GameSession): void;
  /** 메인(게임 목록)으로 */
  back(): void;
}

/** 게임 로비: 닉네임(모든 게임 공용), 방 만들기, 코드로 입장, 랜덤 매칭 (명세 8장, ADR 0002) */
export function renderLobby(
  game: GameInfo,
  actions: LobbyActions,
  inviteCode: string | null = null,
  notice: string | null = null,
  onChooseLocale?: (locale: Locale) => void,
): HTMLElement {
  const nickInput = h('input', {
    class: 'input',
    id: 'nickname',
    name: 'nickname',
    autocomplete: 'nickname',
    maxlength: NICKNAME_MAX,
    placeholder: t('lobby.nicknamePlaceholder'),
    value: savedNickname(),
    required: true,
  });
  // 설정 시트에서 닉네임을 저장하면 이 칸도 따라 바꾼다 (로비가 사라지면 듣기를 멈춘다)
  const onNicknameSaved = (e: Event) => {
    if (!nickInput.isConnected) return window.removeEventListener(NICKNAME_SAVED_EVENT, onNicknameSaved);
    nickInput.value = String((e as CustomEvent<string>).detail ?? '');
  };
  window.addEventListener(NICKNAME_SAVED_EVENT, onNicknameSaved);
  const codeInput = h('input', {
    class: 'input input-code',
    id: 'room-code',
    name: 'room-code',
    inputmode: 'text',
    autocapitalize: 'characters',
    autocomplete: 'off',
    spellcheck: 'false',
    maxlength: 6,
    placeholder: 'ABC234',
    'aria-label': t('lobby.codeAria'),
    value: inviteCode ?? '',
  });
  const error = h('p', { class: 'error-text', role: 'alert' }, notice ?? '');
  const buttons: HTMLButtonElement[] = [];

  const busy = (on: boolean) => {
    for (const b of buttons) b.disabled = on;
  };

  const withNickname = async (run: (nickname: string) => Promise<GameSession>) => {
    const nickname = normalizeNickname(nickInput.value);
    if (!nickname) {
      error.textContent = describeError('INVALID_NICKNAME');
      nickInput.focus();
      return;
    }
    saveNickname(nickname);
    error.textContent = '';
    busy(true);
    try {
      actions.entered(await run(nickname));
    } catch (e) {
      error.textContent = describeError(e instanceof JoinError ? e.code : 'NETWORK');
      busy(false);
    }
  };

  const createBtn = h('button', { class: 'btn btn-primary btn-block', type: 'button' }, t('lobby.create'));
  createBtn.addEventListener('click', () => void withNickname((n) => actions.create(n)));

  const joinBtn = h('button', { class: 'btn', type: 'submit' }, t('lobby.join'));
  const joinForm = h(
    'form',
    { class: 'row', novalidate: true },
    h('div', { class: 'grow' }, codeInput),
    joinBtn,
  );
  joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const code = normalizeRoomCode(codeInput.value);
    if (!code) {
      error.textContent = t('lobby.codeFormat');
      codeInput.focus();
      return;
    }
    void withNickname((n) => actions.join(code, n));
  });
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  });

  const quickBtn = h('button', { class: 'btn btn-ghost btn-block', type: 'button' }, t('lobby.quick'));
  quickBtn.addEventListener('click', () => void withNickname((n) => actions.quickMatch(n)));

  buttons.push(createBtn, joinBtn, quickBtn);

  const dice = h('div', { class: 'lobby-dice', 'aria-hidden': 'true' });
  // 파스텔 장식 다섯 개: 판 게임은 판 위 돌 1→5개, 카드 게임은 카드 모양, 나머지는 주사위
  heroIcons(game).forEach((icon, i) => {
    dice.append(h('span', { class: `pip-die tone-${i + 1}` }, svg(icon)));
  });

  const back = h(
    'button',
    { class: 'btn btn-ghost back-link', type: 'button' },
    svg(icons.back),
    t('common.gameList'),
  );
  back.addEventListener('click', () => actions.back());

  const page = h(
    'main',
    { class: 'page narrow' },
    h('nav', { class: 'lobby-nav', 'aria-label': t('lobby.nav') }, back, settingsButton(onChooseLocale)),
    h(
      'header',
      { class: 'lobby-hero' },
      dice,
      h('h1', {}, game.name),
      h('p', { class: 'muted' }, game.lead),
      // 처음 온 사람이 닉네임을 넣기 전에 규칙을 볼 수 있게 소개 바로 아래에 둔다
      game.rules ? h('div', {}, rulesButton(game.rules)) : null,
    ),
    h(
      'div',
      { class: 'field' },
      h('label', { for: 'nickname', class: 'field-label' }, t('lobby.nickname')),
      nickInput,
    ),
    inviteCode
      ? h(
          'div',
          { class: 'stack' },
          h('p', { class: 'muted' }, t('lobby.invited', { code: inviteCode })),
          joinForm,
        )
      : h('div', { class: 'stack' }, createBtn, h('div', { class: 'or' }, t('lobby.or')), joinForm, quickBtn),
    error,
    // 저장 위치를 사실대로 알린다: 브라우저(localStorage)와 서버 판 기록(players, game_players) 둘 다
    h('p', { class: 'hint', 'data-testid': 'storage-notice' }, t('lobby.storageNotice')),
  );
  queueMicrotask(() => (inviteCode && savedNickname() ? joinBtn : nickInput).focus());
  return page;
}

/** 로비 머리 장식 아이콘 (게임 종류별) */
export function heroIcons(game: Pick<GameInfo, 'category'>): string[] {
  if (game.category === 'board') return [1, 2, 3, 4, 5].map(boardStonesSvg);
  if (game.category === 'card') return ['♠', '♥', '◆', '♣', '★'].map(cardTileSvg);
  if (game.category === 'number') return ['1', '2', '3', 'S', 'B'].map(textTileSvg);
  if (game.category === 'party')
    return [icons.partyBalloon, icons.popper, icons.gift, icons.partyStar, icons.partyHat];
  if (game.category === 'challenge')
    return [icons.flag, icons.stopwatch, icons.peak, icons.rise, icons.jumpArc];
  return [1, 3, 3, 5, 6].map((f) => dieSvg(f));
}
