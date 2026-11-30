// 문구 키 검사 (PRD 11.2, DESIGN 9.1):
// 1) 모든 테마의 strings.ko.json 키가 같다  2) 코드에서 t('키')로 쓴 키가 문구 표에 있다
// 사용법: node tools/check_strings.mjs

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const T_CALL = /\bt\(\s*'([^'`]+)'/g; // t('키') — 템플릿 문자열로 만든 키(t(`wrong.${x}`))는 아래 DYNAMIC으로 확인
const DYNAMIC = { 'wrong.': ['long', 'sokuon', 'voicing', 'ending', 'yoon', 'samekor', 'filler', 'meaning', 'falsefriend'] };

async function files(dir, ext) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await files(p, ext));
    else if (p.endsWith(ext)) out.push(p);
  }
  return out;
}

const errors = [];
const themes = (await readdir(join(ROOT, 'themes'), { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
const tables = {};
for (const name of themes) tables[name] = JSON.parse(await readFile(join(ROOT, 'themes', name, 'strings.ko.json'), 'utf8'));

const allKeys = new Set(Object.values(tables).flatMap(Object.keys));
for (const [name, table] of Object.entries(tables)) {
  for (const key of allKeys) if (!(key in table)) errors.push(`themes/${name}: 문구 키 없음 ${key}`);
}

const codeFiles = [...await files(join(ROOT, 'js'), '.js'), ...await files(join(ROOT, 'themes'), '.js')];
const used = new Map();
for (const f of codeFiles) {
  for (const m of (await readFile(f, 'utf8')).matchAll(T_CALL)) used.set(m[1], relative(ROOT, f));
}
for (const [prefix, names] of Object.entries(DYNAMIC)) for (const n of names) used.set(prefix + n, '(동적 키)');
for (const [key, where] of used) {
  for (const [name, table] of Object.entries(tables)) if (!(key in table)) errors.push(`${where}: themes/${name}에 없는 키 ${key}`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`문구 키 검사 통과: 테마 ${themes.length}개, 키 ${allKeys.size}개, 코드에서 쓴 키 ${used.size}개`);
