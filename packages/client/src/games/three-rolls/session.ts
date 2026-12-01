import type { Room } from '@colyseus/sdk';
import { threeRolls } from '@wmg/rules';
import { connectSession, RoomSession, type BaseSnapshot } from '../roomSession.js';

export interface ThreeRollsPlayerView {
  readonly id: string;
  readonly nickname: string;
  readonly isBot: boolean;
  readonly isHost: boolean;
  readonly ready: boolean;
  readonly connected: boolean;
  readonly spectator: boolean;
  readonly seat: number;
  readonly inRound: boolean;
  readonly sum: number;
  readonly rerollsLeft: number;
  readonly confirmed: boolean;
  readonly eliminated: boolean;
  readonly rank: number;
  readonly replaced: boolean;
  readonly autopilot: boolean;
}

export interface ThreeRollsOptionsView {
  readonly maxPlayers: number;
  readonly mode: threeRolls.ThreeRollsMode;
  readonly roundSeconds: threeRolls.ThreeRollsRoundSeconds;
  readonly fillWithBots: boolean;
  readonly isPrivate: boolean;
}

export interface RevealedRollView {
  readonly playerId: string;
  /** "6,6,5,6,4" */
  readonly dice: string;
  readonly sum: number;
  readonly isAuto: boolean;
}

export interface ThreeRollsRevealView {
  readonly rolls: readonly RevealedRollView[];
  /** 이번 라운드 탈락자 playerId를 쉼표로 이은 값 */
  readonly out: string;
  readonly redo: boolean;
}

export interface ThreeRollsView {
  readonly phase: threeRolls.ThreeRollsPhase;
  readonly roomCode: string;
  readonly hostId: string;
  readonly options: ThreeRollsOptionsView;
  readonly players: readonly ThreeRollsPlayerView[];
  readonly roundId: string;
  readonly round: number;
  readonly redo: number;
  readonly deadline: number;
  readonly phaseEndsAt: number;
  /** REVEAL 이후에만 true. 그 전에는 reveal이 비어 있다 (TA-05) */
  readonly hasReveal: boolean;
  readonly reveal: ThreeRollsRevealView;
}

/** 서버가 알려 준 내 주사위 (본인에게만 온다) */
export interface MyDice {
  readonly roundId: string;
  readonly dice: readonly number[];
  readonly rerollsLeft: number;
  readonly confirmed: boolean;
}

export interface ThreeRollsSnapshot extends BaseSnapshot<ThreeRollsView> {
  readonly myDice: MyDice | null;
}

interface SchemaLike {
  toJSON(): unknown;
}

function readView(state: SchemaLike): ThreeRollsView {
  const raw = state.toJSON() as Omit<ThreeRollsView, 'players' | 'reveal'> & {
    players?: Record<string, ThreeRollsPlayerView>;
    reveal?: Partial<ThreeRollsRevealView>;
  };
  return {
    ...raw,
    players: Object.values(raw.players ?? {}),
    reveal: {
      rolls: raw.reveal?.rolls ?? [],
      out: raw.reveal?.out ?? '',
      redo: raw.reveal?.redo ?? false,
    },
  };
}

/** 세 번 굴리기 방 하나와의 연결 (docs/specs/three-rolls.md 5장). 연결 공통 부분은 RoomSession (ADR 0003) */
export class ThreeRollsSession extends RoomSession<ThreeRollsView, ThreeRollsSnapshot> {
  private constructor(room: Room) {
    super(room, (state) => readView(state as SchemaLike), { myDice: null });
  }

  static create(
    nickname: string,
    options: Partial<threeRolls.ThreeRollsRoomOptions> = {},
  ): Promise<ThreeRollsSession> {
    return connectSession(
      threeRolls.THREE_ROLLS_ROOM_TYPE,
      nickname,
      { kind: 'create', options },
      (r) => new ThreeRollsSession(r),
    );
  }

  static join(code: string, nickname: string): Promise<ThreeRollsSession> {
    return connectSession(
      threeRolls.THREE_ROLLS_ROOM_TYPE,
      nickname,
      { kind: 'join', code },
      (r) => new ThreeRollsSession(r),
    );
  }

  static quickMatch(nickname: string): Promise<ThreeRollsSession> {
    return connectSession(
      threeRolls.THREE_ROLLS_ROOM_TYPE,
      nickname,
      { kind: 'quick' },
      (r) => new ThreeRollsSession(r),
    );
  }

  send<T extends threeRolls.ThreeRollsClientMessageType>(
    type: T,
    payload: threeRolls.ThreeRollsClientMessages[T],
  ): void {
    this.room.send(type, payload);
  }

  /** 새 라운드나 대기실이면 지난 주사위를 지운다 */
  protected override onState(view: ThreeRollsView): Partial<ThreeRollsSnapshot> {
    const mine = this.snapshot.myDice;
    if (mine && mine.roundId !== view.roundId) return { view, myDice: null };
    if (view.phase === 'WAITING') return { view, myDice: null };
    return { view };
  }

  protected onGameMessage(type: string, p: Record<string, unknown>): void {
    if (type !== 'your_dice') return;
    this.update({
      myDice: {
        roundId: String(p.roundId),
        dice: Array.isArray(p.dice) ? p.dice.map(Number) : [],
        rerollsLeft: Number(p.rerollsLeft),
        confirmed: p.confirmed === true,
      },
    });
  }
}
