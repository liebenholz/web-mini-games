import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 풍선 터뜨리기 규칙 시트 내용 (docs/specs/balloon.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('balloon.rules.step1.title'), body: t('balloon.rules.step1.body'), spec: ['BL-01'] },
    {
      title: t('balloon.rules.step2.title'),
      body: t('balloon.rules.step2.body'),
      spec: ['BL-02', 'BL-03', 'BL-04', 'BL-05'],
    },
    { title: t('balloon.rules.step3.title'), body: t('balloon.rules.step3.body'), spec: ['BL-06'] },
    { title: t('balloon.rules.step4.title'), body: t('balloon.rules.step4.body'), spec: ['BL-11', 'BL-12'] },
  ] as const;
}

export function balloonRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('balloon.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('balloon.rules.tipLabel')), t('balloon.rules.tip')),
  );
}
