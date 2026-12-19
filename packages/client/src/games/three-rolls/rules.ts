import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 세 번 굴리기 규칙 시트 내용 (docs/specs/three-rolls.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('threeRolls.rules.01'),
      body: t('threeRolls.rules.02'),
      spec: ['TR-01'],
    },
    {
      title: t('threeRolls.rules.03'),
      body: t('threeRolls.rules.04'),
      spec: ['TR-02'],
    },
    {
      title: t('threeRolls.rules.05'),
      body: t('threeRolls.rules.06'),
      spec: ['TR-03', 'TR-05'],
    },
    {
      title: t('threeRolls.rules.07'),
      body: t('threeRolls.rules.08'),
      spec: ['TR-04', 'TR-06'],
    },
    {
      title: t('threeRolls.rules.09'),
      body: t('threeRolls.rules.10'),
      spec: ['TR-07', 'TR-08'],
    },
    {
      title: t('threeRolls.rules.11'),
      body: t('threeRolls.rules.12'),
      spec: ['TR-09'],
    },
  ] as const;
}

export function threeRollsRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('threeRolls.rules.13')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('threeRolls.rules.14')), t('threeRolls.rules.15')),
  );
}
