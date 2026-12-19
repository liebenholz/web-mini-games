import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 업다운 숫자폭탄 규칙 시트 내용 (docs/specs/updown-bomb.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('updownBomb.rules.step1.title'), body: t('updownBomb.rules.step1.body'), spec: ['UD-01'] },
    {
      title: t('updownBomb.rules.step2.title'),
      body: t('updownBomb.rules.step2.body'),
      spec: ['UD-02', 'UD-03', 'UD-04', 'UD-05'],
    },
    {
      title: t('updownBomb.rules.step3.title'),
      body: t('updownBomb.rules.step3.body'),
      spec: ['UD-06', 'UD-07'],
    },
    {
      title: t('updownBomb.rules.step4.title'),
      body: t('updownBomb.rules.step4.body'),
      spec: ['UD-11', 'UD-12'],
    },
  ] as const;
}

export function updownRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('updownBomb.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('updownBomb.rules.tipLabel')), t('updownBomb.rules.tip')),
  );
}
