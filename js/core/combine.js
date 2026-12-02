// 결합 규칙: 촉음화·반탁음화·연탁 (PRD F12, 5.5절). DOM 없음.
// combinationCases는 tools/pipeline/rules.py의 combination_cases와 같은 결과를 내야 한다
// (rules.json의 hit/total을 단어 데이터로 다시 세어 확인: tests/unit/combine.test.mjs).

import { decomposeHangul } from './hangul.js';
import { decomposeKana } from './kana.js';
import { shuffle } from './random.js';

const VOICED_ROW = { か: 'が', さ: 'ざ', た: 'だ', は: 'ば' };
const rowOf = (kana) => decomposeKana(kana).row;
export const COMBINE_FOCUS_SIZE = 10;

/** 2자 한자어 하나에 대해 { 결합 규칙 id: 규칙대로 변했는지 } (조건에 해당하는 규칙만) */
export function combinationCases(word, w, kanji) {
  const seg = w?.seg;
  if (!seg || seg.length !== 2 || [...word].length !== 2 || seg.some((s) => !s[2]) || seg[1][0] === '々') return {};
  const [[c1, k1, b1], [, k2, b2]] = seg;
  const row2 = rowOf(b2);
  const end1 = decomposeKana(b1).ending; // 1음절(危 き, 地 ち)은 끝소리가 없다
  const out = {};
  if ((end1 === 'く' || end1 === 'き') && row2 === 'か') out.cmb_sokuon_k = k1.endsWith('っ');
  if ((end1 === 'つ' || end1 === 'ち') && 'かさたは'.includes(row2)) out.cmb_sokuon_l = k1.endsWith('っ');
  const ko1 = kanji[c1]?.ko?.[0];
  if (ko1 && decomposeHangul(ko1).final === 'ㅂ' && 'かさたは'.includes(row2)) out.cmb_sokuon_b = k1.endsWith('っ');
  if ('っん'.includes(k1.at(-1)) && row2 === 'は') out.cmb_handaku = rowOf(k2) === 'ぱ';
  if (k1.endsWith('ん') && row2 in VOICED_ROW) out.cmb_rendaku = rowOf(k2) === VOICED_ROW[row2];
  return out;
}

/** 결합 규칙마다 조건에 해당하는 단어 { id → { hit: [단어], miss: [단어] } } (빈도순) */
export function combineIndex(words, kanji) {
  const out = {};
  const byFreq = Object.keys(words).sort((a, b) => (words[a].freq ?? Infinity) - (words[b].freq ?? Infinity) || (a < b ? -1 : 1));
  for (const w of byFreq) {
    for (const [id, ok] of Object.entries(combinationCases(w, words[w], kanji))) {
      out[id] ??= { hit: [], miss: [] };
      out[id][ok ? 'hit' : 'miss'].push(w);
    }
  }
  return out;
}

/**
 * 결합 규칙 집중 퀴즈 문항: 조건에 해당하는 단어의 읽기 카드 10개(`w:단어:read`).
 * 규칙대로 바뀐 단어와 바뀌지 않은 단어(예외)를 반씩 — 어느 쪽인지 가려 읽는 연습이다.
 * 한쪽이 모자라면 다른 쪽으로 채운다. 각각 이미 카드가 있는 단어 → 빈도순.
 */
export function combineFocusCards({ id, index, cards, canQuiz = () => true, rand = Math.random, size = COMBINE_FOCUS_SIZE }) {
  const has = (w) => `w:${w}:read` in cards || `w:${w}:meaning` in cards;
  const order = (list) => {
    const ok = list.filter(canQuiz);
    return [...ok.filter(has), ...ok.filter((w) => !has(w))];
  };
  const hit = order(index[id]?.hit ?? []);
  const miss = order(index[id]?.miss ?? []);
  const half = Math.ceil(size / 2);
  const nMiss = Math.min(miss.length, Math.max(size - half, size - hit.length));
  const picked = [...hit.slice(0, size - nMiss), ...miss.slice(0, nMiss)];
  return shuffle(picked, rand).map((w) => `w:${w}:read`);
}

/** 조각별 바뀐 소리: 'sokuon'(がく → がっ) | 'handaku'(ひょう → ぴょう) | 'rendaku'(ほん → ぼん) | null */
const VOICED = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ';
const SEMI = 'ぱぴぷぺぽ';
const PLAIN_H = 'はひふへほ';
export function soundChange(kana, base) {
  if (!base || kana === base) return null;
  if (kana.endsWith('っ')) return 'sokuon';
  if (SEMI.includes(kana[0]) && PLAIN_H.includes(base[0])) return 'handaku';
  if (VOICED.includes(kana[0]) && !VOICED.includes(base[0])) return 'rendaku';
  return null;
}
