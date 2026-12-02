// 카드 ID → 4지선다 문제와 규칙 풀이 (PRD F3·F7). DOM 없음.
// 카드 ID: k:한자:on | k:한자:meaning | w:단어:read | w:단어:meaning (PRD 9.2)

import { combinationCases, soundChange } from './combine.js';
import { buildKoIndex, meaningChoices, readingChoices } from './distractors.js';
import { toHiragana } from './kana.js';
import { seededRandom } from './random.js';

export function parseCardId(id) {
  const [type, key, kind] = id.split(':');
  return { type, key, kind };
}

/** 문자열 → 32비트 씨앗(FNV-1a). 같은 날 같은 카드는 새로 고침해도 같은 보기 */
export function seedOf(text) {
  let x = 0x811c9dc5;
  for (const ch of text) x = Math.imul(x ^ ch.codePointAt(0), 0x01000193);
  return x >>> 0;
}

const KATAKANA = /[ァ-ヺ]/;

/** 읽기 문제로 낼 수 있는 단어: 분할이 있고 읽기가 히라가나 (北京 ペキン 등 제외) */
export function canReadQuiz(word) {
  return Boolean(word?.seg?.length) && !KATAKANA.test(word.r);
}

// 뜻 표기(설정 meaningLang): ko 한국어 우선 · en 영어 우선 · both 병기 '항구 항 (harbor)'
const pickMeaning = (ko, en, lang) => (lang === 'en' ? en ?? ko : lang === 'both' && ko && en ? `${ko} (${en})` : ko ?? en);

/** 한자의 뜻: '배울 학' */
export const kanjiMeaning = (k, lang = 'ko') => pickMeaning(`${k.hun[0] ?? ''} ${k.ko[0]}`.trim(), k.en?.[0], lang);
export const wordMeaning = (w, lang = 'ko') => pickMeaning(w.ko, w.en?.[0], lang);

/** 세션마다 한 번 만드는 문제 재료. weak: 오답 유형별 가중치(F11, weakWeights) */
export function createQuizData({ kanji, rules, words, falseFriends = [], meaningLang = 'ko', weak = {} }) {
  const cache = new Map();
  const memo = (key, make) => {
    if (!cache.has(key)) cache.set(key, make());
    return cache.get(key);
  };
  return {
    kanji, rules, words, meaningLang, weak,
    koIndex: buildKoIndex(kanji),
    falseFriends: new Map(falseFriends.map((f) => [f.w, f])),
    kanjiOfLevel: (jlpt) => memo(`k${jlpt}`, () => Object.values(kanji).filter((k) => k.jlpt === jlpt && k.rep)),
    wordsOfLevel: (jlpt) => memo(`w${jlpt}`, () => Object.values(words).filter((w) => w.jlpt === jlpt)),
  };
}

/** 단어(또는 한자) 분할 조각의 규칙 id 목록(음독 조각만) */
function rulesOfSegs(segs, kanji) {
  return [...new Set(segs.filter((s) => s[2] !== null && kanji[s[0]]).flatMap((s) => kanji[s[0]].rules))];
}

/**
 * 문제 하나. 반환 { card, mode: 'reading'|'meaning', text, segs, rules, choices, answer }
 * choices: 읽기는 [{ kana, wrongType }], 뜻은 [{ text, wrongType }]. 낼 수 없는 카드는 null.
 */
export function buildQuestion(card, qd, seed = seedOf(card)) {
  const rand = seededRandom(seed);
  const { type, key, kind } = parseCardId(card);
  const { kanji } = qd;

  if (type === 'k') {
    const k = kanji[key];
    if (!k?.rep) return null;
    const segs = [[key, k.rep, k.rep]];
    const base = { card, text: key, segs, rules: k.rules };
    if (kind === 'on') {
      const fillers = qd.kanjiOfLevel(k.jlpt).map((x) => x.rep);
      return { ...base, mode: 'reading', ...readingChoices({ answer: k.rep, segs, alts: k.on.map(toHiragana), kanji, koIndex: qd.koIndex, fillers, weak: qd.weak, rand }) };
    }
    const pool = qd.kanjiOfLevel(k.jlpt).filter((x) => x !== k).map((x) => kanjiMeaning(x, qd.meaningLang));
    return { ...base, mode: 'meaning', ...meaningChoices({ answer: kanjiMeaning(k, qd.meaningLang), pool, rand }) };
  }

  const w = qd.words[key];
  if (!w) return null;
  const base = { card, text: key, segs: w.seg ?? [], rules: rulesOfSegs(w.seg ?? [], kanji) };
  if (kind === 'read') {
    if (!canReadQuiz(w)) return null;
    const fillers = qd.wordsOfLevel(w.jlpt).filter((x) => x !== w && canReadQuiz(x)).map((x) => x.r);
    // 읽기 문제는 결합 규칙(촉음화·연탁, F12)도 기록한다 — 규칙 약점·내 정답률에서 센다
    const rules = [...base.rules, ...Object.keys(combinationCases(key, w, kanji))];
    return { ...base, rules, mode: 'reading', ...readingChoices({ answer: w.r, segs: w.seg, alts: w.alt, kanji, koIndex: qd.koIndex, fillers, weak: qd.weak, rand }) };
  }
  const pool = qd.wordsOfLevel(w.jlpt).filter((x) => x !== w && x.pos[0] === w.pos[0]).map((x) => wordMeaning(x, qd.meaningLang));
  // 한국어 직역 오답은 한국어 뜻만 보일 때 넣는다(영어·병기에서는 그 보기만 모양이 달라 티가 나므로)
  const falseMeaning = qd.meaningLang === 'ko' ? qd.falseFriends.get(key)?.koFalse ?? null : null;
  return { ...base, mode: 'meaning', ...meaningChoices({ answer: wordMeaning(w, qd.meaningLang), pool, falseMeaning, rand }) };
}

/**
 * 규칙 풀이: 조각마다 { char, ko, kana, base, kun, change, rules: [{ id, ...rule, ok, alt }] }
 * change: 'sokuon'(학 がく → がっ) | 'handaku'(ひょう → ぴょう) | 'rendaku'(연탁) | null. kun: 훈독 조각(규칙 없음).
 * 예외(ok: false)에는 rules.json의 규칙형 읽기 alt가 있으면 붙인다.
 */
export function explainReading(segs, { kanji, rules }) {
  return segs.map(([char, kana, base]) => {
    const k = kanji[char];
    if (!k || base === null) return { char, ko: k?.ko[0] ?? null, kana, base, kun: Boolean(k), change: null, rules: [] };
    const change = soundChange(kana, base);
    const list = k.rules.map((id) => {
      const rule = rules[id];
      const ok = k.ruleOk?.[id] !== false;
      const alt = ok ? null : rule.exceptions?.find((e) => e.k === char)?.alt ?? null;
      return { id, ...rule, ok, alt };
    });
    return { char, ko: k.ko[0], kana, base, kun: false, change, rules: list };
  });
}
