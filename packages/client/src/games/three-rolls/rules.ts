import { h } from '../../dom.js';

/** 세 번 굴리기 규칙 시트 내용 (docs/specs/three-rolls.md). 규칙 ID는 data-spec에 남긴다 */
export const THREE_ROLLS_RULE_STEPS = [
  {
    title: '주사위 5개를 굴려요',
    body: '라운드가 시작되면 모두 동시에 주사위 5개를 굴려요. 내 주사위는 나만 볼 수 있어요.',
    spec: ['TR-01'],
  },
  {
    title: '마음에 드는 눈은 고정하고 다시 굴려요',
    body: '주사위를 누르면 고정돼요. "나머지 다시 굴리기"를 누르면 고정하지 않은 주사위만 새로 나와요. 다시 굴리기는 최대 2번, 처음 굴림까지 합쳐 3번이에요.',
    spec: ['TR-02'],
  },
  {
    title: '이대로 멈추면 합계가 확정돼요',
    body: '"이대로 멈추기"를 누르거나 다시 굴리기를 다 쓰면 합계가 정해지고 되돌릴 수 없어요. 시간이 끝나면 그때의 주사위 그대로 확정돼요. 다른 사람의 합계와 남은 횟수는 보이지만 주사위 눈은 공개 전까지 안 보여요.',
    spec: ['TR-03', 'TR-05'],
  },
  {
    title: '합계가 가장 큰 사람이 이겨요',
    body: '모두 확정하면 주사위를 한꺼번에 공개해요. 합계가 큰 순서대로 순위가 정해지고 같은 합계는 공동 순위예요.',
    spec: ['TR-04', 'TR-06'],
  },
  {
    title: '서바이벌은 가장 낮은 합이 탈락해요',
    body: '서바이벌에서는 매 라운드 합계가 가장 낮은 사람이 탈락하고, 마지막까지 남은 사람이 이겨요. 가장 낮은 합이 여럿이면 모두 탈락하고, 모두 같은 합이면 아무도 탈락하지 않고 다시 해요.',
    spec: ['TR-07', 'TR-08'],
  },
  {
    title: '시간이 지나면 대신 확정해요',
    body: '아무것도 못 하고 시간이 끝나는 일이 두 번 이어지면 봇이 이어서 해요. 직접 행동하면 돌려받아요.',
    spec: ['TR-09'],
  },
] as const;

export function threeRollsRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  THREE_ROLLS_RULE_STEPS.forEach((step, i) => {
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
    h(
      'p',
      { class: 'rules-intro' },
      '제한 시간 안에 주사위 5개를 최대 3번 굴려 합계가 가장 큰 사람이 이겨요.',
    ),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '다른 사람의 합계가 높게 보이면 한 번 더 굴려 볼 만해요. 낮은 눈만 골라 다시 굴리면 합계가 올라갈 확률이 커요.',
    ),
  );
}
