import { describe, expect, it } from 'vitest';
import { cueForMessage, cuesForChange, tickDelays } from '../src/sfxWatch.js';

const ctx = { me: 'a', roomType: 'gomoku', role: 'player' as const };

describe('효과음 고르기 (sfxWatch)', () => {
  it('차례가 내게 오면 yourTurn', () => {
    const prev = { phase: 'PLAYING', currentTurn: 'b', turnId: '1' };
    expect(cuesForChange(prev, { phase: 'PLAYING', currentTurn: 'a', turnId: '2' }, ctx)).toContain(
      'yourTurn',
    );
  });

  it('같은 차례의 상태 갱신에서는 다시 울리지 않는다', () => {
    const v = { phase: 'PLAYING', currentTurn: 'a', turnId: '2' };
    expect(cuesForChange(v, { ...v }, ctx)).toEqual([]);
  });

  it('관전자는 차례 소리가 없다', () => {
    const prev = { phase: 'PLAYING', currentTurn: 'b', turnId: '1' };
    const next = { phase: 'PLAYING', currentTurn: 'a', turnId: '2' };
    expect(cuesForChange(prev, next, { ...ctx, role: 'spectator' })).toEqual([]);
  });

  it('끝나면 이긴 사람은 win, 진 사람은 lose, 무승부는 draw', () => {
    const prev = { phase: 'PLAYING' };
    expect(cuesForChange(prev, { phase: 'GAME_OVER', winnerId: 'a' }, ctx)).toEqual(['win']);
    expect(cuesForChange(prev, { phase: 'GAME_OVER', winnerId: 'b' }, ctx)).toEqual(['lose']);
    expect(cuesForChange(prev, { phase: 'GAME_OVER', result: 'draw' }, ctx)).toEqual(['draw']);
    expect(cuesForChange(prev, { phase: 'GAME_OVER', winnerId: 'a' }, { ...ctx, role: 'spectator' })).toEqual(
      ['finish'],
    );
  });

  it('카운트다운과 시작', () => {
    expect(cuesForChange({ phase: 'WAITING' }, { phase: 'STARTING' }, ctx)).toEqual(['countdown']);
    expect(cuesForChange({ phase: 'STARTING' }, { phase: 'PLAYING' }, ctx)).toEqual(['start']);
  });

  it('대기실에서 사람이 들어오고 나가고 준비하면 소리가 난다', () => {
    const one = { phase: 'WAITING', players: [{ id: 'a' }] };
    const two = { phase: 'WAITING', players: [{ id: 'a' }, { id: 'b' }] };
    expect(cuesForChange(one, two, ctx)).toEqual(['join']);
    expect(cuesForChange(two, one, ctx)).toEqual(['leave']);
    const ready = { phase: 'WAITING', players: [{ id: 'a' }, { id: 'b', ready: true }] };
    expect(cuesForChange(two, ready, ctx)).toEqual(['ready']);
  });

  it('수가 늘면 오목은 stone, 리버시는 flip', () => {
    const prev = { phase: 'PLAYING', moveCount: 3 };
    const next = { phase: 'PLAYING', moveCount: 4 };
    expect(cuesForChange(prev, next, ctx)).toEqual(['stone']);
    expect(cuesForChange(prev, next, { ...ctx, roomType: 'reversi' })).toEqual(['flip']);
  });

  it('서버 메시지 이름에 맞는 소리, 모르는 이름은 소리 없음', () => {
    expect(cueForMessage('liar_called')).toBe('liar');
    expect(cueForMessage('welcome')).toBeNull();
  });

  it('틱은 마감 5초 전부터 1초마다, 지난 시각은 뺀다', () => {
    expect(tickDelays(10_000, 0)).toEqual([5000, 6000, 7000, 8000, 9000]);
    expect(tickDelays(10_000, 7_500)).toEqual([500, 1500]);
  });
});
