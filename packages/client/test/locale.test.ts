import { describe, expect, it } from 'vitest';
import { GAMES as CATALOG } from '../src/games/registry.js';
import { matchLanguage, nameCollator, parseEnabled, pickLocale } from '../src/i18n/locale.js';

describe('이름 정렬 (다국어 대비)', () => {
  it('한국어는 가나다 순이다', () => {
    const names = ['풍선 터뜨리기', '다우트', '거짓말쟁이 주사위', '빙고', '오목'];
    expect([...names].sort(nameCollator('ko'))).toEqual([
      '거짓말쟁이 주사위',
      '다우트',
      '빙고',
      '오목',
      '풍선 터뜨리기',
    ]);
  });

  it('영어는 알파벳 순이고 대소문자를 가리지 않는다', () => {
    expect(['yacht', 'Bingo', 'doubt', 'Gomoku'].sort(nameCollator('en'))).toEqual([
      'Bingo',
      'doubt',
      'Gomoku',
      'yacht',
    ]);
  });

  it('일본어와 중국어도 그 언어의 순서로 비교한다 (오십음도, 병음)', () => {
    expect(['か', 'あ', 'さ'].sort(nameCollator('ja'))).toEqual(['あ', 'か', 'さ']);
    // 병음: tou(骰) < wu(五)
    expect(['五子棋', '骰子'].sort(nameCollator('zh'))).toEqual(['骰子', '五子棋']);
  });

  it('모르는 언어 코드도 던지지 않고 기본 순서로 비교한다', () => {
    expect(() => [...CATALOG].map((g) => g.name).sort(nameCollator('not a locale'))).not.toThrow();
  });
});

describe('LC-T06: 화면 언어 고르기', () => {
  const all = parseEnabled('ko,en,ja,zh');

  it('켜는 언어 목록은 한국어가 맨 앞이고 모르는 값은 무시한다', () => {
    expect(parseEnabled(undefined)).toEqual(['ko']);
    expect(parseEnabled('en, xx ,ja,en')).toEqual(['ko', 'en', 'ja']);
  });

  it('브라우저 언어 태그를 지원 언어로 바꾼다 (중국어는 간체 하나)', () => {
    expect(matchLanguage('en-US')).toBe('en');
    expect(matchLanguage('zh-Hant-TW')).toBe('zh');
    expect(matchLanguage('ja')).toBe('ja');
    expect(matchLanguage('fr-FR')).toBeNull();
  });

  it('저장값이 먼저고, 없으면 브라우저 언어, 없으면 한국어다', () => {
    expect(pickLocale({ saved: 'ja', languages: ['en-US'], enabled: all })).toEqual({
      locale: 'ja',
      auto: false,
    });
    expect(pickLocale({ saved: null, languages: ['fr', 'en-US'], enabled: all })).toEqual({
      locale: 'en',
      auto: true,
    });
    expect(pickLocale({ saved: null, languages: ['fr'], enabled: all })).toEqual({
      locale: 'ko',
      auto: false,
    });
  });

  it('한국어 브라우저는 안내 없이 한국어다', () => {
    expect(pickLocale({ saved: null, languages: ['ko-KR', 'en'], enabled: all })).toEqual({
      locale: 'ko',
      auto: false,
    });
  });

  it('켜지 않은 언어는 저장값이어도, 브라우저 언어여도 고르지 않는다', () => {
    const koOnly = parseEnabled(undefined);
    expect(pickLocale({ saved: 'en', languages: ['en-US'], enabled: koOnly })).toEqual({
      locale: 'ko',
      auto: false,
    });
    expect(pickLocale({ saved: 'xx', languages: [], enabled: all })).toEqual({ locale: 'ko', auto: false });
  });
});
