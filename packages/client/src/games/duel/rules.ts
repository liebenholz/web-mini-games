import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 사선 결투 규칙 시트 내용 (docs/specs/duel.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('duel.rules.step1.title'),
      body: t('duel.rules.step1.body'),
      spec: ['DU-01', 'DU-02', 'DU-31'],
    },
    {
      title: t('duel.rules.step2.title'),
      body: t('duel.rules.step2.body'),
      spec: ['DU-03', 'DU-33', 'DU-34'],
    },
    {
      title: t('duel.rules.step3.title'),
      body: t('duel.rules.step3.body'),
      spec: ['DU-04', 'DU-05', 'DU-06', 'DU-35'],
    },
    { title: t('duel.rules.step4.title'), body: t('duel.rules.step4.body'), spec: ['DU-07'] },
    { title: t('duel.rules.step5.title'), body: t('duel.rules.step5.body'), spec: ['DU-09', 'DU-10'] },
    { title: t('duel.rules.step6.title'), body: t('duel.rules.step6.body'), spec: ['DU-08'] },
  ] as const;
}

export function duelRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('duel.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('duel.rules.tipLabel')), t('duel.rules.tip')),
  );
}
