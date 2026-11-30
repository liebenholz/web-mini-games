import { h } from '../../dom.js';

/** 탑 쌓기 규칙 시트 내용 (docs/specs/tower.md). 규칙 ID는 data-spec에 남긴다 */
export const TOWER_RULE_STEPS = [
  {
    title: '움직이는 블록을 탭해서 놓아요',
    body: '블록이 좌우로 오가요. 화면 아무 데나 탭하거나 아래 "놓기" 버튼을 누르면 그 자리에 놓여요. PC는 Space나 ↑ 키예요. 모두 같은 블록 움직임으로 각자 동시에 쌓아요.',
    spec: ['TW-03', 'TW-05', 'TW-10'],
  },
  {
    title: '어긋난 부분은 잘려요',
    body: '아래 층과 겹친 부분만 층이 되고 나머지는 떨어져요. 다음 블록은 그만큼 좁아져요. 아래 층과 거의 정확히 맞추면 "완벽!"이고 폭이 그대로예요.',
    spec: ['TW-06', 'TW-07', 'TW-08'],
  },
  {
    title: '한 층도 못 걸치면 끝나요',
    body: '블록이 아래 층에 하나도 걸치지 못하면 내 쌓기가 끝나요. 층이 올라갈수록 블록이 빨라져요. 제한 시간까지 쌓으면 그때까지 쌓은 층이 기록돼요.',
    spec: ['TW-04', 'TW-06', 'TW-09'],
  },
  {
    title: '가장 높이 쌓은 사람이 이겨요',
    body: '점수는 쌓은 층 수예요. 층 수가 많은 순서로 순위가 정해지고, 같은 점수는 공동 순위예요. 서버가 입력 기록으로 다시 계산해서 층 수를 확정해요.',
    spec: ['TW-09', 'TW-10'],
  },
  {
    title: '연결이 끊기면 기록이 없어요',
    body: '나가거나, 끊긴 채로 마감까지 돌아오지 않으면 그 판은 0층으로 끝나요. 끊겼다가 마감 전에 돌아오면 같은 화면에서 이어서 기록을 보낼 수 있어요.',
    spec: ['TW-10'],
  },
] as const;

export function towerRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  TOWER_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '움직이는 블록을 맞춰 가장 높이 쌓은 사람이 이겨요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '위에 보이는 점선은 아래 층의 양쪽 끝이에요. 블록이 점선에 딱 맞을 때 탭해 보세요. 한 번 잘린 폭은 돌아오지 않으니, 처음부터 조심해서 쌓는 게 좋아요.',
    ),
  );
}
