"""파이프라인 ⑦: 한국어 단어 뜻 병합과 한국어 한자음 읽기.

- tools/ko_meanings.tsv: word, reading, en, ko, status(draft | ok)
  ko 칸의 '='는 "한국 한자음으로 읽은 말과 같다"는 뜻이다(空港 → 공항).
- 한국 한자음 읽기는 각 한자의 대표음(ko[0])을 잇고 두음법칙을 적용한다.
"""

from __future__ import annotations

import csv
from pathlib import Path

from pipeline.phonology import INITIALS, MEDIALS, FINALS, decompose_hangul

Y_MEDIALS = set("ㅑㅕㅖㅛㅠㅣ")


def compose(initial: str, medial: str, final: str) -> str:
    return chr(0xAC00 + (INITIALS.index(initial) * 21 + MEDIALS.index(medial)) * 28 + FINALS.index(final))


def apply_dueum(syllables: list[str]) -> list[str]:
    """두음법칙: 첫 음절 ㄹ→ㄴ/ㅇ, ㄴ→ㅇ(ㅣ·ㅑ계 모음 앞), 모음·ㄴ 받침 뒤 렬·률 → 열·율."""
    out = list(syllables)
    if out:
        f = decompose_hangul(out[0])
        if f["initial"] == "ㄹ":
            out[0] = compose("ㅇ" if f["medial"] in Y_MEDIALS else "ㄴ", f["medial"], f["final"])
        elif f["initial"] == "ㄴ" and f["medial"] in Y_MEDIALS:
            out[0] = compose("ㅇ", f["medial"], f["final"])
    for i in range(1, len(out)):
        if out[i] in ("렬", "률") and decompose_hangul(out[i - 1])["final"] in ("", "ㄴ"):
            out[i] = "열" if out[i] == "렬" else "율"
    return out


def sino_reading(word: str, kanji_table: dict) -> str | None:
    """空港 → '공항', 人々 → '인인'. 한국 한자음이 없는 글자가 있으면 None."""
    syl, prev = [], None
    for c in word:
        ch = prev if c == "々" else c
        ko = kanji_table.get(ch, {}).get("ko")
        if not ko:
            return None
        syl.append(ko[0])
        prev = ch
    return "".join(apply_dueum(syl))


def load_meanings(path: Path) -> dict[str, dict]:
    if not path.exists():
        return {}
    with path.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader((l for l in f if not l.startswith("#")), delimiter="\t")
        return {r["word"]: {"ko": r["ko"], "status": r["status"]} for r in rows if r["ko"]}


def resolve(ko: str, word: str, kanji_table: dict) -> str:
    return sino_reading(word, kanji_table) if ko == "=" else ko


FF_TYPES = {"diff", "broad", "nuance", "nokr"}


def load_falsefriends(path: Path) -> list[dict]:
    """tools/falsefriends.tsv → [{w, r, type, ja, koFalse, risk, ex, exKo, st}]"""
    with path.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader((l for l in f if not l.startswith("#")), delimiter="\t")
        out = []
        for r in rows:
            if r["type"] not in FF_TYPES:
                raise ValueError(f"주의 어휘 분류 오류: {r['word']} {r['type']}")
            out.append({
                "w": r["word"], "r": r["reading"], "type": r["type"], "ja": r["ja"], "koFalse": r["koFalse"],
                "risk": int(r["risk"]), "ex": r["ex"], "exKo": r["exKo"], "st": r["status"],
            })
    return out
