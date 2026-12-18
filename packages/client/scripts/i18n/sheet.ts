import { parseCsv, stringifyCsv } from './csv.js';

/** 시트의 언어 열 (번역 대상). ko가 원본이다 */
export const TRANSLATED = ['en', 'ja', 'zh'] as const;
export const LOCALES = ['ko', ...TRANSLATED] as const;
export type SheetLocale = (typeof LOCALES)[number];

export const COLUMNS = [
  'key',
  'screen',
  'note',
  'params',
  'maxLen',
  'ko',
  'en',
  'ja',
  'zh',
  'status_en',
  'status_ja',
  'status_zh',
  'used_in',
] as const;
export type Column = (typeof COLUMNS)[number];

export type Row = Record<Column, string>;

/** 복수형 접미사 (Intl.PluralRules의 결과). 같은 키에 여러 줄로 쓴다 */
export const PLURAL_SUFFIXES = ['zero', 'one', 'two', 'few', 'many', 'other'] as const;
const PLURAL_RE = new RegExp(`\\.(${PLURAL_SUFFIXES.join('|')})$`);
const KEY_RE = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9_-]+)+$/;
const PARAM_RE = /\{([A-Za-z_][A-Za-z0-9_]*)\}/g;
export const STATUSES = ['', 'draft', 'reviewed'] as const;

export interface Sheet {
  readonly rows: Row[];
}

export function parseSheet(text: string): Sheet {
  const table = parseCsv(text);
  const header = table[0];
  if (!header) throw new Error('시트가 비어 있습니다.');
  if (header.join(',') !== COLUMNS.join(',')) {
    throw new Error(`시트 머리글이 다릅니다.\n  기대: ${COLUMNS.join(',')}\n  실제: ${header.join(',')}`);
  }
  const rows = table.slice(1).map((cells, i) => {
    if (cells.length !== COLUMNS.length) {
      throw new Error(`${i + 2}번째 줄: 열이 ${cells.length}개입니다 (기대 ${COLUMNS.length}개).`);
    }
    return Object.fromEntries(COLUMNS.map((c, j) => [c, cells[j] ?? ''])) as Row;
  });
  return { rows };
}

export function stringifySheet(sheet: Sheet): string {
  return stringifyCsv([[...COLUMNS], ...sheet.rows.map((r) => COLUMNS.map((c) => r[c]))]);
}

/** 문장 안의 {값} 자리 이름 (등장 순서, 중복 제거) */
export function paramsOf(text: string): string[] {
  return [...new Set([...text.matchAll(PARAM_RE)].map((m) => m[1] as string))];
}

/** 복수형 줄의 기본 키. 복수형이 아니면 null */
export function pluralBase(key: string): string | null {
  const m = PLURAL_RE.exec(key);
  return m ? key.slice(0, m.index) : null;
}

/** t()로 부르는 키 (복수형 줄은 기본 키 하나로 묶는다) */
export function messageKeys(sheet: Sheet): string[] {
  return [...new Set(sheet.rows.map((r) => pluralBase(r.key) ?? r.key))];
}

/** 시트의 문제 목록. 비어 있으면 통과 (LC-T01, LC-T02) */
export function validateSheet(sheet: Sheet): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const pluralGroups = new Map<string, Set<string>>();
  for (const row of sheet.rows) {
    const at = `[${row.key || '(키 없음)'}]`;
    if (!KEY_RE.test(row.key)) problems.push(`${at} 키 형식이 올바르지 않습니다 (영역.이름, 영문·숫자).`);
    if (seen.has(row.key)) problems.push(`${at} 키가 중복입니다.`);
    seen.add(row.key);
    if (row.ko.trim() === '') problems.push(`${at} 한국어(ko) 원본이 비어 있습니다.`);
    if (row.maxLen !== '' && !/^[1-9][0-9]*$/.test(row.maxLen))
      problems.push(`${at} maxLen은 양의 정수여야 합니다.`);
    const declared = row.params
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    for (const p of declared) {
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(p)) problems.push(`${at} params 이름이 올바르지 않습니다: ${p}`);
    }
    const base = pluralBase(row.key);
    if (base) {
      const group = pluralGroups.get(base) ?? new Set<string>();
      group.add(row.key.slice(base.length + 1));
      pluralGroups.set(base, group);
    }
    const expected = new Set([...declared, ...(base ? ['count'] : [])]);
    for (const locale of LOCALES) {
      const text = row[locale];
      if (text === '') continue;
      const found = paramsOf(text);
      const missing = [...expected].filter((p) => !found.includes(p) && !(base && p === 'count'));
      const extra = found.filter((p) => !expected.has(p));
      if (missing.length > 0) problems.push(`${at} ${locale}: 값 자리 {${missing.join('}, {')}}가 없습니다.`);
      if (extra.length > 0)
        problems.push(`${at} ${locale}: params에 없는 값 자리 {${extra.join('}, {')}}가 있습니다.`);
    }
    for (const locale of TRANSLATED) {
      const status = row[`status_${locale}`];
      if (!(STATUSES as readonly string[]).includes(status))
        problems.push(`${at} status_${locale}은 draft 또는 reviewed입니다.`);
      if (status !== '' && row[locale] === '')
        problems.push(`${at} ${locale}이 비어 있는데 status_${locale}이 있습니다.`);
    }
  }
  for (const [base, suffixes] of pluralGroups) {
    if (!suffixes.has('other')) problems.push(`[${base}] 복수형 묶음에 .other 줄이 없습니다.`);
    if (seen.has(base)) problems.push(`[${base}] 복수형 묶음과 같은 이름의 키가 따로 있습니다.`);
  }
  return problems;
}

/** 한 키가 받는 값 이름 (복수형 묶음은 count 포함). 줄마다 params 열의 합집합 */
export function paramsByKey(sheet: Sheet): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const row of sheet.rows) {
    const base = pluralBase(row.key);
    const key = base ?? row.key;
    const names = new Set(map.get(key) ?? []);
    for (const p of row.params
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean))
      names.add(p);
    if (base) names.add('count');
    map.set(key, [...names]);
  }
  return map;
}

export interface Built {
  /** src/i18n/keys.ts */
  readonly keysTs: string;
  /** 언어별 사전 JSON (ko는 전부, 나머지는 번역된 줄만) */
  readonly messages: Record<SheetLocale, string>;
}

/** 시트 → 생성 파일 내용 (LC-T08: 파일과 같아야 한다) */
export function buildOutputs(sheet: Sheet): Built {
  const keys = messageKeys(sheet);
  const params = paramsByKey(sheet);
  const withParams = keys.filter((k) => (params.get(k) ?? []).length > 0);
  const keysTs = [
    '// 자동 생성: i18n/strings.csv → pnpm --filter client i18n:build. 손으로 고치지 않는다.',
    '',
    'export interface MessageParams {',
    ...keys.map((k) => {
      const names = params.get(k) ?? [];
      return `  '${k}': ${names.length > 0 ? names.map((n) => `'${n}'`).join(' | ') : 'never'};`;
    }),
    '}',
    '',
    'export type MessageKey = keyof MessageParams;',
    '',
    `export const KEYS_WITH_PARAMS: readonly MessageKey[] = [${withParams.map((k) => `'${k}'`).join(', ')}];`,
    '',
    '/** 키 이름만 문자열로 알 때(서버가 준 오류 코드 등) 있는 키인지 확인하는 데 쓴다 */',
    `export const MESSAGE_KEYS: ReadonlySet<string> = new Set([${keys.map((k) => `'${k}'`).join(', ')}]);`,
    '',
  ].join('\n');
  const messages = Object.fromEntries(
    LOCALES.map((locale) => {
      const dict: Record<string, string> = {};
      for (const row of sheet.rows) if (row[locale] !== '') dict[row.key] = row[locale];
      return [locale, `${JSON.stringify(dict, null, 2)}\n`];
    }),
  ) as Record<SheetLocale, string>;
  return { keysTs, messages };
}

/** 코드가 쓰는 키: t('키') 정적 호출과 t(`접두사.${...}`) 접두사 호출 */
export interface Usage {
  readonly exact: Map<string, string[]>;
  readonly prefixes: Map<string, string[]>;
}

export function scanSource(files: ReadonlyMap<string, string>): Usage {
  const exact = new Map<string, string[]>();
  const prefixes = new Map<string, string[]>();
  const call = /(?<![A-Za-z0-9_$.])(?:t|tKey)\(\s*(['"`])([^'"`]*?)(\1|\$\{)/g;
  for (const [file, text] of files) {
    for (const m of text.matchAll(call)) {
      const line = text.slice(0, m.index).split('\n').length;
      const where = `${file}:${line}`;
      const target = m[3] === '${' ? prefixes : exact;
      const list = target.get(m[2] as string) ?? [];
      list.push(where);
      target.set(m[2] as string, list);
    }
  }
  return { exact, prefixes };
}

/** 키가 코드에서 쓰이는지 (복수형 줄은 기본 키로 본다) */
export function isUsed(key: string, usage: Usage): boolean {
  const k = pluralBase(key) ?? key;
  if (usage.exact.has(k)) return true;
  return [...usage.prefixes.keys()].some((p) => k.startsWith(p));
}

/** 코드에 쓰였는데 시트에 없는 키 */
export function missingKeys(sheet: Sheet, usage: Usage): string[] {
  const have = new Set(messageKeys(sheet));
  return [...usage.exact.keys()].filter((k) => !have.has(k)).sort();
}

export function unusedKeys(sheet: Sheet, usage: Usage): string[] {
  return messageKeys(sheet)
    .filter((k) => !isUsed(k, usage))
    .sort();
}

/** used_in 열을 코드 사용 위치로 채운다 (복수형 줄은 기본 키의 위치) */
export function fillUsedIn(sheet: Sheet, usage: Usage): Sheet {
  const rows = sheet.rows.map((row) => {
    const k = pluralBase(row.key) ?? row.key;
    const where = [...(usage.exact.get(k) ?? [])];
    for (const [prefix, list] of usage.prefixes) if (k.startsWith(prefix)) where.push(...list);
    return { ...row, used_in: [...new Set(where)].join(' ') };
  });
  return { rows };
}

export interface LocaleReport {
  readonly locale: SheetLocale;
  readonly total: number;
  readonly translated: number;
  readonly draft: number;
  readonly reviewed: number;
  readonly tooLong: string[];
}

export function reportSheet(sheet: Sheet): LocaleReport[] {
  return LOCALES.map((locale) => {
    const filled = sheet.rows.filter((r) => r[locale] !== '');
    const status = (r: Row) => (locale === 'ko' ? '' : r[`status_${locale}` as Column]);
    return {
      locale,
      total: sheet.rows.length,
      translated: filled.length,
      draft: filled.filter((r) => status(r) === 'draft').length,
      reviewed: filled.filter((r) => status(r) === 'reviewed').length,
      tooLong: filled
        .filter((r) => r.maxLen !== '' && [...r[locale]].length > Number(r.maxLen))
        .map((r) => r.key),
    };
  });
}

/** 코드에 남은 한국어 문장 (L2 이전 작업 보조). 주석 줄은 제외한다 */
export function extractKorean(files: ReadonlyMap<string, string>): { where: string; text: string }[] {
  const found: { where: string; text: string }[] = [];
  const literal = /(['"`])((?:\\.|(?!\1).)*[가-힣](?:\\.|(?!\1).)*)\1/g;
  for (const [file, text] of files) {
    text.split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const m of line.matchAll(literal)) found.push({ where: `${file}:${i + 1}`, text: m[2] as string });
    });
  }
  return found;
}
