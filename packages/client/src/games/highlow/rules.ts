import { h } from '../../dom.js';

/** 높낮이 맞히기 규칙 시트 내용 (docs/specs/highlow.md). 규칙 ID는 data-spec에 남긴다 */
export const HIGHLOW_RULE_STEPS = [
  {
    title: '모두 같은 순서의 카드를 풀어요',
    body: '카드 52장이 같은 순서로 나와요. 모두 각자 화면에서 동시에 풀어요. 첫 카드는 이미 열려 있어요.',
    spec: ['HL-02'],
  },
  {
    title: '다음 카드가 높을지 낮을지 맞혀요',
    body: '지금 카드보다 다음 카드가 높을지 낮을지 골라요. A가 가장 낮고 K가 가장 높아요. 고르면 바로 다음 카드가 열려요. 같은 숫자는 어느 쪽을 골라도 틀려요.',
    spec: ['HL-03', 'HL-04'],
  },
  {
    title: '이어서 맞힐수록 좋아요',
    body: '맞히면 지금 연속이 쌓이고, 틀리면 연속이 0으로 돌아가지만 게임은 계속돼요. 한 번 고르면 0.2초 동안은 다음 입력을 받지 않아요.',
    spec: ['HL-05', 'HL-06'],
  },
  {
    title: '가장 길게 이어 맞힌 사람이 이겨요',
    body: '제한 시간 안에 가장 길게 이어 맞힌 사람이 이겨요. 같으면 총 정답이 많은 사람이에요. 둘 다 같으면 공동 순위예요.',
    spec: ['HL-08'],
  },
  {
    title: '라운드를 여러 번 할 수 있어요',
    body: '라운드가 여러 번이면 라운드마다 카드 순서가 새로 정해지고, 최장 연속의 합이 큰 사람이 이겨요. 같으면 총 정답의 합이 큰 사람이에요.',
    spec: ['HL-09'],
  },
] as const;

export function highlowRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  HIGHLOW_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '다음 카드가 더 높을지 낮을지 맞혀서 가장 길게 이어 맞혀 보세요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '7 근처에서는 어느 쪽이든 비슷해요. 가운데에서 먼 카드일수록 정답이 더 뚜렷해요.',
    ),
  );
}
