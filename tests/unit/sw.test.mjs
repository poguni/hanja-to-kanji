import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const rootDir = fileURLToPath(root);

/** 앱이 쓰는 파일(라이선스 글은 화면에서 쓰지 않으므로 뺀다) */
async function appFiles() {
  const out = [];
  for (const dir of ['css', 'data', 'js', 'themes', 'vendor']) {
    for (const f of await readdir(new URL(dir, root), { recursive: true, withFileTypes: true })) {
      if (f.isFile() && !f.name.startsWith('LICENSE')) out.push(relative(rootDir, join(f.parentPath, f.name)).replaceAll('\\', '/'));
    }
  }
  return out;
}

test('서비스 워커가 미리 받는 파일 목록이 실제 앱 파일과 같다(빠지면 오프라인에서 그 화면이 안 열림)', async () => {
  const sw = await readFile(new URL('sw.js', root), 'utf8');
  const listed = [...sw.match(/const FILES = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  const files = await appFiles();
  assert.deepEqual([...listed].sort(), ['./', 'index.html', ...files].sort());
});
