/**
 * 방 만들기·입장 실패와 닫힘 이유를 사용자 문구로 바꾼다. 연결 라이브러리(Colyseus SDK)를 import하지 않아
 * 메인·로비 화면이 SDK 없이 뜬다 (ADR 0003: 게임 코드는 그 게임에 들어갈 때 받는다)
 */
import { CLOSE_CODES, type ErrorCode } from '@wmg/rules';
import { reportClientError } from './errorReport.js';
import { t, tKey } from './i18n/t.js';

export class JoinError extends Error {
  constructor(readonly code: ErrorCode | 'NETWORK') {
    super(code);
  }
}

/** 서버가 보낸 거부 코드를 화면 언어의 사용자 문구로. 문구는 번역 시트의 error.<코드> 줄이다 */
export function describeError(code: string): string {
  return tKey(`error.${code}`) ?? t('error.UNKNOWN');
}

/**
 * 게임 안에서 서버가 보낸 거부(`error` 메시지)를 문구로. 번역 시트에 그 코드가 있으면 화면 언어로 보이고,
 * 없으면 서버가 보낸 한국어 문장을, 그것도 없으면 일반 문구를 쓴다 (LC-04)
 */
export function describeServerError(code: string, message?: string): string {
  return tKey(`error.${code}`) ?? (message || t('error.UNKNOWN'));
}

/** 연결 종료 코드 → 사용자 문구용 코드. 4001~4003은 서버가 정한 종료 코드 (rules CLOSE_CODES), 그 밖의 비정상 종료는 재연결 실패로 본다 */
export function closeReason(code: number): string | null {
  if (code === CLOSE_CODES.DUPLICATE_SESSION) return 'DUPLICATE_SESSION';
  if (code === CLOSE_CODES.RATE_LIMITED) return 'RATE_LIMITED';
  if (code === CLOSE_CODES.KICKED) return 'KICKED';
  return code === 1000 ? null : 'NETWORK';
}

/**
 * 방 만들기·입장 실패를 JoinError로 바꾼다. 네트워크나 알 수 없는 이유면 오류로 보고한다 (CE-01 connect_failed).
 * 서버가 정상적으로 거절한 것(ROOM_NOT_FOUND, ROOM_FULL, KICKED …)은 보고하지 않는다
 */
export function joinFailure(error: unknown): JoinError {
  const joinError = error instanceof JoinError ? error : toJoinError(error);
  if (joinError.code === 'NETWORK') {
    reportClientError('connect_failed', error instanceof JoinError ? 'join timeout' : error);
  }
  return joinError;
}

export function toJoinError(error: unknown): JoinError {
  const message = error instanceof Error ? error.message : String(error);
  const known = [
    'ROOM_FULL',
    'INVALID_NICKNAME',
    'INVALID_OPTIONS',
    'INVALID_MESSAGE',
    'SERVER_DRAINING',
    'KICKED',
  ] as const;
  for (const code of known) if (message.includes(code)) return new JoinError(code);
  const code = (error as { code?: number }).code;
  if (code === 404 || code === 4212 || /not found|invalid room|room .* not/i.test(message))
    return new JoinError('ROOM_NOT_FOUND');
  return new JoinError('NETWORK');
}
