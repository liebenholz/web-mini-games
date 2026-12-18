/**
 * 화면 언어 (docs/specs/localization.md). 한국어(ko)가 기본이고 영어(en), 일본어(ja), 중국어(zh)를 더한다.
 * 문서의 `lang`을 바꾸면 정렬 기준이 따라간다.
 */
export const SUPPORTED_LOCALES = ['ko', 'en', 'ja', 'zh'] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'ko';

/** 언어 선택에 보이는 이름. 어느 언어 화면에서든 그 언어의 글자로 적는다 (모르는 언어 화면에서도 찾을 수 있게) */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  ko: '한국어',
  en: 'English',
  ja: '日本語',
  zh: '中文',
};

/** 사용자가 직접 고른 언어 (LC 3장) */
export const LOCALE_KEY = 'wmg.locale';
/** 브라우저 언어로 자동 선택했다는 안내를 이미 보여 줬는지 */
export const NOTICE_KEY = 'wmg.locale.noticed';

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * 쓸 수 있는 언어 목록. 번역이 끝난 언어만 켠다. 빌드 때 VITE_LOCALES(쉼표 구분)로 정하고, 없으면 한국어뿐이다.
 * 한국어는 언제나 포함되고 맨 앞이다. 모르는 값은 무시한다.
 */
export function parseEnabled(raw: string | undefined): readonly Locale[] {
  const extra = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is Locale => isLocale(s) && s !== DEFAULT_LOCALE);
  return [DEFAULT_LOCALE, ...new Set(extra)];
}

export function enabledLocales(): readonly Locale[] {
  return parseEnabled(import.meta.env.VITE_LOCALES as string | undefined);
}

/** 브라우저 언어 태그("en-US", "zh-Hans-CN")를 지원 언어로. 중국어는 간체 하나만 둔다 (명세 12장 결정 1) */
export function matchLanguage(tag: string): Locale | null {
  const primary = tag.toLowerCase().split('-')[0];
  return isLocale(primary) ? primary : null;
}

export interface Picked {
  readonly locale: Locale;
  /** 브라우저 언어를 따라 자동으로 정했다 (안내를 보일 대상) */
  readonly auto: boolean;
}

/** 저장값 → 브라우저 언어 → 한국어. 켜지 않은 언어는 고르지 않는다 (LC-T06) */
export function pickLocale(opts: {
  saved: string | null;
  languages: readonly string[];
  enabled: readonly Locale[];
}): Picked {
  if (isLocale(opts.saved) && opts.enabled.includes(opts.saved)) return { locale: opts.saved, auto: false };
  for (const tag of opts.languages) {
    const m = matchLanguage(tag);
    if (m && opts.enabled.includes(m)) return { locale: m, auto: m !== DEFAULT_LOCALE };
  }
  return { locale: DEFAULT_LOCALE, auto: false };
}

/** 지금 화면 언어. <html lang>을 따르고, 비어 있으면 기본 언어 */
export function currentLocale(): string {
  if (typeof document === 'undefined') return DEFAULT_LOCALE;
  return document.documentElement.lang || DEFAULT_LOCALE;
}

/**
 * 그 언어의 사전 순서(한국어 가나다, 영어 알파벳, 중국어 병음, 일본어 오십음도)로 비교하는 함수.
 * 브라우저의 Intl.Collator가 언어별 순서를 알고 있어서, 언어마다 순서를 직접 적지 않는다.
 * 대소문자·악센트는 같은 글자로 보고 숫자는 크기로 비교한다.
 */
export function nameCollator(locale: string = currentLocale()): (a: string, b: string) => number {
  let collator: Intl.Collator;
  try {
    collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  } catch {
    collator = new Intl.Collator(DEFAULT_LOCALE, { sensitivity: 'base', numeric: true });
  }
  return (a, b) => collator.compare(a, b);
}
