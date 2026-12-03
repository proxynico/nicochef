import json
import tempfile
import unittest
from pathlib import Path

from scripts.generate_catalog import catalog


class CatalogTests(unittest.TestCase):
    def test_empty_installation_and_selected_collection(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertEqual(catalog(root), {"recipes": [], "groups": []})
            recipes = root / "data/recipes"
            recipes.mkdir(parents=True)
            for name in ("z", "a"):
                (recipes / f"{name}.json").write_text(json.dumps({"id": name}))
            (root / "data/recipe-groups.json").write_text('[{"title":"Example family"}]')
            self.assertEqual(catalog(root), {
                "recipes": [{"id": "a"}, {"id": "z"}],
                "groups": [{"title": "Example family"}],
            })
