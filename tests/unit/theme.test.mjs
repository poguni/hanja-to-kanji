import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLOW_LIMIT, glowOn } from '../../themes/constellation/parts.js';

const tokens = async (name) => [...(await readFile(new URL(`../../themes/${name}/tokens.css`, import.meta.url), 'utf8')).matchAll(/^\s+(--[a-z0-9-]+):/gm)].map((m) => m[1]);

test('별 빛: 스마트폰에서 별이 40개를 넘으면 끄고, 데스크톱은 늘 켠다 (DESIGN 3.3)', () => {
  assert.equal(GLOW_LIMIT, 40);
  assert.equal(glowOn(true, 40), true);
  assert.equal(glowOn(true, 41), false);
  assert.equal(glowOn(false, 60), true);
});

test('두 테마의 공통 토큰 이름이 같다(별자리는 별·궤도 전용 토큰을 더 가진다)', async () => {
  const [transit, sky] = await Promise.all([tokens('transit'), tokens('constellation')]);
  for (const name of transit) assert.ok(sky.includes(name), `별자리에 없는 토큰 ${name}`);
});
