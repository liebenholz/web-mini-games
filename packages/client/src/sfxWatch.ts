import type { Cue } from './sfx.js';

/**
 * 방 상태 변화에서 효과음을 고른다. 게임마다 같은 이름의 값(phase, currentTurn, players …)을 쓰므로
 * 한 곳에서 처리한다. 순수 함수라 sfx 없이 시험할 수 있다.
 */
export interface ViewLike {
  readonly phase?: string;
  readonly currentTurn?: string;
  readonly turnId?: string;
  readonly moveCount?: number;
  readonly winnerId?: string;
  readonly result?: string;
  readonly players?: readonly {
    readonly id: string;
    readonly ready?: boolean;
    readonly spectator?: boolean;
  }[];
}

export interface WatchContext {
  readonly me: string;
  readonly roomType: string;
  readonly role: 'player' | 'spectator';
}

const DRAW_RESULTS = new Set(['draw', 'agreed']);
/** 이 단계에 들어가면 낼 소리 */
const PHASE_CUES: Readonly<Record<string, Cue>> = {
  REVEAL: 'reveal',
  ROLLING: 'diceRoll',
  ROUND_RESULT: 'score',
};

export function cuesForChange(prev: ViewLike, next: ViewLike, ctx: WatchContext): Cue[] {
  const out: Cue[] = [];
  const add = (c: Cue) => {
    if (!out.includes(c)) out.push(c);
  };

  if (prev.phase !== next.phase && next.phase) {
    if (next.phase === 'STARTING') add('countdown');
    else if (prev.phase === 'STARTING') add('start');
    if (next.phase === 'GAME_OVER') {
      if (ctx.role === 'spectator') add('finish');
      else if (next.winnerId && next.winnerId === ctx.me) add('win');
      else if (next.winnerId) add('lose');
      else if (next.result && DRAW_RESULTS.has(next.result)) add('draw');
      else add('finish');
    } else {
      const cue = PHASE_CUES[next.phase];
      if (cue) add(cue);
    }
  }

  const inGame = next.phase !== undefined && next.phase !== 'WAITING' && next.phase !== 'GAME_OVER';
  if (
    inGame &&
    ctx.role === 'player' &&
    next.currentTurn === ctx.me &&
    (prev.currentTurn !== next.currentTurn || prev.turnId !== next.turnId)
  ) {
    add('yourTurn');
  }

  if (next.phase === 'WAITING' && prev.phase === 'WAITING' && prev.players && next.players) {
    const before = prev.players.filter((p) => !p.spectator).length;
    const after = next.players.filter((p) => !p.spectator).length;
    if (after > before) add('join');
    else if (after < before) add('leave');
    else {
      const readyBefore = prev.players.filter((p) => p.ready).length;
      const readyAfter = next.players.filter((p) => p.ready).length;
      if (readyAfter > readyBefore) add('ready');
    }
  }

  if ((next.moveCount ?? 0) > (prev.moveCount ?? 0) && next.phase !== 'WAITING') {
    add(ctx.roomType === 'reversi' ? 'flip' : 'stone');
  }
  return out;
}

/** 서버 메시지 이름에 붙는 소리. 게임이 달라도 같은 이름이면 같은 소리다 */
const MESSAGE_CUES: Readonly<Record<string, Cue>> = {
  bid_made: 'declare',
  liar_called: 'liar',
  dice_lost: 'diceLost',
  player_eliminated: 'eliminated',
  player_out: 'eliminated',
  player_bankrupt: 'eliminated',
  your_dice: 'diceRoll',
  dice_rolled: 'diceRoll',
  card_played: 'cardPlay',
  played: 'cardPlay',
  cards_drawn: 'cardDraw',
  your_draw: 'cardDraw',
  drawn: 'cardDraw',
  one_card_called: 'oneCard',
  paired: 'match',
  pumped: 'pump',
  number_called: 'bingoNumber',
  guess_result: 'submit',
  scored: 'score',
  player_finished: 'score',
  doubted: 'liar',
  run_start: 'start',
};

export function cueForMessage(type: string): Cue | null {
  return MESSAGE_CUES[type] ?? null;
}

/** 내 차례가 끝나기 전 5초 동안 1초마다 틱을 거는 시각(ms, 지금부터) 목록 */
export function tickDelays(deadline: number, serverNow: number): number[] {
  const out: number[] = [];
  for (let k = 5; k >= 1; k--) {
    const at = deadline - k * 1000 - serverNow;
    if (at > 0) out.push(at);
  }
  return out;
}
