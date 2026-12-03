// 연속 학습일·히트맵·일별 통계 (PRD F15). 모두 h2k.daily(일별 요약)만으로 계산한다.
// 날짜는 학습일(새벽 4시 경계, srs.studyDay) 기준 'YYYY-MM-DD'.
// 하루 쉬기권: 주(월~일)마다 1번, 하루를 빠뜨리면 저절로 쓰인다. 따로 저장하지 않고 기록에서 다시 계산하므로
// 기기 사이 병합·가져오기를 해도 어긋나지 않는다.

import { studyDay } from './srs.js';
import { now as clockNow } from './clock.js';

export const HEAT_STEPS = [1, 10, 20, 40]; // 하루 문항 수가 이 값 이상이면 히트맵 1~4단계
export const YEAR_WEEKS = 53;

const DAY_MS = 86_400_000;
const toTime = (day) => Date.parse(`${day}T00:00:00Z`);
const fromTime = (ms) => new Date(ms).toISOString().slice(0, 10);

/** day에서 n일 뒤(음수면 앞)의 날짜 */
export const addDays = (day, n) => fromTime(toTime(day) + n * DAY_MS);

/** 그 날짜가 속한 주의 월요일 */
export function weekStart(day) {
  const dow = (new Date(toTime(day)).getUTCDay() + 6) % 7; // 월 0 … 일 6
  return addDays(day, -dow);
}

/** 그날 푼 문항 수(복습 + 새 한자·단어) */
export const countOf = (d) => (d ? (d.reviews ?? 0) + (d.new ?? 0) : 0);
const studied = (daily, day) => countOf(daily[day]) > 0;

/**
 * 연속 학습일. 오늘 아직 안 했으면 어제까지로 센다(오늘이 끝나기 전에는 끊기지 않음).
 * 빠뜨린 날 하나는 그 주의 쉬기권이 남아 있고 그 전날 학습했으면 쉬기권으로 이어 준다(쉰 날은 일수에 넣지 않음).
 * @returns {{ days: number, rests: string[], todayDone: boolean, restUsed: string|null }} restUsed: 이번 주에 쉬기권을 쓴 날
 */
export function streakOf(daily, at = clockNow()) {
  const today = studyDay(at);
  const todayDone = studied(daily, today);
  const rests = [];
  let days = 0;
  for (let day = todayDone ? today : addDays(today, -1); ; day = addDays(day, -1)) {
    if (studied(daily, day)) {
      days += 1;
      continue;
    }
    const week = weekStart(day);
    if (!rests.some((r) => weekStart(r) === week) && studied(daily, addDays(day, -1))) {
      rests.push(day);
      continue;
    }
    break;
  }
  return { days, rests, todayDone, restUsed: rests.find((r) => weekStart(r) === weekStart(today)) ?? null };
}

/**
 * 최근 7일(6일 전 … 오늘)의 상태: 'done' 학습함 · 'rest' 쉬기권 · 'miss' 빠뜨림 · 'today' 오늘(아직 안 함)
 */
export function last7(daily, at = clockNow(), rests = streakOf(daily, at).rests) {
  const today = studyDay(at);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(today, i - 6);
    const state = studied(daily, day) ? 'done' : rests.includes(day) ? 'rest' : day === today ? 'today' : 'miss';
    return { day, state };
  });
}

/** 히트맵 단계 0~4 */
export const heatLevel = (n) => HEAT_STEPS.filter((s) => n >= s).length;

/**
 * 1년 히트맵: 월요일 시작 주 YEAR_WEEKS개(이번 주까지). 오늘 뒤의 날은 future.
 * @returns {{ day: string, count: number, level: number, future: boolean }[][]} 주 → 요일
 */
export function yearGrid(daily, at = clockNow()) {
  const today = studyDay(at);
  const first = addDays(weekStart(today), -7 * (YEAR_WEEKS - 1));
  return Array.from({ length: YEAR_WEEKS }, (_, w) => Array.from({ length: 7 }, (__, d) => {
    const day = addDays(first, w * 7 + d);
    const count = countOf(daily[day]);
    return { day, count, level: heatLevel(count), future: day > today };
  }));
}

/** 최근 n일(오늘 포함, 최신 먼저)의 일별 통계. 정답률은 첫 답 기준 % (푼 문항이 없으면 null) */
export function dailyStats(daily, at = clockNow(), n = 14) {
  const today = studyDay(at);
  return Array.from({ length: n }, (_, i) => {
    const day = addDays(today, -i);
    const d = daily[day] ?? {};
    const count = countOf(d);
    return { day, reviews: d.reviews ?? 0, new: d.new ?? 0, pct: count ? Math.round(((d.correct ?? 0) / count) * 100) : null, minutes: d.minutes ?? 0, mastered: d.mastered ?? null };
  });
}

/** 누적 숙달 한자 수 추이: 기록이 있는 날만 날짜순 [{ day, mastered }] */
export const masteredTrend = (daily) => Object.entries(daily)
  .filter(([, d]) => typeof d.mastered === 'number')
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([day, d]) => ({ day, mastered: d.mastered }));

/** 학습한 날 수·총 문항 수 */
export function totals(daily) {
  const days = Object.values(daily).filter((d) => countOf(d) > 0);
  return { days: days.length, count: days.reduce((n, d) => n + countOf(d), 0) };
}
