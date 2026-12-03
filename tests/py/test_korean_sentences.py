"""M0-6 한국어 뜻·주의 어휘·예문 검증."""

import gzip
import json
import re
from pathlib import Path

import pytest

from pipeline import korean, sentences

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"
KANJI_RE = re.compile(r"[㐀-鿿]")


# ---- 함수 단위 ----

@pytest.mark.parametrize(
    "syl, expected",
    [
        (["력", "량"], ["역", "량"]),  # 첫 음절 ㄹ + ㅕ → ㅇ
        (["로", "동"], ["노", "동"]),  # 첫 음절 ㄹ + ㅗ → ㄴ
        (["녀", "성"], ["여", "성"]),  # 첫 음절 ㄴ + ㅕ → ㅇ
        (["비", "률"], ["비", "율"]),  # 모음 뒤 률 → 율
        (["선", "률"], ["선", "율"]),  # ㄴ 받침 뒤 률 → 율
        (["확", "률"], ["확", "률"]),  # 그 밖에는 그대로
    ],
)
def test_apply_dueum(syl, expected):
    assert korean.apply_dueum(syl) == expected


def test_sino_reading_uses_representative_korean_reading():
    table = {"空": {"ko": ["공"]}, "港": {"ko": ["항", "강"]}, "人": {"ko": ["인"]}}
    assert korean.sino_reading("空港", table) == "공항"
    assert korean.sino_reading("人々", table) == "인인"
    assert korean.sino_reading("空X", table) is None


def test_parse_bline():
    assert sentences.parse_bline("空港 便(びん)[01] 数~ が(#2028930)") == [
        ("空港", None, False), ("便", "びん", False), ("数", None, True), ("が", None, False),
    ]


def test_usable_filters_length_latin_and_non_joyo():
    allowed = set("空港私今")
    assert sentences.usable("私は今空港にいます。", allowed)
    assert not sentences.usable("空港", allowed)  # 너무 짧음
    assert not sentences.usable("私は今ABC空港にいます。", allowed)
    assert not sentences.usable("私は今羽田空港にいます。", allowed)  # 羽·田 아님


WORDS = {"空港": {"r": "くうこう", "freq": 1}}
JPN = {
    1: "空港はとても大きくて広いです。",
    2: "空港に行きます。",
    3: "空港に行きますよ。",       # 2와 앞부분이 같음
    4: "くうこうに行きます。",      # 단어를 가나로만 씀
    5: "空港で友達に会いました。",
}
INDICES = [(1, "空港"), (2, "空港"), (3, "空港~"), (4, "空港"), (5, "空港")]
ALLOWED = set("空港大広行友達会")


def test_pick_prefers_korean_translation_first():
    kor, links = {100: "공항은 아주 크고 넓어요."}, {1: 100}
    picked = sentences.pick_sentences(WORDS, INDICES, JPN, kor, links, ALLOWED)["空港"]
    assert picked[0] == {"id": 1, "ja": JPN[1], "ko": "공항은 아주 크고 넓어요."}


def test_pick_prefers_verified_then_short_and_skips_kana_only_and_near_duplicates():
    picked = sentences.pick_sentences(WORDS, INDICES, JPN, {}, {}, ALLOWED)["空港"]
    # 3(검증 표시) → 2는 3과 거의 같아 건너뜀 → 5(1보다 짧음). 4는 가나로만 써서 후보가 아님
    assert [p["id"] for p in picked] == [3, 5]


# ---- 생성 데이터 ----

@pytest.fixture(scope="module")
def data():
    if not (DATA / "sentences.json").exists():
        pytest.skip("data/*.json 없음: python tools/build_data.py 먼저 실행")
    load = lambda n: json.loads((DATA / f"{n}.json").read_text(encoding="utf-8"))
    return load("words")["w"], load("falsefriends")["f"], load("sentences")["s"], load("kanji")["k"]


def test_top_3000_words_have_korean_meaning(data):
    w, *_ = data
    top = sorted(w.items(), key=lambda kv: kv[1]["freq"])[:3000]
    assert all(v["ko"] and v["koSt"] in ("draft", "ok") for _, v in top)


@pytest.mark.parametrize("word, ko", [("空港", "공항"), ("学校", "학교"), ("仕事", "일, 업무"), ("率直", "솔직")])
def test_sample_meanings(data, word, ko):
    w, *_ = data
    assert w[word]["ko"] == ko


def test_falsefriends_at_least_50_with_false_meaning_and_example(data):
    _, ff, _, k = data
    assert len(ff) >= 50
    for f in ff:
        assert f["koFalse"] and f["ex"] and f["exKo"], f["w"]
        assert 1 <= f["risk"] <= 3
        assert f["w"] in f["ex"], f["w"]  # 예문에 그 단어가 들어 있음
        assert all(c in k for c in KANJI_RE.findall(f["ex"])), f["w"]  # 예문 한자는 상용한자


def test_risk3_falsefriends_all_have_sentence_quiz(data):
    """F16 수용 기준: 위험도 ★3 항목은 모두 착각 문장 문제가 1개 이상"""
    _, ff, _, k = data
    risk3 = [f for f in ff if f["risk"] == 3]
    assert risk3
    assert all(f["q"] for f in risk3), [f["w"] for f in risk3 if not f["q"]]
    for f in ff:
        for q in f["q"]:
            choices = [q["ok"], q["lit"], *q["o"]]
            assert f["w"] in q["s"], f["w"]  # 문장에 그 단어
            assert len(q["o"]) == 2 and len(set(choices)) == 4 and all(choices), f["w"]  # 보기 4개(직역 뜻 1 + 오답 2)
            assert all(c in k for c in KANJI_RE.findall(q["s"])), f["w"]  # 문장 한자는 상용한자


def test_falsefriend_quiz_loader_rejects_bad_rows(tmp_path):
    head = "word\tsentence\tok\tliteral\tother1\tother2\tstatus\n"
    bad = {
        "주의 어휘에 없는": "学校\t学校へ行く。\t학교에 간다.\t직역\t가\t나\tdraft\n",
        "문장에 단어가 없음": "結構\tお茶です。\t됐어요.\t결구\t가\t나\tdraft\n",
        "겹침": "結構\tお茶は結構です。\t됐어요.\t됐어요.\t가\t나\tdraft\n",
    }
    for msg, row in bad.items():
        path = tmp_path / "q.tsv"
        path.write_text(head + row, encoding="utf-8")
        with pytest.raises(ValueError, match=msg):
            korean.load_falsefriend_quiz(path, {"結構"})


def test_falsefriend_flag_on_words(data):
    w, ff, *_ = data
    flagged = {x for x, v in w.items() if v["ff"]}
    assert flagged == {f["w"] for f in ff if f["inWords"]}
    assert w["結構"]["ff"] and w["大丈夫"]["ff"]


def test_sentences_contain_word_in_kanji_and_at_most_two(data):
    w, _, s, k = data
    for word, items in s.items():
        assert 1 <= len(items) <= 2
        for it in items:
            text = sentences.plain_text(it["ru"])
            assert word in text
            assert all(c in k for c in KANJI_RE.findall(text))


# ---- 예문 후리가나 (F14, M4-4) ----

FURIGANA = {
    "君": [("きみ", [("君", "きみ")]), ("くん", [("君", "くん")])],
    "自分": [("じぶん", [("自", "じ"), ("分", "ぶん")])],
    "安全": [("あんぜん", [("安", "あん"), ("全", "ぜん")]), ("あんせん", [("安", "あん"), ("全", "せん")])],
    "気を配る": [("きをくばる", [("気", "き"), ("を", "を"), ("配", "くば"), ("る", "る")])],
    "今日": [("きょう", [("今日", "きょう")]), ("こんにち", [("今", "こん"), ("日", "にち")])],
}


def test_ruby_tokens_follow_bline_reading_and_surface_form():
    text = "君は自分の安全にもっと気を配るべきだ。"
    bline = "君(きみ)[01] は 自分[01] の 安全[01]{安全に}~ もっと 気を配る 可き{べき} だ"
    ru = sentences.ruby_tokens(text, bline, {}, FURIGANA)
    assert sentences.encode_ruby(ru) == "[君|きみ]は[自|じ][分|ぶん]の[安|あん][全|ぜん]にもっと[気|き]を[配|くば]るべきだ。"
    assert sentences.plain_text(sentences.encode_ruby(ru)) == text


def test_ruby_reading_from_word_list_then_first_hiragana():
    # 단어 목록에 있으면 그 읽기, 없으면 JmdictFurigana의 첫 읽기(숙자훈 今日 きょう는 두 글자에 한 읽기)
    assert sentences.ruby_tokens("今日は", "今日 は", {"今日": {"r": "こんにち"}}, FURIGANA) == [["今", "こん"], ["日", "にち"], "は"]
    assert sentences.ruby_tokens("今日は", "今日 は", {}, FURIGANA) == [["今日", "きょう"], "は"]
    assert sentences.ruby_tokens("羽田へ", "羽田 へ", {}, FURIGANA) == ["羽田へ"]  # 읽기를 모르면 그대로


def test_sentence_ruby_covers_almost_all_kanji(data):
    *_, s, _ = data
    kanji = covered = 0
    for items in s.values():
        for it in items:
            assert "ja" not in it  # 원문은 ru에서 만든다
            text = sentences.plain_text(it["ru"])
            kanji += len(KANJI_RE.findall(text))
            covered += sum(len(KANJI_RE.findall(m)) for m in sentences.RUBY.findall(it["ru"]))
    assert covered / kanji >= 0.98


def test_total_gzip_size_within_budget():
    sizes = {p.stem: len(gzip.compress(p.read_bytes(), 9)) for p in DATA.glob("*.json")}
    assert sum(sizes.values()) <= 3_000_000
    assert sizes["kanji"] + sizes["rules"] <= 600_000
