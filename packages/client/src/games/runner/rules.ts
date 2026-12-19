import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 장애물 달리기 규칙 시트 내용 (docs/specs/runner.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('runner.rules.step1.title'),
      body: t('runner.rules.step1.body'),
      spec: ['RN-06', 'RN-08', 'RN-14'],
    },
    { title: t('runner.rules.step2.title'), body: t('runner.rules.step2.body'), spec: ['RN-03'] },
    {
      title: t('runner.rules.step3.title'),
      body: t('runner.rules.step3.body'),
      spec: ['RN-02', 'RN-05', 'RN-09'],
    },
    {
      title: t('runner.rules.step4.title'),
      body: t('runner.rules.step4.body'),
      spec: ['RN-07', 'RN-10', 'RN-11'],
    },
    { title: t('runner.rules.step5.title'), body: t('runner.rules.step5.body'), spec: ['RN-13'] },
  ] as const;
}

export function runnerRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('runner.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('runner.rules.tipLabel')), t('runner.rules.tip')),
  );
}
