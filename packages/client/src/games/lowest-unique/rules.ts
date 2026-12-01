import { h } from '../../dom.js';

/** 홀로 작은 수 규칙 시트 내용 (docs/specs/lowest-unique.md). 규칙 ID는 data-spec에 남긴다 */
export const LOWEST_UNIQUE_RULE_STEPS = [
  {
    title: '숫자 하나를 몰래 골라요',
    body: '숫자 범위는 1부터 참가 인원 수까지예요(6명이면 1~6). 모두 동시에 하나씩 고르고, 확정하면 바꿀 수 없어요. 서로 뭘 골랐는지는 공개 전까지 안 보여요.',
    spec: ['LU-01', 'LU-02'],
  },
  {
    title: '혼자만 고른 가장 작은 숫자가 이겨요',
    body: '모두 확정하면 한꺼번에 공개해요. 다른 사람과 겹치지 않고 혼자 고른 숫자 중 가장 작은 숫자를 고른 사람이 그 라운드의 승자예요. 혼자 고른 숫자가 없으면 승자가 없어요.',
    spec: ['LU-03', 'LU-04'],
  },
  {
    title: '라운드 승자가 1점',
    body: '라운드 수(3·5·7)만큼 반복하고, 점수가 가장 높은 사람이 이겨요. 같은 점수는 공동 순위예요.',
    spec: ['LU-05', 'LU-06'],
  },
  {
    title: '1위가 같으면 서든데스',
    body: '1위가 둘 이상이면 그 사람들끼리 숫자 범위를 줄여 한 번 더 해요. 승자가 나오면 끝나고, 3번 해도 못 가리면 공동 1위예요.',
    spec: ['LU-06'],
  },
  {
    title: '시간이 지나면 대신 골라요',
    body: '시간 안에 확정하지 않으면 숫자를 무작위로 대신 골라요. 두 번 이어지면 봇이 이어서 해요. 직접 고르면 돌려받아요.',
    spec: ['LU-03', 'LU-07'],
  },
] as const;

export function lowestUniqueRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  LOWEST_UNIQUE_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '혼자만 고른 숫자 중 가장 작은 숫자를 고른 사람이 라운드 승자예요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '1은 모두가 노리기 쉬워서 겹치기 쉬워요. 남들이 어디를 고를지 읽어 보세요.',
    ),
  );
}
