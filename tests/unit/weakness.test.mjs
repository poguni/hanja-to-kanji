import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { logEntry } from '../../js/core/srs.js';
import { createQuizData } from '../../js/core/questions.js';
import { ruleStats, weakKanji, weakRules, weakWeights, wrongTypes, MIN_TRIES, WEAK_PCT } from '../../js/core/weakness.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { r: rules }] = await Promise.all([load('kanji'), load('rules')]);
const T0 = new Date(2026, 11, 2, 8, 0, 0);

/** 한자 카드 응답 한 줄. 규칙은 데이터의 그 한자 규칙 그대로(세션과 같음) */
const answer = (char, ok, extra = {}) => ({
  ...logEntry({ card: `k:${char}:on`, ok, ms: 3000, rules: kanji[char].rules, wrongType: ok ? null : (extra.wrongType ?? 'long'), unknown: extra.unk ?? false }, T0),
  ...(extra.retry ? { retry: true } : {}),
});

test('응답 기록만으로 규칙별 정답 수·시도 수·정답률이 재현된다(재출제는 빼고 첫 답만)', () => {
  const log = [answer('学', true), answer('学', false), answer('学', false, { retry: true }), answer('国', true), answer('学', true)];
  const stats = ruleStats(log);
  for (const id of kanji['学'].rules) {
    const firsts = log.filter((e) => !e.retry && e.rules.includes(id));
    assert.equal(stats[id].total, firsts.length, id);
    assert.equal(stats[id].ok, firsts.filter((e) => e.ok).length, id);
    assert.equal(stats[id].pct, Math.floor((stats[id].ok / stats[id].total) * 100), id);
  }
  assert.equal(stats.fin_k.total, 4); // 学·国 모두 받침 ㄱ
  assert.equal(stats.fin_k.ok, 3);
  assert.equal(stats.fin_k.pct, 75);
  assert.equal(stats.fin_k.topWrong, 'long');
  assert.equal(stats.fin_k.trend, null); // 비교할 기록이 모자람
  assert.equal(stats.fin_b_u, undefined); // 안 푼 규칙은 없음
});

test('추세: 최근 10문항이 그 전보다 10%p 이상 낮으면 down, 높으면 up', () => {
  const older = Array.from({ length: 10 }, () => answer('学', true));
  const worse = Array.from({ length: 10 }, (_, i) => answer('学', i % 2 === 0));
  assert.equal(ruleStats([...older, ...worse]).fin_k.trend, 'down');
  assert.equal(ruleStats([...worse, ...older]).fin_k.trend, 'up');
  assert.equal(ruleStats([...older, ...older]).fin_k.trend, 'flat');
});

test('집중 운행 추천: 5문항 이상·80% 미만, 낮은 순으로 3개, 참고 규칙은 뺀다', () => {
  const stats = {
    fin_k: { ok: 9, total: 10, pct: 90 }, // 80% 이상 → 빠짐
    fin_l: { ok: 2, total: 10, pct: 20 },
    fin_b_u: { ok: 5, total: 10, pct: 50 },
    fin_ng_u: { ok: 1, total: 4, pct: 25 }, // 4문항 → 빠짐
    ini_h_k: { ok: 6, total: 10, pct: 60 },
    ini_s_s: { ok: 7, total: 10, pct: 70 },
    vow_ae_ai: { ok: 0, total: 10, pct: 0 }, // 참고 → 빠짐
    cmb_rendaku: { ok: 0, total: 10, pct: 0 }, // 참고(결합) → 빠짐
    cmb_sokuon_k: { ok: 3, total: 10, pct: 30 }, // 결합 규칙도 집중 운행 가능(F12)
  };
  assert.deepEqual(weakRules(stats, rules).map((w) => w.id), ['fin_l', 'cmb_sokuon_k', 'fin_b_u']);
  assert.deepEqual(weakRules(stats, rules, 1).map((w) => w.id), ['fin_l']);
  assert.ok(MIN_TRIES === 5 && WEAK_PCT === 80);
});

test('오답 원인 집계: 많은 순, "모르겠음"과 재출제는 뺀다', () => {
  const log = [
    answer('学', false, { wrongType: 'long' }), answer('国', false, { wrongType: 'sokuon' }), answer('国', false, { wrongType: 'long' }),
    answer('学', false, { unk: true }), answer('学', false, { wrongType: 'voicing', retry: true }), answer('学', true),
  ];
  assert.deepEqual(wrongTypes(log), [{ type: 'long', n: 2 }, { type: 'sokuon', n: 1 }]);
});

test('약점 한자: 최근 틀린 순(중복 없음), 두 번 이상 틀린 한자는 횟수 순', () => {
  const log = [answer('学', false), answer('国', false), answer('学', false), answer('大', true), answer('日', false), answer('学', false)];
  const { recent, repeated } = weakKanji(log);
  assert.deepEqual(recent, ['学', '日', '国']);
  assert.deepEqual(repeated, [{ char: '学', n: 3 }]);
});

test('오답 보기 가중치: 오답이 5개 미만이면 없고, 많을수록 0~2 사이에서 크다. 문제 재료에 담긴다', () => {
  assert.deepEqual(weakWeights([answer('学', false)]), {});
  const log = [...Array(3)].map(() => answer('学', false, { wrongType: 'long' })).concat([answer('国', false, { wrongType: 'sokuon' }), answer('国', false, { wrongType: 'sokuon' })]);
  const w = weakWeights(log);
  assert.ok(Math.abs(w.long - 1.2) < 1e-9 && Math.abs(w.sokuon - 0.8) < 1e-9);
  assert.deepEqual(createQuizData({ kanji, rules, words: {}, weak: w }).weak, w);
});
