"""파이프라인 ②·③: 어휘 추출과 단어별 한자 읽기 분할, 한자 대표 음독 결정.

- 범위: 상용한자(+々)로만 된 2자 이상 JMdict 표제어 중 빈도 표시가 있는 단어 → 빈도순 상위 N개
- 분할: JmdictFurigana. 조각마다 [글자, 읽기, 바탕 음독|None]을 기록한다.
  바탕 음독은 그 조각이 어떤 음독에서 소리 변화(촉음화·연탁·반탁음화·연성)를 거쳐 나왔는지 나타낸다.
  숙자훈(今日 きょう)은 여러 글자가 한 조각이 되고 바탕 음독은 None이다.
"""

from __future__ import annotations

import gzip
import json
import re
from collections import Counter
from pathlib import Path

from lxml import etree

STRONG_PRI = {"news1", "ichi1", "spec1", "gai1"}
WEAK_PRI = {"news2", "ichi2", "spec2", "gai2"}
SKIP_KE_INF = {"iK", "oK", "rK", "sK"}  # 불규칙·옛·드문·검색 전용 표기
SKIP_RE_INF = {"ik", "ok", "rk", "sk"}
ITERATION_MARK = "々"

DAKUTEN = dict(zip("かきくけこさしすせそたちつてとはひふへほ", "がぎぐげござじずぜぞだぢづでどばびぶべぼ"))
HANDAKUTEN = dict(zip("はひふへほ", "ぱぴぷぺぽ"))
SOKUON_END = set("つちくき")
RENJO = dict(zip("あいうえお", "なにぬねの"))  # ん 뒤 모음 음절 → な행 (反応 はんのう)


def to_hiragana(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def rank_of(pri: list[str]) -> tuple[int, int]:
    """작을수록 자주 쓰는 단어. nfXX(신문 빈도 500단어 묶음)를 우선 쓰고, 없으면 표시 종류로 대신한다."""
    nf = [int(p[2:]) for p in pri if p.startswith("nf")]
    if nf:
        base = min(nf)
    elif STRONG_PRI & set(pri):
        base = 25
    elif WEAK_PRI & set(pri):
        base = 40
    else:
        base = 99
    return base, -len(pri)


def _entities(elem) -> list[str]:
    """resolve_entities=False로 읽은 <pos>&n;</pos>에서 'n'을 꺼낸다."""
    return re.findall(r"&([\w-]+);", etree.tostring(elem, encoding="unicode"))


def load_jmdict(path: Path, allowed: set[str]) -> tuple[list[dict], dict[str, set[str]]]:
    """반환: (후보 단어 목록, 표기 → 모든 정식 읽기)"""
    parser = etree.XMLParser(resolve_entities=False, huge_tree=True)
    root = etree.parse(gzip.open(path), parser).getroot()
    candidates, readings_by_keb = [], {}

    def ok_keb(keb):
        return len(keb) >= 2 and keb[0] != ITERATION_MARK and all(c in allowed or c == ITERATION_MARK for c in keb)

    for entry in root.iter("entry"):
        seq = int(entry.findtext("ent_seq"))
        kebs = []
        for k in entry.findall("k_ele"):
            keb = k.findtext("keb")
            inf = {x for e in k.findall("ke_inf") for x in _entities(e)}
            if ok_keb(keb) and not inf & SKIP_KE_INF:
                kebs.append((keb, [p.text for p in k.findall("ke_pri")]))
        if not kebs:
            continue

        rebs = []
        for r in entry.findall("r_ele"):
            if r.find("re_nokanji") is not None:
                continue
            inf = {x for e in r.findall("re_inf") for x in _entities(e)}
            if inf & SKIP_RE_INF:
                continue
            restr = {x.text for x in r.findall("re_restr")}
            rebs.append((r.findtext("reb"), restr, bool(r.findall("re_pri"))))

        def readings_for(keb):
            return [(reb, pri) for reb, restr, pri in rebs if not restr or keb in restr]

        for keb, _ in kebs:
            readings_by_keb.setdefault(keb, set()).update(reb for reb, _ in readings_for(keb))

        pri_kebs = [(keb, pri) for keb, pri in kebs if pri]
        if not pri_kebs:
            continue
        keb, pri = min(pri_kebs, key=lambda kp: rank_of(kp[1]))
        reads = readings_for(keb)
        if not reads:
            continue
        reading = next((reb for reb, has_pri in reads if has_pri), reads[0][0])

        senses = entry.findall("sense")
        en = ["; ".join(g.text for g in s.findall("gloss")[:3]) for s in senses[:3]]
        pos = _entities(senses[0].find("pos")) if senses and senses[0].find("pos") is not None else []
        candidates.append({"w": keb, "r": reading, "rank": rank_of(pri), "seq": seq, "en": en, "pos": pos})

    return candidates, readings_by_keb


def select_words(candidates: list[dict], limit: int) -> list[dict]:
    """같은 표기가 여러 표제어에 있으면 가장 자주 쓰는 것 하나만 남기고 빈도순 상위 limit개."""
    best: dict[str, dict] = {}
    for c in sorted(candidates, key=lambda c: (c["rank"], c["seq"])):
        best.setdefault(c["w"], c)
    return sorted(best.values(), key=lambda c: (c["rank"], c["seq"]))[:limit]


def load_furigana(path: Path, needed: set[tuple[str, str]]) -> dict[tuple[str, str], list[tuple[str, str]]]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    out = {}
    for item in data:
        key = (item["text"], item["reading"])
        if key in needed:
            out[key] = [(f["ruby"], f.get("rt") or f["ruby"]) for f in item["furigana"]]
    return out


def match_on(kana: str, ons: list[str], prev_kana: str | None) -> str | None:
    """조각 읽기가 어떤 음독(히라가나)에서 왔는지 찾는다. 없으면 None(훈독 등)."""
    for on in ons:
        if kana == on:
            return on
    for on in ons:
        if on[-1] in SOKUON_END and kana == on[:-1] + "っ":
            return on
        head, rest = on[0], on[1:]
        for changed in (DAKUTEN.get(head), HANDAKUTEN.get(head)):
            if changed and (kana == changed + rest or (on[-1] in SOKUON_END and kana == changed + rest[:-1] + "っ")):
                return on
        if prev_kana and prev_kana.endswith("ん") and head in RENJO and kana == RENJO[head] + rest:
            return on
    return None


def segment(word: str, reading: str, furigana: dict, kanji_on: dict[str, list[str]]):
    """[[글자, 읽기, 바탕 음독|None], ...] 또는 분할 자료가 없으면 None"""
    parts = furigana.get((word, reading))
    if not parts:
        return None
    seg, prev_char, prev_kana = [], None, None
    for ruby, rt in parts:
        char = prev_char if ruby == ITERATION_MARK else ruby
        base = match_on(rt, kanji_on.get(char, []), prev_kana) if len(ruby) == 1 else None
        seg.append([ruby, rt, base])
        prev_char, prev_kana = char, rt
    return seg


def word_jlpt(word: str, kanji_table: dict) -> int:
    """구성 한자 중 가장 어려운 급수(N 숫자가 가장 작은 값). 급수 밖 한자는 N1로 본다."""
    return min(kanji_table[c]["jlpt"] or 1 for c in word if c in kanji_table)


def build_words(candidates, readings_by_keb, furigana, kanji_table, limit):
    """반환: (단어 표, 한자별 대표 음독, 리포트)"""
    kanji_on = {ch: [to_hiragana(o) for o in v["on"]] for ch, v in kanji_table.items()}
    selected = select_words(candidates, limit)
    table, report = {}, {"no_seg": [], "jukujikun": 0}

    for rank, c in enumerate(selected, start=1):
        word, reading = c["w"], c["r"]
        seg = segment(word, reading, furigana, kanji_on)
        if seg is None:
            report["no_seg"].append(word)
        elif any(len(s[0]) > 1 for s in seg):
            report["jukujikun"] += 1
        table[word] = {
            "r": reading,
            "alt": sorted(readings_by_keb.get(word, set()) - {reading}),
            "seg": seg,
            "en": c["en"],
            "pos": c["pos"],
            "freq": rank,
            "jlpt": word_jlpt(word, kanji_table),
        }

    # 대표 음독: 그 한자가 음독으로 쓰인 단어 수가 가장 많은 음독. 동점이면 더 자주 쓰는 단어에 먼저 나온 음독.
    # (PRD 5.1의 "가장 자주 쓰는 단어 하나" 기준은 作業 하나 때문에 作이 さ가 되는 식으로 흔들려 바꿈)
    counts: dict[str, Counter] = {}
    first_seen: dict[tuple[str, str], int] = {}
    for word in table.values():  # freq 순서
        for ruby, _, base in word["seg"] or []:
            if base and ruby != ITERATION_MARK:
                counts.setdefault(ruby, Counter())[base] += 1
                first_seen.setdefault((ruby, base), word["freq"])
    rep = {ch: min(c, key=lambda b: (-c[b], first_seen[(ch, b)])) for ch, c in counts.items()}
    report["rep_from_words"] = len(rep)
    for ch, ons in kanji_on.items():
        if ch not in rep:
            rep[ch] = ons[0] if ons else None
    return table, rep, report
