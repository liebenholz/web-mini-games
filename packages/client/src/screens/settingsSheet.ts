import { h, svg } from '../dom.js';
import { icons } from '../icons.js';
import { currentLocale, type Locale } from '../i18n/locale.js';
import { t } from '../i18n/t.js';
import { closeRulesSheet, openRulesSheet } from './rulesSheet.js';
import { languagePicker } from './languagePicker.js';

/**
 * 우측 상단 설정 버튼과 설정 시트 (시안: docs/mockups/settings-button.html).
 * 시트는 규칙 시트와 같은 틀을 쓴다. 지금은 언어만 있고, 다른 설정은 같은 시트에 이어 붙인다.
 * 쓸 수 있는 언어가 하나뿐이면 버튼을 그리지 않는다.
 */
export function settingsButton(onChoose: ((locale: Locale) => void) | undefined): HTMLElement | null {
  if (!onChoose) return null;
  const current = currentLocale() as Locale;
  const probe = languagePicker(current, onChoose);
  if (!probe) return null;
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
    const picker = languagePicker(current, (locale) => {
      closeRulesSheet();
      onChoose(locale);
    });
    if (!picker) return;
    const body = h(
      'div',
      { class: 'settings-body' },
      picker,
      h('p', { class: 'muted' }, t('settings.draftNote')),
    );
    openRulesSheet(body, btn, t('settings.title'));
  });
  return btn;
}
