import { NICKNAME_MAX, normalizeNickname } from '@wmg/rules';
import { h, svg } from '../dom.js';
import { icons } from '../icons.js';
import { saveNickname, savedNickname } from '../identity.js';
import { currentLocale, type Locale } from '../i18n/locale.js';
import { t } from '../i18n/t.js';
import { describeError } from '../joinErrors.js';
import { reduceMotion, setReduceMotion, setSoundOn, soundOn } from '../prefs.js';
import { play } from '../sfx.js';
import { closeRulesSheet, openRulesSheet } from './rulesSheet.js';
import { languagePicker } from './languagePicker.js';

/** 설정 시트에서 닉네임을 저장하면 window로 알린다. 열려 있는 로비의 닉네임 칸이 따라 바뀐다 */
export const NICKNAME_SAVED_EVENT = 'wmg:nickname-saved';

/**
 * 우측 상단 설정 버튼과 설정 시트 (시안: docs/mockups/settings-button.html).
 * 시트는 규칙 시트와 같은 틀을 쓴다. 언어(쓸 수 있는 언어가 둘 이상일 때), 닉네임, 움직임 줄이기가 있다.
 */
export function settingsButton(onChooseLocale?: (locale: Locale) => void): HTMLElement {
  const btn = h(
    'button',
    {
      class: 'btn btn-ghost settings-btn',
      type: 'button',
      'aria-label': t('settings.title'),
      'data-testid': 'settings-button',
    },
    svg(icons.settings),
  );
  btn.addEventListener('click', () => {
    const picker = onChooseLocale
      ? languagePicker(currentLocale() as Locale, (locale) => {
          closeRulesSheet();
          onChooseLocale(locale);
        })
      : null;
    const body = h(
      'div',
      { class: 'settings-body' },
      picker,
      nicknameSection(),
      soundSection(),
      motionSection(),
      h('p', { class: 'muted' }, t('settings.draftNote')),
    );
    openRulesSheet(body, btn, t('settings.title'), true);
  });
  return btn;
}

function nicknameSection(): HTMLElement {
  const input = h('input', {
    class: 'input',
    id: 'settings-nickname',
    name: 'nickname',
    autocomplete: 'nickname',
    maxlength: NICKNAME_MAX,
    placeholder: t('lobby.nicknamePlaceholder'),
    value: savedNickname(),
    'data-testid': 'settings-nickname',
  });
  const save = h(
    'button',
    { class: 'btn btn-primary', type: 'button', 'data-testid': 'settings-nickname-save' },
    t('settings.nicknameSave'),
  );
  const msg = h('p', { class: 'settings-msg', role: 'status', 'data-testid': 'settings-nickname-msg' });
  const commit = () => {
    const name = normalizeNickname(input.value);
    msg.classList.toggle('error-text', !name);
    if (!name) {
      msg.textContent = describeError('INVALID_NICKNAME');
      input.focus();
      return;
    }
    saveNickname(name);
    input.value = name;
    msg.textContent = t('settings.nicknameSaved');
    window.dispatchEvent(new CustomEvent(NICKNAME_SAVED_EVENT, { detail: name }));
  };
  save.addEventListener('click', commit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') commit();
  });
  return h(
    'div',
    { class: 'settings-section' },
    h('label', { class: 'field-label', for: 'settings-nickname' }, t('lobby.nickname')),
    h('div', { class: 'settings-row' }, input, save),
    msg,
    h('p', { class: 'muted' }, t('settings.nicknameNote')),
  );
}

function motionSection(): HTMLElement {
  const sw = h('button', {
    type: 'button',
    class: 'switch',
    role: 'switch',
    id: 'settings-motion',
    'aria-checked': String(reduceMotion()),
    'data-testid': 'settings-motion',
  });
  sw.addEventListener('click', () => {
    const next = sw.getAttribute('aria-checked') !== 'true';
    setReduceMotion(next);
    sw.setAttribute('aria-checked', String(next));
  });
  return h(
    'div',
    { class: 'settings-section' },
    h(
      'div',
      { class: 'settings-row settings-row-between' },
      h('label', { class: 'field-label', for: 'settings-motion' }, t('settings.motion')),
      sw,
    ),
    h('p', { class: 'muted' }, t('settings.motionNote')),
  );
}

function soundSection(): HTMLElement {
  const sw = h('button', {
    type: 'button',
    class: 'switch',
    role: 'switch',
    id: 'settings-sound',
    'aria-checked': String(soundOn()),
    'data-testid': 'settings-sound',
  });
  sw.addEventListener('click', () => {
    const next = sw.getAttribute('aria-checked') !== 'true';
    setSoundOn(next);
    sw.setAttribute('aria-checked', String(next));
    play(next ? 'switchOn' : 'switchOff');
  });
  return h(
    'div',
    { class: 'settings-section' },
    h(
      'div',
      { class: 'settings-row settings-row-between' },
      h('label', { class: 'field-label', for: 'settings-sound' }, t('settings.sound')),
      sw,
    ),
    h('p', { class: 'muted' }, t('settings.soundNote')),
  );
}
