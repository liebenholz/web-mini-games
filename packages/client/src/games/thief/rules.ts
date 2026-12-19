import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 도둑잡기 규칙 시트 내용 (docs/specs/thief.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('thief.rules.step1.title'),
      body: t('thief.rules.step1.body'),
      spec: ['TF-01', 'TF-02', 'TF-03', 'TF-15'],
    },
    {
      title: t('thief.rules.step2.title'),
      body: t('thief.rules.step2.body'),
      spec: ['TF-05', 'TF-06', 'TF-07', 'TF-16'],
    },
    { title: t('thief.rules.step3.title'), body: t('thief.rules.step3.body'), spec: ['TF-08', 'TF-09'] },
    { title: t('thief.rules.step4.title'), body: t('thief.rules.step4.body'), spec: ['TF-10', 'TF-11'] },
    { title: t('thief.rules.step5.title'), body: t('thief.rules.step5.body'), spec: ['TF-12'] },
  ] as const;
}

export function thiefRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('thief.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('thief.rules.tipLabel')), t('thief.rules.tip')),
  );
}
