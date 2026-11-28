import type { Room } from '@colyseus/sdk';
import { doubt } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface DoubtPlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly handCount: number;
  readonly finalHand: readonly string[];
  readonly rank: number;
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface DoubtOptionsView {
  readonly maxPlayers: number;
  readonly turnSeconds: doubt.DoubtTurnSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface DoubtView {
  readonly phase: doubt.DoubtPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: DoubtOptionsView;
  readonly players: readonly DoubtPlayerView[];
  readonly currentTurn: string;
  readonly turnId: string;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  readonly rank: string;
  readonly pile: number;
  readonly lastPlayerId: string;
  readonly lastCount: number;
  readonly lastRank: string;
  readonly canDoubt: boolean;
  readonly mustDecide: boolean;
  /** 의심 결과 (공개 중에만 값이 있다) */
  readonly doubterId: string;
  readonly doubtedId: string;
  readonly doubtCards: readonly string[];
  readonly doubtTruth: boolean;
  readonly takerId: string;
  readonly taken: number;
  readonly turns: number;
  readonly winnerId: string;
}

/** 방금 한 행동 (알림 줄) */
export interface ActionFlash {
  readonly kind: 'played' | 'accepted';
  readonly playerId: string;
  readonly count: number;
  readonly rank: string;
  readonly isAuto: boolean;
  readonly at: number;
}

export interface DoubtSnapshot extends BaseSnapshot<DoubtView> {
  /** 내 패 (본인에게만 온다, 원칙 4) */
  readonly hand: readonly string[];
  readonly flash: ActionFlash | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): DoubtView {
  const raw = state.toJSON() as Omit<DoubtView, 'players' | 'doubtCards'> & {
    players?: Record<string, DoubtPlayerView>;
    doubtCards?: string[];
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}).map((p) => ({ ...p, finalHand: p.finalHand ?? [] })),
    doubtCards: raw.doubtCards ?? [],
  };
}

/** 다우트 방 하나와의 연결 (docs/specs/doubt.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class DoubtSession extends RoomSession<DoubtView, DoubtSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), { hand: [], flash: null });
  }

  static create(nickname: string, options: Partial<doubt.DoubtRoomOptions> = {}): Promise<DoubtSession> {
    return connectSession(
      doubt.DOUBT_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new DoubtSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<DoubtSession> {
    return connectSession(
      doubt.DOUBT_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new DoubtSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<DoubtSession> {
    return connectSession(doubt.DOUBT_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new DoubtSession(r));
  }

  send<T extends doubt.DoubtClientMessageType>(type: T, payload: doubt.DoubtClientMessages[T]): void {
    this.room.send(type, payload);
  }

  protected override onState(view: DoubtView): Partial<DoubtSnapshot> {
    return view.turns === 0 ? { view, flash: null } : { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type === 'your_hand') {
      this.update({ hand: Array.isArray(p.cards) ? (p.cards as string[]) : [] });
      return;
    }
    if (type === 'played' || type === 'accepted')
      this.update({
        flash: {
          kind: type,
          playerId: String(p.playerId),
          count: Number(p.count ?? 0),
          rank: String(p.rank ?? ''),
          isAuto: p.isAuto === true,
          at: Date.now(),
        },
      });
  }
}
