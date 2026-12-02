// 4지선다 오답 보기 생성 (PRD 8장).
// 정답 읽기를 모라로 나눠 여섯 가지 변형을 만들고, 서로 다른 유형에서 3개를 고른다.
// 모자라면 비슷한 길이의 다른 단어 읽기(filler)로 채운다.

import { decomposeKana, isValidReading, morae, toHiragana } from './kana.js';
import { pick, shuffle } from './random.js';

/** 변형 유형(우선순위 순). 오답 유형 꼬리표(wrongType)로도 쓴다 */
export const VARIANT_TYPES = ['long', 'sokuon', 'voicing', 'ending', 'yoon', 'samekor'];
const BASE_WEIGHT = { long: 6, sokuon: 5, voicing: 4, ending: 3, yoon: 2, samekor: 1 };

const VOICING = {};
const link = (a, b) => (VOICING[a] ??= []).push(b);
// ち↔ぢ는 거의 쓰지 않아 뺀다
for (const [c, v] of ['かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ', 'ただ', 'つづ', 'てで', 'とど', 'はば', 'ひび', 'ふぶ', 'へべ', 'ほぼ']) {
  link(c, v);
  link(v, c);
}
[...'ぱぴぷぺぽ'].forEach((p, i) => {
  link('はひふへほ'[i], p);
  link('ばびぶべぼ'[i], p);
  link(p, 'はひふへほ'[i]);
  link(p, 'ばびぶべぼ'[i]);
});
const ENDING_SWAP = { く: 'き', き: 'く', つ: 'ち', ち: 'つ', う: 'い', い: 'う' };
const I_COLUMN_OF = { か: 'き', が: 'ぎ', さ: 'し', ざ: 'じ', た: 'ち', な: 'に', は: 'ひ', ば: 'び', ぱ: 'ぴ', ま: 'み', ら: 'り' };
const ROW_OF_I = Object.fromEntries(Object.entries(I_COLUMN_OF).map(([row, i]) => [i, row]));
const ROW_CHARS = {
  か: 'かきくけこ', が: 'がぎぐげご', さ: 'さしすせそ', ざ: 'ざじずぜぞ', た: 'たちつてと', な: 'なにぬねの',
  は: 'はひふへほ', ば: 'ばびぶべぼ', ぱ: 'ぱぴぷぺぽ', ま: 'まみむめも', ら: 'らりるれろ',
};
const SMALL_Y = { a: 'ゃ', u: 'ゅ', o: 'ょ' };
const SOKUON_BEFORE = new Set(['か', 'さ', 'た', 'ぱ']);
const HANDAKU = { は: 'ぱ', ひ: 'ぴ', ふ: 'ぷ', へ: 'ぺ', ほ: 'ぽ' };

/** 한국 한자음(대표음) → 그 음을 가진 한자와 대표 음독 */
export function buildKoIndex(kanjiTable) {
  const index = new Map();
  for (const [ch, k] of Object.entries(kanjiTable)) {
    if (!k.ko?.length || !k.rep) continue;
    if (!index.has(k.ko[0])) index.set(k.ko[0], []);
    index.get(k.ko[0]).push({ ch, rep: k.rep });
  }
  return index;
}

/**
 * 정답 읽기의 변형 후보를 유형별로 돌려준다(음운상 가능한 것만, 정답 제외).
 * segs: 단어 데이터의 seg([표기, 가나, 기본 음독|null]). 한자 카드는 [[한자, 대표 음독, 대표 음독]].
 */
export function readingVariants(answer, segs, { kanji = {}, koIndex = new Map() } = {}) {
  const ans = toHiragana(answer);
  const ms = morae(ans);
  const info = ms.map((m) => decomposeKana(m));
  const out = Object.fromEntries(VARIANT_TYPES.map((t) => [t, new Set()]));
  const put = (type, arr) => out[type].add(arr.join(''));
  const replaced = (i, s) => ms.map((m, j) => (j === i ? s : m));
  const inserted = (i, s) => [...ms.slice(0, i + 1), s, ...ms.slice(i + 1)];

  // 변형은 한자 한 글자의 읽기(분할 조각) 안에서 만든다. 분할이 정답과 맞지 않으면 단어 전체를 한 조각으로 본다
  const segKana = (segs ?? []).map((s) => toHiragana(s[1]));
  const segOk = segKana.length > 0 && segKana.join('') === ans;
  const pieceLens = segOk ? segKana.map((k) => morae(k).length) : [ms.length];
  const at = []; // 모라마다 { pos: 조각 안 위치, len: 조각 모라 수 }
  for (const len of pieceLens) for (let pos = 0; pos < len; pos++) at.push({ pos, len });

  ms.forEach((m, i) => {
    const { row, vowel, glide } = info[i];
    const { pos, len } = at[i];
    const next = ms[i + 1];
    const prev = info[i - 1];
    const syllabic = row !== '' && row !== 'あ'; // 자음이 있는 모라(ん·っ·모음 제외)
    const last = pos === len - 1;

    // 1. 장음 추가·삭제: こう ↔ こ, せい ↔ せ (한 글자 읽기가 1모라 ↔ 장음 2모라)
    if (len === 2 && pos === 1 && prev.row !== 'あ'
      && ((m === 'う' && (prev.vowel === 'o' || prev.vowel === 'u')) || (m === 'い' && prev.vowel === 'e'))) {
      put('long', ms.filter((_, j) => j !== i));
    }
    if (len === 1 && syllabic && (vowel === 'o' || vowel === 'u')) put('long', inserted(i, 'う'));
    if (len === 1 && syllabic && vowel === 'e') put('long', inserted(i, 'い'));

    // 2. 촉음 추가·삭제: がっ ↔ がく
    if (m === 'っ') for (const r of ['く', 'き', 'つ', 'ち']) put('sokuon', replaced(i, r));
    if (last && 'くきつち'.includes(m) && next && SOKUON_BEFORE.has(info[i + 1].row)) put('sokuon', replaced(i, 'っ'));
    // は행 앞의 촉음화는 반탁음화와 함께: はつひょう → はっぴょう
    if (last && 'くきつち'.includes(m) && next && info[i + 1].row === 'は') {
      put('sokuon', ms.map((x, j) => (j === i ? 'っ' : j === i + 1 ? HANDAKU[x[0]] + x.slice(1) : x)));
    }

    // 3. 청음 ↔ 탁음·반탁음
    for (const v of VOICING[m[0]] ?? []) put('voicing', replaced(i, v + m.slice(1)));

    // 4. 끝소리 교체(く↔き, つ↔ち, う↔い). えう·いう처럼 현대 가나에 없는 조합은 만들지 않음
    const swap = ENDING_SWAP[m];
    if (last && pos > 0 && swap && !(swap === 'う' && (prev.vowel === 'e' || prev.vowel === 'i')) && !(swap === 'い' && prev.glide)) {
      put('ending', replaced(i, swap));
    }

    // 5. 요음 추가·삭제(こ ↔ きょ, く ↔ きゅ): 한 글자 읽기의 첫 모라에서만
    if (pos === 0 && glide && m.length === 2) {
      const plain = ROW_CHARS[ROW_OF_I[m[0]]]?.['aiueo'.indexOf(vowel)];
      if (plain) put('yoon', replaced(i, plain));
    } else if (pos === 0 && m.length === 1 && I_COLUMN_OF[row] && (vowel === 'o' || vowel === 'u')) {
      put('yoon', replaced(i, I_COLUMN_OF[row] + SMALL_Y[vowel]));
    }
  });

  // 2'. 결합 변화를 하지 않은 읽기(F12): がっこう → がくこう, はっぴょう → はつひょう, さんぼん → さんほん
  if (segOk && segs.some(([, kana, base]) => base && toHiragana(kana) !== toHiragana(base))) {
    const plain = segs.map(([, kana, base]) => toHiragana(base ?? kana)).join('');
    out[segKana.some((k) => k.endsWith('っ')) ? 'sokuon' : 'voicing'].add(plain);
  }

  // 6. 같은 한국 한자음을 가진 다른 한자의 음독으로 교체
  if (segOk) {
    segs.forEach(([ruby, kana, base], j) => {
      const ko = kanji[ruby]?.ko?.[0];
      if (!ko) return;
      const own = new Set([toHiragana(kana), toHiragana(base ?? kana)]);
      for (const o of koIndex.get(ko) ?? []) {
        if (o.ch !== ruby && !own.has(o.rep)) out.samekor.add(segKana.map((k, x) => (x === j ? o.rep : k)).join(''));
      }
    });
  }

  return Object.fromEntries(VARIANT_TYPES.map((t) => [t, [...out[t]].filter((k) => k !== ans && isValidReading(k))]));
}

function weightedPick(types, weightOf, rand) {
  const total = types.reduce((s, t) => s + weightOf(t), 0);
  let r = rand() * total;
  for (const t of types) if ((r -= weightOf(t)) < 0) return t;
  return types.at(-1);
}

/**
 * 읽기 문제 보기 4개.
 * alts: 같은 표기의 다른 정식 읽기(오답에서 제외), fillers: 같은 급수 단어 읽기,
 * weak: 유형별 추가 가중치(자주 틀리는 유형, F11). 반환: { choices: [{kana, wrongType}], answer: 정답 위치 }
 */
export function readingChoices({ answer, segs, alts = [], kanji, koIndex, fillers = [], weak = {}, rand = Math.random }) {
  const ans = toHiragana(answer);
  const used = new Set([ans, ...alts.map(toHiragana)]);
  const variants = readingVariants(ans, segs, { kanji, koIndex });
  const wrong = [];
  const take = (kana, wrongType) => {
    used.add(kana);
    wrong.push({ kana, wrongType });
  };

  // 서로 다른 유형에서 하나씩, 가중치에 따라
  let types = VARIANT_TYPES.filter((t) => variants[t].length);
  const weightOf = (t) => BASE_WEIGHT[t] * (1 + (weak[t] ?? 0));
  while (wrong.length < 3 && types.length) {
    const t = weightedPick(types, weightOf, rand);
    types = types.filter((x) => x !== t);
    const options = variants[t].filter((k) => !used.has(k));
    if (options.length) take(pick(options, rand), t);
  }
  // 유형이 모자라면 이미 쓴 유형의 다른 변형
  for (const { kana, wrongType } of shuffle(VARIANT_TYPES.flatMap((t) => variants[t].map((kana) => ({ kana, wrongType: t }))), rand)) {
    if (wrong.length >= 3) break;
    if (!used.has(kana)) take(kana, wrongType);
  }
  // 그래도 모자라면 비슷한 길이(모라 수 ±1)의 다른 읽기
  if (wrong.length < 3) {
    const n = morae(ans).length;
    for (const f of shuffle(fillers, rand)) {
      if (wrong.length >= 3) break;
      const kana = toHiragana(f);
      if (!used.has(kana) && Math.abs(morae(kana).length - n) <= 1 && isValidReading(kana)) take(kana, 'filler');
    }
  }

  const choices = shuffle([{ kana: ans, wrongType: null }, ...wrong], rand);
  return { choices, answer: choices.findIndex((c) => c.wrongType === null) };
}

/**
 * 뜻 문제 보기 4개 (PRD 8장 끝). pool: 같은 품사·같은 급수 단어의 뜻(호출하는 쪽에서 거름).
 * falseMeaning: 주의 어휘의 한국어 직역 뜻이 있으면 오답 1개로 넣는다.
 */
export function meaningChoices({ answer, pool, falseMeaning = null, rand = Math.random }) {
  const used = new Set([answer]);
  const wrong = [];
  if (falseMeaning && !used.has(falseMeaning)) {
    used.add(falseMeaning);
    wrong.push({ text: falseMeaning, wrongType: 'falsefriend' });
  }
  for (const text of shuffle(pool, rand)) {
    if (wrong.length >= 3) break;
    if (!used.has(text)) {
      used.add(text);
      wrong.push({ text, wrongType: 'meaning' });
    }
  }
  const choices = shuffle([{ text: answer, wrongType: null }, ...wrong], rand);
  return { choices, answer: choices.findIndex((c) => c.wrongType === null) };
}
