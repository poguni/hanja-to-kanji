// 다음에 배우기 좋은 단어 (PRD F8). 새 한자를 배울 때 그 한자가 든 단어 1~2개를 SRS에 넣는 데 쓴다.
// 점수 = 빈도 점수 × (아는 한자 수 / 전체 한자 수) × (모르는 한자 1개 1.0 · 0개 0.6 · 2개 이상 0.2)

import { canReadQuiz } from './questions.js';

const unknownFactor = (n) => (n === 1 ? 1 : n === 0 ? 0.6 : 0.2);

/**
 * char가 든 단어를 점수순으로. known: 아는 한자 Set(char 자신은 모르는 한자로 센다),
 * exclude: 이미 카드가 있는 단어. 점수가 같으면 자주 쓰는 순.
 */
export function recommendWords({ char, words, kanji, known, exclude = new Set(), limit = 2 }) {
  const scored = [];
  for (const [w, v] of Object.entries(words)) {
    if (!w.includes(char) || exclude.has(w) || !canReadQuiz(v)) continue;
    const ks = [...new Set([...w].filter((c) => c in kanji))];
    const unknown = ks.filter((c) => c === char || !known.has(c)).length;
    const freqScore = 1 / Math.log2((v.freq ?? 1e6) + 1);
    const score = freqScore * ((ks.length - unknown) / ks.length) * unknownFactor(unknown);
    scored.push({ w, score, freq: v.freq ?? 1e6 });
  }
  return scored.sort((a, b) => b.score - a.score || a.freq - b.freq).slice(0, limit).map((x) => x.w);
}
