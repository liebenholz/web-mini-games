import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 오목 규칙 시트 내용 (docs/specs/gomoku.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    { title: t('gomoku.rules.step1.title'), body: t('gomoku.rules.step1.body'), spec: ['G-02', 'G-03'] },
    { title: t('gomoku.rules.step2.title'), body: t('gomoku.rules.step2.body'), spec: ['G-04', 'G-05'] },
    {
      title: t('gomoku.rules.step3.title'),
      body: t('gomoku.rules.step3.body'),
      spec: ['G-06', 'G-07', 'G-08', 'G-09', 'G-10'],
    },
    {
      title: t('gomoku.rules.step4.title'),
      body: t('gomoku.rules.step4.body'),
      spec: ['G-12', 'G-21', 'G-23'],
    },
    { title: t('gomoku.rules.step5.title'), body: t('gomoku.rules.step5.body'), spec: ['G-11', 'G-22'] },
    {
      title: t('gomoku.rules.step6.title'),
      body: t('gomoku.rules.step6.body'),
      spec: ['G-30', 'G-31', 'G-33'],
    },
  ] as const;
}

export function gomokuRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('gomoku.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('gomoku.rules.tipLabel')), t('gomoku.rules.tip')),
  );
}
