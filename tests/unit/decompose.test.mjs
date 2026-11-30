import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decomposeHangul } from '../../js/core/hangul.js';
import { decomposeKana, morae, toHiragana } from '../../js/core/kana.js';

const cases = JSON.parse(await readFile(new URL('../fixtures/decompose_cases.json', import.meta.url), 'utf8'));

for (const c of cases.hangul) {
  test(`한글 분해: ${c.in}`, () => {
    assert.deepEqual(decomposeHangul(c.in), { initial: c.initial, medial: c.medial, final: c.final });
  });
}

for (const c of cases.kana) {
  test(`가나 분해: ${c.in}`, () => {
    const { in: input, ...expected } = c;
    assert.deepEqual(decomposeKana(input), expected);
  });
}

test('한글 음절이 아니면 오류', () => {
  assert.throws(() => decomposeHangul('A'), RangeError);
});

test('가타카나를 히라가나로', () => {
  assert.equal(toHiragana('ガッコウ'), 'がっこう');
});

test('모라 분할은 작은 ゃゅょ를 앞 글자에 붙인다', () => {
  assert.deepEqual(morae('しゅっぱつ'), ['しゅ', 'っ', 'ぱ', 'つ']);
});
