import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 리버시 규칙 시트 내용 (docs/specs/reversi.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('reversi.rules.step1.title'), body: t('reversi.rules.step1.body'), spec: ['RV-01', 'RV-02'] },
    { title: t('reversi.rules.step2.title'), body: t('reversi.rules.step2.body'), spec: ['RV-03'] },
    { title: t('reversi.rules.step3.title'), body: t('reversi.rules.step3.body'), spec: ['RV-04', 'RV-05'] },
    { title: t('reversi.rules.step4.title'), body: t('reversi.rules.step4.body'), spec: ['RV-06', 'RV-07'] },
    { title: t('reversi.rules.step5.title'), body: t('reversi.rules.step5.body'), spec: ['RV-11', 'RV-12'] },
    {
      title: t('reversi.rules.step6.title'),
      body: t('reversi.rules.step6.body'),
      spec: [t('reversi.rules.01')],
    },
  ] as const;
}

export function reversiRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('reversi.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('reversi.rules.tipLabel')), t('reversi.rules.tip')),
  );
}
