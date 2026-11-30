import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isoLocal, now, setNow } from '../../js/core/clock.js';
import { INTERVALS, isDue, logEntry, newCard, review, studyDay } from '../../js/core/srs.js';

const H = 3600e3;
const D = 24 * H;
const T0 = new Date(2026, 10, 30, 8, 0, 0); // 2026-11-30 08:00 (현지 시각)
const noJitter = () => 0;
const after = (card) => Date.parse(card.due) - T0.getTime();

test('clock: 고정한 시각을 돌려주고, 해제하면 실제 시각', () => {
  setNow(T0);
  assert.equal(now().getTime(), T0.getTime());
  setNow(null);
  assert.ok(Math.abs(now().getTime() - Date.now()) < 1000);
});

test('isoLocal은 현지 시차를 붙인 ISO 문자열이고 같은 순간으로 되읽힌다', () => {
  const s = isoLocal(T0);
  assert.match(s, /^2026-11-30T08:00:00[+-]\d\d:\d\d$/);
  assert.equal(Date.parse(s), T0.getTime());
});

test('새 카드는 단계 0, 바로 기한, 추가일은 학습일', () => {
  const c = newCard(T0);
  assert.equal(c.stage, 0);
  assert.equal(c.lapses, 0);
  assert.equal(c.added, '2026-11-30');
  assert.ok(isDue(c, T0));
});

test('정답마다 한 단계씩 오르고 다음 기한은 PRD 7.1 간격', () => {
  const expected = [4 * H, D, 3 * D, 7 * D, 14 * D, 30 * D, 90 * D];
  let c = newCard(T0);
  for (let stage = 1; stage <= 7; stage++) {
    c = review(c, { ok: true }, T0, noJitter);
    assert.equal(c.stage, stage);
    assert.equal(after(c), expected[stage - 1], `단계 ${stage}`);
    assert.equal(INTERVALS[stage], expected[stage - 1]);
  }
});

test('단계 8(졸업)은 더 복습하지 않는다', () => {
  const c = review({ ...newCard(T0), stage: 7 }, { ok: true }, T0, noJitter);
  assert.equal(c.stage, 8);
  assert.equal(c.due, null);
  assert.equal(isDue(c, new Date(2030, 0, 1)), false);
});

test('힌트를 쓰고 맞히면 단계 유지, 간격만 1.5배', () => {
  const c = review({ ...newCard(T0), stage: 3 }, { ok: true, hint: true }, T0, noJitter);
  assert.equal(c.stage, 3);
  assert.equal(after(c), 4.5 * D);
});

test('새 카드(단계 0)를 힌트로 맞히면 단계 1, 4시간 × 1.5', () => {
  const c = review(newCard(T0), { ok: true, hint: true }, T0, noJitter);
  assert.equal(c.stage, 1);
  assert.equal(after(c), 6 * H);
});

test('오답: 단계 4 이하는 1로, 5 이상은 2단계 내림, 실수 횟수 +1', () => {
  for (const [from, to] of [[0, 1], [2, 1], [4, 1], [5, 3], [6, 4], [7, 5]]) {
    const c = review({ ...newCard(T0), stage: from }, { ok: false }, T0, noJitter);
    assert.equal(c.stage, to, `단계 ${from}`);
    assert.equal(c.lapses, 1);
  }
});

test('단계 4 이하에서 틀린 카드는 다음 학습일 전에 다시 기한이 된다 (F3)', () => {
  // 단계 5 이상은 PRD 7.1대로 2단계만 내려가므로, F3의 "다음 날 이전"은 세션 끝 재출제(session.js)가 맡는다
  const nextDayStart = new Date(2026, 11, 1, 4, 0, 0);
  for (const stage of [0, 1, 2, 3, 4]) {
    const c = review({ ...newCard(T0), stage }, { ok: false }, T0, () => 0.9999);
    assert.ok(Date.parse(c.due) < nextDayStart.getTime(), `단계 ${stage}`);
  }
});

test('무작위 여유는 간격의 0~10%', () => {
  const base = { ...newCard(T0), stage: 3 };
  const min = review(base, { ok: true }, T0, () => 0);
  const max = review(base, { ok: true }, T0, () => 0.9999);
  assert.equal(after(min), 7 * D);
  assert.ok(after(max) > 7 * D && after(max) <= 7.7 * D);
});

test('복습하면 마지막 학습 시각을 남긴다', () => {
  const c = review(newCard(T0), { ok: true }, T0, noJitter);
  assert.equal(Date.parse(c.last), T0.getTime());
});

test('학습일 경계는 새벽 4시: 03:59는 전날, 04:00은 그날', () => {
  assert.equal(studyDay(new Date(2026, 10, 30, 3, 59)), '2026-11-29');
  assert.equal(studyDay(new Date(2026, 10, 30, 4, 0)), '2026-11-30');
  assert.equal(studyDay(new Date(2026, 11, 1, 0, 30)), '2026-11-30');
});

test('응답 기록: 0.8초 미만은 fast, "모르겠음"은 오답으로 기록', () => {
  const quick = logEntry({ card: 'k:港:on', ok: true, ms: 700, rules: ['fin_ng_u'] }, T0);
  assert.deepEqual(quick, {
    t: isoLocal(T0), card: 'k:港:on', ok: true, ms: 700, hint: false,
    rules: ['fin_ng_u'], wrongType: null, fast: true, unk: false,
  });
  const unk = logEntry({ card: 'k:港:on', ok: true, ms: 3000, unknown: true }, T0);
  assert.equal(unk.ok, false);
  assert.equal(unk.unk, true);
  assert.equal(unk.fast, false);
});
