"""파이프라인 ①: 상용한자 2,136자의 한자 정보를 모은다.

출처
- KANJIDIC2: 상용한자 범위(grade 1~6·8), 음독·훈독, 영어 뜻, 획수, 빈도, 한국 한자음(본음)
- Unihan: 신자체 → 정자체(kJapaneseOldVariant), 이체자(kZVariant·kSemanticVariant)
- kanji-data: JLPT 급수(jlpt_new, 비공식)
- libhangul hanja.txt: 한국어 훈
- tools/ko_hun_overrides.tsv: 위에서 찾지 못한 한국 한자음·훈 보충
"""

from __future__ import annotations

import csv
import gzip
import json
import re
import unicodedata
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

from lxml import etree

JOYO_GRADES = {1, 2, 3, 4, 5, 6, 8}  # 7은 없음, 8 = 교육한자 밖의 상용한자
HANGUL_SYLLABLE = re.compile(r"^[가-힣]$")
VARIANT_FIELDS = ("kJapaneseOldVariant", "kZVariant", "kSemanticVariant")


def _cp(token: str) -> str:
    """'U+5B78<kMatthews' → '學'"""
    return chr(int(token.split("<")[0][2:], 16))


def load_kanjidic(path: Path) -> dict[str, dict]:
    root = etree.parse(gzip.open(path)).getroot()
    out = {}
    for c in root.iter("character"):
        ch = c.findtext("literal")

        def readings(kind):
            return [r.text for r in c.iter("reading") if r.get("r_type") == kind]

        grade = c.findtext("misc/grade")
        freq = c.findtext("misc/freq")
        out[ch] = {
            "grade": int(grade) if grade else None,
            "strokes": int(c.findtext("misc/stroke_count")),
            "freq": int(freq) if freq else None,
            "on": readings("ja_on"),
            "kun": readings("ja_kun"),
            "ko": readings("korean_h"),
            "en": [m.text for m in c.iter("meaning") if m.get("m_lang") is None],
            "ucs_variants": [chr(int(v.text, 16)) for v in c.iter("variant") if v.get("var_type") == "ucs"],
        }
    return out


def load_unihan_variants(path: Path) -> dict[str, dict[str, list[str]]]:
    text = zipfile.ZipFile(path).read("Unihan_Variants.txt").decode("utf-8")
    out: dict[str, dict[str, list[str]]] = {}
    for line in text.splitlines():
        if not line.startswith("U+"):
            continue
        cp, field, value = line.split("\t")
        if field in VARIANT_FIELDS:
            out.setdefault(_cp(cp), {})[field] = [_cp(t) for t in value.split()]
    return out


# 2010년 이전 4~1급 → 새 N 급수. 새 목록에서 빠진 글자(分 등)를 채우는 데만 쓴다.
# 옛 2급은 N3·N2로 갈렸으므로 보수적으로 N2로 본다.
JLPT_OLD_TO_NEW = {4: 5, 3: 4, 2: 2, 1: 1}


def load_jlpt(path: Path) -> dict[str, int]:
    """{'学': 5, ...}  값은 N 급수 숫자(5 = N5). jlpt_new가 없으면 jlpt_old로 채운다."""
    data = json.loads(path.read_text(encoding="utf-8"))
    out = {}
    for ch, v in data.items():
        level = v.get("jlpt_new") or JLPT_OLD_TO_NEW.get(v.get("jlpt_old"))
        if level:
            out[ch] = level
    return out


def parse_hun(meaning: str) -> list[str]:
    """'물 갈라질 항, 항구 항, 뱃길 항' → ['물 갈라질', '항구', '뱃길']

    libhangul은 '훈 음' 형식이므로 마지막 한 음절(음)을 떼어 낸다.
    """
    out = []
    for part in meaning.split(","):
        words = part.split()
        if len(words) >= 2 and HANGUL_SYLLABLE.match(words[-1]):
            words = words[:-1]
        hun = " ".join(words).strip()
        if hun and hun not in out:
            out.append(hun)
    return out


def load_ko_hanja(path: Path) -> dict[str, list[tuple[str, list[str]]]]:
    """{'港': [('항', ['물 갈라질', '항구', '뱃길'])], ...}  한 글자 표제어만."""
    out: dict[str, list[tuple[str, list[str]]]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("#"):
            continue
        parts = line.split(":")
        if len(parts) == 3 and len(parts[1]) == 1 and parts[2]:
            out.setdefault(parts[1], []).append((parts[0], parse_hun(parts[2])))
    return out


def load_ko_word_counts(path: Path) -> dict[str, Counter]:
    """libhangul의 한자어 표제어(예: '의사:醫師:')에서 글자별 한국 한자음 사용 횟수를 센다.

    {'醫': Counter({'의': 376, '예': 1}), ...}
    """
    counts: dict[str, Counter] = defaultdict(Counter)
    for line in path.read_text(encoding="utf-8").splitlines():
        if line.startswith("#"):
            continue
        parts = line.split(":")
        if len(parts) < 2:
            continue
        hangul, hanja = parts[0], parts[1]
        if len(hanja) >= 2 and len(hangul) == len(hanja):
            for h, c in zip(hangul, hanja):
                counts[c][h] += 1
    return counts


def order_ko(candidates: list[str], chain: list[str], word_counts: dict[str, Counter]) -> list[str]:
    """한국어 한자어에서 가장 많이 쓰인 음을 맨 앞(대표음)에 둔다.

    KANJIDIC2의 korean_h 순서는 대표음 순이 아니다(医: 예·의). 일본어 음독은 보지 않는다.
    쓰임이 같거나 기록이 없으면 원래 순서를 지킨다.
    """
    if len(candidates) < 2:
        return candidates
    total = Counter()
    for v in chain:
        total.update(word_counts.get(v, {}))
    return sorted(candidates, key=lambda r: (-total[r], candidates.index(r)))


def load_overrides(path: Path) -> dict[str, dict]:
    """tools/ko_hun_overrides.tsv: char, ko(쉼표 구분), hun(쉼표 구분), status, note"""
    with path.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader((l for l in f if not l.startswith("#")), delimiter="\t")
        return {
            r["char"]: {
                "ko": [x.strip() for x in r["ko"].split(",") if x.strip()],
                "hun": [x.strip() for x in r["hun"].split(",") if x.strip()],
                "status": r["status"],
            }
            for r in rows
        }


def variant_chain(ch: str, kd: dict, unihan: dict) -> list[str]:
    """자신 → 정자체 → 이체자 순서의 후보 글자 목록(중복 없음)."""
    seen = [ch]
    fields = unihan.get(ch, {})
    for name in VARIANT_FIELDS:
        seen += fields.get(name, [])
    seen += kd.get(ch, {}).get("ucs_variants", [])
    return list(dict.fromkeys(seen))


def build_kanji(kd, unihan, jlpt, ko_hanja, word_counts, overrides) -> tuple[dict, dict]:
    """반환: (kanji 표, 리포트)"""
    joyo = sorted(ch for ch, v in kd.items() if v["grade"] in JOYO_GRADES)
    table = {}
    report = {k: [] for k in ("ko_from_variant", "rep_changed", "hun_from_variant", "from_override", "no_ko", "no_hun")}

    for ch in joyo:
        info = kd[ch]
        chain = variant_chain(ch, kd, unihan)
        old = unihan.get(ch, {}).get("kJapaneseOldVariant")

        # 한국 한자음 후보: 자신 + 정자체의 KANJIDIC2 값. 둘 다 없으면 다른 이체자에서.
        ko = list(dict.fromkeys(info["ko"] + [r for o in old or [] for r in kd.get(o, {}).get("ko", [])]))
        if not info["ko"]:
            ko = ko or next((kd[v]["ko"] for v in chain[1:] if v in kd and kd[v]["ko"]), [])
            if ko:
                report["ko_from_variant"].append(ch)
        ordered = order_ko(ko, chain, word_counts)
        if ko and ordered[0] != ko[0]:
            report["rep_changed"].append(f"{ch}({ko[0]}→{ordered[0]})")
        ko = ordered

        ov = overrides.get(ch)
        if ov:
            report["from_override"].append(ch)
            ko = ov["ko"] or ko

        # 훈: 대표음(ko[0])과 같은 음의 libhangul 항목
        hun = []
        if ko:
            for i, v in enumerate(chain):
                hun = next((h for r, h in ko_hanja.get(v, []) if r == ko[0] and h), [])
                if hun:
                    if i > 0:
                        report["hun_from_variant"].append(ch)
                    break

        if ov and ov["hun"]:
            hun = ov["hun"]

        if not ko:
            report["no_ko"].append(ch)
        if not hun:
            report["no_hun"].append(ch)

        table[ch] = {
            "ko": ko,
            "hun": hun,
            "on": info["on"],
            "kun": info["kun"],
            "en": info["en"],
            "jlpt": jlpt.get(ch),
            "strokes": info["strokes"],
            "freq": info["freq"],
            "grade": info["grade"],
            "trad": next((o for o in old or [] if unicodedata.normalize("NFC", o) != ch), None),
        }
    return table, report
