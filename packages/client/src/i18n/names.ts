import { withSubject } from '../josa.js';
import { messagesLocale, t } from './t.js';

/** 서버가 봇에게 붙이는 이름 형식. LobbyMatch의 `봇 ${번호}` */
const SERVER_BOT_NAME = /^봇 (\d+)$/;

/**
 * 화면에 보이는 플레이어 이름. 서버가 만든 "봇 N"은 화면 언어의 봇 이름("Bot N" 등)으로 바꿔 보인다.
 * 사람이 정한 닉네임은 그대로 둔다 (LC-05). 봇인지 확인하므로 사람이 "봇 3"이라고 지은 닉네임은 건드리지 않는다.
 */
export function playerName(p: { readonly nickname: string; readonly isBot: boolean }): string {
  if (!p.isBot) return p.nickname;
  const m = SERVER_BOT_NAME.exec(p.nickname);
  return m ? t('common.botName', { n: m[1] as string }) : p.nickname;
}

/** 아바타 첫 글자. 봇은 화면 언어의 이름("Bot 2" 등)에서 따서 한국어 "봇"이 다른 언어 화면에 남지 않는다 */
export function initialOf(p: { readonly nickname: string; readonly isBot: boolean }): string {
  return [...playerName(p)][0] ?? '';
}

/**
 * 주어 표시. 한국어는 이름 뒤에 이/가를 붙이고, 조사가 없는 언어는 이름 그대로 쓴다.
 * 문구 시트의 {who} 자리에 넣는다 (한국어 전용 로직은 여기에 가둔다, LC-06).
 */
export function subjectOf(name: string): string {
  return messagesLocale() === 'ko' ? withSubject(name) : name;
}
