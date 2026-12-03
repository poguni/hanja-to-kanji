import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, dailyStats, heatLevel, last7, masteredTrend, streakOf, totals, weekStart, yearGrid, YEAR_WEEKS } from '../../js/core/streak.js';

// 2026-12-03(목) 08:00 현지 시각. 이번 주 월요일은 11-30.
const AT = new Date(2026, 11, 3, 8, 0);
const did = (n = 5) => ({ reviews: n, new: 0, correct: n, minutes: 2 });
const daily = (...days) => Object.fromEntries(days.map((d) => [d, did()]));

test('날짜 계산: n일 뒤·앞, 주의 월요일(월~일)', () => {
  assert.equal(addDays('2026-11-30', 2), '2026-12-02');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekStart('2026-12-03'), '2026-11-30');
  assert.equal(weekStart('2026-11-30'), '2026-11-30');
  assert.equal(weekStart('2026-12-06'), '2026-11-30'); // 일요일은 그 주의 끝
});

test('연속 학습일: 오늘까지 이어지면 오늘을 넣고, 오늘 아직 안 했으면 어제까지 센다(끊기지 않음)', () => {
  assert.deepEqual(streakOf(daily('2026-12-01', '2026-12-02', '2026-12-03'), AT), { days: 3, rests: [], todayDone: true, restUsed: null });
  assert.deepEqual(streakOf(daily('2026-12-01', '2026-12-02'), AT), { days: 2, rests: [], todayDone: false, restUsed: null });
  assert.equal(streakOf({}, AT).days, 0);
  assert.equal(streakOf({ '2026-12-03': { reviews: 0, new: 0, correct: 0, minutes: 0 } }, AT).days, 0); // 푼 문항이 없는 날은 안 셈
});

test('날짜 경계는 새벽 4시: 새벽 3시에 푼 것은 전날로 센다', () => {
  const night = new Date(2026, 11, 4, 3, 30); // 12-04 03:30 → 학습일 12-03
  assert.equal(streakOf(daily('2026-12-02', '2026-12-03'), night).todayDone, true);
  assert.equal(streakOf(daily('2026-12-02', '2026-12-03'), night).days, 2);
  const morning = new Date(2026, 11, 4, 4, 0); // 04:00부터 12-04
  assert.deepEqual(streakOf(daily('2026-12-02', '2026-12-03'), morning), { days: 2, rests: [], todayDone: false, restUsed: null });
});

test('하루 쉬기권: 하루 빠뜨리면 저절로 쓰여 연속이 이어지고(쉰 날은 일수에 넣지 않음), 그 주에는 더 없다', () => {
  const s = streakOf(daily('2026-11-30', '2026-12-02', '2026-12-03'), AT); // 12-01(화) 빠짐
  assert.deepEqual(s, { days: 3, rests: ['2026-12-01'], todayDone: true, restUsed: '2026-12-01' });
  // 어제를 빠뜨리고 오늘 아직 안 함: 어제에 쉬기권
  assert.deepEqual(streakOf(daily('2026-12-01'), AT), { days: 1, rests: ['2026-12-02'], todayDone: false, restUsed: '2026-12-02' });
});

test('하루 쉬기권은 주에 1번: 같은 주에 두 번 빠뜨리면 끊기고, 다른 주면 주마다 하나씩 쓴다', () => {
  // 이번 주 화(12-01)·지난주 수(11-25) 빠짐 → 둘 다 쉬기권
  const two = streakOf(daily('2026-11-23', '2026-11-24', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-02', '2026-12-03'), AT);
  assert.deepEqual(two.rests, ['2026-12-01', '2026-11-25']);
  assert.equal(two.days, 9);
  // 같은 주 화(12-01)·월(11-30)... 이틀 연속은 쉬기권 하나로 못 잇는다
  assert.equal(streakOf(daily('2026-11-29', '2026-12-02', '2026-12-03'), AT).days, 2);
  // 같은 주에 띄엄띄엄 두 번(월 11-30, 수 12-02) 빠짐 → 수요일에 쓰고 월요일에서 끊김
  assert.deepEqual(streakOf(daily('2026-11-29', '2026-12-01', '2026-12-03'), AT), { days: 2, rests: ['2026-12-02'], todayDone: true, restUsed: '2026-12-02' });
});

test('최근 7일: 학습함·쉬기권·빠뜨림·오늘(아직)', () => {
  const states = last7(daily('2026-11-27', '2026-11-30', '2026-12-02'), AT).map((d) => d.state);
  // 11-27 금 done, 28 miss, 29 miss, 30 done, 12-01 rest, 12-02 done, 12-03 today
  assert.deepEqual(states, ['done', 'miss', 'miss', 'done', 'rest', 'done', 'today']);
  assert.equal(last7(daily('2026-12-03'), AT)[6].state, 'done');
});

test('히트맵: 하루 문항 수 단계(0, 1~9, 10~19, 20~39, 40+), 월요일 시작 53주, 오늘 뒤는 future', () => {
  assert.deepEqual([0, 1, 9, 10, 19, 20, 39, 40, 200].map(heatLevel), [0, 1, 1, 2, 2, 3, 3, 4, 4]);
  const grid = yearGrid({ '2026-12-03': did(25) }, AT);
  assert.equal(grid.length, YEAR_WEEKS);
  assert.ok(grid.every((w) => w.length === 7 && weekStart(w[0].day) === w[0].day));
  const last = grid.at(-1);
  assert.equal(last[0].day, '2026-11-30');
  assert.deepEqual(last[3], { day: '2026-12-03', count: 25, level: 3, future: false });
  assert.equal(last[4].future, true);
});

test('일별 통계: 최신 먼저, 정답률(첫 답), 푼 것이 없으면 null', () => {
  const [today, yesterday] = dailyStats({ '2026-12-03': { reviews: 6, new: 2, correct: 6, minutes: 3.5, mastered: 12 } }, AT, 2);
  assert.deepEqual(today, { day: '2026-12-03', reviews: 6, new: 2, pct: 75, minutes: 3.5, mastered: 12 });
  assert.deepEqual(yesterday, { day: '2026-12-02', reviews: 0, new: 0, pct: null, minutes: 0, mastered: null });
});

test('누적 숙달 추이는 기록이 있는 날만 날짜순, 합계는 학습한 날만', () => {
  const d = { '2026-12-02': { ...did(), mastered: 3 }, '2026-11-30': { ...did(), mastered: 1 }, '2026-12-01': did(), '2026-12-03': { reviews: 0, new: 0, correct: 0, minutes: 0 } };
  assert.deepEqual(masteredTrend(d), [{ day: '2026-11-30', mastered: 1 }, { day: '2026-12-02', mastered: 3 }]);
  assert.deepEqual(totals(d), { days: 3, count: 15 });
});
