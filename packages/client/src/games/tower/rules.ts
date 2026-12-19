import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 탑 쌓기 규칙 시트 내용 (docs/specs/tower.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('tower.rules.step1.title'),
      body: t('tower.rules.step1.body'),
      spec: ['TW-03', 'TW-05', 'TW-10'],
    },
    {
      title: t('tower.rules.step2.title'),
      body: t('tower.rules.step2.body'),
      spec: ['TW-06', 'TW-07', 'TW-08'],
    },
    {
      title: t('tower.rules.step3.title'),
      body: t('tower.rules.step3.body'),
      spec: ['TW-04', 'TW-06', 'TW-09'],
    },
    { title: t('tower.rules.step4.title'), body: t('tower.rules.step4.body'), spec: ['TW-09', 'TW-10'] },
    { title: t('tower.rules.step5.title'), body: t('tower.rules.step5.body'), spec: ['TW-10'] },
  ] as const;
}

export function towerRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('tower.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('tower.rules.tipLabel')), t('tower.rules.tip')),
  );
}
