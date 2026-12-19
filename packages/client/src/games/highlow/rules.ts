import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 높낮이 맞히기 규칙 시트 내용 (docs/specs/highlow.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('highlow.rules.step1.title'), body: t('highlow.rules.step1.body'), spec: ['HL-02'] },
    { title: t('highlow.rules.step2.title'), body: t('highlow.rules.step2.body'), spec: ['HL-03', 'HL-04'] },
    { title: t('highlow.rules.step3.title'), body: t('highlow.rules.step3.body'), spec: ['HL-05', 'HL-06'] },
    { title: t('highlow.rules.step4.title'), body: t('highlow.rules.step4.body'), spec: ['HL-08'] },
    { title: t('highlow.rules.step5.title'), body: t('highlow.rules.step5.body'), spec: ['HL-09'] },
  ] as const;
}

export function highlowRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('highlow.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('highlow.rules.tipLabel')), t('highlow.rules.tip')),
  );
}
