"""파이프라인 ⑦: Tatoeba 예문 고르기 (PRD F14, 구현 계획 M0-6).

jpn_indices.csv의 B-line(문장에 쓰인 JMdict 표제어 목록)으로 단어가 실제로 들어간 문장을 찾는다.
단어마다 최대 2문장: 한국어 번역 있음 → Tatoeba 검증 표시(~) → 짧은 문장 → 문장 ID 순.
"""

from __future__ import annotations

import bz2
import io
import re
import tarfile
from pathlib import Path

PER_WORD = 2
MIN_LEN, MAX_LEN = 5, 40
NEAR_DUP = 6
TOKEN = re.compile(r"^([^(\[{~#|]+)(?:\(([^)#][^)]*)\))?")  # '(#2028930)'은 JMdict 번호라 읽기가 아님
KANJI = re.compile(r"[㐀-鿿\U00020000-\U0002ffff]")
LATIN = re.compile(r"[A-Za-z0-9Ａ-Ｚａ-ｚ０-９]")


def _read_tsv_bz2(path: Path):
    with bz2.open(path, "rt", encoding="utf-8") as f:
        for line in f:
            yield line.rstrip("\n").split("\t")


def load_sentences(path: Path) -> dict[int, str]:
    return {int(row[0]): row[2] for row in _read_tsv_bz2(path) if len(row) >= 3}


def load_links(path: Path) -> dict[int, int]:
    """일본어 문장 ID → 첫 한국어 문장 ID"""
    out = {}
    for row in _read_tsv_bz2(path):
        out.setdefault(int(row[0]), int(row[1]))
    return out


def load_indices(path: Path) -> list[tuple[int, str]]:
    with tarfile.open(path) as tar:
        member = next(m for m in tar.getmembers() if m.name.endswith(".csv"))
        text = io.TextIOWrapper(tar.extractfile(member), encoding="utf-8").read()
    out = []
    for line in text.splitlines():
        parts = line.split("\t")
        if len(parts) == 3:
            out.append((int(parts[0]), parts[2]))
    return out


def parse_bline(bline: str) -> list[tuple[str, str | None, bool]]:
    """'空港 便(びん)[01] 数~' → [('空港', None, False), ('便', 'びん', False), ('数', None, True)]"""
    out = []
    for token in bline.split():
        m = TOKEN.match(token)
        if m:
            out.append((m.group(1), m.group(2), "~" in token))
    return out


def usable(text: str, allowed_kanji: set[str]) -> bool:
    if not MIN_LEN <= len(text) <= MAX_LEN or LATIN.search(text):
        return False
    return all(c in allowed_kanji or c == "々" for c in KANJI.findall(text))


def pick_sentences(words: dict, indices, jpn: dict[int, str], kor: dict[int, str], links: dict[int, int], allowed_kanji: set[str]) -> dict:
    """{'空港': [{'id': 1, 'ja': '...', 'ko': '...'|None}, ...]}"""
    candidates: dict[str, dict[int, bool]] = {}
    for sid, bline in indices:
        text = jpn.get(sid)
        if not text or not usable(text, allowed_kanji):
            continue
        for head, reading, good in parse_bline(bline):
            w = words.get(head)
            # 단어가 한자 그대로 문장에 있어야 한다(가나로만 쓴 문장 제외)
            if w and head in text and (reading is None or reading == w["r"]):
                prev = candidates.setdefault(head, {}).get(sid, False)
                candidates[head][sid] = prev or good

    out = {}
    for word, sids in candidates.items():
        def key(sid):
            has_ko = sid in links and links[sid] in kor
            return (not has_ko, not sids[sid], len(jpn[sid]), sid)

        chosen = []
        for sid in sorted(sids, key=key):
            # 앞부분이 같은 거의 같은 문장('今日は日曜日だ。'·'今日は日曜日だよ。')은 하나만
            if all(jpn[sid][:NEAR_DUP] != jpn[c][:NEAR_DUP] for c in chosen):
                chosen.append(sid)
            if len(chosen) == PER_WORD:
                break
        out[word] = [{"id": sid, "ja": jpn[sid], "ko": kor.get(links.get(sid))} for sid in chosen]
    return dict(sorted(out.items(), key=lambda kv: words[kv[0]]["freq"]))
