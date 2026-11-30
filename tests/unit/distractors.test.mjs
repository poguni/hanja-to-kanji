import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildKoIndex, meaningChoices, readingChoices, readingVariants } from '../../js/core/distractors.js';
import { isValidReading } from '../../js/core/kana.js';
import { seededRandom } from '../../js/core/random.js';

const KANJI = {
  学: { ko: ['학'], rep: 'がく' },
  校: { ko: ['교', '효'], rep: 'こう' },
  橋: { ko: ['교'], rep: 'きょう' },
  港: { ko: ['항', '강'], rep: 'こう' },
  十: { ko: ['십'], rep: 'じゅう' },
  分: { ko: ['분'], rep: 'ぶん' },
};
const KO_INDEX = buildKoIndex(KANJI);
const GAKKOU = { answer: 'がっこう', segs: [['学', 'がっ', 'がく'], ['校', 'こう', 'こう']] };
const FILLERS = ['せんせい', 'でんしゃ', 'としょかん', 'ともだち', 'しゅくだい', 'じかん'];

test('PRD 8장 예: がっこう의 여섯 가지 변형', () => {
  const v = readingVariants(GAKKOU.answer, GAKKOU.segs, { kanji: KANJI, koIndex: KO_INDEX });
  assert.ok(v.long.includes('がっこ'));
  assert.ok(v.sokuon.includes('がくこう'));
  assert.ok(v.voicing.includes('かっこう') && v.voicing.includes('がっごう'));
  assert.ok(v.ending.includes('がっこい'));
  assert.ok(v.yoon.includes('がっきょう'));
  assert.ok(v.samekor.includes('がっきょう')); // 校(교) 대신 橋(교, きょう)
});

test('변형은 모두 일본어 음운상 가능한 형태', () => {
  const v = readingVariants(GAKKOU.answer, GAKKOU.segs, { kanji: KANJI, koIndex: KO_INDEX });
  for (const list of Object.values(v)) for (const kana of list) assert.ok(isValidReading(kana), kana);
});

test('보기 4개는 모두 다르고 정답이 하나, 오답마다 wrongType 꼬리표', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const q = readingChoices({ ...GAKKOU, kanji: KANJI, koIndex: KO_INDEX, fillers: FILLERS, rand: seededRandom(seed) });
    assert.equal(q.choices.length, 4);
    assert.equal(new Set(q.choices.map((c) => c.kana)).size, 4);
    assert.equal(q.choices[q.answer].kana, 'がっこう');
    assert.equal(q.choices[q.answer].wrongType, null);
    q.choices.forEach((c, i) => { if (i !== q.answer) assert.ok(c.wrongType, c.kana); });
  }
});

test('오답 3개는 서로 다른 변형 유형에서 고른다', () => {
  for (let seed = 1; seed <= 50; seed++) {
    const q = readingChoices({ ...GAKKOU, kanji: KANJI, koIndex: KO_INDEX, fillers: FILLERS, rand: seededRandom(seed) });
    const types = q.choices.filter((c) => c.wrongType).map((c) => c.wrongType);
    assert.equal(new Set(types).size, 3, types.join(','));
  }
});

test('난수 씨앗이 같으면 같은 보기', () => {
  const make = () => readingChoices({ ...GAKKOU, kanji: KANJI, koIndex: KO_INDEX, fillers: FILLERS, rand: seededRandom(42) });
  assert.deepEqual(make(), make());
});

test('같은 표기의 다른 정식 읽기는 오답에서 제외 (十分 じゅうぶん·じゅうぷん)', () => {
  const segs = [['十', 'じゅう', 'じゅう'], ['分', 'ぶん', 'ぶん']];
  for (let seed = 1; seed <= 100; seed++) {
    const q = readingChoices({
      answer: 'じゅうぶん', segs, alts: ['じゅうぷん', 'じっぷん', 'じゅっぷん'],
      kanji: KANJI, koIndex: KO_INDEX, fillers: FILLERS, rand: seededRandom(seed),
    });
    const kanas = q.choices.map((c) => c.kana);
    assert.ok(!kanas.includes('じゅうぷん') && !kanas.includes('じっぷん'), kanas.join(','));
  }
});

test('한자 카드: 같은 한자의 다른 음독(校 きょう)은 오답이 아님', () => {
  for (let seed = 1; seed <= 100; seed++) {
    const q = readingChoices({
      answer: 'こう', segs: [['校', 'こう', 'こう']], alts: ['きょう'],
      kanji: KANJI, koIndex: KO_INDEX, fillers: ['かん', 'こく', 'せい'], rand: seededRandom(seed),
    });
    assert.ok(!q.choices.some((c) => c.kana === 'きょう'));
    assert.equal(new Set(q.choices.map((c) => c.kana)).size, 4);
  }
});

test('자주 틀리는 오답 유형을 더 자주 고른다 (F11 가중)', () => {
  let plain = 0;
  let weighted = 0;
  for (let seed = 1; seed <= 200; seed++) {
    const args = { ...GAKKOU, kanji: KANJI, koIndex: KO_INDEX, fillers: FILLERS };
    const has = (q) => q.choices.some((c) => c.wrongType === 'samekor');
    if (has(readingChoices({ ...args, rand: seededRandom(seed) }))) plain++;
    if (has(readingChoices({ ...args, weak: { samekor: 20 }, rand: seededRandom(seed) }))) weighted++;
  }
  assert.ok(weighted > plain + 50, `${plain} → ${weighted}`);
});

test('변형이 모자라면 비슷한 길이의 다른 읽기로 채운다 (filler)', () => {
  const q = readingChoices({ answer: 'い', segs: [['胃', 'い', 'い']], kanji: {}, koIndex: new Map(), fillers: ['か', 'き', 'せい', 'としょかん'], rand: seededRandom(3) });
  assert.equal(new Set(q.choices.map((c) => c.kana)).size, 4);
  assert.ok(!q.choices.some((c) => c.kana === 'としょかん')); // 모라 수 차이 2 이상은 쓰지 않음
  assert.ok(q.choices.some((c) => c.wrongType === 'filler'));
});

test('뜻 보기: 주의 어휘는 한국어 직역 뜻을 오답 1개로 넣는다', () => {
  const pool = ['학교', '공항', '선생님', '전철', '도서관'];
  for (let seed = 1; seed <= 20; seed++) {
    const q = meaningChoices({ answer: '공부', pool: [...pool, '공부'], falseMeaning: '억지로 함', rand: seededRandom(seed) });
    assert.equal(q.choices.length, 4);
    assert.equal(new Set(q.choices.map((c) => c.text)).size, 4);
    assert.equal(q.choices[q.answer].text, '공부');
    assert.ok(q.choices.some((c) => c.text === '억지로 함' && c.wrongType === 'falsefriend'));
  }
});

// ---- 계획 M1-1 검증 기준: 실제 데이터 단어 500개 무작위 표본 ----

const root = new URL('../../data/', import.meta.url);
const load = async (name) => JSON.parse(await readFile(new URL(`${name}.json`, root), 'utf8'));

test('데이터 단어 500개: 보기 4개가 모두 다르고 유효한 가나 (100%)', async () => {
  const kanji = (await load('kanji')).k;
  const words = (await load('words')).w;
  const koIndex = buildKoIndex(kanji);
  const quizable = Object.entries(words).filter(([, w]) => w.seg && !/[ァ-ヶ]/.test(w.r));
  const byLevel = new Map();
  for (const [, w] of quizable) {
    if (!byLevel.has(w.jlpt)) byLevel.set(w.jlpt, []);
    byLevel.get(w.jlpt).push(w.r);
  }
  const rand = seededRandom(2026);
  const bad = [];
  for (let i = 0; i < 500; i++) {
    const [word, w] = quizable[Math.floor(rand() * quizable.length)];
    const q = readingChoices({
      answer: w.r, segs: w.seg, alts: w.alt, kanji, koIndex, fillers: byLevel.get(w.jlpt), rand,
    });
    const kanas = q.choices.map((c) => c.kana);
    const ok = kanas.length === 4 && new Set(kanas).size === 4 && kanas.every(isValidReading)
      && kanas.filter((k) => k !== w.r).every((k) => !w.alt.includes(k));
    if (!ok) bad.push(`${word}: ${kanas.join(' ')}`);
  }
  assert.deepEqual(bad, []);
});
