"""앱 데이터 빌드: tools/raw/의 원본 → data/*.json

사용법:
    python tools/fetch_sources.py   # 원본이 없으면 먼저
    python tools/build_data.py

단계(구현 계획 M0): ① 한자 → ② 어휘 → ③ 읽기 분할 → ④ 음부 가족 → ⑤ 규칙 → ⑦ 한국어 뜻 → ⑧ 출력
지금은 ①까지 구현되어 있다.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pipeline import kanji  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "tools" / "raw"
DATA = ROOT / "data"
DATA_VERSION = "2026.11"


def write_json(path: Path, obj) -> None:
    """같은 입력이면 같은 바이트가 나오도록 키 순서·구분자를 고정한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8", newline="\n")


def main() -> int:
    print("① 한자 정보")
    kd = kanji.load_kanjidic(RAW / "kanjidic2.xml.gz")
    table, report = kanji.build_kanji(
        kd,
        kanji.load_unihan_variants(RAW / "Unihan.zip"),
        kanji.load_jlpt(RAW / "kanji-data.json"),
        kanji.load_ko_hanja(RAW / "libhangul-hanja.txt"),
        kanji.load_ko_word_counts(RAW / "libhangul-hanja.txt"),
        kanji.load_overrides(ROOT / "tools" / "ko_hun_overrides.tsv"),
    )
    write_json(DATA / "kanji.json", {"v": DATA_VERSION, "k": table})

    print(f"   상용한자 {len(table)}자 → data/kanji.json")
    for key, label in [
        ("ko_from_variant", "한국 한자음을 이체자에서 가져옴"),
        ("rep_changed", "대표음을 한국어 쓰임 빈도로 바꿈"),
        ("hun_from_variant", "훈을 정자체·이체자에서 가져옴"),
        ("from_override", "보충표 사용"),
        ("no_ko", "한국 한자음 없음"),
        ("no_hun", "훈 없음"),
    ]:
        chars = report[key]
        print(f"   {label}: {len(chars)}자 {''.join(chars)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
