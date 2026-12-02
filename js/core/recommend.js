// 다음에 배우기 좋은 단어 (PRD F8). 새 한자를 배울 때 그 한자가 든 단어 1~2개를 SRS에 넣고,
// 탐색 화면의 "오늘의 추천 단어 10개"를 고르는 데 쓴다.
// 점수 = 빈도 점수 × (아는 한자 수 / 전체 한자 수) × (모르는 한자 1개 1.0 · 0개 0.6 · 2개 이상 0.2)
// 수용 기준: 추천 목록에 모르는 한자가 2개 이상인 단어는 넣지 않는다(그런 단어밖에 없어 목록이 비는 경우만 예외).

import { canReadQuiz } from './questions.js';

const unknownFactor = (n) => (n === 1 ? 1 : n === 0 ? 0.6 : 0.2);

/** 단어 점수. char는 '오늘 배우는 한자'로, 알더라도 모르는 한자로 센다 */
export function wordScore(w, v, { kanji, known, char = null }) {
  const ks = [...new Set([...w].filter((c) => c in kanji))];
  const unknown = ks.filter((c) => c === char || !known.has(c));
  const freqScore = 1 / Math.log2((v.freq ?? 1e6) + 1);
  const score = ks.length ? freqScore * ((ks.length - unknown.length) / ks.length) * unknownFactor(unknown.length) : 0;
  return { score, unknown, freq: v.freq ?? 1e6 };
}

const byScore = (a, b) => b.score - a.score || a.freq - b.freq || (a.w < b.w ? -1 : 1);

/**
 * char가 든 단어를 점수순으로. known: 아는 한자 Set(char 자신은 모르는 한자로 센다),
 * exclude: 이미 카드가 있는 단어. 점수가 같으면 자주 쓰는 순.
 */
export function recommendWords({ char, words, kanji, known, exclude = new Set(), limit = 2 }) {
  const scored = [];
  for (const [w, v] of Object.entries(words)) {
    if (!w.includes(char) || exclude.has(w) || !canReadQuiz(v)) continue;
    scored.push({ w, ...wordScore(w, v, { kanji, known, char }) });
  }
  const fit = scored.filter((x) => x.unknown.length <= 1);
  return (fit.length ? fit : scored).sort(byScore).slice(0, limit).map((x) => x.w);
}

/**
 * 오늘의 추천 단어: 아는 한자가 하나 이상 있고 모르는 한자가 1개 이하인 단어(카드가 없는 것)를 점수순으로.
 * [{ w, unknown: [모르는 한자] }]. 아는 한자가 없으면 빈 목록.
 */
export function todayWords({ words, kanji, known, exclude = new Set(), limit = 10 }) {
  const scored = [];
  for (const [w, v] of Object.entries(words)) {
    if (exclude.has(w) || !canReadQuiz(v)) continue;
    const s = wordScore(w, v, { kanji, known });
    if (s.score > 0 && s.unknown.length <= 1) scored.push({ w, ...s });
  }
  return scored.sort(byScore).slice(0, limit).map(({ w, unknown }) => ({ w, unknown }));
}
