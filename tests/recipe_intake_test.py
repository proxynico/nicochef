from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from scripts.generate_catalog import catalog
from scripts.recipe_intake import RecipeIntake, RecipeIntakeError, canonical_recipe


def recipe_draft(*, questions: list[str] | None = None) -> dict:
    return {
        "draftVersion": 1,
        "status": "needs-review" if questions else "ready",
        "recipe": {
            "id": "kimchi-grilled-cheese",
            "title": "Kimchi Grilled Cheese",
            "servings": "1",
            "categories": ["sandwiches"],
            "author": "Nico",
            "source": {"kind": "text", "title": "Family note"},
            "diagram": "/diagrams/kimchi-grilled-cheese.png",
            "yield": "Makes 1 sandwich",
            "time": {"prep": "5 minutes", "cook": "6 minutes"},
            "ingredients": [
                "2 slices sourdough bread",
                "2 slices cheddar",
                "2 tbsp kimchi, drained",
                "1 tbsp butter",
            ],
            "columns": [
                {
                    "actions": [
                        {"rows": [0, 2], "label": "Layer bread, cheese, and kimchi"},
                        {"rows": [3, 3], "label": "Butter skillet"},
                    ]
                },
                {"actions": [{"rows": [0, 3], "label": "Cook 3 minutes per side"}]},
            ],
        },
        "questions": questions or [],
    }


class RecipeIntakeTests(unittest.TestCase):
    def test_missing_chef_stays_uncredited(self) -> None:
        for author in (None, "", "Not stated in source"):
            with self.subTest(author=author):
                draft = recipe_draft()["recipe"]
                draft["author"] = author
                recipe, errors = canonical_recipe(draft, draft["source"])
                self.assertEqual(errors, [])
                self.assertEqual(recipe["author"], "Uncredited")

    def test_preview_validates_an_agent_authored_draft_and_draws_the_diagram(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            draft_path = root / "kimchi-grilled-cheese.draft.json"
            draft_path.write_text(json.dumps(recipe_draft()))

            preview_path = RecipeIntake(root).preview(draft_path)

            self.assertTrue(preview_path.is_file())
            self.assertEqual(preview_path.name, "kimchi-grilled-cheese.preview.png")

    def test_publish_requires_questions_to_be_resolved_or_explicitly_accepted(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            draft_path = root / "kimchi-grilled-cheese.draft.json"
            draft_path.write_text(json.dumps(recipe_draft(questions=["Which cheddar should be used?"])))
            intake = RecipeIntake(root)

            with self.assertRaisesRegex(RecipeIntakeError, "still has review questions"):
                intake.publish(draft_path, approved=True)

            recipe_path = intake.publish(draft_path, approved=True, accept_unknowns=True)

            self.assertTrue(recipe_path.is_file())
            import_record = json.loads(
                (root / "data" / "imports" / "kimchi-grilled-cheese.json").read_text()
            )
            self.assertEqual(import_record["source"], {"kind": "text", "title": "Family note"})
            self.assertNotIn("conversion", import_record)
            self.assertTrue((root / "public" / "diagrams" / "kimchi-grilled-cheese.png").is_file())
            self.assertEqual([r["id"] for r in catalog(root)["recipes"]], ["kimchi-grilled-cheese"])


if __name__ == "__main__":
    unittest.main()
