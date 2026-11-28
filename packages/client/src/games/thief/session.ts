import type { Room } from '@colyseus/sdk';
import { thief } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface ThiefPlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly handCount: number;
  readonly out: boolean;
  readonly outOrder: number;
  /** TF-03: 처음 짝 내기를 끝냈다 */
  readonly pairsDone: boolean;
  /** 끝난 뒤 마지막 패 */
  readonly finalHand: readonly string[];
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface ThiefOptionsView {
  readonly maxPlayers: number;
  readonly turnSeconds: thief.ThiefTurnSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface ThiefView {
  readonly phase: thief.ThiefPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: ThiefOptionsView;
  readonly players: readonly ThiefPlayerView[];
  readonly currentTurn: string;
  readonly targetId: string;
  readonly turnId: string;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  /** 'draw' 뽑기 차례, 'pair' 뽑은 뒤 짝 내기 (TF-07) */
  readonly step: string;
  /** 짝으로 내야 하는 숫자 (step이 pair일 때) */
  readonly pairRank: string;
  /** 내려놓은 짝의 숫자 (공개) */
  readonly pairs: readonly string[];
  readonly draws: number;
  readonly loserId: string;
}

/** 방금 한 뽑기 (알림 줄) */
export interface DrawFlash {
  readonly fromId: string;
  readonly toId: string;
  /** 뽑은 사람이 짝을 직접 내야 한다 */
  readonly pending: boolean;
  readonly isAuto: boolean;
  readonly isBot: boolean;
  readonly at: number;
}

/** 방금 내려놓은 짝 (알림 줄) */
export interface PairFlash {
  readonly playerId: string;
  readonly rank: string;
  readonly isAuto: boolean;
  readonly isBot: boolean;
  readonly at: number;
}

export interface ThiefSnapshot extends BaseSnapshot<ThiefView> {
  /** 내 패 (본인에게만 온다, 원칙 4) */
  readonly hand: readonly string[];
  /** 내가 방금 뽑은 카드 (본인에게만 온다) */
  readonly drawn: { readonly card: string; readonly at: number } | null;
  readonly flash: DrawFlash | null;
  readonly pairFlash: PairFlash | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): ThiefView {
  const raw = state.toJSON() as Omit<ThiefView, 'players' | 'pairs'> & {
    players?: Record<string, ThiefPlayerView>;
    pairs?: string[];
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}).map((p) => ({ ...p, finalHand: p.finalHand ?? [] })),
    pairs: raw.pairs ?? [],
  };
}

/** 도둑잡기 방 하나와의 연결 (docs/specs/thief.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class ThiefSession extends RoomSession<ThiefView, ThiefSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), {
      hand: [],
      drawn: null,
      flash: null,
      pairFlash: null,
    });
  }

  static create(nickname: string, options: Partial<thief.ThiefRoomOptions> = {}): Promise<ThiefSession> {
    return connectSession(
      thief.THIEF_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new ThiefSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<ThiefSession> {
    return connectSession(
      thief.THIEF_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new ThiefSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<ThiefSession> {
    return connectSession(thief.THIEF_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new ThiefSession(r));
  }

  send<T extends thief.ThiefClientMessageType>(type: T, payload: thief.ThiefClientMessages[T]): void {
    this.room.send(type, payload);
  }

  protected override onState(view: ThiefView): Partial<ThiefSnapshot> {
    return view.draws === 0 ? { view, flash: null, pairFlash: null, drawn: null } : { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type === 'your_hand') {
      this.update({ hand: Array.isArray(p.cards) ? (p.cards as string[]) : [] });
      return;
    }
    if (type === 'your_draw') {
      this.update({ drawn: { card: String(p.card), at: Date.now() } });
      return;
    }
    if (type === 'paired') {
      this.update({
        pairFlash: {
          playerId: String(p.playerId),
          rank: String(p.rank),
          isAuto: p.isAuto === true,
          isBot: p.isBot === true,
          at: Date.now(),
        },
      });
      return;
    }
    if (type !== 'drawn') return;
    this.update({
      flash: {
        fromId: String(p.fromId),
        toId: String(p.toId),
        pending: p.pending === true,
        isAuto: p.isAuto === true,
        isBot: p.isBot === true,
        at: Date.now(),
      },
    });
  }
}
