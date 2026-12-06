import { highlow, bingo, bulls, gomoku, reversi, runner, thief, tower, yacht } from '@wmg/rules';
import { describe, expect, it } from 'vitest';
import {
  decideBalloon,
  decideBingoCall,
  decideBingoPlace,
  decideBulls,
  decideDoubt,
  decideGomoku,
  decideLiars,
  decideOneCard,
  decideReversi,
  decideThief,
  decideTreasure,
  decideLowestUnique,
  decideDuel,
  decideThreeRolls,
  decideUpdown,
  decideYacht,
  isMyTurn,
  planRun,
  type BullsView,
  type GomokuView,
  type LiarsView,
  type OneCardView,
} from '../loadtest/agents.js';

const turn = { phase: 'PLAYING', currentTurn: 'me', turnId: 't1' };

describe('부하 테스트 가짜 사람 (M6)', () => {
  it('자기 차례이고 진행 중일 때만 행동한다', () => {
    expect(isMyTurn(turn, 'me')).toBe(true);
    expect(isMyTurn({ ...turn, phase: 'BIDDING' }, 'me')).toBe(true);
    expect(isMyTurn(turn, 'other')).toBe(false);
    expect(isMyTurn({ ...turn, phase: 'WAITING' }, 'me')).toBe(false);
    expect(isMyTurn({ ...turn, turnId: '' }, 'me')).toBe(false);
  });

  it('거짓말쟁이 주사위: 라운드 첫 턴은 선언, 터무니없는 선언에는 라이어 (R-06, S-11)', () => {
    const first: LiarsView = { ...turn, phase: 'BIDDING', totalDice: 10, bids: [] };
    const a = decideLiars(first, [3, 3, 4, 5, 6]);
    expect(a.type).toBe('bid');
    expect(a.payload.turnId).toBe('t1');

    const absurd: LiarsView = { ...first, bids: [{ quantity: 10, face: 2 }] };
    expect(decideLiars(absurd, [3, 3, 4, 5, 6]).type).toBe('call_liar');
  });

  it('오목: 빈 판에 둘 자리를 고르고 범위 안 좌표를 보낸다', () => {
    const view: GomokuView = {
      ...turn,
      board: gomoku.emptyBoard(),
      options: { forbidDoubleThree: true, forbidDoubleFour: true, forbidOverline: true },
    };
    const a = decideGomoku(view, 'black');
    expect(a?.type).toBe('place');
    expect(a?.payload.x).toBeGreaterThanOrEqual(0);
    expect(a?.payload.x).toBeLessThan(15);
  });

  it('원카드: 낼 수 있으면 내고, 없으면 뽑는다', () => {
    const view: OneCardView = { ...turn, topCard: 'S5', chosenSuit: '', attack: 0 };
    expect(decideOneCard(view, ['S9', 'H3'], null)).toMatchObject({ type: 'play', payload: { card: 'S9' } });
    expect(decideOneCard(view, ['H3', 'D4'], null)).toMatchObject({ type: 'draw' });
  });

  it('숫자야구: 지난 결과와 모순되지 않는 추측을 한다 (B-35)', () => {
    const view: BullsView = {
      ...turn,
      options: { digits: 3 },
      history: [
        { playerId: 'me', guess: '123', strikes: 1, balls: 0, skipped: false },
        { playerId: 'other', guess: '456', strikes: 0, balls: 0, skipped: false },
      ],
    };
    let n = 0;
    const a = decideBulls(view, 'me', 0, (k) => n++ % k);
    const guess = String(a.payload.digits);
    expect(bulls.isValidNumber(guess, 3)).toBe(true);
    expect(bulls.score(guess, '123')).toEqual({ strikes: 1, balls: 0 });
  });

  it('리버시: 둘 수 있는 자리를 둔다', () => {
    const board = Array.from({ length: 64 }, () => 0);
    board[27] = 2;
    board[28] = 1;
    board[35] = 1;
    board[36] = 2;
    const a = decideReversi({ ...turn, board }, 'black', 0);
    expect(a?.type).toBe('place');
    const legal = reversi.legalMoves(board as reversi.Board, 'black').map((m) => `${m.x},${m.y}`);
    expect(legal).toContain(`${a?.payload.x},${a?.payload.y}`);
  });

  it('업다운: 범위 안의 숫자를 부른다', () => {
    const a = decideUpdown({ ...turn, low: 10, high: 20 }, 0.5);
    expect(a.type).toBe('call_number');
    expect(a.payload.value).toBeGreaterThanOrEqual(10);
    expect(a.payload.value).toBeLessThanOrEqual(20);
  });

  it('풍선: 목표 횟수까지 불고 차례를 넘긴다', () => {
    expect(decideBalloon({ ...turn, turnPumps: 0 }, 2).type).toBe('pump');
    expect(decideBalloon({ ...turn, turnPumps: 2 }, 2).type).toBe('end_turn');
  });

  it('보물 찾기: 판 안의 칸을 고르고 확정한다', () => {
    const [pick, lock] = decideTreasure('r1', 0.999);
    expect(pick?.type).toBe('pick');
    expect(pick?.payload.x).toBeLessThan(9);
    expect(pick?.payload.y).toBeLessThan(9);
    expect(lock).toEqual({ type: 'lock_pick', payload: { roundId: 'r1' } });
  });

  it('홀로 작은 수: 1~범위 안의 숫자 하나를 확정한다', () => {
    for (const roll of [0, 0.5, 0.999]) {
      const a = decideLowestUnique('r1', 6, roll);
      expect(a.type).toBe('choose');
      expect(a.payload.roundId).toBe('r1');
      expect(a.payload.n).toBeGreaterThanOrEqual(1);
      expect(a.payload.n).toBeLessThanOrEqual(6);
    }
  });

  it('사선 결투: 판 안의 칸과 방향을 정하고 바로 확정한다', () => {
    for (const roll of [0, 0.5, 0.999]) {
      const [aim, lock] = decideDuel('r1', 9, roll, 1 - roll);
      expect(aim?.type).toBe('aim');
      expect(aim?.payload.x).toBeLessThan(9);
      expect(aim?.payload.y).toBeLessThan(9);
      expect(aim?.payload.dir).toBeLessThan(8);
      expect(lock).toEqual({ type: 'lock_aim', payload: { roundId: 'r1' } });
    }
  });

  it('세 번 굴리기: 합계가 낮으면 4 이상을 고정하고 다시 굴리고, 높거나 횟수가 없으면 멈춘다', () => {
    expect(decideThreeRolls('r1', [6, 2, 5, 1, 2], 2)).toEqual({
      type: 'reroll',
      payload: { held: [true, false, true, false, false], roundId: 'r1' },
    });
    expect(decideThreeRolls('r1', [6, 6, 5, 3, 2], 2)).toEqual({ type: 'stand', payload: { roundId: 'r1' } });
    expect(decideThreeRolls('r1', [1, 1, 1, 1, 1], 0)).toEqual({ type: 'stand', payload: { roundId: 'r1' } });
    expect(decideThreeRolls('r1', [1, 2], 2)).toBeNull();
  });

  it('요트: 처음에는 모두 굴리고, 마지막 굴림 뒤에는 기록한다', () => {
    const empty = new Array<number>(yacht.CATEGORY_COUNT).fill(yacht.EMPTY);
    const first = decideYacht({ ...turn, dice: [], rollNo: 0 }, empty);
    expect(first).toMatchObject({ type: 'roll', payload: { keep: [false, false, false, false, false] } });
    const last = decideYacht({ ...turn, dice: [1, 2, 3, 4, 6], rollNo: yacht.MAX_ROLLS }, empty);
    expect(last.type).toBe('score');
    expect(last.payload.category).toBeGreaterThanOrEqual(0);
    expect(last.payload.category).toBeLessThan(yacht.CATEGORY_COUNT);
  });

  it('도둑잡기: 뽑기에는 범위 안 위치, 짝 내기에는 뽑은 숫자의 두 장', () => {
    const view = { ...turn, step: 'draw', pairRank: '', targetId: 'x' };
    const draw = decideThief(view, ['S3'], 5, 0.99);
    expect(draw).toMatchObject({ type: 'draw' });
    expect(draw?.payload.index).toBeLessThan(5);
    const pair = decideThief({ ...view, step: 'pair', pairRank: '7' }, ['S7', 'H7', 'D2'], 0, 0);
    expect(pair).toMatchObject({ type: 'pair', payload: { cards: ['S7', 'H7'] } });
    expect(thief.rankOf('S7')).toBe('7');
  });

  it('다우트: 낼 카드가 있으면 내고, 상대가 마지막 카드를 냈을 때는 의심하거나 인정한다', () => {
    const view = { ...turn, rank: '3', lastCount: 0, lastRank: '', mustDecide: false };
    const play = decideDoubt(view, ['S3', 'H9'], 0, [0.5, 0.5, 0.5]);
    expect(play.type).toBe('play');
    const must = decideDoubt(
      { ...view, lastCount: 1, lastRank: '2', mustDecide: true },
      ['S3'],
      0,
      [0.5, 0.5, 0.5],
    );
    expect(['doubt', 'accept']).toContain(must.type);
  });

  it('빙고: 배치는 1~25의 판이고, 부르기는 안 나온 숫자를 고른다', () => {
    const place = decideBingoPlace((items) => [...items].reverse());
    expect(bingo.isValidBoard(place.payload.cells)).toBe(true);
    expect(place.payload.done).toBe(true);
    const board = Array.from({ length: 25 }, (_, i) => i + 1);
    const call = decideBingoCall({ ...turn, called: [1, 2, 3, 4] }, board, 0);
    expect(call).toMatchObject({ type: 'call', payload: { number: 5 } });
  });
});

describe('장애물 달리기 가짜 사람 (runner.md RA-13)', () => {
  const start = { seed: 4242, startAt: 5000, serverNow: 1000, limitTicks: 60 * 60, tickMs: 1000 / 60 };

  it('입력 기록은 서버가 다시 돌렸을 때 계획한 끝나는 틱과 같다', () => {
    let a = 3;
    const rand = () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
    const plan = planRun(start, 0.6, rand);
    expect(runner.validateInputs(plan.inputs, start.limitTicks)).toBe(true);
    const again = runner.simulate(new runner.Course(start.seed), plan.inputs, start.limitTicks);
    expect(again.endTick).toBe(plan.endTick);
  });

  it('시작 시각까지 기다린 뒤 끝나는 틱만큼 지나서 보내고, 진행은 1초마다다', () => {
    const plan = planRun(start, 1, () => 0.5);
    expect(plan.finishAfterMs).toBeCloseTo(4000 + plan.endTick * start.tickMs, 6);
    expect(
      plan.progress.every((p, i) => i === 0 || p.afterMs - (plan.progress[i - 1]?.afterMs ?? 0) > 999),
    ).toBe(true);
    expect(plan.progress.at(-1)?.afterMs ?? 0).toBeLessThan(plan.finishAfterMs);
  });
});

describe('탑 쌓기 가짜 사람 (tower.md TA-11)', () => {
  const start = { seed: 777, startAt: 5000, serverNow: 1000, limitTicks: 60 * 60, tickMs: 1000 / 60 };

  it('입력 기록은 서버가 다시 돌렸을 때 계획한 끝나는 틱과 같다', () => {
    let a = 11;
    const rand = () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
    const plan = planRun(start, 0.6, rand, 'tower');
    expect(tower.validateInputs(plan.inputs, start.limitTicks)).toBe(true);
    const again = tower.simulate(new tower.TowerCourse(start.seed), plan.inputs, start.limitTicks);
    expect(again.endTick).toBe(plan.endTick);
    expect(plan.finishAfterMs).toBeCloseTo(4000 + plan.endTick * start.tickMs, 6);
  });
});

describe('높낮이 맞히기 가짜 사람 (highlow.md)', () => {
  const start = { seed: 4242, startAt: 5000, serverNow: 1000, limitTicks: 30 * 60, tickMs: 1000 / 60 };

  it('입력 기록은 서버가 다시 돌렸을 때 계획한 끝나는 틱과 같고, 진행 표시는 최장 연속이다', () => {
    let a = 5;
    const rand = () => {
      a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
      return a / 4294967296;
    };
    const plan = planRun(start, 0.6, rand, 'highlow');
    expect(highlow.validateInputs(plan.inputs, start.limitTicks)).toBe(true);
    const again = highlow.simulate(new highlow.HighlowCourse(start.seed), plan.inputs, start.limitTicks);
    expect(again.endTick).toBe(plan.endTick);
    expect(plan.progress.length).toBeGreaterThan(0);
    for (const p of plan.progress) expect(p.score).toBeLessThanOrEqual(again.score);
  });
});

describe('최대 크기 방 (--big)', () => {
  it('사람 수가 정원 안이고, 정원은 룰의 최대 인원을 넘지 않는다', async () => {
    const { BIG_SHAPES } = await import('../loadtest/room.js');
    const limits: Record<string, number> = {
      updown_bomb: 12,
      balloon: 12,
      treasure: 12,
      runner: 8,
      tower: 8,
      three_rolls: 8,
      lowest_unique: 12,
      highlow: 8,
      duel: 8,
    };
    for (const [game, shape] of Object.entries(BIG_SHAPES)) {
      const max = shape?.options.maxPlayers as number;
      expect(max, game).toBe(limits[game]);
      expect(shape?.humans ?? 0, game).toBeLessThan(max);
      expect(shape?.humans ?? 0, game).toBeGreaterThanOrEqual(2);
    }
    expect(Object.keys(BIG_SHAPES).sort()).toEqual(Object.keys(limits).sort());
  });
});
