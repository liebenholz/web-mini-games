// 자동 생성: i18n/strings.csv → pnpm --filter client i18n:build. 손으로 고치지 않는다.

export interface MessageParams {
  'common.language': never;
  'common.close': never;
  'i18n.autoNotice': 'lang';
  'hub.searchLabel': never;
  'hub.searchPlaceholder': never;
}

export type MessageKey = keyof MessageParams;

export const KEYS_WITH_PARAMS: readonly MessageKey[] = ['i18n.autoNotice'];
