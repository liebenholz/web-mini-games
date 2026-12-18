import type { MessageKey, MessageParams } from './keys.js';
import ko from './messages/ko.json';
import { DEFAULT_LOCALE, type Locale } from './locale.js';

type Dictionary = Readonly<Record<string, string>>;

const KO: Dictionary = ko;
/** ko 말고는 고른 언어만 받는다 (첫 화면 용량을 늘리지 않는다) */
const LOADERS: Readonly<Record<Exclude<Locale, 'ko'>, () => Promise<{ default: Dictionary }>>> = {
  en: () => import('./messages/en.json'),
  ja: () => import('./messages/ja.json'),
  zh: () => import('./messages/zh.json'),
};

let active: Dictionary = KO;
let activeLocale: Locale = DEFAULT_LOCALE;
let rules = new Intl.PluralRules(DEFAULT_LOCALE);

/** 사전을 바꾼다. 테스트에서 직접 쓴다 */
export function useMessages(locale: Locale, dictionary: Dictionary): void {
  active = dictionary;
  activeLocale = locale;
  rules = new Intl.PluralRules(locale);
}

export async function loadMessages(locale: Locale): Promise<void> {
  if (locale === 'ko') {
    useMessages(locale, KO);
    return;
  }
  const loaded = await LOADERS[locale]();
  useMessages(locale, loaded.default);
}

export function messagesLocale(): Locale {
  return activeLocale;
}

type Args<K extends MessageKey> = [MessageParams[K]] extends [never]
  ? []
  : [params: Record<MessageParams[K], string | number>];

function lookup(dict: Dictionary, key: string, count: number | undefined): string | undefined {
  if (count !== undefined) {
    const plural = dict[`${key}.${rules.select(count)}`] ?? dict[`${key}.other`];
    if (plural !== undefined) return plural;
  }
  return dict[key];
}

/**
 * 시트(i18n/strings.csv)의 문구를 키로 가져온다. {값} 자리는 params로 채운다.
 * 현재 언어에 번역이 없으면 한국어로, 그것도 없으면 키를 그대로 돌려준다 (LC-03).
 * 복수형 묶음은 params의 count로 고른다.
 */
export function t<K extends MessageKey>(key: K, ...args: Args<K>): string {
  const params = (args[0] ?? {}) as Record<string, string | number>;
  const count = typeof params.count === 'number' ? params.count : undefined;
  const text = lookup(active, key, count) ?? lookup(KO, key, count) ?? key;
  return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}
