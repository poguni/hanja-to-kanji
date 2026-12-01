// 오늘의 학습 큐 구성과 진행 (PRD F1·F3·7.2). 세션 상태는 JSON으로 저장해 이어 할 수 있다.

import { now as clockNow } from './clock.js';
import { isDue, studyDay } from './srs.js';

export const REVIEW_SEC = 8;
export const NEW_SEC = 60;

/**
 * 오늘 할 일. cards: 카드 ID → SRS 상태, newCandidates: 새 한자 카드 ID(우선순위 순, 호출하는 쪽에서 정렬).
 * 복습은 가장 오래 밀린 순으로 상한까지. 복습이 상한의 80%를 넘으면 새 한자 최대 1개,
 * 밀린 복습이 상한의 2배를 넘으면 새 한자 0개 + 따라잡기 모드.
 */
export function planToday({ cards, now = clockNow(), newPerDay = 4, reviewCap = 30, newCandidates = [] }) {
  const due = Object.entries(cards)
    .filter(([, c]) => isDue(c, now))
    .sort(([, a], [, b]) => Date.parse(a.due) - Date.parse(b.due))
    .map(([id]) => id);
  const reviews = due.slice(0, reviewCap);
  const catchUp = due.length > reviewCap * 2;
  let newCount = newPerDay;
  if (catchUp) newCount = 0;
  else if (reviews.length > reviewCap * 0.8) newCount = Math.min(1, newPerDay);
  const news = newCandidates.filter((id) => !(id in cards)).slice(0, newCount);
  const estimateSec = reviews.length * REVIEW_SEC + news.length * NEW_SEC;
  return { reviews, news, overdue: due.length, catchUp, estimateSec, estimateMin: Math.ceil(estimateSec / 60) };
}

/**
 * 새 한자 후보(카드 ID `k:한자:on`, 우선순위 순, PRD F1).
 * ① 학습 목록에 추가한 한자 → ② 이미 카드가 있는 한자와 음부가 같은 한자 → ③ 나머지.
 * ②·③ 안에서는 낮은 급수(N5 먼저) → 빈도순. 카드가 이미 있거나 대표 음독이 없는 한자는 뺀다.
 * order 'level'(설정 '급수 우선')이면 ②를 건너뛰고 ① → 급수·빈도순.
 */
export function newKanjiCandidates({ kanji, cards, studyList = [], order = 'family' }) {
  const studied = new Set(Object.keys(cards).filter((id) => id.startsWith('k:')).map((id) => id.split(':')[1]));
  const knownFams = new Set([...studied].map((c) => kanji[c]?.fam).filter(Boolean));
  const open = (c) => kanji[c]?.rep && !studied.has(c);
  const rank = (c) => [-(kanji[c].jlpt ?? 0), kanji[c].freq ?? Infinity];
  const byRank = (a, b) => {
    const [ra, rb] = [rank(a), rank(b)];
    return ra[0] - rb[0] || ra[1] - rb[1] || (a < b ? -1 : 1);
  };
  const rest = Object.keys(kanji).filter(open).sort(byRank);
  const listed = [...new Set(studyList)].filter(open);
  const fam = order === 'level' ? [] : rest.filter((c) => knownFams.has(kanji[c].fam));
  return [...new Set([...listed, ...fam, ...rest])].map((c) => `k:${c}:on`);
}

/** 복습 → 새 한자 순서의 세션 */
export function startSession(plan, now = clockNow()) {
  return {
    day: studyDay(now),
    items: [
      ...plan.reviews.map((card) => ({ card, kind: 'review', retry: false })),
      ...plan.news.map((card) => ({ card, kind: 'new', retry: false })),
    ],
    pos: 0,
  };
}

/** 지금 풀 문제. 끝났으면 null */
export function currentItem(state) {
  return state.items[state.pos] ?? null;
}

/**
 * 현재 문제에 답한다. 처음 틀린 카드는 세션 끝에 한 번 더 넣는다.
 * first: 이 카드의 첫 답인지(SRS 단계는 첫 답만 반영)
 */
export function recordAnswer(state, ok) {
  const item = currentItem(state);
  const items = !ok && !item.retry ? [...state.items, { ...item, retry: true }] : state.items;
  return { state: { ...state, items, pos: state.pos + 1 }, first: !item.retry };
}

/** 같은 학습일에 끝나지 않은 세션이면 이어 한다 */
export function canResume(state, now = clockNow()) {
  return Boolean(state) && state.day === studyDay(now) && currentItem(state) !== null;
}
