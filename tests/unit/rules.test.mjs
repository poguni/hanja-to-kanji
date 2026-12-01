import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { focusCards, hitRate, isWordRule, myAccuracy, PATH, rulePath } from '../../js/core/rules.js';
import { seededRandom } from '../../js/core/random.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { r: rules }] = await Promise.all([load('kanji'), load('rules')]);

test('학습 경로는 rules.json의 규칙을 하나도 빠뜨리지 않고 한 번씩 담는다', () => {
  const ids = rulePath(rules).flatMap((s) => s.rules);
  assert.deepEqual([...ids].sort(), Object.keys(rules).sort());
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(PATH[0].rules, ['fin_nm_n', 'fin_k', 'fin_l']); // 입문 (PRD 5.6)
});

test('경로에 없는 규칙은 "그 밖" 단계로 붙는다', () => {
  const path = rulePath({ ...rules, new_rule: { group: 'fin' } });
  assert.deepEqual(path.at(-1), { stage: 'other', rules: ['new_rule'] });
});

test('적중률은 데이터의 hit/total (받침 ㄱ: 230자 중 224자 → 97%)', () => {
  assert.equal(hitRate(rules.fin_k), Math.floor((224 / 230) * 100));
  assert.equal(isWordRule(rules.cmb_sokuon_k), true);
  assert.equal(isWordRule(rules.fin_k), false);
});

test('내 정답률: 그 규칙이 붙은 첫 답만 센다', () => {
  const log = [
    { card: 'k:学:on', ok: true, rules: ['fin_k', 'ini_h_k'] },
    { card: 'k:国:on', ok: false, rules: ['fin_k'] },
    { card: 'k:国:on', ok: true, rules: ['fin_k'], retry: true },
    { card: 'k:三:on', ok: true, rules: ['fin_nm_n'] },
  ];
  assert.deepEqual(myAccuracy(log, 'fin_k'), { ok: 1, total: 2 });
  assert.deepEqual(myAccuracy([], 'fin_k'), { ok: 0, total: 0 });
});

test('집중 퀴즈: 10문항 모두 그 규칙대로 읽히는 한자, 이미 카드가 있는 한자를 먼저', () => {
  for (const id of Object.keys(rules).filter((r) => !isWordRule(rules[r]))) {
    const got = focusCards({ id, kanji, cards: {}, rand: seededRandom(1) });
    assert.equal(got.length, Math.min(10, rules[id].hit), id);
    for (const card of got) {
      const k = kanji[card.split(':')[1]];
      assert.ok(k.rules.includes(id) && k.ruleOk[id], `${id} ${card}`);
    }
  }
  const got = focusCards({ id: 'fin_k', kanji, cards: { 'k:暦:on': { stage: 1 } }, rand: seededRandom(1) });
  assert.ok(got.includes('k:暦:on'));
  assert.deepEqual(focusCards({ id: 'cmb_sokuon_k', kanji, cards: {} }), []);
});
