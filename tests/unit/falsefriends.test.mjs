import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { openStore, exportData, importData } from '../../js/core/storage.js';
import {
  addFalseFriendCards, checkFalseFriend, cleanFalseFriend, FF_TYPES, mergeFalseFriends, removeUserFalseFriend, saveUserFalseFriend, sentenceQuiz,
} from '../../js/core/falsefriends.js';
import { seededRandom } from '../../js/core/random.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ f: curated }, { w: words }] = await Promise.all([load('falsefriends'), load('words')]);
const T0 = new Date(2026, 11, 2, 8, 0, 0);

function memoryStore() {
  const m = new Map();
  return openStore({ getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) });
}

test('큐레이션 목록: 50개 이상, 모든 항목에 착각하기 쉬운 뜻·예문·분류·위험도(PRD F9 수용 기준)', () => {
  assert.ok(curated.length >= 50);
  for (const f of curated) {
    assert.ok(f.koFalse && f.ex && f.ja && f.r, f.w);
    assert.ok(FF_TYPES.includes(f.type), f.w);
    assert.ok([1, 2, 3].includes(f.risk), f.w);
  }
});

test('사용자 항목: 큐레이션과 같은 단어면 덮어쓰고(edited), 새 단어는 뒤에 붙는다(user)', () => {
  const merged = mergeFalseFriends(curated, [
    { w: '勉強', r: 'べんきょう', type: 'diff', ja: '공부', koFalse: '억지로 함', risk: 3, ex: '', exKo: '', st: 'user' },
    { w: '新規', r: 'しんき', type: 'nuance', ja: '신규', koFalse: '새로운 규칙', risk: 1, ex: '', exKo: '', st: 'user' },
  ]);
  assert.equal(merged.length, curated.length + 1);
  const study = merged.find((f) => f.w === '勉強');
  assert.equal(study.src, 'edited');
  assert.equal(study.koFalse, '억지로 함');
  assert.equal(merged.at(-1).w, '新規');
  assert.equal(merged.at(-1).src, 'user');
  assert.equal(merged.find((f) => f.w === curated[1].w).src, 'data');
});

test('입력 정리와 검사: 공백 제거, 가타카나 읽기는 히라가나로, 위험도 1~3, 필수 칸', () => {
  const f = cleanFalseFriend({ w: ' 遠慮 ', r: 'エンリョ', type: 'x', ja: '사양', koFalse: '멀리 생각함', risk: 9 });
  assert.deepEqual([f.w, f.r, f.type, f.risk], ['遠慮', 'えんりょ', 'diff', 3]);
  assert.deepEqual(checkFalseFriend(f), []);
  assert.deepEqual(checkFalseFriend(cleanFalseFriend({ w: '遠慮', r: 'enryo' })), ['ja', 'koFalse', 'r']);
});

test('저장·수정·지우기, 그리고 내보내기 → 가져오기 뒤에도 남는다', () => {
  const store = memoryStore();
  saveUserFalseFriend(store, { w: '遠慮', r: 'えんりょ', type: 'nuance', ja: '사양', koFalse: '멀리 생각함', risk: 2 });
  saveUserFalseFriend(store, { w: '遠慮', r: 'えんりょ', type: 'nuance', ja: '사양함', koFalse: '멀리 생각함', risk: 2 });
  assert.equal(store.read('userFalseFriends').length, 1);
  assert.equal(store.read('userFalseFriends')[0].ja, '사양함');

  const other = memoryStore();
  importData(other, exportData(store, { now: T0, dataVersion: 'test' }), 'replace');
  assert.deepEqual(other.read('userFalseFriends'), store.read('userFalseFriends'));

  removeUserFalseFriend(store, '遠慮');
  assert.deepEqual(store.read('userFalseFriends'), []);
});

test('한꺼번에 SRS 추가: 뜻 카드로 넣고, 이미 있는 카드·단어 데이터에 없는 단어는 따로 알려 준다', () => {
  const store = memoryStore();
  const inWords = curated.filter((f) => f.w in words);
  store.write('cards', { [`w:${inWords[0].w}:meaning`]: { stage: 3 } });
  const r = addFalseFriendCards(store, curated, words, T0);
  assert.deepEqual(r.already, [inWords[0].w]);
  assert.equal(r.added.length, inWords.length - 1);
  assert.equal(r.missing.length, curated.length - inWords.length);
  const cards = store.read('cards');
  for (const w of r.added) assert.equal(cards[`w:${w}:meaning`].stage, 0);
  assert.equal(cards[`w:${inWords[0].w}:meaning`].stage, 3); // 있던 카드는 그대로
});

test('착각 문장 퀴즈: 문장 문제가 있는 항목만, 보기 4개에 한국어 직역 뜻이 반드시 있고 정답 위치가 맞다 (F16)', () => {
  const q = (w) => ({ s: `お茶は${w}です。`, ok: `${w} 정답`, lit: `${w} 직역`, o: [`${w} 오답1`, `${w} 오답2`] });
  const list = [
    { w: '結構', r: 'けっこう', ja: '됐어요', koFalse: '결구', q: [q('結構')] },
    { w: '勉強', r: 'べんきょう', ja: '공부', koFalse: '면강', q: [q('勉強'), q('勉強2')] },
    { w: '内緒', r: 'ないしょ', ja: '비밀', koFalse: '내서', src: 'user' }, // 사용자 항목: 문장 문제 없음
  ];
  const all = sentenceQuiz(list, seededRandom(7));
  assert.equal(all.length, 3);
  for (const x of all) {
    assert.equal(x.choices.length, 4);
    assert.equal(new Set(x.choices.map((c) => c.text)).size, 4);
    assert.equal(x.choices[x.answer].wrongType, null);
    assert.ok(x.choices[x.answer].text.endsWith('정답'));
    assert.equal(x.choices.filter((c) => c.wrongType === 'falsefriend').length, 1);
    assert.ok(x.sentence.includes(x.w.slice(0, 2)));
  }
  assert.equal(sentenceQuiz(list, seededRandom(7), 2).length, 2);
  // 같은 씨앗이면 같은 순서·보기(새로 고침해도 재현)
  assert.deepEqual(sentenceQuiz(list, seededRandom(7)), all);
  // 정답 위치가 한쪽에 몰리지 않는다
  const spots = new Set(Array.from({ length: 30 }, (_, i) => sentenceQuiz(list, seededRandom(i), 1)[0].answer));
  assert.ok(spots.size >= 3);
});
