import { h } from '../../dom.js';

/** 빙고 규칙 시트 내용 (docs/specs/bingo.md). 규칙 ID는 data-spec에 남긴다 */
export const BINGO_RULE_STEPS = [
  {
    title: '내 빙고판을 만들어요',
    body: '5×5 칸에 1~25를 한 번씩 적어요. 직접 한 칸씩 적거나 "무작위"로 한 번에 채워도 돼요. 시간이 끝나면 빈 칸은 알아서 채워져요.',
    spec: ['BG-01', 'BG-02', 'BG-03'],
  },
  {
    title: '차례대로 숫자를 불러요',
    body: '내 차례에 아직 안 나온 숫자를 하나 골라 불러요. 부른 숫자는 모든 사람의 판에서 지워져요.',
    spec: ['BG-04', 'BG-05'],
  },
  {
    title: '한 줄을 모두 지우면 1줄이에요',
    body: '가로 5줄, 세로 5줄, 대각선 2줄까지 모두 12줄이에요. 대각선도 똑같이 1줄이고, 한 칸이 여러 줄에 걸리면 각각 세요.',
    spec: ['BG-06'],
  },
  {
    title: '먼저 3줄을 만들면 이겨요',
    body: '숫자를 부른 직후에 목표 줄 수(기본 3줄)를 만든 사람이 이겨요. 내가 부르지 않아도 돼요. 같은 숫자로 동시에 만들면 공동 1위예요.',
    spec: ['BG-07', 'BG-08', 'BG-09'],
  },
  {
    title: '시간이 지나면 대신 불러요',
    body: '시간 안에 못 고르면 안 나온 숫자 중 하나를 대신 불러요. 두 번 연속이면 봇이 이어서 하고, 직접 하면 돌려받아요.',
    spec: ['BG-10'],
  },
] as const;

export function bingoRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  BINGO_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '나만의 빙고판에 숫자를 지우며, 먼저 3줄을 완성해요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '한 칸이 여러 줄에 걸치는 가운데 칸과 모서리를 잘 쓰면 줄을 빨리 만들 수 있어요.',
    ),
  );
}
