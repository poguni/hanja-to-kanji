"""파이프라인 ④: 음부(성부) 가족 (PRD F5, 6.4절).

1. KanjiVG의 kvg:phon(음부 표시)을 바깥 구성 요소부터 차례로 모은다(港: 巷 → 共).
2. 음부 표시가 없으면 구성 요소 중 대표 음독이 그 한자와 같은 상용한자를 음부로 추정한다.
3. tools/phonetic_overrides.tsv로 더하거나 뺀다.
4. 각 한자는 상용한자 2자 이상이 모이는 첫 음부의 가족에 들어간다. 음부 글자가 상용한자면 그 글자도 가족이다.
"""

from __future__ import annotations

import csv
import gzip
import re
from collections import Counter
from pathlib import Path

from lxml import etree

NS = "{http://kanjivg.tagaini.net}"


MAX_DEPTH = 3


def _clean(p: str) -> str:
    """KanjiVG의 변형 표시('爰V')를 떼어 낸다."""
    return re.sub(r"[A-Za-z0-9]+$", "", p)


def load_kanjivg(path: Path) -> dict[str, dict]:
    """{'港': {'phon': ['巷'], 'parts': ['氵', '巷', '共', ...]}}  모든 글자(상용한자 밖 포함). 변형 자형은 건너뛴다."""
    root = etree.parse(gzip.open(path)).getroot()
    out = {}
    for kj in root:
        if not len(kj) or "-" in kj.get("id", ""):
            continue
        ch = kj[0].get(NS + "element")
        phon, parts = [], []
        for g in kj[0].iter("g"):
            el = g.get(NS + "element")
            if el and el != ch:
                parts.append(g.get(NS + "original") or el)
            p = _clean(g.get(NS + "phon") or "")
            if p and p != ch and p not in phon:
                phon.append(p)
        out[ch] = {"phon": phon, "parts": [p for p in dict.fromkeys(parts) if p != ch]}
    return out


def expand_chain(phon: list[str], kvg: dict) -> list[str]:
    """음부의 음부를 따라간다: 港 [巷] → [巷, 共]"""
    chain = list(phon)
    while chain and len(chain) < MAX_DEPTH:
        nxt = next((p for p in kvg.get(chain[-1], {}).get("phon", []) if p not in chain), None)
        if not nxt:
            break
        chain.append(nxt)
    return chain


def load_overrides(path: Path) -> dict[str, str | None]:
    """phonetic_overrides.tsv: char, phon(빈칸이면 가족에서 뺌), note"""
    with path.open(encoding="utf-8", newline="") as f:
        rows = csv.DictReader((l for l in f if not l.startswith("#")), delimiter="\t")
        return {r["char"]: (r["phon"] or None) for r in rows}


def phon_chains(kvg: dict, kanji_table: dict, overrides: dict) -> tuple[dict[str, list[str]], dict]:
    """한자별 음부 후보 목록(바깥 → 안쪽)과 리포트."""
    chains, report = {}, {"kvg": 0, "estimated": [], "override": []}
    for ch, v in kanji_table.items():
        if ch in overrides:
            chains[ch] = [overrides[ch]] if overrides[ch] else []
            report["override"].append(ch)
            continue
        info = kvg.get(ch, {"phon": [], "parts": []})
        if info["phon"]:
            chains[ch] = expand_chain(info["phon"], kvg)
            report["kvg"] += 1
            continue
        rep = v["rep"]
        guess = [p for p in info["parts"] if p in kanji_table and rep and kanji_table[p]["rep"] == rep]
        chains[ch] = guess[:1]
        if guess:
            report["estimated"].append(f"{ch}←{guess[0]}")
    return chains, report


def build_families(kanji_table: dict, chains: dict[str, list[str]]) -> tuple[dict, dict[str, str]]:
    """반환: (가족 표, 한자 → 가족 음부)"""
    # 음부별로 그 음부를 후보로 가진 상용한자 수(음부 글자 자신이 상용한자면 1 더함)
    size = Counter(p for chain in chains.values() for p in chain)
    for p in list(size):
        if p in kanji_table:
            size[p] += 1

    fam_of = {}
    for ch, chain in chains.items():
        key = next((p for p in chain if size[p] >= 2), None)
        if key:
            fam_of[ch] = key
    for key in set(fam_of.values()):
        if key in kanji_table and key not in fam_of:
            fam_of[key] = key

    members: dict[str, list[str]] = {}
    for ch, key in fam_of.items():
        members.setdefault(key, []).append(ch)

    families = {}
    for key, ms in sorted(members.items()):
        if len(ms) < 2:
            for ch in ms:
                del fam_of[ch]
            continue
        ms.sort(key=lambda c: (kanji_table[c]["freq"] or 9999, c))
        reps = Counter(kanji_table[c]["rep"] for c in ms if kanji_table[c]["rep"])
        top, n = reps.most_common(1)[0] if reps else (None, 0)
        families[key] = {"members": ms, "rep": top, "match": round(n / len(ms), 2)}
    return families, fam_of


def render_report(families: dict, kanji_table: dict, chains: dict, creport: dict) -> str:
    keisei = [ch for ch, c in chains.items() if c]
    in_fam = [ch for ch in keisei if any(ch in f["members"] for f in families.values())]
    lines = [
        "# 음부 가족 리포트",
        "",
        "`python tools/build_data.py`가 생성한다.",
        "",
        f"- 가족 {len(families)}개, 소속 한자 {sum(len(f['members']) for f in families.values())}자",
        f"- 형성자(음부 표시 또는 추정이 있는 한자) {len(keisei)}자 중 가족 소속 {len(in_fam)}자 ({len(in_fam) / len(keisei):.0%})",
        f"- 음부 출처: KanjiVG {creport['kvg']}자, 추정 {len(creport['estimated'])}자, 보정표 {len(creport['override'])}자",
        f"- 추정: {' '.join(creport['estimated'])}",
        "",
        "## 가족 목록 (일치율 낮은 순)",
        "",
        "| 음부 | 대표 음독 | 일치율 | 구성원(한국 한자음/대표 음독) |",
        "|---|---|---|---|",
    ]
    for key, f in sorted(families.items(), key=lambda kv: (kv[1]["match"], kv[0])):
        ms = " ".join(f"{c}({(kanji_table[c]['ko'] or ['-'])[0]}/{kanji_table[c]['rep'] or '-'})" for c in f["members"])
        lines.append(f"| {key} | {f['rep'] or '-'} | {f['match']:.0%} | {ms} |")
    return "\n".join(lines) + "\n"
