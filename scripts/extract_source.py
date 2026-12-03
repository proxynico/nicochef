#!/usr/bin/env python3
"""Extract named recipe outline entries from the external source PDF."""

from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import unicodedata
from pathlib import Path
from typing import Any


def slugify(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value)
    ascii_value = normalized.encode("ascii", "ignore").decode("ascii").lower()
    return re.sub(r"[^a-z0-9]+", "-", ascii_value).strip("-")


def extract_recipe_outlines(document: dict[str, Any]) -> list[dict[str, Any]]:
    """Return depth-three leaf outline nodes, which are the book's named recipes."""

    entries: list[dict[str, Any]] = []

    def visit(nodes: object, ancestors: tuple[str, ...]) -> None:
        if not isinstance(nodes, list):
            raise ValueError("qpdf outlines must be an array")
        for node in nodes:
            if not isinstance(node, dict):
                raise ValueError("qpdf outline nodes must be objects")
            title = node.get("title")
            kids = node.get("kids", [])
            if not isinstance(title, str) or not title.strip():
                raise ValueError("qpdf outline title must be a non-empty string")
            path = (*ancestors, title)
            if len(path) >= 3 and kids == []:
                page = node.get("destpageposfrom1")
                if isinstance(page, bool) or not isinstance(page, int) or page < 1:
                    raise ValueError(f"{title}: qpdf outline page must be a positive integer")
                entries.append(
                    {
                        "outlineId": slugify(title),
                        "heading": title,
                        "section": ancestors[-1],
                        "pdfPage": page,
                        "decision": "undecided",
                    }
                )
            elif kids:
                visit(kids, path)

    outlines = document.get("outlines")
    visit(outlines, ())

    seen: set[str] = set()
    for entry in entries:
        outline_id = entry["outlineId"]
        if outline_id in seen:
            raise ValueError(f"{outline_id}: duplicate generated outlineId")
        seen.add(outline_id)
    return entries


def qpdf_outline_document(pdf_path: Path) -> dict[str, Any]:
    if not pdf_path.is_file():
        raise FileNotFoundError(f"source PDF not found: {pdf_path}")
    completed = subprocess.run(
        ["qpdf", "--json", "--json-key=outlines", str(pdf_path)],
        check=True,
        capture_output=True,
        text=True,
    )
    document = json.loads(completed.stdout)
    if not isinstance(document, dict):
        raise ValueError("qpdf JSON must be an object")
    return document


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("pdf", type=Path, help="External source PDF; never copied")
    arguments = parser.parse_args(argv)

    entries = extract_recipe_outlines(qpdf_outline_document(arguments.pdf))
    json.dump(entries, sys.stdout, ensure_ascii=False, indent=2)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
