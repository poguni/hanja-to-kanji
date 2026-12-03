"""앱 데이터 빌드: tools/raw/의 원본 → data/*.json

사용법:
    python tools/fetch_sources.py   # 원본이 없으면 먼저
    python tools/build_data.py

단계(구현 계획 M0): ① 한자 → ② 어휘 → ③ 읽기 분할 → ④ 음부 가족 → ⑤ 규칙 → ⑦ 한국어 뜻 → ⑧ 출력
④ 음부 가족은 ③의 대표 음독을 쓰므로 ③ 뒤에 실행한다. ⑥ 오답 보기 미리 계산은 하지 않는다(앱에서 생성).
"""

from __future__ import annotations

import gzip
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from pipeline import families, kanji, korean, rules, sentences, words  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "tools" / "raw"
DATA = ROOT / "data"
REPORT = ROOT / "tools" / "out" / "rule_report.md"
FAMILY_REPORT = ROOT / "tools" / "out" / "family_report.md"
DATA_VERSION = "2026.11"
WORD_LIMIT = 8000


def write_json(path: Path, obj) -> None:
    """같은 입력이면 같은 바이트가 나오도록 키 순서·구분자를 고정한다."""
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(text + "\n", encoding="utf-8", newline="\n")


def print_chars(label: str, chars) -> None:
    chars = list(chars)
    print(f"   {label}: {len(chars)}자 {''.join(chars)}")


def main() -> int:
    print("① 한자 정보")
    kd = kanji.load_kanjidic(RAW / "kanjidic2.xml.gz")
    kanji_table, report = kanji.build_kanji(
        kd,
        kanji.load_unihan_variants(RAW / "Unihan.zip"),
        kanji.load_jlpt(RAW / "kanji-data.json"),
        kanji.load_ko_hanja(RAW / "libhangul-hanja.txt"),
        kanji.load_ko_word_counts(RAW / "libhangul-hanja.txt"),
        kanji.load_overrides(ROOT / "tools" / "ko_hun_overrides.tsv"),
    )
    print(f"   상용한자 {len(kanji_table)}자")
    print_chars("한국 한자음을 이체자에서 가져옴", report["ko_from_variant"])
    print(f"   대표음을 한국어 쓰임 빈도로 바꿈: {len(report['rep_changed'])}자 {''.join(report['rep_changed'])}")
    print_chars("훈을 정자체·이체자에서 가져옴", report["hun_from_variant"])
    print_chars("보충표 사용", report["from_override"])
    print_chars("한국 한자음 없음", report["no_ko"])
    print_chars("훈 없음", report["no_hun"])

    print("②·③ 어휘와 읽기 분할")
    candidates, readings_by_keb = words.load_jmdict(RAW / "JMdict_e.gz", set(kanji_table))
    needed = {(c["w"], c["r"]) for c in candidates}
    furigana = words.load_furigana(RAW / "JmdictFurigana.json", needed)
    word_table, rep, wreport = words.build_words(candidates, readings_by_keb, furigana, kanji_table, WORD_LIMIT)
    for ch, v in kanji_table.items():
        v["rep"] = rep[ch]

    total = len(word_table)
    no_seg = wreport["no_seg"]
    print(f"   후보 {len(candidates)}개 중 {total}개 선택")
    print(f"   분할 성공 {total - len(no_seg)}/{total} ({(total - len(no_seg)) / total:.1%}), 숙자훈 포함 {wreport['jukujikun']}개")
    print(f"   분할 실패 예: {' '.join(no_seg[:20])}")
    print(f"   대표 음독을 단어에서 정한 한자: {wreport['rep_from_words']}자, 단어에 음독으로 나오지 않아 KANJIDIC2 첫 음독을 쓴 한자: {len(kanji_table) - wreport['rep_from_words']}자")

    print("④ 음부 가족")
    kvg = families.load_kanjivg(RAW / "kanjivg.xml.gz")
    chains, creport = families.phon_chains(kvg, kanji_table, families.load_overrides(ROOT / "tools" / "phonetic_overrides.tsv"))
    family_table, fam_of = families.build_families(kanji_table, chains)
    for ch, v in kanji_table.items():
        v["fam"] = fam_of.get(ch)
    family_report = families.render_report(family_table, kanji_table, chains, creport)
    print("\n".join("   " + line[2:] for line in family_report.splitlines()[4:7]))

    print("⑤ 대응 규칙")
    defs = rules.load_rule_defs(ROOT / "tools" / "rule_defs.yaml")
    per_kanji, single_stats = rules.evaluate_kanji(kanji_table, defs)
    comb_stats = rules.evaluate_combinations(word_table, kanji_table, defs)
    for ch, v in kanji_table.items():
        v.update(per_kanji[ch])
    for d in defs:
        s = single_stats.get(d["id"]) or comb_stats[d["id"]]
        print(f"   {d['id']:<14} {rules.pct(s['hit'], s['total']):>4} ({s['hit']}/{s['total']}) {d['name']}")
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(rules.render_report(defs, single_stats, comb_stats), encoding="utf-8", newline="\n")
    FAMILY_REPORT.write_text(family_report, encoding="utf-8", newline="\n")

    print("⑦ 한국어 뜻·주의 어휘·예문")
    meanings = korean.load_meanings(ROOT / "tools" / "ko_meanings.tsv")
    ff_list = korean.load_falsefriends(ROOT / "tools" / "falsefriends.tsv")
    ff_words = {f["w"] for f in ff_list}
    for word, w in word_table.items():
        m = meanings.get(word)
        w["ko"] = korean.resolve(m["ko"], word, kanji_table) if m else None
        w["koSt"] = m["status"] if m else None
        w["ff"] = word in ff_words
    ff_quiz = korean.load_falsefriend_quiz(ROOT / "tools" / "falsefriends_quiz.tsv", ff_words)
    for f in ff_list:
        f["inWords"] = f["w"] in word_table
        f["q"] = ff_quiz.get(f["w"], [])
    with_ko = sum(1 for w in word_table.values() if w["ko"])
    print(f"   한국어 뜻 {with_ko}/{len(word_table)}개 (검수 완료 {sum(1 for w in word_table.values() if w['koSt'] == 'ok')}개)")
    print(f"   주의 어휘 {len(ff_list)}개 (단어 목록에 있음 {sum(f['inWords'] for f in ff_list)}개), 착각 문장 문제 {sum(len(f['q']) for f in ff_list)}개")

    indices = sentences.load_indices(RAW / "tatoeba-jpn_indices.tar.bz2")
    sentence_table = sentences.pick_sentences(
        word_table,
        indices,
        sentences.load_sentences(RAW / "tatoeba-jpn_sentences.tsv.bz2"),
        sentences.load_sentences(RAW / "tatoeba-kor_sentences.tsv.bz2"),
        sentences.load_links(RAW / "tatoeba-jpn-kor_links.tsv.bz2"),
        set(kanji_table),
    )
    n_sent = sum(len(v) for v in sentence_table.values())
    n_ko = sum(1 for v in sentence_table.values() for s in v if s["ko"])
    print(f"   예문 {n_sent}문장 (단어 {len(sentence_table)}개), 한국어 번역 있음 {n_ko}문장")
    ruby = sentences.add_ruby(sentence_table, indices, word_table, sentences.load_furigana_all(RAW / "JmdictFurigana.json"))
    print(f"   예문 후리가나: 한자 {ruby['kanji']}자 중 {ruby['covered']}자에 읽기 ({ruby['covered'] / ruby['kanji']:.1%})")

    print("⑧ 출력")
    write_json(DATA / "kanji.json", {"v": DATA_VERSION, "k": kanji_table})
    write_json(DATA / "words.json", {"v": DATA_VERSION, "w": word_table})
    write_json(DATA / "rules.json", {"v": DATA_VERSION, "r": rules.build_rules_json(defs, single_stats, comb_stats)})
    write_json(DATA / "families.json", {"v": DATA_VERSION, "f": family_table})
    write_json(DATA / "falsefriends.json", {"v": DATA_VERSION, "f": ff_list})
    write_json(DATA / "sentences.json", {"v": DATA_VERSION, "s": sentence_table})
    for name in ("kanji", "words", "rules", "families", "falsefriends", "sentences"):
        path = DATA / f"{name}.json"
        raw = path.read_bytes()
        print(f"   data/{name}.json  {len(raw) / 1e3:8.0f} KB  gzip {len(gzip.compress(raw, 9)) / 1e3:6.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
