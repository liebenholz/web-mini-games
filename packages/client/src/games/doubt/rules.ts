import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 다우트 규칙 시트 내용 (docs/specs/doubt.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('doubt.rules.01'),
      body: t('doubt.rules.02'),
      spec: ['DB-01', 'DB-02', 'DB-03', 'DB-04'],
    },
    {
      title: t('doubt.rules.03'),
      body: t('doubt.rules.04'),
      spec: ['DB-04', 'DB-05'],
    },
    {
      title: t('doubt.rules.05'),
      body: t('doubt.rules.06'),
      spec: ['DB-05', 'DB-06', 'DB-07'],
    },
    {
      title: t('doubt.rules.07'),
      body: t('doubt.rules.08'),
      spec: ['DB-08', 'DB-09'],
    },
    {
      title: t('doubt.rules.09'),
      body: t('doubt.rules.10'),
      spec: ['DB-13'],
    },
  ] as const;
}

export function doubtRules(): HTMLElement {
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
    h('p', { class: 'rules-intro' }, t('doubt.rules.11')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('doubt.rules.12')), t('doubt.rules.13')),
  );
}
