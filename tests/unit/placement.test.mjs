import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { answer, applyPlacement, BATCH, currentQuestion, KNOWN_STAGE, levelPool, placementResult, startPlacement } from '../../js/core/placement.js';
import { seededRandom } from '../../js/core/random.js';

const { k: kanji } = JSON.parse(await readFile(new URL('../../data/kanji.json', import.meta.url), 'utf8'));
const T0 = new Date(2026, 11, 2, 8, 0, 0);

/** answerFor(question) → true/false 로 끝까지 풀고 [상태, 문항 수] */
function run(answerFor, seed = 1) {
  const rand = seededRandom(seed);
  let s = startPlacement(kanji, rand);
  let n = 0;
  while (!s.done) {
    s = answer(s, answerFor(currentQuestion(s), n), kanji, rand);
    n += 1;
  }
  return [s, n];
}

test('≥90%: 그 급수 전체를 이미 앎으로 하고 15문항 뒤 다음 급수로', () => {
  const [s] = run((q) => q.jlpt === 5); // N5 전부 정답, N4 전부 오답
  const r = placementResult(s, kanji);
  assert.deepEqual(r.levels, { N5: 1, N4: 0 });
  assert.equal(s.answers.filter((a) => a.jlpt === 5).length, BATCH);
  assert.deepEqual(new Set(r.known), new Set(levelPool(kanji, 5))); // 묻지 않은 N5 한자도 포함
});

test('50~90%: 맞힌 것만 이미 앎, 같은 급수에서 15문항 더(겹치지 않게) 낸 뒤 다음 급수로', () => {
  const [s] = run((q) => q.jlpt === 5 && q.n % 3 !== 0); // N5 2/3 정답 → 2회차
  const n5 = s.answers.filter((a) => a.jlpt === 5);
  assert.equal(n5.length, BATCH * 2);
  assert.equal(new Set(n5.map((a) => a.char)).size, BATCH * 2);
  assert.ok(s.answers.some((a) => a.jlpt === 4)); // 다음 급수로 넘어감
  const r = placementResult(s, kanji);
  assert.deepEqual(new Set(r.known), new Set(n5.filter((a) => a.ok).map((a) => a.char)));
});

test('<50%: 맞힌 것만 이미 앎으로 하고 끝', () => {
  const [s, n] = run((q) => q.n <= 5); // 5/15 정답
  assert.equal(n, BATCH);
  assert.deepEqual(placementResult(s, kanji).levels, { N5: 0.33 });
  assert.equal(placementResult(s, kanji).known.length, 5);
});

test('5문항마다 1문항은 뜻 문제, 최대 문항 수는 150 이하', () => {
  const kinds = [];
  // 급수마다 2회차까지 가도록 2/3만 맞히면 가장 길어진다
  const [s, n] = run((q) => { kinds.push(q.kind); return q.n % 3 !== 0; });
  assert.ok(n <= 150, `${n}문항`);
  assert.equal(n, 150);
  assert.deepEqual(Object.keys(placementResult(s, kanji).levels), ['N5', 'N4', 'N3', 'N2', 'N1']);
  assert.deepEqual(kinds.slice(0, 5), ['on', 'on', 'on', 'on', 'meaning']);
  assert.equal(kinds.filter((k) => k === 'meaning').length, 30);
});

test('이미 앎 한자는 단계 5 카드, 기한은 7일 뒤부터 흩어 두고, 더 높은 단계 카드는 건드리지 않는다', () => {
  const known = levelPool(kanji, 5);
  const cards = { 'k:一:on': { stage: 7, due: '2027-03-01T07:00:00+09:00', lapses: 0, added: '2026-10-01', last: null } };
  const out = applyPlacement(cards, known, T0, seededRandom(3));
  assert.equal(out['k:一:on'].stage, 7);
  const placed = known.filter((c) => c !== '一').map((c) => out[`k:${c}:on`]);
  assert.ok(placed.every((c) => c.stage === KNOWN_STAGE));
  const days = placed.map((c) => (Date.parse(c.due) - T0.getTime()) / 864e5);
  assert.ok(Math.min(...days) >= 7);
  // 같은 날 기한이 10개를 넘지 않는다
  const perDay = {};
  for (const d of days) perDay[Math.floor(d)] = (perDay[Math.floor(d)] ?? 0) + 1;
  assert.ok(Math.max(...Object.values(perDay)) <= 10, JSON.stringify(perDay));
});
