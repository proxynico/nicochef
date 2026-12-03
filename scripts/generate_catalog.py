"""Assemble the selected library for the browser. Raw uploads stay in the library."""

import json
import os

if __package__:
    from .library_data import ROOT, documents, library_root, optional_document
else:
    from library_data import ROOT, documents, library_root, optional_document


def catalog(root):
    return {
        "recipes": documents(root, "recipes"),
        "groups": optional_document(root / "data/recipe-groups.json", []),
    }


if __name__ == "__main__":
    output = ROOT / ".chef-build/catalog.json"
    output.parent.mkdir(exist_ok=True)
    collection = {"fromDatabase": True} if os.environ.get("CHEF_CATALOG") == "d1" else catalog(library_root())
    output.write_text(json.dumps(collection, ensure_ascii=False))
