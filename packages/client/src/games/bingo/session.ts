import type { Room } from '@colyseus/sdk';
import { bingo } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface BingoPlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly placed: boolean;
  readonly lines: number;
  readonly finalBoard: readonly number[];
  readonly rank: number;
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface BingoOptionsView {
  readonly maxPlayers: number;
  readonly turnSeconds: bingo.BingoTurnSeconds;
  readonly placeSeconds: bingo.BingoPlaceSeconds;
  readonly targetLines: bingo.BingoTargetLines;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface BingoView {
  readonly phase: bingo.BingoPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: BingoOptionsView;
  readonly players: readonly BingoPlayerView[];
  readonly currentTurn: string;
  readonly turnId: string;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  readonly called: readonly number[];
  readonly lastCallerId: string;
  readonly targetLines: number;
  readonly turns: number;
}

/** 방금 부른 숫자 (알림 줄) */
export interface CallFlash {
  readonly playerId: string;
  readonly number: number;
  readonly isAuto: boolean;
  readonly at: number;
}

export interface BingoSnapshot extends BaseSnapshot<BingoView> {
  /** 내 판 (본인에게만 온다, 원칙 4). 배치 중에는 0 = 빈 칸 */
  readonly board: readonly number[];
  /** 배치를 완료했는지 (서버가 확정한 값) */
  readonly boardDone: boolean;
  /** `random_board`로 받은 판. 받을 때마다 새 배열이라 화면이 바뀐 것을 알 수 있다 */
  readonly draft: readonly number[] | null;
  readonly flash: CallFlash | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): BingoView {
  const raw = state.toJSON() as Omit<BingoView, 'players' | 'called'> & {
    players?: Record<string, BingoPlayerView>;
    called?: number[];
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}).map((p) => ({ ...p, finalBoard: p.finalBoard ?? [] })),
    called: raw.called ?? [],
  };
}

/** 빙고 방 하나와의 연결 (docs/specs/bingo.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class BingoSession extends RoomSession<BingoView, BingoSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), {
      board: [],
      boardDone: false,
      draft: null,
      flash: null,
    });
  }

  static create(nickname: string, options: Partial<bingo.BingoRoomOptions> = {}): Promise<BingoSession> {
    return connectSession(
      bingo.BINGO_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new BingoSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<BingoSession> {
    return connectSession(
      bingo.BINGO_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new BingoSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<BingoSession> {
    return connectSession(bingo.BINGO_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new BingoSession(r));
  }

  send<T extends bingo.BingoClientMessageType>(type: T, payload: bingo.BingoClientMessages[T]): void {
    this.room.send(type, payload);
  }

  protected override onState(view: BingoView): Partial<BingoSnapshot> {
    return view.turns === 0 ? { view, flash: null } : { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type === 'your_board') {
      this.update({
        board: Array.isArray(p.cells) ? (p.cells as number[]) : [],
        boardDone: p.done === true,
      });
      return;
    }
    if (type === 'board_draft') {
      this.update({ draft: Array.isArray(p.cells) ? [...(p.cells as number[])] : null });
      return;
    }
    if (type === 'called')
      this.update({
        flash: {
          playerId: String(p.playerId),
          number: Number(p.number ?? 0),
          isAuto: p.isAuto === true,
          at: Date.now(),
        },
      });
  }
}
