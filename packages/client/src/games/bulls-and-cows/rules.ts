import { bulls } from '@wmg/rules';
import { h } from '../../dom.js';
import { t } from '../../i18n/t.js';

/** 숫자야구 규칙 시트 내용 (docs/specs/bulls-and-cows.md). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('bullsAndCows.rules.01'),
      body: t('bullsAndCows.rules.02'),
      spec: ['B-01', 'B-30'],
    },
    {
      title: t('bullsAndCows.rules.03'),
      body: t('bullsAndCows.rules.04'),
      spec: ['B-02', 'B-03', 'B-06'],
    },
    {
      title: t('bullsAndCows.rules.05'),
      body: '',
      spec: ['B-11'],
    },
    {
      title: t('bullsAndCows.rules.06'),
      body: t('bullsAndCows.rules.07'),
      spec: ['B-05', 'B-07'],
    },
    {
      title: t('bullsAndCows.rules.08'),
      body: t('bullsAndCows.rules.09'),
      spec: ['B-08', 'B-09', 'B-31', 'B-32'],
    },
    {
      title: t('bullsAndCows.rules.10'),
      body: t('bullsAndCows.rules.11'),
      spec: [t('bullsAndCows.rules.12')],
    },
  ] as const;
}

function notation(): HTMLElement {
  const row = (secret: string, guess: string, digits: bulls.Digits, why: string) =>
    h(
      'tr',
      {},
      h('th', { scope: 'row' }, guess),
      h('td', {}, h('b', {}, bulls.formatScore(bulls.score(secret, guess), digits))),
      h('td', {}, why),
    );
  return h(
    'div',
    {},
    h('p', {}, t('bullsAndCows.rules.13')),
    h(
      'table',
      { class: 'rules-table' },
      h(
        'tbody',
        {},
        row('102', '345', 3, t('bullsAndCows.rules.14')),
        row('102', '120', 3, t('bullsAndCows.rules.15')),
        row('102', '152', 3, t('bullsAndCows.rules.16')),
        row('102', '102', 3, t('bullsAndCows.rules.17')),
      ),
    ),
    h('p', { class: 'rules-gap' }, t('bullsAndCows.rules.18')),
    h(
      'table',
      { class: 'rules-table' },
      h(
        'tbody',
        {},
        row('0123', '3210', 4, t('bullsAndCows.rules.19')),
        row('0123', '4567', 4, t('bullsAndCows.rules.20')),
        row('0123', '0123', 4, t('bullsAndCows.rules.17')),
      ),
    ),
  );
}

export function bullsRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  ruleSteps().forEach((step, i) => {
    list.append(
      h(
        'li',
        { 'data-spec': step.spec.join(' ') },
        h('h3', {}, h('span', { class: 'rules-num', 'aria-hidden': 'true' }, String(i + 1)), step.title),
        step.body ? h('p', {}, step.body) : null,
        i === 2 ? notation() : null,
      ),
    );
  });
  return h(
    'div',
    { class: 'rules-body' },
    h('p', { class: 'rules-intro' }, t('bullsAndCows.rules.21')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('bullsAndCows.rules.22')), t('bullsAndCows.rules.23')),
  );
}
