import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 요트 주사위 규칙 시트 내용 (docs/specs/yacht.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('yacht.rules.step1.title'),
      body: t('yacht.rules.step1.body'),
      spec: ['YT-02', 'YT-03', 'YT-04'],
    },
    { title: t('yacht.rules.step2.title'), body: t('yacht.rules.step2.body'), spec: ['YT-05', 'YT-06'] },
    { title: t('yacht.rules.step3.title'), body: t('yacht.rules.step3.body'), spec: ['YT-07'] },
    { title: t('yacht.rules.step4.title'), body: t('yacht.rules.step4.body'), spec: ['YT-08'] },
    { title: t('yacht.rules.step5.title'), body: t('yacht.rules.step5.body'), spec: ['YT-10', 'YT-12'] },
  ] as const;
}

export function yachtRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  ruleSteps().forEach((step, i) => {
    list.append(
      h(
        'li',
        { 'data-spec': step.spec.join(' ') },
        h('h3', {}, h('span', { class: 'rules-num', 'aria-hidden': 'true' }, String(i + 1)), step.title),
        h('p', {}, step.body),
      ),
    );
  });
  return h(
    'div',
    { class: 'rules-body' },
    h('p', { class: 'rules-intro' }, t('yacht.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('yacht.rules.tipLabel')), t('yacht.rules.tip')),
  );
}
