import { CATEGORY_ORDER, type GameCategory } from '../games/catalog.js';
import { categoryLabel } from '../games/catalogText.js';

/**
 * 메인 화면 검색·필터의 순수 계산 (2026-11-28). DOM을 쓰지 않아 단위 테스트가 쉽다.
 * 검색은 이름, 한 줄 소개, 카테고리 이름에서 찾고, 띄어 쓴 낱말은 모두 들어 있어야 한다 (AND).
 * 필터 상태는 주소(`/?q=…&c=party`)에 남겨 뒤로 가기, 새로고침, 링크 공유가 그대로 된다.
 */
export interface HubQuery {
  readonly q: string;
  readonly c: GameCategory | '';
}

export interface Searchable {
  readonly name: string;
  readonly tagline: string;
  readonly category: GameCategory;
  /** 다른 이름(별칭)과 영문 이름. 화면에는 안 보이고 검색에서만 쓴다 (2026-11-29) */
  readonly aliases?: readonly string[];
}

/** 초성 19개 (한글 낱자 자음) */
const CHOSEONG = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const HANGUL_FIRST = 0xac00;
const HANGUL_LAST = 0xd7a3;

/** 한글 글자(가~힣)의 초성. 한글이 아니면 null */
export function choseongOf(ch: string): string | null {
  const code = ch.charCodeAt(0);
  if (ch.length !== 1 || code < HANGUL_FIRST || code > HANGUL_LAST) return null;
  return CHOSEONG[Math.floor((code - HANGUL_FIRST) / 588)] ?? null;
}

/** 글 속에서 검색어와 맞는 구간들. choseong이 켜져 있으면 검색어의 초성 자음이 글자의 초성과 맞아도 된다 */
function findAll(hay: string, word: string, choseong: boolean): [number, number][] {
  const out: [number, number][] = [];
  if (!word) return out;
  for (let i = 0; i + word.length <= hay.length; i += 1) {
    let ok = true;
    for (let k = 0; k < word.length && ok; k += 1) {
      const w = word[k] as string;
      const c = hay[i + k] as string;
      ok = w === c || (choseong && CHOSEONG.includes(w) && choseongOf(c) === w);
    }
    if (ok) out.push([i, i + word.length]);
  }
  return out;
}

const squash = (s: string): string => s.replace(/\s+/g, '');

/** 이름이나 별칭에서 찾는 경우: 초성도 되고, 띄어쓰기는 무시한다 ("보물찾기"로 "보물 찾기"를 찾는다) */
function matchesNameLike(text: string, word: string): boolean {
  const t = normalizeQuery(text);
  return findAll(t, word, true).length > 0 || findAll(squash(t), word, true).length > 0;
}

/** 비교용으로 정리: NFC, 소문자, 앞뒤 공백 제거, 연속 공백 하나로 */
export function normalizeQuery(input: string): string {
  return input.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

const terms = (q: string): string[] => normalizeQuery(q).split(' ').filter(Boolean);

export function parseHubQuery(search: string): HubQuery {
  const params = new URLSearchParams(search);
  const q = (params.get('q') ?? '').slice(0, 40);
  const c = params.get('c') ?? '';
  return { q, c: CATEGORY_ORDER.find((k) => k === c) ?? '' };
}

/** 빈 값은 주소에 쓰지 않는다. 아무 필터도 없으면 '' */
export function hubQueryString(query: HubQuery): string {
  const params = new URLSearchParams();
  if (normalizeQuery(query.q)) params.set('q', query.q.trim());
  if (query.c) params.set('c', query.c);
  const s = params.toString();
  return s ? `?${s}` : '';
}

/** 한 낱말이 이 게임과 맞는지. 소개와 카테고리는 글자 그대로, 이름과 별칭은 초성·띄어쓰기 무시까지 */
function wordMatches(g: Searchable, w: string, withAliases: boolean): boolean {
  if (matchesNameLike(g.name, w)) return true;
  if (normalizeQuery(`${g.tagline} ${categoryLabel(g.category)}`).includes(w)) return true;
  return withAliases && (g.aliases ?? []).some((a) => matchesNameLike(a, w));
}

export function filterGames<T extends Searchable>(games: readonly T[], query: HubQuery): T[] {
  const words = terms(query.q);
  return games.filter((g) => {
    if (query.c && g.category !== query.c) return false;
    if (words.length === 0) return true;
    return words.every((w) => wordMatches(g, w, true));
  });
}

/**
 * 이름·소개로는 안 맞고 별칭으로만 찾은 경우 그 별칭 (카드에 "오셀로로 찾았어요"를 보여 준다). 아니면 null
 */
export function aliasHit(g: Searchable, q: string): string | null {
  const words = terms(q);
  if (words.length === 0 || !(g.aliases ?? []).length) return null;
  if (words.every((w) => wordMatches(g, w, false))) return null;
  for (const a of g.aliases ?? []) if (words.some((w) => matchesNameLike(a, w))) return a;
  return null;
}

/** 칩 옆에 보여 주는 게임 수. '' 키는 전체 */
export function categoryCounts(games: readonly Searchable[]): Record<'' | GameCategory, number> {
  const out: Record<'' | GameCategory, number> = {
    '': games.length,
    party: 0,
    challenge: 0,
    board: 0,
    card: 0,
    dice: 0,
    number: 0,
  };
  for (const g of games) out[g.category] += 1;
  return out;
}

export interface Piece {
  readonly text: string;
  readonly hit: boolean;
}

/** 검색어와 맞는 글자를 표시하려고 글을 조각낸다 (겹치는 범위는 합친다) */
export function splitHighlight(text: string, q: string): Piece[] {
  const words = terms(q);
  if (words.length === 0) return [{ text, hit: false }];
  const lower = text.normalize('NFC').toLowerCase();
  // 소문자로 바꿔도 길이가 달라지는 글자가 있으면 표시를 포기한다
  if (lower.length !== text.normalize('NFC').length) return [{ text, hit: false }];
  const base = text.normalize('NFC');
  const ranges: [number, number][] = [];
  for (const w of words) ranges.push(...findAll(lower, w, true));
  if (ranges.length === 0) return [{ text: base, hit: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  const out: Piece[] = [];
  let pos = 0;
  for (const [a, b] of merged) {
    if (a > pos) out.push({ text: base.slice(pos, a), hit: false });
    out.push({ text: base.slice(a, b), hit: true });
    pos = b;
  }
  if (pos < base.length) out.push({ text: base.slice(pos), hit: false });
  return out;
}
