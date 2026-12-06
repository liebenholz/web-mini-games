/**
 * 부하 테스트용 가짜 사람의 판단 (docs/ops/load-test.md).
 * 서버 봇과 같은 룰 함수(@wmg/rules)를 쓰고, 공유 상태와 본인에게 온 비밀 정보만 본다.
 * 네트워크와 시간은 다루지 않는다. 테스트하기 쉽게 순수 함수로 둔다.
 */
import {
  bingo,
  botDecide,
  bulls,
  doubt,
  gomoku,
  highlow,
  lowestUnique,
  duel,
  oneCard,
  reversi,
  runner,
  thief,
  threeRolls,
  tower,
  updown,
  yacht,
  type BidFace,
  type DieFace,
} from '@wmg/rules';

/** 이 게임 방 종류로 보낼 메시지 하나. null이면 지금은 할 일이 없다 */
export interface Action {
  readonly type: string;
  readonly payload: Record<string, unknown>;
}

// ───────── 공유 상태에서 읽는 부분 (Colyseus가 동기화한 값, 필요한 필드만) ─────────

export interface TurnView {
  readonly phase: string;
  readonly currentTurn: string;
  readonly turnId: string;
}

export interface LiarsView extends TurnView {
  readonly totalDice: number;
  readonly bids: ArrayLike<{ readonly quantity: number; readonly face: number }>;
}

export interface GomokuView extends TurnView {
  readonly board: ArrayLike<number>;
  readonly options: {
    readonly forbidDoubleThree: boolean;
    readonly forbidDoubleFour: boolean;
    readonly forbidOverline: boolean;
  };
}

export interface OneCardView extends TurnView {
  readonly topCard: string;
  readonly chosenSuit: string;
  readonly attack: number;
}

export interface BullsView extends TurnView {
  readonly options: { readonly digits: number };
  readonly history: ArrayLike<{
    readonly playerId: string;
    readonly guess: string;
    readonly strikes: number;
    readonly balls: number;
    readonly skipped: boolean;
  }>;
}

/** 내 차례이고 아직 이 턴에 행동하지 않았는가 */
export function isMyTurn(view: TurnView, myId: string): boolean {
  return view.phase === 'PLAYING' || view.phase === 'BIDDING'
    ? view.currentTurn === myId && view.turnId !== ''
    : false;
}

export function decideLiars(view: LiarsView, myDice: readonly DieFace[]): Action {
  const last = view.bids.length > 0 ? view.bids[view.bids.length - 1] : undefined;
  const currentBid = last ? { quantity: last.quantity, face: last.face as BidFace } : null;
  const decision = botDecide(myDice, { currentBid, totalDice: view.totalDice });
  return decision.type === 'liar'
    ? { type: 'call_liar', payload: { turnId: view.turnId } }
    : {
        type: 'bid',
        payload: { quantity: decision.bid.quantity, face: decision.bid.face, turnId: view.turnId },
      };
}

export function decideGomoku(view: GomokuView, color: gomoku.GomokuColor): Action | null {
  const board = Array.from(view.board) as gomoku.Cell[];
  const move = gomoku.gomokuBotMove(board, color, view.options);
  return move ? { type: 'place', payload: { x: move.x, y: move.y, turnId: view.turnId } } : null;
}

export function decideOneCard(
  view: OneCardView,
  hand: readonly oneCard.Card[],
  drawn: oneCard.Card | null,
): Action {
  const play: oneCard.PlayView = {
    discard: [view.topCard as oneCard.Card],
    chosenSuit: view.chosenSuit === '' ? null : (view.chosenSuit as oneCard.Suit),
    attack: view.attack,
    drawn,
  };
  const action = oneCard.oneCardBotAction(play, hand);
  if (action.type === 'play') {
    return {
      type: 'play',
      payload: {
        card: action.card,
        ...(action.suit ? { suit: action.suit } : {}),
        turnId: view.turnId,
      },
    };
  }
  return { type: action.type, payload: { turnId: view.turnId } };
}

export function decideBulls(view: BullsView, myId: string, mySeat: 0 | 1, pick: bulls.Pick): Action {
  const digits = view.options.digits as bulls.Digits;
  const own: bulls.GuessRecord[] = [];
  for (let i = 0; i < view.history.length; i += 1) {
    const h = view.history[i];
    if (!h || h.playerId !== myId) continue;
    own.push({ seat: mySeat, guess: h.skipped ? null : h.guess, strikes: h.strikes, balls: h.balls });
  }
  return { type: 'guess', payload: { digits: bulls.botGuess(digits, own, pick), turnId: view.turnId } };
}

// ───────── 2026-11-29: 새 게임들 (리버시, 업다운, 풍선, 보물 찾기, 요트, 도둑잡기, 다우트, 빙고) ─────────

export function decideReversi(
  view: TurnView & { board: ArrayLike<number> },
  color: reversi.ReversiColor,
  roll: number,
): Action | null {
  const board = Array.from(view.board) as reversi.Cell[];
  const move = reversi.reversiBotMove(board, color, roll);
  return move ? { type: 'place', payload: { x: move.x, y: move.y, turnId: view.turnId } } : null;
}

export function decideUpdown(view: TurnView & { low: number; high: number }, roll: number): Action {
  return {
    type: 'call_number',
    payload: { value: updown.updownPick({ low: view.low, high: view.high }, roll), turnId: view.turnId },
  };
}

/** 풍선: 이번 차례에 목표 횟수(1~2)만큼 불고 나서 차례를 넘긴다 */
export function decideBalloon(view: TurnView & { turnPumps: number }, want: number): Action {
  return view.turnPumps < want
    ? { type: 'pump', payload: { turnId: view.turnId } }
    : { type: 'end_turn', payload: { turnId: view.turnId } };
}

/** 보물 찾기: 모두 동시에 한 칸을 고르고 확정한다. 서버 봇처럼 무작위 칸 */
export function decideTreasure(roundId: string, roll: number): Action[] {
  const cell = Math.min(treasureCells - 1, Math.floor(roll * treasureCells));
  const x = cell % 9;
  const y = Math.floor(cell / 9);
  return [
    { type: 'pick', payload: { x, y, roundId } },
    { type: 'lock_pick', payload: { roundId } },
  ];
}
const treasureCells = 81;

/** 세 번 굴리기: 봇과 같은 전략(룰의 botAction)으로 다시 굴리거나 멈춘다. 한 번에 한 동작만 낸다 */
export function decideThreeRolls(
  roundId: string,
  dice: readonly number[],
  rerollsLeft: number,
): Action | null {
  if (dice.length !== threeRolls.DICE_COUNT) return null;
  const a = threeRolls.botAction(dice, rerollsLeft);
  return a.kind === 'stand'
    ? { type: 'stand', payload: { roundId } }
    : { type: 'reroll', payload: { held: [...a.held], roundId } };
}

export interface YachtTurnView extends TurnView {
  readonly dice: ArrayLike<number>;
  readonly rollNo: number;
}

/** 요트: 첫 굴림은 모두 굴리고, 그 뒤에는 남길 주사위를 정해 굴리거나(없으면) 칸에 기록한다 */
export function decideYacht(view: YachtTurnView, myScores: readonly number[]): Action {
  const dice = Array.from(view.dice);
  if (view.rollNo === 0 || dice.length !== yacht.DICE_COUNT)
    return {
      type: 'roll',
      payload: { keep: new Array<boolean>(yacht.DICE_COUNT).fill(false), turnId: view.turnId },
    };
  const keep = view.rollNo < yacht.MAX_ROLLS ? yacht.yachtBotKeep(dice, myScores) : null;
  if (keep) return { type: 'roll', payload: { keep, turnId: view.turnId } };
  return {
    type: 'score',
    payload: { category: yacht.yachtBotCategory(dice, myScores), turnId: view.turnId },
  };
}

export interface ThiefTurnView extends TurnView {
  readonly step: string;
  readonly pairRank: string;
  readonly targetId: string;
}

/** 도둑잡기: 뽑기 차례에는 무작위 위치, 짝 내기 차례에는 뽑은 숫자의 짝 */
export function decideThief(
  view: ThiefTurnView,
  hand: readonly string[],
  targetHandCount: number,
  roll: number,
): Action | null {
  if (view.step === 'pair') {
    const pair = thief.findPair(hand, view.pairRank as thief.Rank);
    return pair ? { type: 'pair', payload: { cards: pair, turnId: view.turnId } } : null;
  }
  return {
    type: 'draw',
    payload: { index: thief.thiefBotIndex(targetHandCount, roll), turnId: view.turnId },
  };
}

export interface DoubtTurnView extends TurnView {
  readonly rank: string;
  readonly lastCount: number;
  readonly lastRank: string;
  readonly mustDecide: boolean;
}

/** 다우트: 서버 봇과 같은 판단 */
export function decideDoubt(
  view: DoubtTurnView,
  hand: readonly string[],
  lastPlayerHandCount: number,
  rolls: readonly [number, number, number],
): Action {
  const last =
    view.lastCount > 0
      ? { count: view.lastCount, rank: view.lastRank as doubt.Rank, seatHandAfter: lastPlayerHandCount }
      : null;
  const act = doubt.botAct({ hand, rank: view.rank as doubt.Rank, last, mustDecide: view.mustDecide }, rolls);
  if (act.type === 'doubt') return { type: 'doubt', payload: { turnId: view.turnId } };
  if (act.type === 'accept') return { type: 'accept', payload: { turnId: view.turnId } };
  return { type: 'play', payload: { cards: act.cards, turnId: view.turnId } };
}

/** 빙고: 배치는 무작위로 한 번에 완료한다 */
export function decideBingoPlace(shuffle: (items: readonly number[]) => number[]): Action {
  return { type: 'place', payload: { cells: bingo.randomBoard(shuffle), done: true } };
}

export function decideBingoCall(
  view: TurnView & { called: ArrayLike<number> },
  board: readonly number[],
  roll: number,
): Action {
  return {
    type: 'call',
    payload: { number: bingo.botPick(board, Array.from(view.called), roll), turnId: view.turnId },
  };
}

// ───────── 장애물 달리기: 입력 기록을 한 번에 만들어 두고 시간에 맞춰 보낸다 ─────────

export interface RunPlan {
  /** 입력 기록 (서버가 이것을 다시 돌려 점수를 정한다) */
  readonly inputs: readonly number[];
  readonly endTick: number;
  /** 달리기가 끝나는 때까지 기다릴 시간 (ms, 지금 기준) */
  readonly finishAfterMs: number;
  /** 1초마다 보내는 표시용 진행 */
  readonly progress: readonly { readonly afterMs: number; readonly score: number }[];
}

/** 챌린지 게임 이름 (방 종류) */
export type ChallengeGameType = 'runner' | 'tower' | 'highlow';

/**
 * run_start를 받은 가짜 사람의 달리기 계획. 서버 봇과 같은 룰(러너 botRun, 탑 쌓기 towerBot)로 입력을 만들고,
 * 끝나는 때에 맞춰 finish를 보내게 한다 (서버의 입력 재계산 비용까지 재기 위해 사람과 같은 메시지를 쓴다)
 */
export function planRun(
  start: {
    readonly seed: number;
    readonly startAt: number;
    readonly serverNow: number;
    readonly limitTicks: number;
    readonly tickMs: number;
  },
  skill: number,
  rand: () => number,
  game: ChallengeGameType = 'runner',
): RunPlan {
  let inputs: readonly number[];
  let result: { endTick: number };
  let scoreAt: (tick: number) => number;
  if (game === 'highlow') {
    const run = highlow.highlowBot(new highlow.HighlowCourse(start.seed), start.limitTicks, skill, rand);
    inputs = run.inputs;
    result = run.result;
    scoreAt = run.bestAt;
  } else if (game === 'tower') {
    const run = tower.towerBot(new tower.TowerCourse(start.seed), start.limitTicks, skill, rand);
    inputs = run.inputs;
    result = run.result;
    scoreAt = (tick) => run.dropTicks.filter((t) => t <= tick).length;
  } else {
    const run = runner.botRun(new runner.Course(start.seed), start.limitTicks, skill, rand);
    inputs = run.inputs;
    result = run.result;
    scoreAt = runner.scoreAtTick;
  }
  const wait = Math.max(0, start.startAt - start.serverNow);
  const second = start.tickMs * runner.TICK_RATE;
  const progress: { afterMs: number; score: number }[] = [];
  for (let t = second; t < result.endTick * start.tickMs; t += second) {
    progress.push({ afterMs: wait + t, score: scoreAt(Math.floor(t / start.tickMs)) });
  }
  return { inputs, endTick: result.endTick, finishAfterMs: wait + result.endTick * start.tickMs, progress };
}

/** 홀로 작은 수: 서버 봇과 같은 분포(룰의 botChoice)로 한 숫자를 고른다 */
export function decideLowestUnique(roundId: string, range: number, roll: number): Action {
  return { type: 'choose', payload: { n: lowestUnique.botChoice(range, roll), roundId } };
}

/** 사선 결투: 서버 봇과 같은 분포(룰의 botAim)로 칸과 방향을 정하고 바로 확정한다 */
export function decideDuel(roundId: string, size: number, rollCell: number, rollDir: number): Action[] {
  const a = duel.botAim(size, rollCell, rollDir);
  return [
    { type: 'aim', payload: { x: a.x, y: a.y, dir: a.dir, roundId } },
    { type: 'lock_aim', payload: { roundId } },
  ];
}
