"""M0-3 어휘와 읽기 분할 검증.

- 앞부분: 파이프라인 함수 단위 테스트(원본 파일 없이 실행)
- 뒷부분: 생성된 data/words.json·kanji.json 검사(구현 계획 M0-3 검증 기준)
"""

import json
from pathlib import Path

import pytest

from pipeline import words

DATA = Path(__file__).resolve().parents[2] / "data"


# ---- 함수 단위 ----

def test_to_hiragana():
    assert words.to_hiragana("ガッコウ") == "がっこう"


@pytest.mark.parametrize(
    "kana, ons, prev, expected",
    [
        ("こう", ["こう"], None, "こう"),        # 그대로
        ("がっ", ["がく"], None, "がく"),        # 촉음화 学校
        ("いっ", ["いち", "いつ"], None, "いち"),  # 촉음화 一回
        ("ぴょう", ["ひょう"], "はっ", "ひょう"),  # 반탁음화 発表
        ("ぼん", ["ほん"], "さん", "ほん"),       # 연탁 三本
        ("のう", ["おう"], "はん", "おう"),       # 연성 反応
        ("まえ", ["ぜん"], None, None),          # 훈독
    ],
)
def test_match_on(kana, ons, prev, expected):
    assert words.match_on(kana, ons, prev) == expected


def test_renjo_needs_preceding_n():
    assert words.match_on("のう", ["おう"], "か") is None


def test_rank_prefers_nf_then_strong_tags():
    assert words.rank_of(["nf01"]) < words.rank_of(["ichi1"]) < words.rank_of(["news2"])


def test_select_words_keeps_most_frequent_homograph():
    cands = [
        {"w": "大事", "r": "おおごと", "rank": (30, -1), "seq": 2},
        {"w": "大事", "r": "だいじ", "rank": (5, -2), "seq": 1},
        {"w": "空港", "r": "くうこう", "rank": (10, -2), "seq": 3},
    ]
    picked = words.select_words(cands, limit=10)
    assert [(c["w"], c["r"]) for c in picked] == [("大事", "だいじ"), ("空港", "くうこう")]


def test_segment_resolves_iteration_mark():
    furi = {("人々", "ひとびと"): [("人", "ひと"), ("々", "びと")]}
    seg = words.segment("人々", "ひとびと", furi, {"人": ["じん", "にん"]})
    assert seg == [["人", "ひと", None], ["々", "びと", None]]


# ---- 생성 데이터 ----

@pytest.fixture(scope="module")
def data():
    if not (DATA / "words.json").exists():
        pytest.skip("data/words.json 없음: python tools/build_data.py 먼저 실행")
    w = json.loads((DATA / "words.json").read_text(encoding="utf-8"))["w"]
    k = json.loads((DATA / "kanji.json").read_text(encoding="utf-8"))["k"]
    return w, k


def test_word_count(data):
    w, _ = data
    assert 7500 <= len(w) <= 8500


def test_words_are_joyo_kanji_only_and_two_or_more_chars(data):
    w, k = data
    bad = [x for x in w if len(x) < 2 or any(c not in k and c != "々" for c in x)]
    assert bad == []


def test_segmentation_rate_at_least_95_percent(data):
    w, _ = data
    ok = sum(1 for v in w.values() if v["seg"])
    assert ok / len(w) >= 0.95


def test_segments_concatenate_to_word_and_reading(data):
    w, _ = data
    bad = [
        x for x, v in w.items()
        if v["seg"] and ("".join(s[0] for s in v["seg"]) != x or "".join(s[1] for s in v["seg"]) != v["r"])
    ]
    assert bad == []


def test_freq_is_unique_rank(data):
    w, _ = data
    assert sorted(v["freq"] for v in w.values()) == list(range(1, len(w) + 1))


@pytest.mark.parametrize(
    "word, reading, seg",
    [
        ("学校", "がっこう", [["学", "がっ", "がく"], ["校", "こう", "こう"]]),
        ("空港", "くうこう", [["空", "くう", "くう"], ["港", "こう", "こう"]]),
        ("一回", "いっかい", [["一", "いっ", "いち"], ["回", "かい", "かい"]]),
        ("発表", "はっぴょう", [["発", "はっ", "はつ"], ["表", "ぴょう", "ひょう"]]),
        ("今日", "きょう", [["今日", "きょう", None]]),  # 숙자훈
    ],
)
def test_sample_segments(data, word, reading, seg):
    w, _ = data
    assert w[word]["r"] == reading
    assert w[word]["seg"] == seg


def test_alt_readings_recorded_for_distractor_exclusion(data):
    w, _ = data
    assert w["十分"]["r"] == "じゅうぶん"
    assert "じっぷん" in w["十分"]["alt"]


@pytest.mark.parametrize("ch, rep", [("学", "がく"), ("港", "こう"), ("生", "せい"), ("十", "じゅう"), ("一", "いち"), ("京", "きょう")])
def test_kanji_representative_on_reading(data, ch, rep):
    _, k = data
    assert k[ch]["rep"] == rep


def test_basic_kanji_have_jlpt_level(data):
    _, k = data
    assert k["分"]["jlpt"] == 5  # kanji-data의 jlpt_new 누락을 jlpt_old로 보충


def test_word_jlpt_is_hardest_kanji_level(data):
    w, _ = data
    assert w["十分"]["jlpt"] == 5
    assert w["学校"]["jlpt"] == 5
