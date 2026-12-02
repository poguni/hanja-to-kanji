import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { combinationCases, combineFocusCards, combineIndex, soundChange } from '../../js/core/combine.js';
import { readingVariants } from '../../js/core/distractors.js';
import { canReadQuiz, createQuizData, explainReading } from '../../js/core/questions.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { r: rules }, { w: words }] = await Promise.all([load('kanji'), load('rules'), load('words')]);
const CMB = Object.keys(rules).filter((id) => rules[id].group === 'cmb');
const index = combineIndex(words, kanji);

test('결합 규칙 판정이 데이터 빌드(Python)와 같다: 단어 데이터로 다시 센 실제 비율 = rules.json의 hit/total (PRD F12 수용 기준)', () => {
  for (const id of CMB) {
    const { hit = [], miss = [] } = index[id] ?? {};
    assert.equal(hit.length, rules[id].hit, id);
    assert.equal(hit.length + miss.length, rules[id].total, id);
    assert.deepEqual(miss, rules[id].exceptions.map((e) => e.w), id);
    assert.deepEqual(hit.slice(0, rules[id].examples.length), rules[id].examples, id);
  }
});

test('결합 규칙 판정: Python 테스트와 같은 사례', () => {
  const w = (seg) => ({ seg });
  assert.deepEqual(combinationCases('学校', w([['学', 'がっ', 'がく'], ['校', 'こう', 'こう']]), kanji), { cmb_sokuon_k: true });
  assert.deepEqual(combinationCases('危機', w([['危', 'き', 'き'], ['機', 'き', 'き']]), kanji), {});
  assert.deepEqual(combinationCases('一回', w([['一', 'いっ', 'いち'], ['回', 'かい', 'かい']]), kanji), { cmb_sokuon_l: true });
  assert.deepEqual(combinationCases('発表', w([['発', 'はっ', 'はつ'], ['表', 'ぴょう', 'ひょう']]), kanji), { cmb_sokuon_l: true, cmb_handaku: true });
  assert.deepEqual(combinationCases('三本', w([['三', 'さん', 'さん'], ['本', 'ぼん', 'ほん']]), kanji), { cmb_handaku: false, cmb_rendaku: true });
  assert.deepEqual(combinationCases('業界', w([['業', 'ぎょう', 'ぎょう'], ['界', 'かい', 'かい']]), kanji), { cmb_sokuon_b: false });
});

test('결합 규칙 집중 운행: 바뀐 단어와 예외를 반씩(모자라면 다른 쪽으로), 모두 읽기 문제로 낼 수 있는 단어', () => {
  const canQuiz = (w) => canReadQuiz(words[w]);
  const pick = (id, cards = {}) => combineFocusCards({ id, index, cards, canQuiz, rand: () => 0.5 }).map((c) => c.split(':')[1]);
  const k = pick('cmb_sokuon_k');
  assert.equal(k.length, 10);
  assert.equal(k.filter((w) => index.cmb_sokuon_k.miss.includes(w)).length, 5);
  const l = pick('cmb_sokuon_l'); // 예외가 2개뿐 → 바뀐 단어 8개
  assert.equal(l.filter((w) => index.cmb_sokuon_l.miss.includes(w)).length, index.cmb_sokuon_l.miss.filter(canQuiz).length);
  assert.equal(l.length, 10);
  for (const w of [...k, ...l]) assert.ok(canQuiz(w), w);
  const rare = index.cmb_sokuon_k.hit.filter(canQuiz).at(-1); // 카드가 있는 단어가 먼저
  assert.ok(pick('cmb_sokuon_k', { [`w:${rare}:read`]: {} }).includes(rare));
});

test('소리 변화 이름: 촉음화 · 반탁음화 · 연탁', () => {
  assert.equal(soundChange('がっ', 'がく'), 'sokuon');
  assert.equal(soundChange('ぴょう', 'ひょう'), 'handaku');
  assert.equal(soundChange('ぼん', 'ほん'), 'rendaku');
  assert.equal(soundChange('こう', 'こう'), null);
  const qd = createQuizData({ kanji, rules, words });
  assert.deepEqual(explainReading(words['発表'].seg, qd).map((p) => p.change), ['sokuon', 'handaku']);
});

test('오답 보기: 결합 변화를 하지 않은 읽기(がくこう·はつひょう)와 촉음 추가(てっかく)', () => {
  const v = (w) => readingVariants(words[w].r, words[w].seg, { kanji });
  assert.ok(v('学校').sokuon.includes('がくこう'));
  assert.ok(v('発表').sokuon.includes('はつひょう'));
  assert.ok(v('適格').sokuon.includes('てっかく'));
  const tsuHa = Object.keys(words).find((w) => words[w].seg?.length === 2 && /.[つち]$/.test(words[w].seg[0][1]) && /^[はひふへほ]/.test(words[w].seg[1][1]));
  if (tsuHa) assert.ok(v(tsuHa).sokuon.some((x) => /っ[ぱぴぷぺぽ]/.test(x)), tsuHa); // つ + は행 → っ + ぱ행
});
