import { GAME_ID } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/games/catalog.js';
import { findGame, GAMES, gameByRoomType } from '../src/games/registry.js';
import ko from '../src/i18n/messages/ko.json';
import en from '../src/i18n/messages/en.json';
import ja from '../src/i18n/messages/ja.json';
import zh from '../src/i18n/messages/zh.json';

describe('게임 목록', () => {
  it('구현된 게임은 모두 플레이할 수 있다', () => {
    expect(GAMES.filter((g) => g.status === 'available').map((g) => g.id)).toEqual([
      'liars-dice',
      'gomoku',
      'one-card',
      'bulls-and-cows',
      'reversi',
      'updown-bomb',
      'balloon',
      'treasure',
      'yacht',
      'three-rolls',
      'lowest-unique',
      'thief',
      'doubt',
      'bingo',
      'duel',
      'highlow',
      'runner',
      'tower',
    ]);
    expect(findGame('treasure')).toMatchObject({ roomType: 'treasure', category: 'party' });
    expect(findGame('balloon')).toMatchObject({ roomType: 'balloon', category: 'party' });
    expect(findGame('updown-bomb')).toMatchObject({ roomType: 'updown_bomb', category: 'party' });
    expect(findGame('lowest-unique')).toMatchObject({ roomType: 'lowest_unique', category: 'number' });
    expect(findGame('three-rolls')).toMatchObject({ roomType: 'three_rolls', category: 'dice' });
    expect(findGame('duel')).toMatchObject({ roomType: 'duel', category: 'board' });
    expect(findGame('highlow')).toMatchObject({ roomType: 'highlow', category: 'challenge' });
    expect(findGame('runner')).toMatchObject({ roomType: 'runner', category: 'challenge' });
    expect(findGame('tower')).toMatchObject({ roomType: 'tower', category: 'challenge' });
    expect(findGame('bulls-and-cows')?.roomType).toBe('bulls_and_cows');
    expect(findGame('reversi')?.roomType).toBe('reversi');
    expect(findGame('gomoku')?.roomType).toBe('gomoku');
    expect(findGame('one-card')?.roomType).toBe('one_card');
  });

  it('준비 중인 게임은 방 종류와 규칙이 없다 (누를 수 없음)', () => {
    for (const g of GAMES.filter((x) => x.status !== 'available')) {
      expect(g.roomType).toBeNull();
      expect(g.rules).toBeNull();
    }
  });

  it('플레이 가능한 게임은 서버 방 종류와 규칙이 있다', () => {
    const dice = gameByRoomType(GAME_ID);
    expect(dice?.id).toBe('liars-dice');
    expect(dice?.rules).toBeTypeOf('function');
  });

  it('게임 주소 이름은 영문 소문자와 하이픈이고 겹치지 않는다', () => {
    const ids = CATALOG.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
    expect(ids).not.toContain('r');
  });

  it('확정 문구', () => {
    expect(findGame('liars-dice')?.tagline).toBe('내 주사위를 단서로 거짓말을 잡아내요');
  });
});

describe('게임 목록 문구 (시트의 catalog.* 키)', () => {
  const FIELDS = ['name', 'tagline', 'lead', 'players', 'minutes', 'aliases'] as const;
  const dictionaries = { ko, en, ja, zh } as Record<string, Record<string, string>>;

  for (const [locale, dict] of Object.entries(dictionaries)) {
    it(`${locale}: 모든 게임에 이름·소개·인원·시간·별칭이 있고 카테고리 이름도 있다`, () => {
      for (const g of CATALOG) {
        for (const f of FIELDS) expect(dict[`catalog.${g.id}.${f}`], `${g.id}.${f}`).toBeTruthy();
      }
      for (const c of ['party', 'challenge', 'board', 'card', 'dice', 'number']) {
        expect(dict[`catalog.category.${c}`], c).toBeTruthy();
      }
      expect(dict['site.description']).toBeTruthy();
    });
  }

  it('야추·야찌는 한국어 전용 별칭이다 (다른 언어에는 그 나라의 별칭을 따로 둔다)', () => {
    expect(ko['catalog.yacht.aliases']).toContain('야추');
    for (const d of [en, ja, zh]) {
      expect(d['catalog.yacht.aliases']).not.toMatch(/야추|야찌|yahtzee|ヤッツィー/i);
    }
  });

  it('검색 별칭에도 상표명(Perudo)을 쓰지 않는다 (CLAUDE.md)', () => {
    for (const d of [ko, en, ja, zh] as Record<string, string>[]) {
      expect(d['catalog.liars-dice.aliases']).not.toMatch(/perudo/i);
    }
  });

  it('표시 이름에 다른 회사 게임 이름을 쓰지 않는다 (LC-06)', () => {
    const banned = /othello|オセロ|奥赛罗|yahtzee|ヤッツィー|perudo|ヌメロン|numer0n|uno\b/i;
    for (const d of [ko, en, ja, zh] as Record<string, string>[]) {
      for (const g of CATALOG) expect(d[`catalog.${g.id}.name`]).not.toMatch(banned);
    }
  });
});
