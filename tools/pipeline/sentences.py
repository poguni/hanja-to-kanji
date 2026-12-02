"""파이프라인 ⑦: Tatoeba 예문 고르기 (PRD F14, 구현 계획 M0-6).

jpn_indices.csv의 B-line(문장에 쓰인 JMdict 표제어 목록)으로 단어가 실제로 들어간 문장을 찾는다.
단어마다 최대 2문장: 한국어 번역 있음 → Tatoeba 검증 표시(~) → 짧은 문장 → 문장 ID 순.
"""

from __future__ import annotations

import bz2
import io
import json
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


# ---- 예문 후리가나 (PRD F14, 구현 계획 M4-4) ----
SURFACE = re.compile(r"\{([^}]*)\}")
KATA = re.compile(r"[ァ-ヺ]")


def load_furigana_all(path: Path) -> dict[str, list[tuple[str, list[tuple[str, str]]]]]:
    """JmdictFurigana 전체: 표기 → [(읽기, [(글자, 읽기)])] (JMdict 순서)"""
    out: dict[str, list] = {}
    for item in json.loads(path.read_text(encoding="utf-8-sig")):
        out.setdefault(item["text"], []).append((item["reading"], [(f["ruby"], f.get("rt") or f["ruby"]) for f in item["furigana"]]))
    return out


def _parts_for(head: str, reading: str | None, words: dict, furigana: dict):
    """표제어의 조각 읽기. 읽기 우선순위: B-line의 (읽기) → 단어 목록의 읽기 → JmdictFurigana 첫 히라가나 읽기"""
    options = furigana.get(head, [])
    want = reading or (words[head]["r"] if head in words else None)
    if want:
        for r, parts in options:
            if r == want:
                return parts
        return None
    hira = [parts for r, parts in options if not KATA.search(r)]
    return hira[0] if hira else None


def ruby_tokens(text: str, bline: str, words: dict, furigana: dict) -> list:
    """문장 → ['は', ['安', 'あん'], ['全', 'ぜん'], 'に', ...]. 한자가 든 조각에만 읽기를 붙인다.
    표제어 조각을 문장 속 실제 형태({활용형})의 앞에서부터 맞춰 보고, 맞지 않는 나머지(활용 어미)는 읽기 없이 둔다."""
    pieces: list = []
    cursor = 0
    for token in bline.split():
        m = TOKEN.match(token)
        if not m:
            continue
        head, reading = m.group(1), m.group(2)
        s = SURFACE.search(token)
        surface = s.group(1) if s else head
        if not KANJI.search(surface):
            continue
        at = text.find(surface, cursor)
        parts = _parts_for(head, reading, words, furigana)
        if at < 0 or not parts:
            continue
        if at > cursor:
            pieces.append(text[cursor:at])
        pos = 0
        for ruby, rt in parts:
            if not surface.startswith(ruby, pos):
                break
            pieces.append([ruby, rt] if KANJI.search(ruby) else ruby)
            pos += len(ruby)
        if pos < len(surface):
            pieces.append(surface[pos:])
        cursor = at + len(surface)
    if cursor < len(text):
        pieces.append(text[cursor:])
    # 이웃한 읽기 없는 글자는 하나로
    out: list = []
    for p in pieces:
        if isinstance(p, str) and out and isinstance(out[-1], str):
            out[-1] += p
        else:
            out.append(p)
    return out


def encode_ruby(pieces: list) -> str:
    """['は', ['安', 'あん']] → 'は[安|あん]' (예문에 [ ] | 가 없음을 확인하고 쓴다)"""
    return "".join(p if isinstance(p, str) else f"[{p[0]}|{p[1]}]" for p in pieces)


RUBY = re.compile(r"\[([^|\]]+)\|[^\]]+\]")


def plain_text(ru: str) -> str:
    """'[安|あん][全|ぜん]な' → '安全な'"""
    return RUBY.sub(r"\1", ru)


def add_ruby(table: dict, indices, words: dict, furigana: dict) -> dict:
    """예문의 'ja'를 'ru'(후리가나: '[君|きみ]は[自|じ][分|ぶん]の…')로 바꾼다(글자만 남기면 원문, plain_text).
    반환: 한자 글자 중 읽기가 붙은 비율 보고"""
    blines = {sid: bline for sid, bline in indices}
    total = covered = 0
    for items in table.values():
        for item in items:
            assert not any(c in item["ja"] for c in "[]|"), item
            ru = ruby_tokens(item["ja"], blines.get(item["id"], ""), words, furigana)
            assert "".join(p if isinstance(p, str) else p[0] for p in ru) == item["ja"], item
            text = item.pop("ja")
            item["ru"] = encode_ruby(ru)
            total += len(KANJI.findall(text))
            covered += sum(len(KANJI.findall(p[0])) for p in ru if not isinstance(p, str))
    return {"kanji": total, "covered": covered}
