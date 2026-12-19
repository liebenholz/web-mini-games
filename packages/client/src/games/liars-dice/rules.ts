import { DEFAULT_ROOM_OPTIONS } from '@wmg/rules';
import { h, svg } from '../../dom.js';
import { dieSvg } from '../../icons.js';
import { t } from '../../i18n/t.js';

/** 규칙 한 단락. 문구는 명세(docs/specs/liars-dice.md)의 규칙 ID와 맞춘다 */
export interface RuleStep {
  readonly title: string;
  readonly body: string;
  /** 추적용 명세 ID (화면에는 보이지 않는다) */
  readonly spec: readonly string[];
}

/** 공개 예시: "4가 3개" 선언에 4와 1을 함께 센다 (R-09) */
export const WILD_EXAMPLE = { bid: { quantity: 3, face: 4 }, dice: [4, 1, 2, 4, 6, 1] } as const;

export function ruleSteps(): readonly RuleStep[] {
  return [
    { title: t('liars.rules.step1.title'), body: t('liars.rules.step1.body'), spec: ['R-01', 'S-01'] },
    { title: t('liars.rules.step2.title'), body: t('liars.rules.step2.body'), spec: ['R-05', 'R-06'] },
    {
      title: t('liars.rules.step3.title'),
      body: t('liars.rules.step3.body'),
      spec: ['R-07', 'R-08', 'R-11'],
    },
    { title: t('liars.rules.step4.title'), body: t('liars.rules.step4.body'), spec: ['R-09'] },
    { title: t('liars.rules.step5.title'), body: t('liars.rules.step5.body'), spec: ['R-10'] },
    {
      title: t('liars.rules.step6.title'),
      body: t('liars.rules.step6.body'),
      spec: ['R-04', 'R-12', 'R-13'],
    },
    {
      title: t('liars.rules.step7.title'),
      body: t('liars.rules.step7.body', { seconds: DEFAULT_ROOM_OPTIONS.turnSeconds }),
      spec: ['S-06', 'S-07'],
    },
  ];
}

function wildExample(): HTMLElement {
  const { bid, dice } = WILD_EXAMPLE;
  const row = h('div', {
    class: 'rules-dice',
    role: 'img',
    'aria-label': t('liars.rules.exampleAria', { dice: dice.join(', ') }),
  });
  for (const face of dice) {
    const hit = face === bid.face || face === 1;
    row.append(h('span', { class: `rules-die${hit ? ' hit' : ''}` }, svg(dieSvg(face))));
  }
  const count = dice.filter((f) => f === bid.face || f === 1).length;
  return h(
    'div',
    { class: 'rules-example' },
    row,
    h('p', {}, t('liars.rules.exampleText', { face: bid.face, quantity: bid.quantity, count })),
  );
}

/** 거짓말쟁이 주사위 규칙 본문 (규칙 시트 안에서 위아래로 스크롤된다) */
export function liarsDiceRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  ruleSteps().forEach((step, i) => {
    list.append(
      h(
        'li',
        { 'data-spec': step.spec.join(' ') },
        h('h3', {}, h('span', { class: 'rules-num', 'aria-hidden': 'true' }, String(i + 1)), step.title),
        h('p', {}, step.body),
        step.spec.includes('R-09') ? wildExample() : null,
      ),
    );
  });
  return h(
    'div',
    { class: 'rules-body' },
    h('p', { class: 'rules-intro' }, t('liars.rules.intro')),
    list,
    h('p', { class: 'rules-tip' }, h('b', {}, t('liars.rules.tipLabel')), t('liars.rules.tip')),
  );
}
