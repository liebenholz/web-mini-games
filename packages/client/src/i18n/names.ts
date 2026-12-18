import { t } from './t.js';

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
