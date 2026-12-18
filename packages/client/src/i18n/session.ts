import {
  DEFAULT_LOCALE,
  enabledLocales,
  LOCALE_KEY,
  NOTICE_KEY,
  pickLocale,
  type Locale,
  type Picked,
} from './locale.js';
import { loadMessages } from './t.js';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 저장소를 쓸 수 없으면 이번 방문 동안만 유지된다
  }
}

async function apply(locale: Locale): Promise<void> {
  await loadMessages(locale);
  document.documentElement.lang = locale;
}

/** 처음 그리기 전에 부른다. 저장값 → 브라우저 언어 → 한국어로 정하고 그 언어의 사전을 받는다 */
export async function initLocale(): Promise<Picked> {
  const picked = pickLocale({
    saved: read(LOCALE_KEY),
    languages: typeof navigator === 'undefined' ? [] : navigator.languages,
    enabled: enabledLocales(),
  });
  try {
    await apply(picked.locale);
    return picked;
  } catch {
    // 사전을 받지 못하면 한국어로 둔다 (오프라인 등)
    await apply(DEFAULT_LOCALE);
    return { locale: DEFAULT_LOCALE, auto: false };
  }
}

/** 사용자가 직접 고른다. 저장하고 사전을 받은 뒤 끝난다 (다시 그리는 것은 부른 쪽) */
export async function chooseLocale(locale: Locale): Promise<void> {
  write(LOCALE_KEY, locale);
  write(NOTICE_KEY, '1');
  await apply(locale);
}

/** 자동 선택 안내를 이미 보여 줬는지, 보여 줬다고 기록 */
export function autoNoticeSeen(): boolean {
  return read(NOTICE_KEY) === '1';
}

export function markAutoNoticeSeen(): void {
  write(NOTICE_KEY, '1');
}
