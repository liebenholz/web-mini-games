import { h } from '../../dom.js';

/** 장애물 달리기 규칙 시트 내용 (docs/specs/runner.md). 규칙 ID는 data-spec에 남긴다 */
export const RUNNER_RULE_STEPS = [
  {
    title: '모두 같은 코스를 달려요',
    body: '시작하면 모두 같은 장애물을 같은 자리에서 만나요. 각자 자기 화면에서 동시에 달리고, 위쪽에 다른 사람의 진행이 막대로 보여요.',
    spec: ['RN-06', 'RN-08', 'RN-14'],
  },
  {
    title: '탭하면 점프해요',
    body: '화면 아무 데나 탭하거나 아래 "점프" 버튼을 눌러요. PC는 Space나 ↑ 키예요. 점프는 0.6초 동안 이어지고, 공중에서는 다시 뛸 수 없어요. 땅에 닿기 직전에 누르면 닿자마자 이어서 뛰어요.',
    spec: ['RN-03'],
  },
  {
    title: '부딪히면 끝나요',
    body: '장애물에 부딪히면 내 달리기가 끝나요. 갈수록 빨라져요. 제한 시간까지 달리면 거기까지의 거리가 기록돼요.',
    spec: ['RN-02', 'RN-05', 'RN-09'],
  },
  {
    title: '가장 멀리 간 사람이 이겨요',
    body: '점수는 달린 거리(m)예요. 점수가 높은 순서로 순위가 정해지고, 같은 점수는 공동 순위예요. 서버가 입력 기록으로 다시 계산해서 점수를 확정해요.',
    spec: ['RN-07', 'RN-10', 'RN-11'],
  },
  {
    title: '연결이 끊기면 기록이 없어요',
    body: '나가거나, 끊긴 채로 마감까지 돌아오지 않으면 그 판은 0점으로 끝나요. 끊겼다가 마감 전에 돌아오면 같은 화면에서 이어서 기록을 보낼 수 있어요.',
    spec: ['RN-13'],
  },
] as const;

export function runnerRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  RUNNER_RULE_STEPS.forEach((step, i) => {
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
    h('p', { class: 'rules-intro' }, '같은 코스를 함께 달리고, 가장 멀리 간 사람이 이겨요.'),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '장애물이 가까워지기 전에 미리 누르지 마세요. 점프는 한 번 뛰면 0.6초 동안 못 바꿔요. 장애물이 내 앞에 올 때 누르는 게 가장 안전해요.',
    ),
  );
}
