import type { Room } from '@colyseus/sdk';
import { duel } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface DuelPlayerView {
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
  /** 탈락한 라운드 (0 = 살아 있다) */
  readonly outRound: number;
  readonly rank: number;
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface DuelOptionsView {
  readonly mode: duel.DuelMode;
  readonly body: duel.DuelBody;
  readonly maxPlayers: number;
  readonly boardSize: duel.DuelBoardSize;
  readonly roundSeconds: duel.DuelRoundSeconds;
  readonly maxRounds: duel.DuelMaxRounds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface RevealedAimView {
  readonly playerId: string;
  readonly x: number;
  readonly y: number;
  /** 칸 모드의 방향 (자유 모드는 -1) */
  readonly dir: number;
  /** 자유 모드의 겨냥점 (칸 모드는 -1) */
  readonly tx: number;
  readonly ty: number;
  readonly isAuto: boolean;
  readonly hit: boolean;
}

export interface DuelRevealView {
  readonly aims: readonly RevealedAimView[];
  /** 누가 누구를 맞혔는가 (연출용) */
  readonly hits: readonly { readonly by: string; readonly target: string }[];
  readonly voided: boolean;
}

export interface DuelView {
  readonly phase: duel.DuelPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: DuelOptionsView;
  readonly players: readonly DuelPlayerView[];
  readonly roundId: string;
  readonly round: number;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  /** REVEAL 이후에만 true. 그 전에는 reveal이 비어 있다 (DA-06) */
  readonly hasReveal: boolean;
  readonly reveal: DuelRevealView;
  readonly forced: boolean;
}

/** 서버가 받아 둔 내 선택 (본인에게만 온다). 아직 안 골랐으면 -1. 칸 모드는 x·y·dir, 자유 모드는 x·y·tx·ty */
export interface MyAim {
  readonly roundId: string;
  readonly x: number;
  readonly y: number;
  readonly dir: number;
  readonly tx: number;
  readonly ty: number;
  readonly locked: boolean;
}

export interface DuelSnapshot extends BaseSnapshot<DuelView> {
  readonly myAim: MyAim | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): DuelView {
  const raw = state.toJSON() as Omit<DuelView, 'players' | 'reveal'> & {
    players?: Record<string, DuelPlayerView>;
    reveal?: Partial<DuelRevealView>;
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}),
    reveal: {
      aims: raw.reveal?.aims ?? [],
      hits: raw.reveal?.hits ?? [],
      voided: raw.reveal?.voided ?? false,
    },
  };
}

/** 사선 결투 방 하나와의 연결 (docs/specs/duel.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class DuelSession extends RoomSession<DuelView, DuelSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), { myAim: null });
  }

  static create(nickname: string, options: Partial<duel.DuelRoomOptions> = {}): Promise<DuelSession> {
    return connectSession(
      duel.DUEL_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new DuelSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<DuelSession> {
    return connectSession(duel.DUEL_ROOM_TYPE, nickname, { kind: 'join', code }, (r) => new DuelSession(r));
  }

  static quickMatch(nickname: string): Promise<DuelSession> {
    return connectSession(duel.DUEL_ROOM_TYPE, nickname, { kind: 'quick' }, (r) => new DuelSession(r));
  }

  send<T extends duel.DuelClientMessageType>(type: T, payload: duel.DuelClientMessages[T]): void {
    this.room.send(type, payload);
  }

  /** 새 라운드나 대기실이면 지난 선택을 지운다 */
  protected override onState(view: DuelView): Partial<DuelSnapshot> {
    const mine = this.snapshot.myAim;
    if (mine && mine.roundId !== view.roundId) return { view, myAim: null };
    if (view.phase === 'WAITING') return { view, myAim: null };
    return { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type !== 'your_aim') return;
    this.update({
      myAim: {
        roundId: String(p.roundId),
        x: Number(p.x),
        y: Number(p.y),
        dir: Number(p.dir),
        tx: Number(p.tx ?? -1),
        ty: Number(p.ty ?? -1),
        locked: Boolean(p.locked),
      },
    });
  }
}
