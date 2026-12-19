import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 홀로 작은 수 규칙 시트 내용 (docs/specs/lowest-unique.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('lowestUnique.rules.step1.title'),
      body: t('lowestUnique.rules.step1.body'),
      spec: ['LU-01', 'LU-02'],
    },
    {
      title: t('lowestUnique.rules.step2.title'),
      body: t('lowestUnique.rules.step2.body'),
      spec: ['LU-03', 'LU-04'],
    },
    {
      title: t('lowestUnique.rules.step3.title'),
      body: t('lowestUnique.rules.step3.body'),
      spec: ['LU-05', 'LU-06'],
    },
    { title: t('lowestUnique.rules.step4.title'), body: t('lowestUnique.rules.step4.body'), spec: ['LU-06'] },
    {
      title: t('lowestUnique.rules.step5.title'),
      body: t('lowestUnique.rules.step5.body'),
      spec: ['LU-03', 'LU-07'],
    },
  ] as const;
}

export function lowestUniqueRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('lowestUnique.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('lowestUnique.rules.tipLabel')), t('lowestUnique.rules.tip')),
  );
}
