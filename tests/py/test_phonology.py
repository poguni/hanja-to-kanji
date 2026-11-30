import json
from pathlib import Path

import pytest

from pipeline import phonology

CASES = json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "decompose_cases.json").read_text(encoding="utf-8"))


@pytest.mark.parametrize("case", CASES["hangul"], ids=lambda c: c["in"])
def test_decompose_hangul(case):
    expected = {k: case[k] for k in ("initial", "medial", "final")}
    assert phonology.decompose_hangul(case["in"]) == expected


@pytest.mark.parametrize("case", CASES["kana"], ids=lambda c: c["in"])
def test_decompose_kana(case):
    expected = {k: v for k, v in case.items() if k != "in"}
    assert phonology.decompose_kana(case["in"]) == expected


def test_non_hangul_raises():
    with pytest.raises(ValueError):
        phonology.decompose_hangul("A")
