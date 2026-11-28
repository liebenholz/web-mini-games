/**
 * 화면 언어 (다국어 지원 대비, 2026-11-29). 지금은 한국어(ko)만 있다.
 * 영어(en), 중국어(zh), 일본어(ja)를 추가하면 문서의 `lang`만 바꿔도 정렬 기준이 따라간다.
 */
export const DEFAULT_LOCALE = 'ko';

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
