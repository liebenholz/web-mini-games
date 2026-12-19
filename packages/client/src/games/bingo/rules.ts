import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 빙고 규칙 시트 내용 (docs/specs/bingo.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('bingo.rules.step1.title'),
      body: t('bingo.rules.step1.body'),
      spec: ['BG-01', 'BG-02', 'BG-03'],
    },
    { title: t('bingo.rules.step2.title'), body: t('bingo.rules.step2.body'), spec: ['BG-04', 'BG-05'] },
    { title: t('bingo.rules.step3.title'), body: t('bingo.rules.step3.body'), spec: ['BG-06'] },
    {
      title: t('bingo.rules.step4.title'),
      body: t('bingo.rules.step4.body'),
      spec: ['BG-07', 'BG-08', 'BG-09'],
    },
    { title: t('bingo.rules.step5.title'), body: t('bingo.rules.step5.body'), spec: ['BG-10'] },
  ] as const;
}

export function bingoRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('bingo.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('bingo.rules.tipLabel')), t('bingo.rules.tip')),
  );
}
