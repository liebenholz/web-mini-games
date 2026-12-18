/**
 * 번역 시트 도구 (docs/specs/localization.md 4장).
 *   build   i18n/strings.csv → src/i18n/keys.ts, src/i18n/messages/*.json
 *   check   생성 파일이 최신인지, 시트 검증, 코드가 쓰는 키와 시트가 맞는지 (CI)
 *   scan    used_in 열을 코드 사용 위치로 채움
 *   report  언어별 번역 완료율, 검수 상태, maxLen 초과
 *   extract 코드에 남은 한국어 문장 목록 (L2 이전 작업 보조)
 */
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildOutputs,
  extractKorean,
  fillUsedIn,
  LOCALES,
  missingKeys,
  parseSheet,
  reportSheet,
  scanSource,
  stringifySheet,
  unusedKeys,
  validateSheet,
} from './i18n/sheet.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SHEET = join(ROOT, 'i18n', 'strings.csv');
const SRC = join(ROOT, 'src');
const OUT = join(SRC, 'i18n');

function sourceFiles(dir: string, out: Map<string, string> = new Map()): Map<string, string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      sourceFiles(path, out);
    } else if (name.endsWith('.ts') && !path.startsWith(join(OUT, 'keys.ts'))) {
      out.set(relative(ROOT, path).replaceAll('\\', '/'), readFileSync(path, 'utf8'));
    }
  }
  return out;
}

function generatedFiles(built: ReturnType<typeof buildOutputs>): Map<string, string> {
  const files = new Map<string, string>([[join(OUT, 'keys.ts'), built.keysTs]]);
  for (const locale of LOCALES) files.set(join(OUT, 'messages', `${locale}.json`), built.messages[locale]);
  return files;
}

function fail(lines: string[]): never {
  for (const line of lines) console.error(line);
  process.exit(1);
}

const sheet = parseSheet(readFileSync(SHEET, 'utf8'));
const command = process.argv[2];

if (command === 'build') {
  const problems = validateSheet(sheet);
  if (problems.length > 0) fail(problems);
  mkdirSync(join(OUT, 'messages'), { recursive: true });
  for (const [path, text] of generatedFiles(buildOutputs(sheet))) writeFileSync(path, text);
  console.log(`생성 완료: 키 ${sheet.rows.length}줄`);
} else if (command === 'check') {
  const problems = validateSheet(sheet);
  for (const [path, text] of generatedFiles(buildOutputs(sheet))) {
    if (!existsSync(path) || readFileSync(path, 'utf8') !== text) {
      problems.push(`생성 파일이 최신이 아닙니다: ${relative(ROOT, path)} (pnpm --filter client i18n:build)`);
    }
  }
  const usage = scanSource(sourceFiles(SRC));
  for (const k of missingKeys(sheet, usage)) problems.push(`코드가 쓰는 키가 시트에 없습니다: ${k}`);
  for (const k of unusedKeys(sheet, usage)) problems.push(`시트에만 있고 코드가 쓰지 않는 키입니다: ${k}`);
  if (problems.length > 0) fail(problems);
  console.log('i18n 검사 통과');
} else if (command === 'scan') {
  const usage = scanSource(sourceFiles(SRC));
  writeFileSync(SHEET, stringifySheet(fillUsedIn(sheet, usage)));
  console.log('used_in 열을 갱신했습니다.');
} else if (command === 'report') {
  for (const r of reportSheet(sheet)) {
    console.log(
      `${r.locale}: ${r.translated}/${r.total} 번역됨 · 초안 ${r.draft} · 검수 ${r.reviewed}` +
        (r.tooLong.length > 0 ? ` · maxLen 초과 ${r.tooLong.length}개 (${r.tooLong.join(', ')})` : ''),
    );
  }
} else if (command === 'extract') {
  const found = extractKorean(sourceFiles(SRC));
  for (const f of found) console.log(`${f.where}\t${f.text}`);
  console.error(`한국어 문장 ${found.length}개`);
} else {
  fail(['사용법: i18n.ts build | check | scan | report | extract']);
}
