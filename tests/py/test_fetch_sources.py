import hashlib
import json

import fetch_sources


def make_source(tmp_path, name, content: bytes):
    origin = tmp_path / "origin" / name
    origin.parent.mkdir(parents=True, exist_ok=True)
    origin.write_bytes(content)
    return {"id": name, "url": origin.as_uri(), "file": name, "license": "test"}


def test_downloads_and_records_hash(tmp_path):
    src = make_source(tmp_path, "a.txt", b"hello")
    raw, lock_path = tmp_path / "raw", tmp_path / "out" / "lock.json"

    fetch_sources.fetch([src], raw, lock_path, log=lambda *_: None)

    assert (raw / "a.txt").read_bytes() == b"hello"
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    assert lock["a.txt"]["sha256"] == hashlib.sha256(b"hello").hexdigest()
    assert lock["a.txt"]["bytes"] == 5
    assert not list(raw.glob("*.part"))


def test_second_run_skips_existing_file(tmp_path):
    src = make_source(tmp_path, "a.txt", b"v1")
    raw, lock_path = tmp_path / "raw", tmp_path / "out" / "lock.json"
    fetch_sources.fetch([src], raw, lock_path, log=lambda *_: None)
    first = json.loads(lock_path.read_text(encoding="utf-8"))["a.txt"]

    (tmp_path / "origin" / "a.txt").write_bytes(b"v2")  # 원본이 바뀌어도
    logs = []
    fetch_sources.fetch([src], raw, lock_path, log=logs.append)

    assert (raw / "a.txt").read_bytes() == b"v1"  # 다시 받지 않음
    assert logs and logs[0].startswith("건너뜀")
    assert json.loads(lock_path.read_text(encoding="utf-8"))["a.txt"] == first


def test_force_redownloads(tmp_path):
    src = make_source(tmp_path, "a.txt", b"v1")
    raw, lock_path = tmp_path / "raw", tmp_path / "out" / "lock.json"
    fetch_sources.fetch([src], raw, lock_path, log=lambda *_: None)

    (tmp_path / "origin" / "a.txt").write_bytes(b"v2")
    fetch_sources.fetch([src], raw, lock_path, force=True, log=lambda *_: None)

    assert (raw / "a.txt").read_bytes() == b"v2"
    lock = json.loads(lock_path.read_text(encoding="utf-8"))
    assert lock["a.txt"]["sha256"] == hashlib.sha256(b"v2").hexdigest()


def test_source_ids_and_files_are_unique():
    ids = [s["id"] for s in fetch_sources.SOURCES]
    files = [s["file"] for s in fetch_sources.SOURCES]
    assert len(ids) == len(set(ids))
    assert len(files) == len(set(files))
