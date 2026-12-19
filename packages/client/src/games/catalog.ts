/**
 * 게임 목록의 순수 데이터. 화면(registry.ts)과 빌드(vite.config.ts의 링크 미리보기)가 같이 읽는다.
 * DOM이나 다른 모듈을 import하지 않는다 (빌드 설정에서도 불러오기 때문)
 */
export type GameCategory = 'dice' | 'card' | 'board' | 'number' | 'party' | 'challenge';

/** 메인 화면 필터 칩의 순서 (2026-11-28 검색·필터). 이름은 시트의 catalog.category.* (catalogText.ts) */
export const CATEGORY_ORDER: readonly GameCategory[] = [
  'party',
  'challenge',
  'board',
  'card',
  'dice',
  'number',
];

/**
 * 게임 이름·소개·인원·시간·별칭 같은 문구는 여기 없다. 번역 시트(i18n/strings.csv)의 catalog.<id>.* 키에 있고
 * 화면은 catalogText.ts로, 링크 미리보기(vite.config.ts)는 한국어 사전(ko.json)으로 읽는다
 */
export interface GameCatalogEntry {
  /** 주소에 쓰는 이름: /<id>, /<id>/r/<코드> */
  readonly id: string;
  readonly category: GameCategory;
  /** 코드가 없는 게임은 coming-soon: 카드만 보이고 누를 수 없다 */
  readonly status: 'available' | 'coming-soon';
}

/** 브랜드 이름은 번역하지 않는다. 설명 문장은 시트의 site.description */
export const SITE = {
  name: 'WMG',
  fullName: 'Web Multiplayer Ground',
} as const;

export const CATALOG: readonly GameCatalogEntry[] = [
  {
    id: 'liars-dice',
    category: 'dice',
    status: 'available',
  },
  {
    id: 'gomoku',
    category: 'board',
    status: 'available',
  },
  {
    id: 'one-card',
    category: 'card',
    status: 'available',
  },
  {
    id: 'bulls-and-cows',
    category: 'number',
    status: 'available',
  },
  {
    id: 'reversi',
    category: 'board',
    status: 'available',
  },
  {
    id: 'updown-bomb',
    category: 'party',
    status: 'available',
  },
  {
    id: 'balloon',
    category: 'party',
    status: 'available',
  },
  {
    id: 'treasure',
    category: 'party',
    status: 'available',
  },
  {
    id: 'yacht',
    category: 'dice',
    status: 'available',
  },
  {
    id: 'three-rolls',
    category: 'dice',
    status: 'available',
  },
  {
    id: 'lowest-unique',
    category: 'number',
    status: 'available',
  },
  {
    id: 'thief',
    category: 'card',
    status: 'available',
  },
  {
    id: 'doubt',
    category: 'card',
    status: 'available',
  },
  {
    id: 'bingo',
    category: 'number',
    status: 'available',
  },
  {
    id: 'duel',
    category: 'board',
    status: 'available',
  },
  {
    id: 'highlow',
    category: 'challenge',
    status: 'available',
  },
  {
    id: 'runner',
    category: 'challenge',
    status: 'available',
  },
  {
    id: 'tower',
    category: 'challenge',
    status: 'available',
  },
];
