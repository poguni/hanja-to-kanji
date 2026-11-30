import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidReading } from '../../js/core/kana.js';

test('음운상 가능한 읽기', () => {
  for (const s of ['がっこう', 'いっぱい', 'しゅっぱつ', 'がっごう', 'きょう', 'じゅうぶん', 'こ']) {
    assert.ok(isValidReading(s), s);
  }
});

test('음운상 불가능한 읽기: ん·촉음·작은 글자로 시작, 촉음으로 끝, 촉음 뒤 모음·ん, 요음 앞이 い단 아님', () => {
  for (const s of ['んこう', 'っこう', 'ょう', 'がっ', 'がっあ', 'がっん', 'がっっこ', 'かょう', '', 'ガッコウ', 'gakkou']) {
    assert.ok(!isValidReading(s), s);
  }
});
