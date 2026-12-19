import { t, tKey } from '../i18n/t.js';
import type { GameCategory } from './catalog.js';

type GameTextField = 'name' | 'tagline' | 'lead' | 'players' | 'minutes' | 'aliases';

/** 게임 목록의 문구 (시트의 catalog.<id>.*). 현재 화면 언어로 읽는다 */
export function gameText(id: string, field: GameTextField): string {
  return tKey(`catalog.${id}.${field}`) ?? '';
}

/** 검색 별칭: 시트에는 | 로 이어 적는다. 화면 언어의 별칭만 쓴다 (야추 같은 한국어 전용 별칭이 있다) */
export function gameAliases(id: string): readonly string[] {
  return gameText(id, 'aliases')
    .split('|')
    .map((a) => a.trim())
    .filter(Boolean);
}

export function categoryLabel(category: GameCategory): string {
  return tKey(`catalog.category.${category}`) ?? category;
}

export function siteDescription(): string {
  return t('site.description');
}
