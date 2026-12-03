"""Read the collection selected for this installation."""

import json
import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATEGORIES = json.loads((ROOT / "data/categories.json").read_text())


def library_root() -> Path:
    selected = os.environ.get("CHEF_LIBRARY")
    if selected:
        root = Path(selected).resolve()
        if root.is_relative_to(ROOT) and not root.is_relative_to((ROOT / ".chef-library").resolve()):
            raise ValueError("Keep the collection outside the framework or inside .chef-library/")
        if not (root / "data/recipes").is_dir():
            raise ValueError("CHEF_LIBRARY must contain a data/recipes directory")
        return root
    return ROOT / ".chef-library"


def documents(root: Path, folder: str) -> list:
    return [json.loads(path.read_text()) for path in sorted((root / "data" / folder).glob("*.json"))]


def optional_document(path: Path, default):
    return json.loads(path.read_text()) if path.exists() else default
