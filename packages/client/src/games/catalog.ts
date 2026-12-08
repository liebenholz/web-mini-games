/**
 * 게임 목록의 순수 데이터. 화면(registry.ts)과 빌드(vite.config.ts의 링크 미리보기)가 같이 읽는다.
 * DOM이나 다른 모듈을 import하지 않는다 (빌드 설정에서도 불러오기 때문)
 */
export type GameCategory = 'dice' | 'card' | 'board' | 'number' | 'party' | 'challenge';

/** 메인 화면 필터 칩의 순서와 이름 (2026-11-28 검색·필터) */
export const CATEGORY_ORDER: readonly GameCategory[] = [
  'party',
  'challenge',
  'board',
  'card',
  'dice',
  'number',
];
export const CATEGORY_LABEL: Readonly<Record<GameCategory, string>> = {
  party: '파티',
  challenge: '챌린지',
  board: '보드',
  card: '카드',
  dice: '주사위',
  number: '숫자',
};

export interface GameCatalogEntry {
  /** 주소에 쓰는 이름: /<id>, /<id>/r/<코드> */
  readonly id: string;
  readonly name: string;
  /** 메인 카드 한 줄 소개, 링크 미리보기 설명 */
  readonly tagline: string;
  /** 게임 로비 소개 문장 */
  readonly lead: string;
  readonly players: string;
  readonly minutes: string;
  readonly category: GameCategory;
  /** 검색에서만 쓰는 다른 이름과 영문 이름 (화면에는 안 보인다). 초성·띄어쓰기 무시 검색은 이름과 별칭에 적용된다 */
  readonly aliases?: readonly string[];
  /** 코드가 없는 게임은 coming-soon: 카드만 보이고 누를 수 없다 */
  readonly status: 'available' | 'coming-soon';
}

export const SITE = {
  name: 'WMG',
  fullName: 'Web Multiplayer Ground',
  description: '링크 하나로 친구와 바로 하는 미니게임.',
} as const;

export const CATALOG: readonly GameCatalogEntry[] = [
  {
    id: 'liars-dice',
    name: '거짓말쟁이 주사위',
    tagline: '내 주사위를 단서로 거짓말을 잡아내요',
    lead: '내 주사위만 보고, 판 위에 몇 개가 있는지 부르세요. 거짓말 같으면 "라이어!"',
    players: '2~6명',
    minutes: '5~10분',
    category: 'dice',
    aliases: ['라이어 다이스', '라이어', '라이어 게임', 'liars dice'],
    status: 'available',
  },
  {
    id: 'gomoku',
    name: '오목',
    tagline: '다섯 개를 먼저 잇는 사람이 이겨요',
    lead: '가로, 세로, 대각선으로 다섯 개를 먼저 이어요.',
    players: '2명',
    minutes: '5분',
    category: 'board',
    aliases: ['오목', '五目', 'gomoku', 'five in a row'],
    status: 'available',
  },
  {
    id: 'one-card',
    name: '원카드',
    tagline: '패를 먼저 다 내는 사람이 이겨요',
    lead: '같은 모양이나 숫자를 내고, 특수 카드로 상대를 막아요.',
    players: '2~6명',
    minutes: '10분',
    category: 'card',
    aliases: ['원 카드', 'onecard', 'one card'],
    status: 'available',
  },
  {
    id: 'bulls-and-cows',
    name: '숫자야구',
    tagline: '스트라이크와 볼로 상대 숫자를 맞혀요',
    lead: '상대의 비밀 숫자를 스트라이크와 볼로 추리해요.',
    players: '2명',
    minutes: '5분',
    category: 'number',
    aliases: ['야구 게임', '숫자 야구', 'bulls and cows', '불스 앤 카우스'],
    status: 'available',
  },
  {
    id: 'reversi',
    name: '리버시',
    tagline: '끼워서 뒤집고, 돌이 많은 쪽이 이겨요',
    lead: '상대 돌을 내 돌 사이에 끼우면 내 색으로 뒤집혀요. 끝났을 때 돌이 많으면 이겨요.',
    players: '2명',
    minutes: '10분',
    category: 'board',
    aliases: ['오셀로', '오델로', 'othello', 'reversi'],
    status: 'available',
  },
  {
    id: 'updown-bomb',
    name: '업다운 숫자폭탄',
    tagline: '범위를 좁히다 폭탄 숫자를 말하면 당첨',
    lead: '숨은 폭탄 숫자를 피해 차례대로 숫자를 말해요. 폭탄을 말한 사람이 당첨!',
    players: '2~12명',
    minutes: '1~3분',
    category: 'party',
    aliases: ['업다운', '숫자 폭탄', '폭탄 돌리기', '폭탄 게임', 'updown'],
    status: 'available',
  },
  {
    id: 'balloon',
    name: '풍선 터뜨리기',
    tagline: '바람을 불다 풍선이 터지면 당첨',
    lead: '차례대로 1~3번씩 풍선에 바람을 불어요. 언제 터질지는 아무도 몰라요. 터뜨린 사람이 당첨!',
    players: '2~12명',
    minutes: '1~3분',
    category: 'party',
    aliases: ['풍선', '풍선 터트리기', '풍선 불기', 'balloon'],
    status: 'available',
  },
  {
    id: 'treasure',
    name: '보물 찾기',
    tagline: '보물에 가장 가까이 고르면 당첨',
    lead: '모두 동시에 몰래 한 칸씩 골라요. 보물에 가장 가까운 사람이 당첨! 같은 거리면 다시 골라요.',
    players: '2~12명',
    minutes: '1~2분',
    category: 'party',
    aliases: ['보물찾기', '보물 찾기', 'treasure hunt'],
    status: 'available',
  },
  {
    id: 'yacht',
    name: '요트 주사위',
    tagline: '주사위 5개로 12칸을 채워 점수를 겨뤄요',
    lead: '한 차례에 3번까지 굴려 12가지 족보 중 빈칸 하나에 기록해요. 합계가 가장 높은 사람이 이겨요.',
    players: '2~4명',
    minutes: '8~12분',
    category: 'dice',
    aliases: ['요트', '요트 다이스', '야추', '야찌', '야추 다이스', 'yacht'],
    status: 'available',
  },
  {
    id: 'three-rolls',
    name: '세 번 굴리기',
    tagline: '주사위를 세 번까지 굴려 합계를 겨뤄요',
    lead: '제한 시간 안에 주사위 5개를 최대 3번 굴려요. 마음에 드는 눈은 고정하고, 합계가 가장 큰 사람이 이겨요.',
    players: '2~8명',
    minutes: '1~2분',
    category: 'dice',
    aliases: ['주사위 세 번', '주사위 합계', '세번굴리기', '주사위 굴리기', 'three rolls', 'dice'],
    status: 'available',
  },
  {
    id: 'lowest-unique',
    name: '홀로 작은 수',
    tagline: '혼자만 고른 가장 작은 숫자가 이겨요',
    lead: '모두 동시에 숫자 하나를 몰래 골라요. 다른 사람과 겹치지 않은 숫자 중 가장 작은 숫자를 고른 사람이 라운드 승자!',
    players: '3~12명',
    minutes: '2~4분',
    category: 'number',
    aliases: ['최저 고유 숫자', '작은 수', '숫자 심리전', '홀로 작은수', 'lowest unique', 'unique'],
    status: 'available',
  },
  {
    id: 'thief',
    name: '도둑잡기',
    tagline: '조커를 마지막까지 들고 있으면 당첨',
    lead: '다음 사람의 패에서 한 장씩 뽑아 같은 숫자 짝을 내려놓아요. 조커를 끝까지 든 한 명이 당첨!',
    players: '2~6명',
    minutes: '2~4분',
    category: 'card',
    aliases: ['도둑 잡기', '조커 뽑기', '올드메이드', 'old maid'],
    status: 'available',
  },
  {
    id: 'doubt',
    name: '다우트',
    tagline: '엎어 낸 카드가 거짓이면 의심해요',
    lead: '정해진 숫자를 말하며 카드를 엎어서 내요. 거짓말은 해도 되지만 들키면 쌓인 카드를 전부 가져가요. 패를 먼저 다 내면 승리!',
    players: '2~6명',
    minutes: '5~10분',
    category: 'card',
    aliases: ['거짓말 카드', '치트', 'cheat', 'bluff'],
    status: 'available',
  },
  {
    id: 'bingo',
    name: '빙고',
    tagline: '내 판의 숫자를 지워 먼저 3줄을 만들어요',
    lead: '1~25로 나만의 5×5 판을 만들고, 차례대로 숫자를 불러요. 부른 숫자는 모두의 판에서 지워지고 가로·세로·대각선 3줄을 먼저 만들면 승리!',
    players: '2~6명',
    minutes: '3~6분',
    category: 'number',
    aliases: ['bingo'],
    status: 'available',
  },
  {
    id: 'duel',
    name: '사선 결투',
    tagline: '몰래 정한 위치와 방향으로 사선을 쏴요',
    lead: '모두 동시에 판 위의 위치 하나와 방향 하나를 몰래 골라요. 공개하면 사선 위에 서 있던 사람이 탈락하고, 마지막까지 남은 사람이 이겨요!',
    players: '2~8명',
    minutes: '3~6분',
    category: 'board',
    aliases: ['결투', '사선', '사격', '레이저', '방향 맞히기', 'duel', 'line of fire'],
    status: 'available',
  },
  {
    id: 'highlow',
    name: '높낮이 맞히기',
    tagline: '다음 카드가 높을지 낮을지 길게 이어 맞혀요',
    lead: '모두 같은 순서의 카드를 각자 풀어요. 다음 카드가 높은지 낮은지 맞히고, 가장 길게 이어 맞힌 사람이 이겨요!',
    players: '2~8명',
    minutes: '1~5분',
    category: 'challenge',
    aliases: ['높낮이', '하이로우', '카드 맞히기', '다음 카드', '연속 맞히기', 'highlow', 'higher lower'],
    status: 'available',
  },
  {
    id: 'runner',
    name: '장애물 달리기',
    tagline: '장애물을 뛰어넘어 가장 멀리 달려요',
    lead: '탭해서 점프! 모두 같은 코스를 함께 달려요. 부딪히면 끝이고, 가장 멀리 간 사람이 이겨요.',
    players: '2~8명',
    minutes: '1~2분',
    category: 'challenge',
    aliases: ['러너', '달리기', '점프', '런', 'runner', 'run'],
    status: 'available',
  },
  {
    id: 'tower',
    name: '탑 쌓기',
    tagline: '움직이는 블록을 맞춰 가장 높이 쌓아요',
    lead: '탭해서 블록을 놓아요! 어긋난 부분은 잘려 나가고, 한 층도 못 걸치면 끝이에요. 가장 높이 쌓은 사람이 이겨요.',
    players: '2~8명',
    minutes: '1~2분',
    category: 'challenge',
    aliases: ['쌓기', '블록 쌓기', '타워', 'tower'],
    status: 'available',
  },
];
