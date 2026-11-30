"""M0-2 한자 데이터 검증.

- 앞부분: 파이프라인 함수 단위 테스트(원본 파일 없이 실행)
- 뒷부분: 생성된 data/kanji.json 검사(구현 계획 M0-2 검증 기준)
"""

import json
from collections import Counter
from pathlib import Path

import pytest

from pipeline import kanji

KANJI_JSON = Path(__file__).resolve().parents[2] / "data" / "kanji.json"

# 일본에서 만든 한자(국자)는 음독이나 한국 한자음이 없을 수 있다.
NO_ON = set("込峠栃匂畑枠")
NO_KO = set("枠")


# ---- 함수 단위 ----

def test_parse_hun_strips_trailing_reading():
    assert kanji.parse_hun("물 갈라질 항, 항구 항, 뱃길 항") == ["물 갈라질", "항구", "뱃길"]
    assert kanji.parse_hun("배울 학") == ["배울"]


def test_parse_hun_drops_duplicates():
    assert kanji.parse_hun("계집 녀, 시집보낼 녀, 계집 녀") == ["계집", "시집보낼"]


def test_order_ko_uses_korean_word_frequency():
    counts = {"醫": Counter({"의": 376, "예": 1})}
    assert kanji.order_ko(["예", "의"], ["医", "醫"], counts) == ["의", "예"]


def test_order_ko_keeps_original_order_without_evidence():
    assert kanji.order_ko(["항", "강"], ["港"], {}) == ["항", "강"]


def test_variant_chain_puts_self_first_and_dedupes():
    unihan = {"学": {"kJapaneseOldVariant": ["學"], "kZVariant": ["學"]}}
    assert kanji.variant_chain("学", {}, unihan) == ["学", "學"]


def test_override_rep_reading_drives_hun_lookup():
    kd = {"著": {"grade": 6, "strokes": 11, "freq": 1, "on": ["チョ"], "kun": [], "ko": ["저", "착"], "en": [], "ucs_variants": []}}
    ko_hanja = {"著": [("저", ["나타날"]), ("착", ["붙을"])]}
    counts = {"著": Counter({"착": 10, "저": 1})}
    overrides = {"著": {"ko": ["저", "착"], "hun": [], "status": "draft"}}
    table, _ = kanji.build_kanji(kd, {}, {}, ko_hanja, counts, overrides)
    assert table["著"]["ko"][0] == "저"
    assert table["著"]["hun"] == ["나타날"]


# ---- 생성 데이터 ----

@pytest.fixture(scope="module")
def table():
    if not KANJI_JSON.exists():
        pytest.skip("data/kanji.json 없음: python tools/build_data.py 먼저 실행")
    return json.loads(KANJI_JSON.read_text(encoding="utf-8"))["k"]


def test_joyo_count(table):
    assert len(table) == 2136


def test_every_kanji_has_on_reading_except_kokuji(table):
    missing = {ch for ch, v in table.items() if not v["on"]}
    assert missing == NO_ON


def test_every_kanji_has_korean_reading_except_kokuji(table):
    missing = {ch for ch, v in table.items() if not v["ko"]}
    assert missing == NO_KO


def test_every_kanji_with_korean_reading_has_hun(table):
    missing = {ch for ch, v in table.items() if v["ko"] and not v["hun"]}
    assert missing == set()


@pytest.mark.parametrize(
    "ch, ko, on, trad",
    [
        ("港", "항", "コウ", None),
        ("学", "학", "ガク", "學"),
        ("力", "력", "リョク", None),  # 두음법칙 적용 전 본음
        ("年", "년", "ネン", None),
        ("医", "의", "イ", "醫"),  # KANJIDIC2 순서(예·의)를 바로잡음
        ("気", "기", "キ", "氣"),
        ("広", "광", "コウ", "廣"),
        ("著", "저", "チョ", None),  # 보충표
    ],
)
def test_samples(table, ch, ko, on, trad):
    v = table[ch]
    assert v["ko"][0] == ko
    assert on in v["on"]
    assert v["trad"] == trad


def test_sample_hun(table):
    assert table["学"]["hun"] == ["배울"]
    assert "항구" in table["港"]["hun"]


def test_trad_is_a_visibly_different_character(table):
    import unicodedata

    same = [ch for ch, v in table.items() if v["trad"] and unicodedata.normalize("NFC", v["trad"]) == ch]
    assert same == []


def test_jlpt_levels_are_n5_to_n1_or_null(table):
    levels = Counter(v["jlpt"] for v in table.values())
    assert set(levels) <= {1, 2, 3, 4, 5, None}
    assert levels[5] >= 70  # N5 한자는 80자 안팎
