import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { plainKun, search, tradIndex } from '../../js/core/search.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { w: words }] = await Promise.all([load('kanji'), load('words')]);
const trad = tradIndex(kanji);
const find = (q) => search(q, { kanji, words, trad });

test("한국 한자음 '학' → 学이 들어 있고, 한자음이 학인 한자만", () => {
  const r = find('학');
  assert.ok(r.kanji.includes('学'));
  for (const c of r.kanji) assert.ok(kanji[c].ko.includes('학'), c);
  assert.equal(r.exact, null);
});

test('정자체 學 → 学 (바로 열 한자), 學校 → 学校', () => {
  const r = find('學');
  assert.equal(r.exact, '学');
  assert.deepEqual(r.kanji, ['学']);
  assert.ok(find('學校').words[0] === '学校');
});

test('정자체가 있는 상용한자 모두: 정자체로 찾으면 신자체가 나온다', () => {
  const pairs = Object.entries(kanji).filter(([, k]) => k.trad);
  assert.ok(pairs.length > 0);
  for (const [c, k] of pairs) assert.equal(find(k.trad).exact, c, `${k.trad} → ${c}`);
});

test('자형 비교 양방향(F13): 신자체로 찾으면 그 한자가 나오고 정자체가 붙어 있으며, 대응은 1:1', () => {
  const pairs = Object.entries(kanji).filter(([, k]) => k.trad);
  assert.equal(Object.keys(trad).length, pairs.length); // 정자체 하나가 두 신자체를 가리키지 않음
  for (const [c, k] of pairs) {
    assert.equal(find(c).exact, c, c);
    assert.equal(kanji[trad[k.trad]].trad, k.trad, `${c} ↔ ${k.trad}`);
    assert.ok(!(k.trad in kanji), `${k.trad}는 상용한자 신자체가 아님`);
  }
  for (const [a, b] of [['学', '學'], ['気', '氣'], ['広', '廣'], ['国', '國'], ['売', '賣'], ['対', '對']]) assert.equal(kanji[a].trad, b); // PRD F13 예
  assert.equal(find('國學').words[0], find('国学').words[0]);
});

test("영어 뜻 'airport' → 空港이 맨 앞", () => {
  assert.equal(find('airport').words[0], '空港');
  assert.equal(find('Airport').words[0], '空港');
});

test('단어(한자·가나)와 한국어 뜻', () => {
  assert.equal(find('空港').words[0], '空港');
  assert.equal(find('港').exact, '港');
  assert.ok(find('港').words.includes('空港'));
  assert.equal(find('くうこう').words[0], '空港');
  assert.equal(find('クウコウ').words[0], '空港');
  assert.ok(find('こう').kanji.includes('港')); // 음독
  assert.ok(find('みなと').kanji.includes('港')); // 훈독
  assert.equal(find('공항').words[0], '空港'); // 한국 한자음 단어
  assert.ok(find('배울').kanji.includes('学')); // 훈
});

test('정확히 맞는 것이 먼저, 같으면 자주 쓰는 순 · 상한 · 빈 검색', () => {
  const r = find('학');
  const freq = r.kanji.map((c) => kanji[c].freq ?? Infinity);
  assert.deepEqual(freq, [...freq].sort((a, b) => a - b));
  assert.ok(find('こう').kanji.length <= 40);
  assert.deepEqual(find('  '), { exact: null, kanji: [], words: [] });
  assert.deepEqual(find('???'), { exact: null, kanji: [], words: [] });
  assert.equal(plainKun('まな.ぶ'), 'まなぶ');
});
