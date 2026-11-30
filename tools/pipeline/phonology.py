"""한글 음절과 가나 읽기 분해. js/core/hangul.js·kana.js와 같은 결과를 내야 한다
(공통 케이스: tests/fixtures/decompose_cases.json)."""

from __future__ import annotations

INITIALS = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"
MEDIALS = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"
FINALS = ["", "ㄱ", "ㄲ", "ㄳ", "ㄴ", "ㄵ", "ㄶ", "ㄷ", "ㄹ", "ㄺ", "ㄻ", "ㄼ", "ㄽ", "ㄾ", "ㄿ", "ㅀ",
          "ㅁ", "ㅂ", "ㅄ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"]

ROWS = {
    "あ": "あいうえお", "か": "かきくけこ", "が": "がぎぐげご", "さ": "さしすせそ", "ざ": "ざじずぜぞ",
    "た": "たちつてと", "だ": "だぢづでど", "な": "なにぬねの", "は": "はひふへほ", "ば": "ばびぶべぼ",
    "ぱ": "ぱぴぷぺぽ", "ま": "まみむめも", "ら": "らりるれろ",
}
VOWELS = "aiueo"
ROW_OF, VOWEL_OF = {}, {}
for row, chars in ROWS.items():
    for i, c in enumerate(chars):
        ROW_OF[c], VOWEL_OF[c] = row, VOWELS[i]
for c, v in zip("やゆよ", "auo"):
    ROW_OF[c], VOWEL_OF[c] = "や", v
for c, v in zip("わを", "ao"):
    ROW_OF[c], VOWEL_OF[c] = "わ", v
SMALL_Y = {"ゃ": "a", "ゅ": "u", "ょ": "o"}
ENDINGS = set("んくきつちうい")


def decompose_hangul(syllable: str) -> dict:
    code = ord(syllable) - 0xAC00
    if not 0 <= code < 11172:
        raise ValueError(f"한글 음절이 아님: {syllable!r}")
    return {"initial": INITIALS[code // 588], "medial": MEDIALS[code % 588 // 28], "final": FINALS[code % 28]}


def morae(kana: str) -> list[str]:
    out = []
    for c in kana:
        if c in SMALL_Y and out:
            out[-1] += c
        else:
            out.append(c)
    return out


def decompose_kana(kana: str) -> dict:
    ms = morae(kana)
    first = ms[0]
    glide = "y" if len(first) > 1 and first[-1] in SMALL_Y else ""
    vowel = SMALL_Y[first[-1]] if glide else VOWEL_OF.get(first[0], "")
    row = ROW_OF.get(first[0], "")
    if row == "や":
        glide = "y"
    last = ms[-1]
    ending = last if len(ms) >= 2 and last in ENDINGS else ""
    return {"morae": ms, "row": row, "vowel": vowel, "glide": glide, "ending": ending}
