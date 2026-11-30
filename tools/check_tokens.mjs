// 색 하드코딩 검사 (DESIGN 2장): css/·js/에는 #hex·rgb()·hsl() 색 값을 쓰지 않는다. 색은 themes/*/tokens.css에만.
// 사용법: node tools/check_tokens.mjs

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const COLOR = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b|\b(?:rgba?|hsla?)\(/g;
// 테마 폴더 안의 부품 CSS·JS도 토큰만 써야 한다(tokens.css만 예외)
const SKIP = new Set(['tokens.css']);

async function files(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await files(p));
    else if (/\.(css|js)$/.test(p) && !SKIP.has(e.name)) out.push(p);
  }
  return out;
}

const errors = [];
for (const dir of ['css', 'js', 'themes']) {
  for (const f of await files(join(ROOT, dir))) {
    (await readFile(f, 'utf8')).split('\n').forEach((line, i) => {
      for (const m of line.matchAll(COLOR)) errors.push(`${relative(ROOT, f)}:${i + 1}: ${m[0]}`);
    });
  }
}

if (errors.length) {
  console.error(`색 값을 직접 썼어요. 토큰(var(--…))으로 바꿔 주세요:\n${errors.join('\n')}`);
  process.exit(1);
}
console.log('색 하드코딩 검사 통과');
