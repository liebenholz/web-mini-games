import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseCsv, stringifyCsv } from '../scripts/i18n/csv.js';
import {
  buildOutputs,
  COLUMNS,
  fillUsedIn,
  LOCALES,
  messageKeys,
  missingKeys,
  parseSheet,
  reportSheet,
  scanSource,
  stringifySheet,
  unusedKeys,
  validateSheet,
  extractKorean,
  type Sheet,
} from '../scripts/i18n/sheet.js';

const ROOT = join(fileURLToPath(import.meta.url), '..', '..');

function sheetOf(...lines: string[]): Sheet {
  return parseSheet([COLUMNS.join(','), ...lines].join('\n') + '\n');
}

describe('CSV 읽고 쓰기', () => {
  it('따옴표 안의 쉼표, 줄바꿈, 따옴표를 다룬다', () => {
    const text = 'a,b\n"x, y","줄\n바꿈"\n"그가 ""안녕""이라고",끝\n';
    const rows = parseCsv(text);
    expect(rows).toEqual([
      ['a', 'b'],
      ['x, y', '줄\n바꿈'],
      ['그가 "안녕"이라고', '끝'],
    ]);
    expect(stringifyCsv(rows)).toBe(text);
  });

  it('CRLF와 BOM을 받아들이고, 닫히지 않은 따옴표는 오류다', () => {
    expect(parseCsv('\uFEFFa,b\r\n1,2\r\n')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(() => parseCsv('a,"b\n')).toThrow();
  });
});

describe('LC-T01·LC-T02: 시트 검증', () => {
  const ok = 'a.b,,,,,안녕,Hello,,,draft,,,';

  it('올바른 시트는 문제가 없다', () => {
    expect(validateSheet(sheetOf(ok))).toEqual([]);
  });

  it('한국어 원본이 없거나 키가 중복이면 알려 준다', () => {
    const problems = validateSheet(sheetOf('a.b,,,,,,Hello,,,,,,', ok, ok));
    expect(problems.some((p) => p.includes('원본이 비어'))).toBe(true);
    expect(problems.some((p) => p.includes('중복'))).toBe(true);
  });

  it('{값} 자리가 언어마다 같아야 하고 params 열과 맞아야 한다', () => {
    const miss = validateSheet(sheetOf('a.b,,,name,,{name}님,Hello,,,draft,,,'));
    expect(miss.some((p) => p.includes('en: 값 자리 {name}가 없습니다'))).toBe(true);
    const extra = validateSheet(sheetOf('a.b,,,,,{name}님,,,,,,,'));
    expect(extra.some((p) => p.includes('params에 없는 값 자리'))).toBe(true);
  });

  it('번역이 비었는데 상태가 있거나 상태 값이 틀리면 알려 준다', () => {
    expect(validateSheet(sheetOf('a.b,,,,,안녕,,,,draft,,,')).length).toBeGreaterThan(0);
    expect(validateSheet(sheetOf('a.b,,,,,안녕,Hello,,,done,,,')).length).toBeGreaterThan(0);
  });

  it('복수형 묶음에는 .other가 있어야 한다', () => {
    const bad = validateSheet(sheetOf('a.n.one,,,,,한 개,One,,,,,,'));
    expect(bad.some((p) => p.includes('.other'))).toBe(true);
    const good = validateSheet(
      sheetOf('a.n.one,,,,,{count}개,{count} item,,,,,,', 'a.n.other,,,,,{count}개,{count} items,,,,,,'),
    );
    expect(good).toEqual([]);
  });

  it('키 형식을 검사한다', () => {
    expect(validateSheet(sheetOf('Bad Key,,,,,안녕,,,,,,,')).length).toBeGreaterThan(0);
  });
});

describe('LC-T08: 생성과 사용 검사', () => {
  const sheet = sheetOf(
    'hub.title,,,,,제목,Title,,,draft,,,',
    'game.n.one,,,,,{count}명,{count} player,,,draft,,,',
    'game.n.other,,,,,{count}명,{count} players,,,draft,,,',
    'catalog.duel.name,,,,,결투,Duel,,,draft,,,',
  );

  it('복수형 줄은 키 하나로 묶고 count를 값 이름으로 둔다', () => {
    expect(messageKeys(sheet)).toEqual(['hub.title', 'game.n', 'catalog.duel.name']);
    const { keysTs } = buildOutputs(sheet);
    expect(keysTs).toContain("'game.n': 'count';");
    expect(keysTs).toContain("'hub.title': never;");
  });

  it('언어별 사전에는 번역된 줄만 들어간다 (ko는 전부)', () => {
    const { messages } = buildOutputs(sheet);
    expect(Object.keys(JSON.parse(messages.ko))).toHaveLength(4);
    expect(JSON.parse(messages.en)['hub.title']).toBe('Title');
    expect(JSON.parse(messages.ja)).toEqual({});
  });

  it('코드가 부르는 키를 정적·접두사 호출로 찾는다', () => {
    const usage = scanSource(
      new Map([
        ['a.ts', "const x = t('hub.title');\nconst y = t(`catalog.${id}.name`);\nconst z = format('nope');"],
        ['b.ts', 't("game.n", { count: 2 }); other.t("skip.me");'],
      ]),
    );
    expect([...usage.exact.keys()].sort()).toEqual(['game.n', 'hub.title']);
    expect([...usage.prefixes.keys()]).toEqual(['catalog.']);
    expect(missingKeys(sheet, usage)).toEqual([]);
    expect(unusedKeys(sheet, usage)).toEqual([]);
  });

  it('시트에 없는 키와 안 쓰는 키를 알려 준다', () => {
    const usage = scanSource(new Map([['a.ts', "t('nope.key');"]]));
    expect(missingKeys(sheet, usage)).toEqual(['nope.key']);
    expect(unusedKeys(sheet, usage)).toContain('hub.title');
  });

  it('used_in 열에 위치를 채운다', () => {
    const usage = scanSource(new Map([['src/a.ts', "\nt('hub.title');"]]));
    const filled = fillUsedIn(sheet, usage);
    expect(filled.rows[0]?.used_in).toBe('src/a.ts:2');
    expect(stringifySheet(parseSheet(stringifySheet(filled)))).toBe(stringifySheet(filled));
  });

  it('보고서가 번역 수와 maxLen 초과를 센다', () => {
    const r = reportSheet(sheetOf('a.b,,,,3,안녕하세요,Hello there,,,draft,,,'));
    const en = r.find((x) => x.locale === 'en');
    expect(en).toMatchObject({ translated: 1, draft: 1, reviewed: 0, tooLong: ['a.b'] });
    expect(r.map((x) => x.locale)).toEqual([...LOCALES]);
  });

  it('코드에 남은 한국어 문장을 찾는다 (주석 제외)', () => {
    const found = extractKorean(
      new Map([['a.ts', "// 주석입니다\nconst a = '안녕';\nconst b = `값 ${n}개`;"]]),
    );
    expect(found.map((f) => f.text)).toEqual(['안녕', '값 ${n}개']);
  });
});

describe('실제 시트 (i18n/strings.csv)', () => {
  const sheet = parseSheet(readFileSync(join(ROOT, 'i18n', 'strings.csv'), 'utf8'));

  it('검증을 통과한다 (LC-T01, LC-T02)', () => {
    expect(validateSheet(sheet)).toEqual([]);
  });

  it('생성 파일이 시트와 같다 (LC-T08)', () => {
    const built = buildOutputs(sheet);
    expect(readFileSync(join(ROOT, 'src/i18n/keys.ts'), 'utf8')).toBe(built.keysTs);
    for (const locale of LOCALES) {
      expect(readFileSync(join(ROOT, `src/i18n/messages/${locale}.json`), 'utf8')).toBe(
        built.messages[locale],
      );
    }
  });
});
