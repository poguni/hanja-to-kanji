// 예문 후리가나 자동 조절 (PRD F14). DOM 없음.
// 예문 데이터의 ru: '[君|きみ]は[自|じ][分|ぶん]の…' — 읽기가 붙은 조각은 [글자|읽기], 나머지는 그대로.
// 자동: 익숙함 이상(카드 단계 5 이상)인 한자만으로 된 조각은 후리가나를 빼고, 모르는 한자가 하나라도 있으면 붙인다.

import { isoLocal, now as clockNow } from './clock.js';
import { MASTERED_STAGE } from './mastery.js';

export const FURIGANA_MODES = ['auto', 'always', 'never'];
export const PEEK_KEEP = 500; // 엿보기 기록은 최근 500개만
const KANJI = /[㐀-鿿々]/g;
const PIECE = /\[([^|\]]+)\|([^\]]+)\]/g;

/** ru → [{ text, rt }] (rt: 읽기가 없으면 null) */
export function parseRuby(ru) {
  const out = [];
  let at = 0;
  for (const m of ru.matchAll(PIECE)) {
    if (m.index > at) out.push({ text: ru.slice(at, m.index), rt: null });
    out.push({ text: m[1], rt: m[2] });
    at = m.index + m[0].length;
  }
  if (at < ru.length) out.push({ text: ru.slice(at), rt: null });
  return out;
}

export const plainText = (ru) => parseRuby(ru).map((p) => p.text).join('');

/** 익숙함 이상인 한자 집합(한자 카드 `k:` 중 가장 높은 단계 기준) */
export function familiarKanji(cards) {
  const out = new Set();
  for (const [id, card] of Object.entries(cards)) if (id.startsWith('k:') && card.stage >= MASTERED_STAGE) out.add(id.split(':')[1]);
  return out;
}

/** 조각마다 후리가나를 보일지: [{ text, rt, show, kanji: [한자] }] */
export function rubyPieces(ru, { familiar = new Set(), mode = 'auto' } = {}) {
  return parseRuby(ru).map((p) => {
    const kanji = p.rt ? p.text.match(KANJI) ?? [] : [];
    const show = Boolean(p.rt) && (mode === 'always' || (mode === 'auto' && kanji.some((c) => c !== '々' && !familiar.has(c))));
    return { ...p, show, kanji: kanji.filter((c) => c !== '々') };
  });
}

/** 엿보기(숨긴 후리가나를 눌러 봄) 기록 — 약점 후보 (PRD F14) */
export function recordPeek(store, { chars, word = null }, at = clockNow()) {
  const peeks = [...store.read('peeks'), ...chars.map((c) => ({ t: isoLocal(at), c, ...(word ? { w: word } : {}) }))];
  store.write('peeks', peeks.slice(-PEEK_KEEP));
}

/** 엿본 한자 [{ char, n }] 많이 엿본 순(같으면 최근 순) */
export function peekedKanji(peeks, limit = 10) {
  const count = new Map();
  for (const p of [...peeks].reverse()) count.set(p.c, (count.get(p.c) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([char, n]) => ({ char, n }));
}
