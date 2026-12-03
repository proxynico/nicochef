import json
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree

from scripts.diagrams import drawing, render


class DiagramTests(unittest.TestCase):
    def test_preview_and_size_check_follow_the_recipe(self):
        recipe = json.loads((Path(__file__).parent / "fixtures/herb-toast.json").read_text())
        recipe["title"] = "Toast with herbs & chèvre"
        with tempfile.TemporaryDirectory() as directory:
            png = Path(directory) / "preview.png"
            render(recipe, png)
            render(recipe, png, check=True)
            svg, _ = drawing(recipe)
            labels = list(ElementTree.fromstring(svg).itertext())
            self.assertIn(recipe["title"], labels)
            for column in recipe["columns"]:
                for action in column["actions"]:
                    self.assertIn(action["label"], labels)
            recipe["ingredients"][0] = "thin slices of bread " * 35
            with self.assertRaisesRegex(ValueError, "size differs"):
                render(recipe, png, check=True)
            png.write_text("invalid")
            with self.assertRaisesRegex(ValueError, "invalid PNG"):
                render(recipe, png, check=True)
