import { h } from '../../dom.js';
import { cardFace } from './cards.js';
import { t } from '../../i18n/t.js';

/** 원카드 규칙 시트 내용 (docs/specs/one-card.md, 시안). 규칙 ID는 data-spec에 남긴다 */
function ruleSteps() {
  return [
    {
      title: t('oneCard.rules.01'),
      body: t('oneCard.rules.02'),
      spec: ['C-10', 'C-11'],
    },
    {
      title: t('oneCard.rules.03'),
      body: t('oneCard.rules.04'),
      spec: ['C-14', 'C-15'],
    },
    {
      title: t('oneCard.rules.05'),
      body: t('oneCard.rules.06'),
      spec: ['C-20', 'C-21', 'C-22'],
    },
    {
      title: t('oneCard.rules.07'),
      body: '',
      spec: ['C-23', 'C-24', 'C-25', 'C-26'],
    },
    {
      title: t('oneCard.rules.08'),
      body: t('oneCard.rules.09'),
      spec: ['C-30', 'C-31', 'C-32'],
    },
    {
      title: t('oneCard.rules.10'),
      body: t('oneCard.rules.11'),
      spec: ['C-34'],
    },
    {
      title: t('oneCard.rules.12'),
      body: t('oneCard.rules.13'),
      spec: ['C-33', 'C-35', 'C-36'],
    },
    {
      title: t('oneCard.rules.14'),
      body: t('oneCard.rules.15'),
      spec: ['C-51', 'C-52', 'C-55'],
    },
  ] as const;
}

function table(rows: readonly (readonly [string, string])[]): HTMLElement {
  return h(
    'table',
    { class: 'rules-table' },
    h('tbody', {}, ...rows.map(([k, v]) => h('tr', {}, h('th', { scope: 'row' }, k), h('td', {}, v)))),
  );
}

function chips(kind: 'atk' | 'sp', items: readonly string[]): HTMLElement {
  return h(
    'div',
    { class: 'rules-chips' },
    ...items.map((item) => h('span', { class: `rules-chip ${kind}` }, item)),
  );
}

/** 단계별 그림과 표 (시안) */
function extra(index: number): HTMLElement | null {
  if (index === 0)
    return h(
      'div',
      { class: 'rules-example' },
      h(
        'div',
        { class: 'rules-cards' },
        t('oneCard.rules.16'),
        cardFace('H5', 'mini'),
        t('oneCard.rules.17'),
      ),
      h(
        'div',
        { class: 'rules-cards' },
        cardFace('H9', 'mini'),
        h('span', { class: 'ok' }, t('oneCard.rules.18')),
        cardFace('S5', 'mini'),
        h('span', { class: 'ok' }, t('oneCard.rules.19')),
        cardFace('S9', 'mini'),
        h('span', { class: 'no' }, '✕'),
      ),
    );
  if (index === 2)
    return h(
      'div',
      {},
      chips('atk', [
        t('oneCard.rules.20'),
        t('oneCard.rules.21'),
        t('oneCard.rules.22'),
        t('oneCard.rules.23'),
      ]),
      table([
        [t('oneCard.rules.24'), t('oneCard.rules.25')],
        [t('oneCard.rules.26'), t('oneCard.rules.27')],
        [t('oneCard.rules.28'), t('oneCard.rules.29')],
      ]),
    );
  if (index === 3)
    return h(
      'div',
      {},
      chips('sp', [
        t('oneCard.rules.30'),
        t('oneCard.rules.31'),
        t('oneCard.rules.32'),
        t('oneCard.rules.33'),
      ]),
      table([
        ['7', t('oneCard.rules.34')],
        ['J', t('oneCard.rules.35')],
        ['Q', t('oneCard.rules.36')],
        ['K', t('oneCard.rules.37')],
      ]),
    );
  return null;
}

export function oneCardRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  ruleSteps().forEach((step, i) => {
    list.append(
      h(
        'li',
        { 'data-spec': step.spec.join(' ') },
        h('h3', {}, h('span', { class: 'rules-num', 'aria-hidden': 'true' }, String(i + 1)), step.title),
        step.body ? h('p', {}, step.body) : null,
        extra(i),
      ),
    );
  });
  return h(
    'div',
    { class: 'rules-body' },
    h('p', { class: 'rules-intro' }, t('oneCard.rules.38')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('oneCard.rules.39')), t('oneCard.rules.40')),
  );
}
