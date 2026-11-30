"""M0-5 음부 가족 검증."""

import json
from pathlib import Path

import pytest

from pipeline import families

DATA = Path(__file__).resolve().parents[2] / "data"


# ---- 함수 단위 ----

def _k(rep, freq=1):
    return {"rep": rep, "freq": freq, "ko": ["-"]}


def test_expand_chain_follows_phonetic_of_phonetic():
    kvg = {"巷": {"phon": ["共"], "parts": []}, "共": {"phon": [], "parts": []}}
    assert families.expand_chain(["巷"], kvg) == ["巷", "共"]


def test_clean_strips_variant_marker():
    assert families._clean("爰V") == "爰"


def test_estimate_uses_component_with_same_reading_and_overrides_win():
    table = {"晴": _k("せい"), "青": _k("せい"), "日": _k("にち"), "虹": _k("こう"), "工": _k("こう"), "口": _k("こう")}
    kvg = {
        "晴": {"phon": [], "parts": ["日", "青"]},
        "虹": {"phon": [], "parts": ["虫", "口"]},
    }
    chains, report = families.phon_chains(kvg, table, overrides={"虹": "工"})
    assert chains["晴"] == ["青"]
    assert chains["虹"] == ["工"]
    assert chains["日"] == []
    assert "晴←青" in report["estimated"]


def test_build_families_needs_two_members_and_includes_phonetic_itself():
    table = {"工": _k("こう", 1), "功": _k("こう", 2), "攻": _k("こう", 3), "共": _k("きょう", 4), "港": _k("こう", 5)}
    chains = {"工": [], "功": ["工"], "攻": ["工"], "港": ["巷", "共"], "共": []}
    fams, fam_of = families.build_families(table, chains)
    assert fams["工"] == {"members": ["工", "功", "攻"], "rep": "こう", "match": 1.0}
    # 巷 가족은 港 혼자라 성립하지 않고, 다음 음부 共의 가족(共+港)으로 간다.
    assert fam_of["港"] == "共"
    assert fams["共"]["members"] == ["共", "港"]


# ---- 생성 데이터 ----

@pytest.fixture(scope="module")
def data():
    if not (DATA / "families.json").exists():
        pytest.skip("data/families.json 없음: python tools/build_data.py 먼저 실행")
    f = json.loads((DATA / "families.json").read_text(encoding="utf-8"))["f"]
    k = json.loads((DATA / "kanji.json").read_text(encoding="utf-8"))["k"]
    return f, k


def test_prd_example_families(data):
    f, k = data
    assert {"工", "功", "攻", "紅", "江", "項"} <= set(f[k["功"]["fam"]]["members"])
    assert {"青", "清", "晴", "精", "請", "静"} <= set(f[k["清"]["fam"]]["members"])


def test_port_has_family(data):
    _, k = data
    assert k["港"]["fam"] is not None


def test_every_family_has_two_or_more_and_consistent_links(data):
    f, k = data
    for key, fam in f.items():
        assert len(fam["members"]) >= 2, key
        assert 0 < fam["match"] <= 1, key
        for ch in fam["members"]:
            assert k[ch]["fam"] == key, (key, ch)
    assert sum(1 for v in k.values() if v["fam"]) == sum(len(x["members"]) for x in f.values())


def test_family_keys_have_no_variant_marker(data):
    # 키는 음부 글자이거나 KanjiVG의 구성 표기('戋/戔', '辛+木')다. 끝에 붙는 변형 표시('爰V')만 없어야 한다.
    f, _ = data
    assert [key for key in f if key[-1].isascii() and key[-1].isalnum()] == []


def test_keisei_coverage_at_least_60_percent():
    report = (DATA.parent / "tools" / "out" / "family_report.md").read_text(encoding="utf-8")
    line = next(l for l in report.splitlines() if l.startswith("- 형성자"))
    pct = int(line.rsplit("(", 1)[1].split("%")[0])
    assert pct >= 60
