import { h } from '../../dom.js';

/** 사선 결투 규칙 시트 내용 (docs/specs/duel.md). 규칙 ID는 data-spec에 남긴다 */
export const DUEL_RULE_STEPS = [
  {
    title: '서 있을 곳과 방향을 몰래 골라요',
    body: '자유 위치에서는 판 위 아무 곳에 서서 아무 방향으로 쏠 수 있어요. 칸 방식에서는 한 칸에 서서 8방향 중 하나를 골라요. 확정하기 전에는 몇 번이든 바꿀 수 있고, 내가 고른 것은 나만 볼 수 있어요.',
    spec: ['DU-01', 'DU-02', 'DU-31'],
  },
  {
    title: '사선은 내 자리에서 판 끝까지',
    body: '고른 방향으로 판 끝까지 이어져요. 사람이 있어도 막히지 않고 뚫고 지나가요. 자유 위치에서는 사람마다 몸이 있어서, 사선 띠에 몸이 닿으면 맞아요.',
    spec: ['DU-03', 'DU-33', 'DU-34'],
  },
  {
    title: '모두 확정하면 한꺼번에 공개해요',
    body: '누군가의 사선 위에 서 있던 사람은 탈락해요. 판정은 동시에 해서, 사선의 주인이 같은 라운드에 탈락해도 그 사선은 유효해요. 같은 칸(자유 위치에서는 몸이 겹친 자리)에 선 사람끼리는 서로 맞히지 않아요.',
    spec: ['DU-04', 'DU-05', 'DU-06', 'DU-35'],
  },
  {
    title: '모두 탈락해야 하면 무효예요',
    body: '이번 판정으로 남은 사람 전원이 탈락해야 한다면 아무도 탈락하지 않고 다음 라운드로 가요.',
    spec: ['DU-07'],
  },
  {
    title: '마지막까지 남은 사람이 이겨요',
    body: '나중에 탈락할수록 순위가 높고, 같은 라운드에 탈락하면 공동 순위예요. 라운드 상한에 닿으면 남은 사람이 모두 공동 1위예요.',
    spec: ['DU-09', 'DU-10'],
  },
  {
    title: '시간이 지나면 대신 정해요',
    body: '시간 안에 확정하지 않으면 골라 둔 선택으로, 아무것도 안 골랐다면 무작위로 대신 정해요. 두 번 이어지면 봇이 이어서 해요. 직접 고르면 돌려받아요.',
    spec: ['DU-08'],
  },
] as const;

export function duelRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  DUEL_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '몰래 정한 위치와 방향으로 사선을 쏴서, 마지막까지 남는 사람이 이겨요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '구석은 사선이 짧아 안전하지만, 가운데는 사선이 길어 다른 사람을 맞히기 쉬워요. 자유 위치에서는 몸 크기가 클수록 모두가 사선에 맞기 쉬워져요.',
    ),
  );
}
