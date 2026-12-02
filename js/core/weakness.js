// 규칙별 약점 (PRD F11): 응답 기록(log)만으로 규칙별 정답률·시도 수·추세, 집중 연습 추천,
// 오답 원인(wrongType) 집계, 한자 단위 약점을 계산한다. DOM 없음.

import { isWordRule } from './rules.js';

export const MIN_TRIES = 5; // 이보다 적게 푼 규칙은 추천하지 않는다
export const WEAK_PCT = 80; // 이 정답률 미만이면 '지연'
export const WEAK_COUNT = 3;
export const TREND_WINDOW = 10; // 최근 10문항과 그 전을 비교
export const TREND_STEP = 10; // 10%p 이상 차이면 오름·내림
export const KANJI_LIMIT = 10;

const pct = (ok, total) => (total ? Math.floor((ok / total) * 100) : 0);
const firsts = (log) => log.filter((e) => !e.retry); // 재출제는 빼고 첫 답만(내 정답률과 같은 기준)

/** 최근 TREND_WINDOW문항과 그 전 문항의 정답률 차이. 비교할 기록이 모자라면 null */
function trendOf(entries) {
  const recent = entries.slice(-TREND_WINDOW);
  const before = entries.slice(0, -TREND_WINDOW);
  if (before.length < MIN_TRIES) return null;
  const diff = pct(recent.filter((e) => e.ok).length, recent.length) - pct(before.filter((e) => e.ok).length, before.length);
  return diff >= TREND_STEP ? 'up' : diff <= -TREND_STEP ? 'down' : 'flat';
}

/** 오답 원인 집계 [{ type, n }] (많은 순). "모르겠음"과 꼬리표 없는 오답은 뺀다 */
export function wrongTypes(log) {
  const count = {};
  for (const e of firsts(log)) if (!e.ok && !e.unk && e.wrongType) count[e.wrongType] = (count[e.wrongType] ?? 0) + 1;
  return Object.entries(count).map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n || (a.type < b.type ? -1 : 1));
}

/**
 * 규칙별 집계 { id → { ok, total, pct, trend, topWrong } }. 한 번이라도 푼 규칙만.
 * 기록은 시간순(앞이 오래된 것)이라고 본다.
 */
export function ruleStats(log) {
  const by = {};
  for (const e of firsts(log)) for (const id of e.rules ?? []) (by[id] ??= []).push(e);
  return Object.fromEntries(Object.entries(by).map(([id, entries]) => {
    const ok = entries.filter((e) => e.ok).length;
    return [id, { ok, total: entries.length, pct: pct(ok, entries.length), trend: trendOf(entries), topWrong: wrongTypes(entries)[0]?.type ?? null }];
  }));
}

/**
 * 집중 연습 추천(지연 안내): MIN_TRIES번 이상 풀었고 정답률이 WEAK_PCT 미만인 규칙, 낮은 순으로 3개.
 * 집중 퀴즈를 만들 수 없는 참고 규칙·결합 규칙은 뺀다. 반환 [{ id, ...stat }]
 */
export function weakRules(stats, rules, n = WEAK_COUNT) {
  return Object.entries(stats)
    .filter(([id, s]) => rules[id] && !rules[id].ref && !isWordRule(rules[id]) && s.total >= MIN_TRIES && s.pct < WEAK_PCT)
    .sort(([a, x], [b, y]) => x.pct - y.pct || y.total - x.total || (a < b ? -1 : 1))
    .slice(0, n)
    .map(([id, s]) => ({ id, ...s }));
}

/**
 * 한자 단위 약점(한자 카드 `k:` 기준): recent 최근 틀린 한자(최근 순, 중복 없음),
 * repeated 두 번 이상 틀린 한자 [{ char, n }](많은 순).
 */
export function weakKanji(log, limit = KANJI_LIMIT) {
  const wrong = firsts(log).filter((e) => !e.ok && e.card?.startsWith('k:')).map((e) => e.card.split(':')[1]);
  const recent = [...new Set([...wrong].reverse())].slice(0, limit);
  const count = {};
  for (const c of wrong) count[c] = (count[c] ?? 0) + 1;
  const repeated = Object.entries(count).filter(([, n]) => n >= 2)
    .sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1)).slice(0, limit).map(([char, n]) => ({ char, n }));
  return { recent, repeated };
}

/** 읽기 오답 보기 가중치(PRD 8장 4): 자주 틀리는 유형일수록 0~2 사이로 더 무겁게 */
export function weakWeights(log) {
  const list = wrongTypes(log);
  const total = list.reduce((s, x) => s + x.n, 0);
  return total < MIN_TRIES ? {} : Object.fromEntries(list.map(({ type, n }) => [type, (n / total) * 2]));
}
