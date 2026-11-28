import { h } from '../../dom.js';

/** 다우트 규칙 시트 내용 (docs/specs/doubt.md). 규칙 ID는 data-spec에 남긴다 */
export const DOUBT_RULE_STEPS = [
  {
    title: '카드를 나누고, 정해진 숫자를 말해요',
    body: '카드 52장을 모두 나눠요. 차례마다 숫자가 A, 2, 3 … K, 다시 A 순서로 정해져 있어요. 내 차례의 숫자를 말하면서 카드를 1~4장 엎어서 내요.',
    spec: ['DB-01', 'DB-02', 'DB-03', 'DB-04'],
  },
  {
    title: '거짓말을 해도 돼요',
    body: '낸 카드가 그 숫자가 아니어도 돼요. 다음 사람은 그냥 자기 카드를 내서 넘어가거나, "의심!"을 외칠 수 있어요.',
    spec: ['DB-04', 'DB-05'],
  },
  {
    title: '의심하면 카드를 뒤집어요',
    body: '방금 낸 카드가 모두 말한 숫자였으면 의심한 사람이, 한 장이라도 다르면 낸 사람이 쌓인 카드를 전부 가져가요. 그다음은 의심한 사람 차례예요.',
    spec: ['DB-05', 'DB-06', 'DB-07'],
  },
  {
    title: '패를 먼저 다 내면 이겨요',
    body: '마지막 카드를 낸 뒤 다음 사람이 "인정"하거나, 의심했는데 사실이면 승리해요. 거짓말이 들키면 쌓인 카드를 가져가고 계속해요.',
    spec: ['DB-08', 'DB-09'],
  },
  {
    title: '시간이 지나면 대신 해요',
    body: '시간 안에 못 하면 한 장을 대신 내요(인정할 차례면 인정해요). 두 번 연속이면 봇이 이어서 하고, 직접 하면 돌려받아요.',
    spec: ['DB-13'],
  },
] as const;

export function doubtRules(): HTMLElement {
  const list = h('ol', { class: 'rules-steps' });
  DOUBT_RULE_STEPS.forEach((step, i) => {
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
      '카드를 엎어서 내며 숫자를 속이고, 거짓말을 알아채면 "다우트!"를 외쳐요.',
    ),
    list,
    h(
      'p',
      { class: 'rules-tip' },
      h('b', {}, '팁 '),
      '내 패에 그 숫자가 많으면 상대의 주장이 거짓일 가능성이 커요. 한 숫자는 4장뿐이니까요.',
    ),
  );
}
