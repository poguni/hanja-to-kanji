import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { recommendWords, todayWords, wordScore } from '../../js/core/recommend.js';
import { familyOf, knownSibling } from '../../js/core/family.js';
import { canReadQuiz } from '../../js/core/questions.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { w: words }, { f: families }] = await Promise.all([load('kanji'), load('words'), load('families')]);
const n5 = new Set(Object.keys(kanji).filter((c) => kanji[c].jlpt === 5));
const kanjiOf = (w) => [...new Set(w)].filter((c) => c in kanji);

test('새 한자 추천(상용한자 전체, N5를 아는 상태): 모르는 한자 2개 이상인 단어는 다른 후보가 없을 때만', () => {
  let checked = 0;
  for (const char of Object.keys(kanji)) {
    if (n5.has(char)) continue;
    const got = recommendWords({ char, words, kanji, known: n5 });
    const unknownOf = (w) => kanjiOf(w).filter((c) => c === char || !n5.has(c)).length;
    const anyFit = Object.keys(words).some((w) => w.includes(char) && canReadQuiz(words[w]) && unknownOf(w) <= 1);
    for (const w of got) {
      assert.ok(w.includes(char), `${char} ${w}`);
      if (anyFit) assert.ok(unknownOf(w) <= 1, `${char} → ${w}: 모르는 한자 ${unknownOf(w)}개`);
    }
    checked += got.length;
  }
  assert.ok(checked > 0);
});

test('오늘의 추천 단어 10개: 아는 한자가 있고 모르는 한자는 1개 이하, 카드가 있는 단어는 빼고, 점수순', () => {
  const exclude = new Set(['学生']);
  const got = todayWords({ words, kanji, known: n5, exclude });
  assert.equal(got.length, 10);
  for (const { w, unknown } of got) {
    const ks = kanjiOf(w);
    assert.ok(ks.some((c) => n5.has(c)), w);
    assert.ok(unknown.length <= 1, w);
    assert.deepEqual(unknown, ks.filter((c) => !n5.has(c)), w);
    assert.ok(!exclude.has(w));
  }
  const scores = got.map(({ w }) => wordScore(w, words[w], { kanji, known: n5 }).score);
  assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  assert.deepEqual(todayWords({ words, kanji, known: new Set() }), []); // 아는 한자가 없으면 추천하지 않는다
});

test('점수: 모르는 한자 1개(1.0) > 0개(0.6) > 2개 이상(0.2), 같은 조건이면 자주 쓰는 단어가 높다', () => {
  const k = { 空: {}, 港: {}, 漁: {} };
  const v = { freq: 100 };
  const known = new Set(['空']);
  const one = wordScore('空港', v, { kanji: k, known }).score; // 아는 1/2 × 1.0
  const zero = wordScore('空港', v, { kanji: k, known: new Set(['空', '港']) }).score; // 아는 2/2 × 0.6
  const two = wordScore('漁港', v, { kanji: k, known }).score; // 아는 0/2 → 0
  assert.ok(zero > one && one > two);
  assert.ok(wordScore('空港', { freq: 10 }, { kanji: k, known }).score > one);
});

test('음부 가족: 江의 가족은 工 가족, 아는 한자 중 같은 음독(こう)인 한자를 힌트로', () => {
  const f = familyOf('江', { kanji, families });
  assert.ok(f.members.includes('工') && f.members.includes('江'));
  assert.equal(f.rep, 'こう');
  assert.ok(f.match > 0 && f.match <= 1);
  assert.equal(knownSibling('江', { kanji, families, known: new Set(['工']) }), '工');
  assert.equal(knownSibling('江', { kanji, families, known: new Set(['江']) }), null); // 자기 자신은 힌트가 아님
  assert.equal(knownSibling('江', { kanji, families, known: new Set() }), null);
  // 같은 음독인 구성원을 먼저
  const sib = knownSibling('清', { kanji, families, known: new Set(familyOf('清', { kanji, families }).members) });
  assert.equal(kanji[sib].rep, kanji['清'].rep);
});
