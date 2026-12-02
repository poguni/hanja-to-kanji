import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openStore } from '../../js/core/storage.js';
import { familiarKanji, parseRuby, peekedKanji, plainText, recordPeek, rubyPieces, PEEK_KEEP } from '../../js/core/furigana.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const { s: sentences } = await load('sentences');
const RU = '[君|きみ]は[自|じ][分|ぶん]の[安|あん][全|ぜん]にもっと[気|き]を[配|くば]るべきだ。';
const T0 = new Date(2026, 11, 3, 8, 0, 0);

function memoryStore() {
  const m = new Map();
  return openStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
}

test('예문 후리가나 조각 읽기: [글자|읽기]와 나머지, 원문 복원', () => {
  const p = parseRuby(RU);
  assert.deepEqual(p.slice(0, 3), [{ text: '君', rt: 'きみ' }, { text: 'は', rt: null }, { text: '自', rt: 'じ' }]);
  assert.equal(plainText(RU), '君は自分の安全にもっと気を配るべきだ。');
  for (const items of Object.values(sentences)) for (const it of items) assert.ok(!/[[\]|]/.test(plainText(it.ru)), it.id);
});

test('자동: 익숙함 이상(단계 5~)인 한자는 후리가나를 빼고, 모르는·학습 중인 한자에는 붙인다', () => {
  const cards = { 'k:安:on': { stage: 5 }, 'k:全:on': { stage: 4 }, 'k:君:meaning': { stage: 8 }, 'w:安全:read': { stage: 8 } };
  const familiar = familiarKanji(cards);
  assert.deepEqual([...familiar].sort(), ['君', '安'].sort());
  const shown = (mode) => rubyPieces(RU, { familiar, mode }).filter((p) => p.show).map((p) => p.text);
  assert.deepEqual(shown('auto'), ['自', '分', '全', '気', '配']);
  assert.deepEqual(shown('always'), ['君', '自', '分', '安', '全', '気', '配']);
  assert.deepEqual(shown('never'), []);
  // 같은 예문이라도 학습 상태가 바뀌면 달라진다 (PRD F14 수용 기준)
  assert.deepEqual(rubyPieces(RU, { familiar: new Set(), mode: 'auto' }).filter((p) => p.show).length, 7);
});

test('숙자훈처럼 여러 글자에 한 읽기면, 그중 하나라도 모르면 붙인다', () => {
  const ru = '[今日|きょう]は';
  assert.equal(rubyPieces(ru, { familiar: new Set(['今']) })[0].show, true);
  assert.equal(rubyPieces(ru, { familiar: new Set(['今', '日']) })[0].show, false);
});

test('엿보기 기록: 한자마다 한 줄, 최근 500개만, 많이 엿본 순', () => {
  const store = memoryStore();
  recordPeek(store, { chars: ['安'], word: '安全' }, T0);
  recordPeek(store, { chars: ['全'], word: '安全' }, T0);
  recordPeek(store, { chars: ['安'] }, T0);
  assert.equal(store.read('peeks').length, 3);
  assert.deepEqual(store.read('peeks')[0], { t: '2026-12-03T08:00:00+09:00', c: '安', w: '安全' });
  assert.deepEqual(peekedKanji(store.read('peeks')), [{ char: '安', n: 2 }, { char: '全', n: 1 }]);
  for (let i = 0; i < PEEK_KEEP; i++) recordPeek(store, { chars: ['気'] }, T0);
  assert.equal(store.read('peeks').length, PEEK_KEEP);
});
