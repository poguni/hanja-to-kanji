"""파이프라인 ⑤: 대응 규칙 판정, 적중률·예외 계산, 결합 규칙(촉음화·반탁음화·연탁) 비율.

한 글자 규칙: 한국 대표음 ko[0]과 일본 대표 음독 rep으로 판정한다(PRD 6.3절).
결합 규칙: 두 조각 모두 음독인 2자 한자어에서 판정한다(PRD 5.5절).
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path

import yaml

from pipeline.phonology import ROW_OF, decompose_hangul, decompose_kana

EXAMPLES = 5
VOICED_ROW = {"か": "が", "さ": "ざ", "た": "だ", "は": "ば"}


def load_rule_defs(path: Path) -> list[dict]:
    return yaml.safe_load(path.read_text(encoding="utf-8"))["rules"]


def ko_features(ko: str) -> dict:
    f = decompose_hangul(ko)
    return {**f, "final": f["final"] or "none"}


def ja_features(kana: str) -> dict:
    f = decompose_kana(kana)
    return {**f, "ending": f["ending"] or "none"}


def applies(when: dict, ko: dict) -> bool:
    return all(ko[key] in values for key, values in when.items())


def satisfies(expect: dict, ja: dict) -> bool:
    for key, values in expect.items():
        if key == "not_ending":
            if ja["ending"] in values:
                return False
        elif ja[key] not in values:
            return False
    return True


def outcome_label(expect: dict, ja: dict) -> str:
    """리포트용: 기대 항목 기준으로 실제 결과를 요약한다(예: 'く', 'さ', 'a/い')."""
    keys = ["ending" if k == "not_ending" else k for k in expect]
    return "/".join(ja[k] or "-" for k in keys)


def _freq_key(item):
    ch, v = item
    return (v["freq"] or 9999, ch)


def evaluate_kanji(kanji_table: dict, defs: list[dict]) -> tuple[dict, dict]:
    """반환: (한자별 {rules, ruleOk}, 규칙별 통계)"""
    singles = [d for d in defs if d["group"] != "cmb"]
    branches = {}  # 본 규칙 id → 갈래 규칙 목록
    for d in singles:
        if d.get("branch_of"):
            branches.setdefault(d["branch_of"], []).append(d)
    per_kanji = {ch: {"rules": [], "ruleOk": {}} for ch in kanji_table}
    stats = {d["id"]: {"hit": 0, "total": 0, "examples": [], "exceptions": [], "outcomes": Counter()} for d in singles}

    for ch, v in sorted(kanji_table.items(), key=_freq_key):
        if not v["ko"] or not v["rep"]:
            continue
        ko = ko_features(v["ko"][0])
        ja = ja_features(v["rep"])
        others = [o for o in (_hira(x) for x in v["on"]) if o != v["rep"]]
        for main in singles:
            if main.get("branch_of") or not applies(main["when"], ko):
                continue
            # 본 규칙에 맞지 않고 갈래 규칙에 맞으면 갈래 규칙으로 판정한다.
            d = main
            if not satisfies(main["expect"], ja):
                d = next((b for b in branches.get(main["id"], []) if satisfies(b["expect"], ja)), main)
            ok = satisfies(d["expect"], ja)
            s = stats[d["id"]]
            s["total"] += 1
            s["outcomes"][outcome_label(d["expect"], ja)] += 1
            per_kanji[ch]["rules"].append(d["id"])
            per_kanji[ch]["ruleOk"][d["id"]] = ok
            if ok:
                s["hit"] += 1
                if len(s["examples"]) < EXAMPLES:
                    s["examples"].append(ch)
            else:
                alt = next((o for o in others if satisfies(d["expect"], ja_features(o))), None)
                s["exceptions"].append({"k": ch, "ko": v["ko"][0], "rep": v["rep"], "alt": alt})
    return per_kanji, stats


def _hira(s: str) -> str:
    return "".join(chr(ord(c) - 0x60) if "ァ" <= c <= "ヶ" else c for c in s)


def _row(kana: str) -> str:
    return ROW_OF.get(kana[0], "")


def combination_cases(word: str, w: dict, kanji_table: dict) -> dict[str, bool]:
    """2자 한자어 하나에 대해 {결합 규칙 id: 규칙대로 변했는지}를 돌려준다(조건에 해당하는 규칙만)."""
    seg = w["seg"]
    if not seg or len(seg) != 2 or len(word) != 2 or any(not s[2] for s in seg) or seg[1][0] == "々":
        return {}
    (c1, k1, b1), (_, k2, b2) = seg
    row2 = _row(b2)
    end1 = decompose_kana(b1)["ending"]  # 1음절(危 き, 地 ち)은 끝소리가 없다
    out = {}
    if end1 in ("く", "き") and row2 == "か":
        out["cmb_sokuon_k"] = k1.endswith("っ")
    if end1 in ("つ", "ち") and row2 in "かさたは":
        out["cmb_sokuon_l"] = k1.endswith("っ")
    ko1 = kanji_table[c1]["ko"]
    if ko1 and decompose_hangul(ko1[0])["final"] == "ㅂ" and row2 in "かさたは":
        out["cmb_sokuon_b"] = k1.endswith("っ")
    if k1[-1] in "っん" and row2 == "は":
        out["cmb_handaku"] = _row(k2) == "ぱ"
    if k1.endswith("ん") and row2 in VOICED_ROW:
        out["cmb_rendaku"] = _row(k2) == VOICED_ROW[row2]
    return out


def evaluate_combinations(word_table: dict, kanji_table: dict, defs: list[dict]) -> dict:
    stats = {d["id"]: {"hit": 0, "total": 0, "examples": [], "exceptions": []} for d in defs if d["group"] == "cmb"}
    for word, w in sorted(word_table.items(), key=lambda kv: kv[1]["freq"]):
        for rid, ok in combination_cases(word, w, kanji_table).items():
            s = stats[rid]
            s["total"] += 1
            if ok:
                s["hit"] += 1
                if len(s["examples"]) < EXAMPLES:
                    s["examples"].append(word)
            else:
                s["exceptions"].append({"w": word, "r": w["r"]})
    return stats


def build_rules_json(defs: list[dict], single_stats: dict, comb_stats: dict) -> dict:
    out = {}
    for d in defs:
        s = single_stats.get(d["id"]) or comb_stats[d["id"]]
        out[d["id"]] = {
            "group": d["group"],
            "name": d["name"],
            "line": d.get("line"),
            "badge": d.get("badge"),
            "ref": bool(d.get("ref")),
            "branchOf": d.get("branch_of"),
            "hit": s["hit"],
            "total": s["total"],
            "examples": s["examples"],
            "exceptions": s["exceptions"],
        }
    return out


def pct(hit: int, total: int) -> str:
    return f"{hit / total:.0%}" if total else "-"


def render_report(defs: list[dict], single_stats: dict, comb_stats: dict, top: int = 20) -> str:
    lines = [
        "# 대응 규칙 적중률 리포트",
        "",
        "`python tools/build_data.py`가 생성한다. 한 글자 규칙은 한국 대표음(`ko[0]`)과 일본 대표 음독(`rep`) 기준,",
        "결합 규칙은 두 조각 모두 음독인 2자 한자어 기준이다.",
        "",
        "## 요약",
        "",
        "| 규칙 | 묶음 | 적중 / 해당 | 적중률 | 참고 |",
        "|---|---|---|---|---|",
    ]
    for d in defs:
        s = single_stats.get(d["id"]) or comb_stats[d["id"]]
        lines.append(f"| `{d['id']}` {d['name']} | {d['group']} | {s['hit']} / {s['total']} | {pct(s['hit'], s['total'])} | {'참고' if d.get('ref') else ''} |")

    for d in defs:
        s = single_stats.get(d["id"]) or comb_stats[d["id"]]
        lines += ["", f"## `{d['id']}` {d['name']} — {pct(s['hit'], s['total'])} ({s['hit']}/{s['total']})", ""]
        if d.get("branch_of"):
            main = single_stats[d["branch_of"]]
            whole = main["total"] + s["total"]
            lines.append(f"- 갈래 규칙: `{d['branch_of']}`와 같은 조건의 {whole}자 중 {s['total']}자({s['total'] / whole:.0%})가 이쪽으로 판정됨. 적중률은 정의상 100%")
        if "outcomes" in s:
            dist = ", ".join(f"{k} {n}" for k, n in s["outcomes"].most_common(8))
            lines.append(f"- 실제 결과 분포: {dist}")
            lines.append(f"- 대표 예: {' '.join(s['examples'])}")
            exc = s["exceptions"][:top]
            if exc:
                items = [f"{e['k']}({e['ko']}→{e['rep']}{', 다른 읽기 ' + e['alt'] + ' 규칙형' if e['alt'] else ''})" for e in exc]
                lines.append(f"- 예외 {len(s['exceptions'])}자 중 빈도 상위 {len(exc)}: " + " · ".join(items))
        else:
            lines.append(f"- 대표 예: {' '.join(s['examples'])}")
            exc = s["exceptions"][:top]
            if exc:
                lines.append(f"- 예외 {len(s['exceptions'])}개 중 빈도 상위 {len(exc)}: " + " · ".join(f"{e['w']}({e['r']})" for e in exc))
    return "\n".join(lines) + "\n"
