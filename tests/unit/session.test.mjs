import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canResume, currentItem, newKanjiCandidates, planToday, recordAnswer, startSession } from '../../js/core/session.js';
import { isoLocal } from '../../js/core/clock.js';

const T0 = new Date(2026, 10, 30, 8, 0, 0);
const hoursAgo = (h) => isoLocal(new Date(T0.getTime() - h * 3600e3));
const inHours = (h) => isoLocal(new Date(T0.getTime() + h * 3600e3));

/** 기한이 지난 카드 n개: k:0은 n시간 전, k:(n-1)은 1시간 전 기한 */
function overdueCards(n) {
  const cards = {};
  for (let i = 0; i < n; i++) cards[`k:${i}:on`] = { stage: 2, due: hoursAgo(n - i), lapses: 0, added: '2026-11-01', last: null };
  return cards;
}
const NEW = ['k:港:on', 'k:空:on', 'k:学:on', 'k:校:on', 'k:橋:on', 'k:川:on'];

test('복습 18개·새 한자 4개 → 예상 7분 (18×8 + 4×60 = 384초, 올림)', () => {
  const p = planToday({ cards: overdueCards(18), now: T0, newCandidates: NEW });
  assert.equal(p.reviews.length, 18);
  assert.equal(p.news.length, 4);
  assert.equal(p.estimateSec, 384);
  assert.equal(p.estimateMin, 7);
  assert.equal(p.catchUp, false);
});

test('복습은 가장 오래 밀린 순, 기한 전·졸업 카드는 빠짐', () => {
  const cards = {
    a: { stage: 2, due: hoursAgo(1), lapses: 0 },
    b: { stage: 2, due: hoursAgo(30), lapses: 0 },
    c: { stage: 3, due: inHours(2), lapses: 0 },
    d: { stage: 8, due: null, lapses: 0 },
    e: { stage: 1, due: hoursAgo(5), lapses: 0 },
  };
  assert.deepEqual(planToday({ cards, now: T0 }).reviews, ['b', 'e', 'a']);
});

test('복습 상한(30)을 넘는 카드는 다음 날로', () => {
  const p = planToday({ cards: overdueCards(40), now: T0, newCandidates: NEW });
  assert.equal(p.reviews.length, 30);
  assert.equal(p.reviews[0], 'k:0:on'); // 가장 오래 밀린 카드부터
  assert.equal(p.overdue, 40);
});

test('복습이 상한의 80%를 넘으면 새 한자 1개', () => {
  assert.equal(planToday({ cards: overdueCards(24), now: T0, newCandidates: NEW }).news.length, 4);
  assert.equal(planToday({ cards: overdueCards(25), now: T0, newCandidates: NEW }).news.length, 1);
});

test('밀린 복습이 상한의 2배를 넘으면 새 한자 0개 + 따라잡기 모드', () => {
  const p = planToday({ cards: overdueCards(61), now: T0, newCandidates: NEW });
  assert.equal(p.news.length, 0);
  assert.equal(p.catchUp, true);
  assert.equal(planToday({ cards: overdueCards(60), now: T0, newCandidates: NEW }).catchUp, false);
});

test('이미 카드가 있는 한자는 새 한자 후보에서 빠지고, 설정한 개수를 따른다', () => {
  const cards = { 'k:港:on': { stage: 1, due: inHours(3), lapses: 0 } };
  const p = planToday({ cards, now: T0, newCandidates: NEW, newPerDay: 2 });
  assert.deepEqual(p.news, ['k:空:on', 'k:学:on']);
});

test('세션 큐 순서: 복습 → 새 한자', () => {
  const s = startSession(planToday({ cards: overdueCards(2), now: T0, newCandidates: NEW, newPerDay: 1 }), T0);
  assert.deepEqual(s.items.map((i) => [i.card, i.kind]), [['k:0:on', 'review'], ['k:1:on', 'review'], ['k:港:on', 'new']]);
});

test('틀린 카드는 세션 끝에 한 번만 더 나오고, 단계 반영은 첫 답만', () => {
  let s = startSession({ reviews: ['a', 'b'], news: [] }, T0);
  const answers = [];
  const step = (ok) => {
    const r = recordAnswer(s, ok);
    answers.push([currentItem(s).card, r.first]);
    s = r.state;
  };
  step(false); // a 틀림 → 끝에 다시
  step(true); // b
  step(false); // a 다시 틀림 → 또 추가하지 않음
  assert.equal(currentItem(s), null);
  assert.deepEqual(answers, [['a', true], ['b', true], ['a', false]]);
});

test('이어 하기: 같은 학습일이고 끝나지 않았으면 이어서, JSON으로 저장해도 같음', () => {
  let s = startSession({ reviews: ['a', 'b', 'c'], news: [] }, T0);
  s = recordAnswer(s, true).state;
  const restored = JSON.parse(JSON.stringify(s));
  assert.ok(canResume(restored, new Date(2026, 10, 30, 23, 0)));
  assert.equal(currentItem(restored).card, 'b');
  assert.ok(canResume(restored, new Date(2026, 11, 1, 3, 59))); // 새벽 4시 전은 같은 학습일
  assert.ok(!canResume(restored, new Date(2026, 11, 1, 4, 0)));
  assert.ok(!canResume(null, T0));
});

test('끝난 세션은 이어 하지 않음', () => {
  let s = startSession({ reviews: ['a'], news: [] }, T0);
  s = recordAnswer(s, true).state;
  assert.ok(!canResume(s, T0));
});

test('새 한자 후보: 학습 목록 → 아는 한자와 같은 음부 → 낮은 급수·빈도순', () => {
  const kanji = {
    一: { jlpt: 5, freq: 2, fam: null, rep: 'いち' },
    人: { jlpt: 5, freq: 5, fam: null, rep: 'じん' },
    共: { jlpt: 3, freq: 600, fam: '共', rep: 'きょう' },
    港: { jlpt: 3, freq: 495, fam: '共', rep: 'こう' },
    供: { jlpt: 3, freq: 300, fam: '共', rep: 'きょう' },
    湾: { jlpt: 1, freq: 1200, fam: null, rep: 'わん' },
    浸: { jlpt: 1, freq: 1500, fam: null, rep: 'しん' },
    丶: { jlpt: null, freq: null, fam: null, rep: null }, // 대표 음독 없음 → 제외
  };
  const cards = { 'k:共:meaning': { stage: 2 } }; // 共을 배우는 중
  const got = newKanjiCandidates({ kanji, cards, studyList: ['浸', '共', '浸'] });
  assert.deepEqual(got, ['k:浸:on', 'k:供:on', 'k:港:on', 'k:一:on', 'k:人:on', 'k:湾:on']);
  // 설정 '급수 우선': 음부 가족을 건너뛰고 학습 목록 → 급수·빈도순
  assert.deepEqual(newKanjiCandidates({ kanji, cards, studyList: ['浸'], order: 'level' }), ['k:浸:on', 'k:一:on', 'k:人:on', 'k:供:on', 'k:港:on', 'k:湾:on']);
  // 아무것도 모를 때는 급수·빈도순
  assert.deepEqual(newKanjiCandidates({ kanji, cards: {} }).slice(0, 3), ['k:一:on', 'k:人:on', 'k:供:on']);
});

test('새 한자 후보를 planToday에 넣으면 기본 4개', () => {
  const kanji = Object.fromEntries(['一', '二', '三', '四', '五'].map((c, i) => [c, { jlpt: 5, freq: i + 1, fam: null, rep: 'x' }]));
  const plan = planToday({ cards: {}, now: T0, newCandidates: newKanjiCandidates({ kanji, cards: {} }) });
  assert.deepEqual(plan.news, ['k:一:on', 'k:二:on', 'k:三:on', 'k:四:on']);
});
