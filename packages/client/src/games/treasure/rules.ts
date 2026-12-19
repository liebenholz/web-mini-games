import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 보물 찾기 규칙 시트 내용 (docs/specs/treasure.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('treasure.rules.step1.title'), body: t('treasure.rules.step1.body'), spec: ['BH-01'] },
    {
      title: t('treasure.rules.step2.title'),
      body: t('treasure.rules.step2.body'),
      spec: ['BH-02', 'BH-03', 'BH-04'],
    },
    {
      title: t('treasure.rules.step3.title'),
      body: t('treasure.rules.step3.body'),
      spec: ['BH-05', 'BH-06'],
    },
    { title: t('treasure.rules.step4.title'), body: t('treasure.rules.step4.body'), spec: ['BH-07'] },
    {
      title: t('treasure.rules.step5.title'),
      body: t('treasure.rules.step5.body'),
      spec: ['BH-11', 'BH-12'],
    },
  ] as const;
}

export function treasureRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('treasure.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('treasure.rules.tipLabel')), t('treasure.rules.tip')),
  );
}
