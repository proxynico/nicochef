"""Write a validated recipe collection as a single D1 import file."""
import argparse
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import tempfile
from pathlib import Path

from library_data import ROOT, library_root
from validate_content import validate_library


def fingerprint(files):
    digest = hashlib.sha256()
    for name, content in sorted(files.items()):
        digest.update(name.encode() + b"\0" + hashlib.sha256(content).digest())
    return digest.hexdigest()


def read_snapshot(database, destination):
    if destination.exists():
        raise ValueError("Choose a new directory for the downloaded collection")
    query = ("SELECT path, document FROM library_documents UNION ALL "
             "SELECT '@revision', revision FROM library_version WHERE id=1")
    result = subprocess.check_output(["wrangler", "d1", "execute", database,
        "--remote", "--command", query, "--json"])
    rows = json.loads(result)[0]["results"]
    files = {row["path"]: row["document"].encode("utf-8") for row in rows}
    expected = files.pop("@revision").decode()
    if fingerprint(files) != expected:
        raise ValueError("Incomplete collection or incorrect revision")
    with tempfile.TemporaryDirectory(dir=destination.parent) as temporary:
        staging = Path(temporary) / "collection"
        (staging / "data/recipes").mkdir(parents=True)
        for name, content in files.items():
            if not re.fullmatch(r"(?:(?:recipes|imports)/[\w.-]+|source-inventory|recipe-groups)\.json", name):
                raise ValueError("Unexpected collection path")
            path = staging / "data" / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)
        validate_library(staging, require_assets=False)
        staging.rename(destination)
    return expected


def write_snapshot(root, output, previous):
    validate_library(root, require_assets=False)
    data = root / "data"
    if not any((data / "recipes").glob("*.json")):
        raise ValueError("The selected recipe collection is empty")
    files = sorted(p for p in (
        *data.glob("recipes/*.json"), *data.glob("imports/*.json"),
        data / "source-inventory.json", data / "recipe-groups.json",
    ) if p.is_file())
    content = {p.relative_to(data).as_posix(): p.read_bytes() for p in files}
    with sqlite3.connect(":memory:") as sql, output.open("x") as out:
        def emit(statement):
            out.write(statement + ";\n")

        def quote(value):
            return sql.execute("SELECT quote(?)", (value,)).fetchone()[0]

        emit("CREATE TABLE IF NOT EXISTS library_documents (path TEXT PRIMARY KEY, document TEXT NOT NULL CHECK(json_valid(document)))")
        emit("CREATE TABLE IF NOT EXISTS library_version (id INTEGER PRIMARY KEY CHECK(id=1), revision TEXT NOT NULL)")
        # A stale source must fail before replacing the collection. D1 imports the file atomically.
        emit("CREATE TABLE chef_import_guard (ok INTEGER NOT NULL CHECK(ok=1))")
        emit("INSERT INTO chef_import_guard SELECT COALESCE((SELECT revision FROM library_version WHERE id=1),'empty')=" + quote(previous))
        emit("DELETE FROM library_documents")
        for path, raw in content.items():
            emit("INSERT INTO library_documents(path,document) VALUES(" + quote(path) + "," + quote(raw.decode("utf-8")) + ")")
        revision = fingerprint(content)
        emit("INSERT OR REPLACE INTO library_version(id,revision) VALUES(1," + quote(revision) + ")")
        emit("DROP TABLE chef_import_guard")
    return revision


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    fetch = commands.add_parser("fetch", help="Download a private working copy and print its revision")
    fetch.add_argument("database")
    fetch.add_argument("directory", type=Path)
    prepare = commands.add_parser("prepare", help="Write a complete, validated D1 import")
    prepare.add_argument("--previous", required=True, help="Downloaded revision, or 'empty' for a new database")
    prepare.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    os.umask(0o077)
    target = args.directory if args.command == "fetch" else args.output
    if target.resolve().is_relative_to(ROOT):
        parser.error("Choose a private destination outside the framework checkout")
    if args.command == "fetch":
        print(read_snapshot(args.database, target))
    else:
        if not os.environ.get("CHEF_LIBRARY"):
            parser.error("Select the complete local collection with CHEF_LIBRARY")
        print(write_snapshot(library_root(), target, args.previous))
