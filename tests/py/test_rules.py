"""M0-4 대응 규칙 판정·적중률 검증."""

import json
from pathlib import Path

import pytest

from pipeline import rules

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data"


# ---- 함수 단위 ----

def test_applies_and_satisfies():
    when = {"final": ["ㄱ"]}
    assert rules.applies(when, rules.ko_features("학"))
    assert not rules.applies(when, rules.ko_features("항"))
    assert rules.satisfies({"ending": ["く", "き"]}, rules.ja_features("がく"))
    assert not rules.satisfies({"ending": ["く", "き"]}, rules.ja_features("き"))  # 1음절은 끝소리 없음


def test_not_ending():
    expect = {"not_ending": ["ん", "く"]}
    assert rules.satisfies(expect, rules.ja_features("か"))
    assert not rules.satisfies(expect, rules.ja_features("こく"))


def _word(seg, freq=1):
    return {"seg": seg, "r": "".join(s[1] for s in seg), "freq": freq}


KT = {c: {"ko": [ko]} for c, ko in {"学": "학", "校": "교", "危": "위", "機": "기", "一": "일", "回": "회",
                                      "発": "발", "表": "표", "三": "삼", "本": "본", "業": "업", "界": "계"}.items()}


@pytest.mark.parametrize(
    "word, seg, expected",
    [
        ("学校", [["学", "がっ", "がく"], ["校", "こう", "こう"]], {"cmb_sokuon_k": True}),
        ("危機", [["危", "き", "き"], ["機", "き", "き"]], {}),  # 1음절 き는 받침 ㄱ 조건이 아님
        ("一回", [["一", "いっ", "いち"], ["回", "かい", "かい"]], {"cmb_sokuon_l": True}),
        ("発表", [["発", "はっ", "はつ"], ["表", "ぴょう", "ひょう"]], {"cmb_sokuon_l": True, "cmb_handaku": True}),
        ("三本", [["三", "さん", "さん"], ["本", "ぼん", "ほん"]], {"cmb_handaku": False, "cmb_rendaku": True}),
        ("業界", [["業", "ぎょう", "ぎょう"], ["界", "かい", "かい"]], {"cmb_sokuon_b": False}),
    ],
)
def test_combination_cases(word, seg, expected):
    assert rules.combination_cases(word, _word(seg), KT) == expected


def test_rule_defs_ids_unique_and_single_rules_have_conditions():
    defs = rules.load_rule_defs(ROOT / "tools" / "rule_defs.yaml")
    ids = [d["id"] for d in defs]
    assert len(ids) == len(set(ids))
    for d in defs:
        if d["group"] != "cmb":
            assert d["when"] and d["expect"], d["id"]


# ---- 생성 데이터 ----

@pytest.fixture(scope="module")
def data():
    if not (DATA / "rules.json").exists():
        pytest.skip("data/rules.json 없음: python tools/build_data.py 먼저 실행")
    k = json.loads((DATA / "kanji.json").read_text(encoding="utf-8"))["k"]
    r = json.loads((DATA / "rules.json").read_text(encoding="utf-8"))["r"]
    return k, r


@pytest.mark.parametrize(
    "ch, rule",
    [
        ("学", "fin_k"), ("石", "fin_k"),
        ("発", "fin_l"), ("一", "fin_l"),
        ("法", "fin_b_u"), ("十", "fin_b_u"),
        ("公", "fin_ng_u"), ("生", "fin_ng_u"),
        ("山", "fin_nm_n"), ("三", "fin_nm_n"),
    ],
)
def test_prd_5_2_examples_follow_their_final_rule(data, ch, rule):
    k, _ = data
    assert k[ch]["ruleOk"].get(rule) is True


def test_prd_scenario_port_is_interchange_of_two_rules(data):
    k, _ = data
    ok = k["港"]["ruleOk"]
    assert ok["fin_ng_u"] is True and ok["ini_h_k"] is True


def test_every_rule_has_stats_and_exceptions(data):
    _, r = data
    for rid, v in r.items():
        assert 0 < v["hit"] <= v["total"], rid
        assert isinstance(v["exceptions"], list)
        assert len(v["exceptions"]) == v["total"] - v["hit"], rid


def test_final_rules_hit_rate_at_least_80_percent(data):
    _, r = data
    for rid, v in r.items():
        if v["group"] == "fin" and not v["ref"]:
            assert v["hit"] / v["total"] >= 0.8, rid


def test_kanji_rule_fields_are_consistent(data):
    k, r = data
    for ch, v in k.items():
        assert set(v["ruleOk"]) == set(v["rules"]), ch
        assert set(v["rules"]) <= set(r), ch


def test_hit_counts_match_kanji_table(data):
    k, r = data
    for rid, v in r.items():
        if v["group"] == "cmb":
            continue
        assert sum(1 for x in k.values() if x["ruleOk"].get(rid) is True) == v["hit"], rid


def test_zero_initial_branch_rule(data):
    k, r = data
    # 日(일→にち)은 갈래 규칙으로, 一(일→いち)은 본 규칙으로 판정된다.
    assert k["日"]["ruleOk"]["ini_zero_zn"] is True
    assert "ini_zero_g" not in k["日"]["rules"]
    assert k["一"]["ruleOk"]["ini_zero_g"] is True
    assert r["ini_zero_zn"]["branchOf"] == "ini_zero_g"
    assert r["ini_zero_g"]["hit"] / r["ini_zero_g"]["total"] >= 0.9


def test_weak_combination_rules_are_reference_only(data):
    _, r = data
    assert r["cmb_sokuon_b"]["ref"] and r["cmb_rendaku"]["ref"]


def test_representative_reading_uses_majority_of_words(data):
    k, _ = data
    assert k["作"]["rep"] == "さく"
    assert k["土"]["rep"] == "ど"
