// 탐색 검색 (PRD F4·F13): 한자 · 정자체(學 → 学) · 단어(한자·가나) · 한국 한자음('학') · 뜻(한국어·영어). DOM 없음.
// 결과: { exact: 바로 열 한자 | null, kanji: [한자], words: [단어] } — 정확히 맞는 것 먼저, 그다음 자주 쓰는 순.

import { toHiragana } from './kana.js';

export const LIMIT = 40;
const HANGUL = /^[가-힣\s]+$/;
const KANA = /^[ぁ-ゖァ-ヺー]+$/;
const LATIN = /^[a-z][a-z\s'-]*$/i;
const KANJI_CHAR = /[㐀-鿿々]/;

/** 정자체 → 신자체 { 學: '学', … } */
export function tradIndex(kanji) {
  const out = {};
  for (const [c, k] of Object.entries(kanji)) if (k.trad) for (const x of k.trad) out[x] = c;
  return out;
}

/** 훈독 표기 'まな.ぶ', '-ぶ' → 'まなぶ' */
export const plainKun = (kun) => kun.replace(/[.-]/g, '');

const byFreq = (freqOf) => (a, b) => (freqOf(a) ?? Infinity) - (freqOf(b) ?? Infinity) || (a < b ? -1 : 1);

/** 점수(작을수록 앞) 순서대로 앞부분을 고른다 */
function ranked(scores, freqOf, limit) {
  const sort = byFreq(freqOf);
  return [...scores].sort(([a, x], [b, y]) => x - y || sort(a, b)).slice(0, limit).map(([key]) => key);
}

/** 영어 뜻: 정확히 같으면 0, 단어 경계로 들어 있으면 1 */
function enScore(list, q) {
  if (!list?.length) return null;
  if (list.some((e) => e.toLowerCase() === q)) return 0;
  const re = new RegExp(`\\b${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
  return list.some((e) => re.test(e)) ? 1 : null;
}

export function search(query, { kanji, words, trad = tradIndex(kanji), limit = LIMIT }) {
  const q = String(query ?? '').trim();
  const empty = { exact: null, kanji: [], words: [] };
  if (!q) return empty;
  const ks = new Map(); // 한자 → 점수
  const ws = new Map(); // 단어 → 점수
  const put = (map, key, score) => { if (!map.has(key) || map.get(key) > score) map.set(key, score); };
  let exact = null;

  if (KANJI_CHAR.test(q)) {
    // 한자가 들어 있으면: 정자체를 신자체로 바꿔 한자·단어를 찾는다
    const norm = [...q].map((c) => trad[c] ?? c).join('');
    const chars = [...norm].filter((c) => c in kanji);
    if ([...norm].length === 1 && chars.length === 1) exact = chars[0];
    chars.forEach((c) => put(ks, c, 0));
    for (const w of Object.keys(words)) {
      if (w === norm) put(ws, w, 0);
      else if (w.includes(norm)) put(ws, w, 1);
    }
  } else if (KANA.test(q)) {
    const kana = toHiragana(q);
    for (const [c, k] of Object.entries(kanji)) {
      if (k.on.some((on) => toHiragana(on) === kana)) put(ks, c, 0);
      else if (k.kun.some((kun) => plainKun(kun) === kana)) put(ks, c, 1);
    }
    for (const [w, v] of Object.entries(words)) {
      if (v.r === kana) put(ws, w, 0);
      else if (v.r.startsWith(kana)) put(ws, w, 1);
    }
  } else if (HANGUL.test(q)) {
    const ko = q.replace(/\s+/g, '');
    for (const [c, k] of Object.entries(kanji)) {
      if (k.ko.includes(ko)) put(ks, c, 0); // 한국 한자음 '학'
      else if (ko.length > 1 && k.hun.some((x) => x.includes(ko))) put(ks, c, 1); // 훈 '배울'·'항구'
    }
    for (const [w, v] of Object.entries(words)) {
      if (!v.ko) continue;
      if (v.ko === ko) put(ws, w, 0);
      else if (ko.length > 1 && v.ko.includes(ko)) put(ws, w, 1);
    }
  } else if (LATIN.test(q)) {
    const en = q.toLowerCase().replace(/\s+/g, ' ');
    for (const [c, k] of Object.entries(kanji)) {
      const s = enScore(k.en, en);
      if (s !== null) put(ks, c, s);
    }
    for (const [w, v] of Object.entries(words)) {
      const s = enScore(v.en, en);
      if (s !== null) put(ws, w, s);
    }
  }

  return {
    exact,
    kanji: ranked(ks, (c) => kanji[c].freq, limit),
    words: ranked(ws, (w) => words[w].freq, limit),
  };
}
