import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/games/catalog.js';
import { nameCollator } from '../src/i18n/locale.js';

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
