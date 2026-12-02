import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildQuestion, canReadQuiz, createQuizData, explainReading, kanjiMeaning, parseCardId, seedOf } from '../../js/core/questions.js';
import { recommendWords } from '../../js/core/recommend.js';
import { isValidReading } from '../../js/core/kana.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { r: rules }, { w: words }, { f: falseFriends }] = await Promise.all(['kanji', 'rules', 'words', 'falsefriends'].map(load));
const qd = createQuizData({ kanji, rules, words, falseFriends });

test('카드 ID 나누기', () => {
  assert.deepEqual(parseCardId('w:空港:read'), { type: 'w', key: '空港', kind: 'read' });
});

test('한자 음독 문제: 港 → こう, 보기 4개가 모두 다르고 정답 위치가 맞다', () => {
  const q = buildQuestion('k:港:on', qd);
  assert.equal(q.mode, 'reading');
  assert.equal(q.choices.length, 4);
  assert.equal(new Set(q.choices.map((c) => c.kana)).size, 4);
  assert.equal(q.choices[q.answer].kana, 'こう');
  assert.ok(q.choices.every((c) => isValidReading(c.kana)));
  assert.deepEqual(q.rules, ['fin_ng_u', 'ini_h_k']);
});

test('같은 씨앗이면 같은 보기 (새로 고침해도 같은 문제)', () => {
  const seed = seedOf('2026-12-01|w:学校:read');
  assert.deepEqual(buildQuestion('w:学校:read', qd, seed), buildQuestion('w:学校:read', qd, seed));
});

test('단어 읽기·뜻, 한자 뜻 문제', () => {
  const r = buildQuestion('w:学校:read', qd);
  assert.equal(r.choices[r.answer].kana, 'がっこう');
  assert.deepEqual(r.rules, ['fin_k', 'ini_h_k', 'fin_none', 'ini_gk_k', 'cmb_sokuon_k']); // 学 + 校 규칙(중복 없이) + 읽기 문제의 결합 규칙
  const m = buildQuestion('w:学校:meaning', qd);
  assert.equal(m.mode, 'meaning');
  assert.deepEqual(m.rules, ['fin_k', 'ini_h_k', 'fin_none', 'ini_gk_k']); // 뜻 문제에는 결합 규칙을 붙이지 않는다
  assert.equal(m.choices[m.answer].text, '학교');
  assert.equal(new Set(m.choices.map((c) => c.text)).size, 4);
  const km = buildQuestion('k:学:meaning', qd);
  assert.equal(km.choices[km.answer].text, kanjiMeaning(kanji['学']));
});

test('주의 어휘의 뜻 문제에는 한국어 직역 뜻이 오답으로 들어간다', () => {
  const q = buildQuestion('w:勉強:meaning', qd);
  assert.ok(q.choices.some((c) => c.wrongType === 'falsefriend' && c.text.startsWith('면강')));
});

test('가타카나 읽기·분할 없는 단어는 읽기 문제로 내지 않는다', () => {
  const kata = Object.entries(words).find(([, w]) => /[ァ-ヺ]/.test(w.r));
  assert.ok(kata);
  assert.equal(canReadQuiz(kata[1]), false);
  assert.equal(buildQuestion(`w:${kata[0]}:read`, qd), null);
  assert.equal(buildQuestion('k:없는한자:on', qd), null);
});

test('규칙 풀이: 学校 = 학(ㄱ, 촉음화 がく → がっ) + 교 → こう', () => {
  const [gaku, kou] = explainReading(words['学校'].seg, qd);
  assert.equal(gaku.ko, '학');
  assert.equal(gaku.change, 'sokuon');
  assert.ok(gaku.rules.some((r) => r.id === 'fin_k' && r.ok));
  assert.equal(kou.kana, 'こう');
  assert.equal(kou.change, null);
});

test('규칙 풀이: 훈독 조각은 규칙 없이 kun, 예외 한자는 ok: false와 규칙형 읽기', () => {
  const [kabu] = explainReading(words['株式'].seg, qd);
  assert.equal(kabu.kun, true);
  assert.deepEqual(kabu.rules, []);
  const [eki] = explainReading([['易', 'い', 'い']], qd);
  const fin = eki.rules.find((r) => r.id === 'fin_k');
  assert.equal(fin.ok, false);
  assert.equal(fin.alt, 'えき');
});

test('추천 단어: 모르는 한자가 오늘 한자 하나뿐인 단어가 먼저, 같은 점수는 빈도순', () => {
  const k = { 港: {}, 空: {}, 漁: {}, 船: {} };
  const ws = {
    空港: { r: 'くうこう', seg: [['空', 'くう', 'くう'], ['港', 'こう', 'こう']], freq: 85 },
    漁港: { r: 'ぎょこう', seg: [['漁', 'ぎょ', 'ぎょ'], ['港', 'こう', 'こう']], freq: 9000 },
    港湾: { r: 'こうわん', seg: [['港', 'こう', 'こう'], ['湾', 'わん', 'わん']], freq: 5000 },
    船: { r: 'ふね', seg: [['船', 'ふね', null]], freq: 300 },
  };
  // 空을 알면 空港(모르는 한자 1개)이 漁港(2개)보다 먼저, 港 없는 단어는 빠짐
  assert.deepEqual(recommendWords({ char: '港', words: ws, kanji: k, known: new Set(['空']) }), ['空港', '港湾']);
  assert.deepEqual(recommendWords({ char: '港', words: ws, kanji: k, known: new Set(['漁']), exclude: new Set(['空港']), limit: 1 }), ['漁港']);
});

test('뜻 표기 설정: 영어 우선·병기는 보기와 정답이 모두 같은 표기, 영어에는 한국어 직역 오답을 넣지 않는다', () => {
  const en = buildQuestion('w:学校:meaning', createQuizData({ kanji, rules, words, falseFriends, meaningLang: 'en' }));
  assert.equal(en.choices[en.answer].text, words['学校'].en[0]);
  const both = buildQuestion('w:学校:meaning', createQuizData({ kanji, rules, words, falseFriends, meaningLang: 'both' }));
  assert.equal(both.choices[both.answer].text, `학교 (${words['学校'].en[0]})`);
  assert.equal(kanjiMeaning(kanji['港'], 'both'), '물 갈라질 항 (harbor)');
  const ff = buildQuestion('w:勉強:meaning', createQuizData({ kanji, rules, words, falseFriends, meaningLang: 'en' }));
  assert.ok(!ff.choices.some((c) => c.wrongType === 'falsefriend'));
});
