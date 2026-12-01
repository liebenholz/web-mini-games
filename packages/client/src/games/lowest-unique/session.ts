import type { Room } from '@colyseus/sdk';
import { lowestUnique } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface LowestUniquePlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly inRound: boolean;
  readonly locked: boolean;
  readonly score: number;
  readonly rank: number;
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface LowestUniqueOptionsView {
  readonly maxPlayers: number;
  readonly rounds: lowestUnique.LowestUniqueRounds;
  readonly roundSeconds: lowestUnique.LowestUniqueRoundSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface RevealedChoiceView {
  readonly playerId: string;
  readonly n: number;
  readonly isAuto: boolean;
}

export interface LowestUniqueRevealView {
  readonly picks: readonly RevealedChoiceView[];
  /** "2,1,2,0" */
  readonly counts: string;
  readonly uniques: string;
  readonly winnerId: string;
}

export interface LowestUniqueView {
  readonly phase: lowestUnique.LowestUniquePhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: LowestUniqueOptionsView;
  readonly players: readonly LowestUniquePlayerView[];
  readonly roundId: string;
  readonly round: number;
  readonly suddenDeath: number;
  readonly range: number;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  /** REVEAL 이후에만 true. 그 전에는 reveal이 비어 있다 (LA-04) */
  readonly hasReveal: boolean;
  readonly reveal: LowestUniqueRevealView;
}

/** 서버가 받아 둔 내 선택 (본인에게만 온다) */
export interface MyChoice {
  readonly roundId: string;
  readonly n: number;
}

export interface LowestUniqueSnapshot extends BaseSnapshot<LowestUniqueView> {
  readonly myChoice: MyChoice | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): LowestUniqueView {
  const raw = state.toJSON() as Omit<LowestUniqueView, 'players' | 'reveal'> & {
    players?: Record<string, LowestUniquePlayerView>;
    reveal?: Partial<LowestUniqueRevealView>;
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}),
    reveal: {
      picks: raw.reveal?.picks ?? [],
      counts: raw.reveal?.counts ?? '',
      uniques: raw.reveal?.uniques ?? '',
      winnerId: raw.reveal?.winnerId ?? '',
    },
  };
}

/** 홀로 작은 수 방 하나와의 연결 (docs/specs/lowest-unique.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class LowestUniqueSession extends RoomSession<LowestUniqueView, LowestUniqueSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), { myChoice: null });
  }

  static create(
    nickname: string,
    options: Partial<lowestUnique.LowestUniqueRoomOptions> = {},
  ): Promise<LowestUniqueSession> {
    return connectSession(
      lowestUnique.LOWEST_UNIQUE_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new LowestUniqueSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<LowestUniqueSession> {
    return connectSession(
      lowestUnique.LOWEST_UNIQUE_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new LowestUniqueSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<LowestUniqueSession> {
    return connectSession(
      lowestUnique.LOWEST_UNIQUE_ROOM_TYPE,
      nickname,
      { kind: 'quick' },
      (r) => new LowestUniqueSession(r),
    );
  }

  send<T extends lowestUnique.LowestUniqueClientMessageType>(
    type: T,
    payload: lowestUnique.LowestUniqueClientMessages[T],
  ): void {
    this.room.send(type, payload);
  }

  /** 새 라운드나 대기실이면 지난 선택을 지운다 */
  protected override onState(view: LowestUniqueView): Partial<LowestUniqueSnapshot> {
    const mine = this.snapshot.myChoice;
    if (mine && mine.roundId !== view.roundId) return { view, myChoice: null };
    if (view.phase === 'WAITING') return { view, myChoice: null };
    return { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type !== 'your_choice') return;
    this.update({ myChoice: { roundId: String(p.roundId), n: Number(p.n) } });
  }
}
