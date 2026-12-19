import { afterEach, describe, expect, it } from 'vitest';
import { describeError, describeServerError } from '../src/joinErrors.js';
import { initialOf, playerName } from '../src/i18n/names.js';
import { longDate } from '../src/statsChart.js';
import { t, tKey, useMessages } from '../src/i18n/t.js';

afterEach(() => useMessages('ko', {}));

describe('L1: 공통 문구가 한국어 화면에서 이전과 같다 (LC-T03)', () => {
  it('오류 코드별 문구와 알 수 없는 코드', () => {
    expect(describeError('ROOM_FULL')).toBe('방이 가득 찼습니다.');
    expect(describeError('INVALID_NICKNAME')).toBe('닉네임은 2~12자로 입력해 주세요.');
    expect(describeError('NETWORK')).toBe('서버에 연결할 수 없습니다. 네트워크를 확인해 주세요.');
    expect(describeError('SOMETHING_NEW')).toBe('요청을 처리하지 못했습니다.');
  });

  it('게임 안 거부는 시트에 코드가 있으면 시트 문구, 없으면 서버 문장, 그것도 없으면 일반 문구', () => {
    expect(describeServerError('NOT_YOUR_TURN', '서버 문장')).toBe('내 차례가 아닙니다.');
    expect(describeServerError('NEW_CODE', '서버 문장')).toBe('서버 문장');
    expect(describeServerError('NEW_CODE')).toBe('요청을 처리하지 못했습니다.');
  });

  it('날짜: 11월 24일 (화)', () => {
    expect(longDate('2026-11-24')).toBe('11월 24일 (화)');
  });

  it('복수형 키는 한국어에서 other를 쓴다', () => {
    expect(t('hub.countAll', { count: 18 })).toBe('게임 18개');
    expect(t('hub.countFiltered', { count: 1 })).toBe('1개 게임');
    expect(t('waiting.botsFillCount', { count: 2 })).toBe('빈자리 2개는 봇이 채워요');
  });
});

describe('L1: 다른 언어에서 같은 키를 쓴다', () => {
  it('오류 문구는 화면 언어로 바뀐다', () => {
    useMessages('en', { 'error.ROOM_FULL': 'The room is full.' });
    expect(describeError('ROOM_FULL')).toBe('The room is full.');
    // 번역이 없는 키는 한국어로 대신한다
    expect(describeError('KICKED')).toBe('방장이 이 방에서 내보냈습니다. 이 방에는 다시 들어갈 수 없습니다.');
  });

  it('tKey는 시트에 없는 키면 null', () => {
    expect(tKey('error.DOES_NOT_EXIST')).toBeNull();
  });
});

describe('봇 이름 (LC-05)', () => {
  it('서버가 만든 "봇 N"은 화면 언어의 봇 이름으로 바뀐다', () => {
    expect(playerName({ nickname: '봇 2', isBot: true })).toBe('봇 2');
    useMessages('en', { 'common.botName': 'Bot {n}' });
    expect(playerName({ nickname: '봇 2', isBot: true })).toBe('Bot 2');
  });

  it('사람이 "봇 3"이라고 지은 닉네임이나 다른 이름은 건드리지 않는다', () => {
    useMessages('en', { 'common.botName': 'Bot {n}' });
    expect(playerName({ nickname: '봇 3', isBot: false })).toBe('봇 3');
    expect(playerName({ nickname: '지민', isBot: true })).toBe('지민');
  });
});

describe('아바타 첫 글자 (LC-05)', () => {
  it('봇은 화면 언어의 봇 이름에서 따서, 한국어 "봇"이 다른 언어 화면에 남지 않는다', () => {
    expect(initialOf({ nickname: '봇 2', isBot: true })).toBe('봇');
    useMessages('en', { 'common.botName': 'Bot {n}' });
    expect(initialOf({ nickname: '봇 2', isBot: true })).toBe('B');
    useMessages('zh', { 'common.botName': '机器人 {n}' });
    expect(initialOf({ nickname: '봇 2', isBot: true })).toBe('机');
  });

  it('사람은 닉네임 첫 글자 그대로', () => {
    useMessages('en', { 'common.botName': 'Bot {n}' });
    expect(initialOf({ nickname: '지민', isBot: false })).toBe('지');
  });
});

describe('L2: 거짓말쟁이 주사위 판정 문구', () => {
  it('한국어는 이름 뒤에 이/가를 붙이고, 다른 언어는 이름 그대로 쓴다', async () => {
    const { subjectOf } = await import('../src/i18n/names.js');
    expect(subjectOf('민준')).toBe('민준이'.replace('이', '이'));
    expect(subjectOf('봇 2')).toBe('봇 2가');
    useMessages('en', {});
    expect(subjectOf('Bot 2')).toBe('Bot 2');
  });
});
