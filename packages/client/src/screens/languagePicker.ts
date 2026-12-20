import { h, svg } from '../dom.js';
import { icons } from '../icons.js';
import { enabledLocales, LOCALE_NAMES, type Locale } from '../i18n/locale.js';
import { t } from '../i18n/t.js';

/**
 * 설정 시트 안의 언어 선택 (시안: docs/mockups/localization-language.html, settings-button.html).
 * 쓸 수 있는 언어가 하나뿐이면 그리지 않는다. 이름은 언제나 그 언어의 글자로 적는다.
 */
export function languagePicker(
  current: Locale,
  onChoose: (locale: Locale) => void,
  enabled: readonly Locale[] = enabledLocales(),
): HTMLElement | null {
  if (enabled.length < 2) return null;
  const label = h('label', { id: 'lang-label' }, t('common.language'));
  const group = h('div', { class: 'lang-seg', role: 'group', 'aria-labelledby': 'lang-label' });
  for (const locale of enabled) {
    const btn = h(
      'button',
      {
        type: 'button',
        lang: locale,
        'aria-pressed': String(locale === current),
        'data-testid': `lang-${locale}`,
      },
      LOCALE_NAMES[locale],
    );
    btn.addEventListener('click', () => {
      if (locale !== current) onChoose(locale);
    });
    group.append(btn);
  }
  return h('footer', { class: 'lang-foot' }, label, group);
}

/**
 * 브라우저 언어에 맞춰 자동으로 골랐다는 안내 (처음 한 번). 되돌리기 버튼은 한국어로 적어
 * 한국어 사용자가 알아볼 수 있게 한다.
 */
export function autoNotice(locale: Locale, onRevert: () => void): HTMLElement {
  const close = h(
    'button',
    { class: 'lang-close', type: 'button', 'aria-label': t('common.close') },
    svg(icons.close),
  );
  const revert = h('button', { class: 'lang-revert', type: 'button', lang: 'ko' }, LOCALE_NAMES.ko);
  const box = h(
    'div',
    { class: 'lang-notice', role: 'status', 'data-testid': 'lang-notice' },
    h('span', {}, t('i18n.autoNotice', { lang: LOCALE_NAMES[locale] })),
    revert,
    close,
  );
  revert.addEventListener('click', onRevert);
  close.addEventListener('click', () => box.remove());
  return box;
}
