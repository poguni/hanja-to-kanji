// 한자별 학습 상태와 급수별 정복 현황 (PRD F10). DOM 없음.
// 상태: unknown(카드 없음) · learning(단계 0~4) · familiar(5~7) · graduated(8, 졸업)
// 최근 틀림: 최근 7일 안의 마지막 답이 오답(상태와 따로 표시)

import { now as clockNow } from './clock.js';

export const GROUPS = [5, 4, 3, 2, 1, null]; // null: JLPT 급수에 없는 상용한자
export const MASTERED_STAGE = 5;
const GRADUATED_STAGE = 8;
const RECENT_MS = 7 * 24 * 3600e3;

/** 한자마다 가장 높은 카드 단계 { 港: 3, … } (k:한자:on·meaning 카드) */
function stagesByKanji(cards) {
  const out = {};
  for (const [id, card] of Object.entries(cards)) {
    if (!id.startsWith('k:')) continue;
    const c = id.split(':')[1];
    out[c] = Math.max(out[c] ?? -1, card.stage);
  }
  return out;
}

export function stateOf(stage) {
  if (stage === undefined) return 'unknown';
  if (stage >= GRADUATED_STAGE) return 'graduated';
  return stage >= MASTERED_STAGE ? 'familiar' : 'learning';
}

/** 최근 7일 안에 마지막으로 답한 것이 오답인 한자 집합 */
export function recentlyWrong(log, at = clockNow()) {
  const last = new Map();
  const since = at.getTime() - RECENT_MS;
  for (const e of log) {
    if (!e.card.startsWith('k:') || e.retry || Date.parse(e.t) < since) continue;
    last.set(e.card.split(':')[1], e.ok);
  }
  return new Set([...last].filter(([, ok]) => !ok).map(([c]) => c));
}

/** 지도 칸: { char, state, wrong } 목록을 급수별로 { 5: [...], …, null: [...] } */
export function masteryMap({ kanji, cards, log = [], at = clockNow() }) {
  const stages = stagesByKanji(cards);
  const wrong = recentlyWrong(log, at);
  const out = Object.fromEntries(GROUPS.map((g) => [g, []]));
  for (const c of Object.keys(kanji)) {
    out[kanji[c].jlpt ?? null]?.push({ char: c, state: stateOf(stages[c]), wrong: wrong.has(c) });
  }
  return out;
}

/** 급수 진행: [{ level: 'N5', mastered(익숙함 이상), total }] (LevelProgress 입력, N5 → N1) */
export function levelStats(map) {
  return GROUPS.filter((g) => g !== null).map((g) => ({
    level: `N${g}`,
    mastered: map[g].filter((x) => x.state === 'familiar' || x.state === 'graduated').length,
    total: map[g].length,
  }));
}

const byFreq = (kanji) => (a, b) => (kanji[a].freq ?? Infinity) - (kanji[b].freq ?? Infinity) || (a < b ? -1 : 1);
const koCollator = new Intl.Collator('ko');

/**
 * 급수 안 정렬. sort: 'freq'(빈도순) | 'ko'(한국 한자음 가나다순) | 'family'(음부 가족별 묶음).
 * 가족 묶음은 가족의 가장 잦은 한자 순으로 가족을 놓고, 가족 안은 빈도순. 가족이 없는 한자는 맨 뒤.
 */
export function sortCells(cells, kanji, sort = 'freq') {
  const freq = byFreq(kanji);
  if (sort === 'ko') {
    return [...cells].sort((a, b) => koCollator.compare(kanji[a.char].ko[0] ?? '', kanji[b.char].ko[0] ?? '') || freq(a.char, b.char));
  }
  const sorted = [...cells].sort((a, b) => freq(a.char, b.char));
  if (sort !== 'family') return sorted;
  const groups = new Map();
  const loners = [];
  for (const cell of sorted) {
    const fam = kanji[cell.char].fam;
    if (!fam) loners.push(cell);
    else groups.set(fam, [...(groups.get(fam) ?? []), cell]);
  }
  return [...[...groups.values()].flat(), ...loners];
}
