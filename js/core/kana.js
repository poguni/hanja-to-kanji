// 가나 읽기 분해. tools/pipeline/phonology.py와 같은 결과를 내야 한다
// (공통 케이스: tests/fixtures/decompose_cases.json).

const ROWS = {
  あ: 'あいうえお', か: 'かきくけこ', が: 'がぎぐげご', さ: 'さしすせそ', ざ: 'ざじずぜぞ',
  た: 'たちつてと', だ: 'だぢづでど', な: 'なにぬねの', は: 'はひふへほ', ば: 'ばびぶべぼ',
  ぱ: 'ぱぴぷぺぽ', ま: 'まみむめも', ら: 'らりるれろ',
};
const VOWELS = 'aiueo';
const ROW_OF = {};
const VOWEL_OF = {};
for (const [row, chars] of Object.entries(ROWS)) {
  [...chars].forEach((c, i) => { ROW_OF[c] = row; VOWEL_OF[c] = VOWELS[i]; });
}
[...'やゆよ'].forEach((c, i) => { ROW_OF[c] = 'や'; VOWEL_OF[c] = 'auo'[i]; });
[...'わを'].forEach((c, i) => { ROW_OF[c] = 'わ'; VOWEL_OF[c] = 'ao'[i]; });
const SMALL_Y = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
const ENDINGS = new Set('んくきつちうい');

/** 가타카나 → 히라가나 */
export function toHiragana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** 'がっこう' → ['が', 'っ', 'こ', 'う'] (작은 ゃゅょ는 앞 글자에 붙임) */
export function morae(kana) {
  const out = [];
  for (const c of kana) {
    if (c in SMALL_Y && out.length) out[out.length - 1] += c;
    else out.push(c);
  }
  return out;
}

/** 첫 음절의 행·모음·요음 여부와 끝소리. 1음절이면 ending은 '' */
export function decomposeKana(kana) {
  const ms = morae(kana);
  const first = ms[0];
  let glide = first.length > 1 && first.at(-1) in SMALL_Y ? 'y' : '';
  const vowel = glide ? SMALL_Y[first.at(-1)] : (VOWEL_OF[first[0]] ?? '');
  const row = ROW_OF[first[0]] ?? '';
  if (row === 'や') glide = 'y';
  const last = ms.at(-1);
  const ending = ms.length >= 2 && ENDINGS.has(last) ? last : '';
  return { morae: ms, row, vowel, glide, ending };
}

const I_COLUMN = new Set('きぎしじちぢにひびぴみり');
const AFTER_SOKUON = new Set(['か', 'が', 'さ', 'ざ', 'た', 'だ', 'は', 'ば', 'ぱ']);

/** 일본어 음운상 가능한 히라가나 읽기인가: ん·っ·작은 글자로 시작 금지, っ로 끝 금지, っ 뒤는 자음 모라, ゃゅょ 앞은 い단 */
export function isValidReading(s) {
  if (!/^[ぁ-ゖ]+$/.test(s)) return false;
  if ('んっゃゅょぁぃぅぇぉ'.includes(s[0]) || s.at(-1) === 'っ') return false;
  for (let i = 1; i < s.length; i++) {
    if (s[i - 1] === 'っ' && !AFTER_SOKUON.has(ROW_OF[s[i]])) return false;
    if (s[i] in SMALL_Y && !I_COLUMN.has(s[i - 1])) return false;
  }
  return true;
}
