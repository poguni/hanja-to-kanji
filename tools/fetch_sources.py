"""원본 사전 데이터를 tools/raw/에 내려받고 SHA-256을 tools/out/sources.lock.json에 기록한다.

사용법:
    python tools/fetch_sources.py            # 아직 없는 파일만 받음
    python tools/fetch_sources.py --force    # 모두 다시 받음
    python tools/fetch_sources.py --only kanjidic2 jmdict

버전을 고를 수 있는 출처(GitHub 릴리스·커밋, Unicode 버전)는 URL에 고정했다.
EDRDG·Tatoeba는 날마다·주마다 갱신되는 단일 주소만 제공하므로, 받은 시각과 해시를 lock 파일로 남긴다.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = ROOT / "tools" / "raw"
LOCK_PATH = ROOT / "tools" / "out" / "sources.lock.json"
USER_AGENT = "hanja-to-kanji-data-build"

SOURCES = [
    {
        "id": "kanjidic2",
        "url": "https://www.edrdg.org/kanjidic/kanjidic2.xml.gz",
        "file": "kanjidic2.xml.gz",
        "license": "CC BY-SA 4.0 (EDRDG)",
    },
    {
        "id": "jmdict",
        "url": "http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz",
        "file": "JMdict_e.gz",
        "license": "CC BY-SA 4.0 (EDRDG)",
    },
    {
        "id": "jmdict_furigana",
        "url": "https://github.com/Doublevil/JmdictFurigana/releases/download/2.3.1%2B2026-11-25/JmdictFurigana.json",
        "file": "JmdictFurigana.json",
        "license": "CC BY-SA 4.0 (JmdictFurigana)",
    },
    {
        "id": "kanjivg",
        "url": "https://github.com/KanjiVG/kanjivg/releases/download/r20260714/kanjivg-20260714.xml.gz",
        "file": "kanjivg.xml.gz",
        "license": "CC BY-SA 3.0 (KanjiVG)",
    },
    {
        "id": "unihan",
        "url": "https://www.unicode.org/Public/18.0.0/ucd/Unihan.zip",
        "file": "Unihan.zip",
        "license": "Unicode License v3",
    },
    {
        "id": "jlpt_kanji",
        "url": "https://raw.githubusercontent.com/davidluzgouveia/kanji-data/00fd7079c3890f430759536f91aa5e854ec0ca4f/kanji.json",
        "file": "kanji-data.json",
        "license": "JLPT 급수: CC BY (Jonathan Waller), 저장소: MIT. jlpt_new 필드만 사용",
    },
    {
        "id": "ko_hanja",
        "url": "https://raw.githubusercontent.com/libhangul/libhangul/717409ce61524bb3d8426060a384822f21354c62/data/hanja/hanja.txt",
        "file": "libhangul-hanja.txt",
        "license": "BSD-3-Clause (libhangul, Choe Hwanjin)",
    },
    {
        "id": "tatoeba_jpn",
        "url": "https://downloads.tatoeba.org/exports/per_language/jpn/jpn_sentences.tsv.bz2",
        "file": "tatoeba-jpn_sentences.tsv.bz2",
        "license": "CC BY 2.0 FR (Tatoeba)",
    },
    {
        "id": "tatoeba_kor",
        "url": "https://downloads.tatoeba.org/exports/per_language/kor/kor_sentences.tsv.bz2",
        "file": "tatoeba-kor_sentences.tsv.bz2",
        "license": "CC BY 2.0 FR (Tatoeba)",
    },
    {
        "id": "tatoeba_jpn_kor_links",
        "url": "https://downloads.tatoeba.org/exports/per_language/jpn/jpn-kor_links.tsv.bz2",
        "file": "tatoeba-jpn-kor_links.tsv.bz2",
        "license": "CC BY 2.0 FR (Tatoeba)",
    },
    {
        "id": "tatoeba_jpn_indices",
        "url": "https://downloads.tatoeba.org/exports/jpn_indices.tar.bz2",
        "file": "tatoeba-jpn_indices.tar.bz2",
        "license": "CC BY 2.0 FR (Tatoeba)",
    },
]


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def download(url: str, dest: Path) -> None:
    """임시 파일로 받은 뒤 이름을 바꿔, 중간에 끊겨도 불완전한 파일이 남지 않게 한다."""
    tmp = dest.with_name(dest.name + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp, tmp.open("wb") as out:
        while chunk := resp.read(1 << 20):
            out.write(chunk)
    tmp.replace(dest)


def fetch(sources, raw_dir: Path, lock_path: Path, force: bool = False, log=print) -> dict:
    raw_dir.mkdir(parents=True, exist_ok=True)
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    lock = json.loads(lock_path.read_text(encoding="utf-8")) if lock_path.exists() else {}

    for src in sources:
        dest = raw_dir / src["file"]
        if dest.exists() and not force:
            log(f"건너뜀  {src['id']:<22} 이미 있음")
        else:
            log(f"받는 중 {src['id']:<22} {src['url']}")
            download(src["url"], dest)
            lock.pop(src["id"], None)  # 새로 받았으므로 받은 시각을 갱신

        entry = lock.get(src["id"], {})
        lock[src["id"]] = {
            "url": src["url"],
            "file": src["file"],
            "license": src["license"],
            "bytes": dest.stat().st_size,
            "sha256": sha256_of(dest),
            "fetchedAt": entry.get("fetchedAt") or datetime.now(timezone.utc).isoformat(timespec="seconds"),
        }

    lock_path.write_text(json.dumps(lock, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return lock


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="원본 사전 데이터 내려받기")
    parser.add_argument("--force", action="store_true", help="이미 있는 파일도 다시 받음")
    parser.add_argument("--only", nargs="+", metavar="ID", help="지정한 출처만 받음")
    args = parser.parse_args(argv)

    sources = SOURCES
    if args.only:
        unknown = set(args.only) - {s["id"] for s in SOURCES}
        if unknown:
            parser.error(f"알 수 없는 출처: {', '.join(sorted(unknown))}")
        sources = [s for s in SOURCES if s["id"] in args.only]

    lock = fetch(sources, RAW_DIR, LOCK_PATH, force=args.force)
    total = sum(lock[s["id"]]["bytes"] for s in sources)
    print(f"완료: {len(sources)}개, {total / 1e6:.1f} MB → {RAW_DIR.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
