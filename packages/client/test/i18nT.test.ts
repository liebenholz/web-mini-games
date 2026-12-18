import { afterEach, describe, expect, it } from 'vitest';
import { t, useMessages } from '../src/i18n/t.js';

afterEach(() => useMessages('ko', {}));

describe('t(): 시트의 문구를 키로 가져온다', () => {
  it('{값} 자리를 채운다', () => {
    useMessages('ko', { 'i18n.autoNotice': '{lang} 화면' });
    expect(t('i18n.autoNotice', { lang: 'English' })).toBe('English 화면');
  });

  it('현재 언어에 없으면 한국어로 대신한다 (LC-03)', () => {
    useMessages('en', { 'common.close': 'Close' });
    expect(t('common.close')).toBe('Close');
    expect(t('common.language')).toBe('언어');
  });

  it('알려 주지 않은 값 자리는 그대로 둔다', () => {
    useMessages('ko', { 'i18n.autoNotice': '{lang} 화면' });
    expect((t as (k: string, p: object) => string)('i18n.autoNotice', {})).toBe('{lang} 화면');
  });

  it('복수형은 count로 고른다 (영어: one/other)', () => {
    useMessages('en', { 'x.n.one': '{count} item', 'x.n.other': '{count} items' });
    const call = t as (k: string, p: object) => string;
    expect(call('x.n', { count: 1 })).toBe('1 item');
    expect(call('x.n', { count: 3 })).toBe('3 items');
  });

  it('일본어·중국어는 복수형이 other 하나다', () => {
    useMessages('ja', { 'x.n.other': '{count}人' });
    expect((t as (k: string, p: object) => string)('x.n', { count: 1 })).toBe('1人');
  });
});
