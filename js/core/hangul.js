// 한글 음절 분해. tools/pipeline/phonology.py와 같은 결과를 내야 한다
// (공통 케이스: tests/fixtures/decompose_cases.json).

const INITIALS = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const MEDIALS = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const FINALS = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ',
  'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** '학' → { initial: 'ㅎ', medial: 'ㅏ', final: 'ㄱ' } (받침 없음은 '') */
export function decomposeHangul(syllable) {
  const code = syllable.codePointAt(0) - 0xac00;
  if (!(code >= 0 && code < 11172)) throw new RangeError(`한글 음절이 아님: ${syllable}`);
  return {
    initial: INITIALS[Math.floor(code / 588)],
    medial: MEDIALS[Math.floor((code % 588) / 28)],
    final: FINALS[code % 28],
  };
}
