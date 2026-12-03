from __future__ import annotations

import copy
import json
import tempfile
import unittest
from pathlib import Path

from scripts.extract_source import extract_recipe_outlines
from scripts.validate_content import ContentValidationError, validate_documents


ROOT = Path(__file__).resolve().parents[1]


def valid_documents() -> tuple[list[str], dict, list[dict]]:
    categories = json.loads((ROOT / "data/categories.json").read_text())
    recipe = json.loads((ROOT / "tests/fixtures/herb-toast.json").read_text())
    recipe["source"] = {"kind": "book", "title": "Kitchen notebook", "heading": "herb-toast", "pdfPage": 4}
    inventory = {
        "source": {
            "title": "Kitchen notebook",
            "author": "Test Kitchen",
            "expectedOutlineCount": 2,
        },
        "entries": [
            {
                "outlineId": "herb-toast",
                "heading": "herb-toast",
                "section": "breakfast",
                "pdfPage": 4,
                "decision": "include",
                "categories": recipe["categories"],
                "recipeId": "herb-toast",
            },
            {
                "outlineId": "mint-tea",
                "heading": "mint tea",
                "section": "breakfast",
                "pdfPage": 9,
                "decision": "exclude",
                "exclusionReason": "Outside the launch categories",
            },
        ],
    }
    return categories, inventory, [recipe]


class ExtractSourceTests(unittest.TestCase):
    def test_extracts_only_named_recipe_leaves_with_source_locators(self) -> None:
        document = json.loads((ROOT / "tests/fixtures/qpdf-outlines.json").read_text())

        self.assertEqual(
            extract_recipe_outlines(document),
            [
                {
                    "outlineId": "herb-toast",
                    "heading": "herb-toast",
                    "section": "breakfast",
                    "pdfPage": 4,
                    "decision": "undecided",
                },
                {
                    "outlineId": "mint-tea",
                    "heading": "mint tea",
                    "section": "dessert",
                    "pdfPage": 9,
                    "decision": "undecided",
                },
            ],
        )


class ValidateContentTests(unittest.TestCase):
    def assert_invalid(self, inventory: dict, recipes: list[dict], message: str) -> None:
        categories, _, _ = valid_documents()
        with self.assertRaisesRegex(ContentValidationError, message):
            validate_documents(categories, inventory, recipes)

    def test_valid_included_and_excluded_entries_report_counts(self) -> None:
        categories, inventory, recipes = valid_documents()

        report = validate_documents(categories, inventory, recipes)

        self.assertEqual(report.outline, 2)
        self.assertEqual(report.included, 1)
        self.assertEqual(report.excluded, 1)
        self.assertEqual(report.undecided, 0)
        self.assertEqual(report.allowed_unknowns, 0)

    def test_duplicate_outline_ids_fail_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        inventory["entries"].append(copy.deepcopy(inventory["entries"][0]))

        self.assert_invalid(inventory, recipes, "herb-toast: duplicate outlineId")

    def test_missing_outline_id_fails_with_the_entry_named(self) -> None:
        _, inventory, recipes = valid_documents()
        del inventory["entries"][0]["outlineId"]

        self.assert_invalid(
            inventory,
            recipes,
            r"inventory\[0\]: outlineId must be a non-empty string",
        )

    def test_deleted_outline_entry_fails_the_expected_source_count(self) -> None:
        _, inventory, recipes = valid_documents()
        inventory["entries"].pop()

        self.assert_invalid(inventory, recipes, "inventory: expected 2 outline entries, found 1")

    def test_missing_decision_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        del inventory["entries"][0]["decision"]

        self.assert_invalid(inventory, recipes, "herb-toast: missing decision")

    def test_unknown_category_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        inventory["entries"][0]["categories"] = ["breakfast"]

        self.assert_invalid(inventory, recipes, "herb-toast: unknown category breakfast")

    def test_unlinked_recipe_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        inventory["entries"][0]["recipeId"] = "missing-herb-toast"

        self.assert_invalid(inventory, recipes, "missing-herb-toast: included inventory entry has no recipe")

    def test_missing_source_metadata_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        del recipes[0]["source"]["heading"]

        self.assert_invalid(inventory, recipes, "herb-toast: source.heading must be a non-empty string")

    def test_missing_recipe_time_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        recipes[0].pop("time", None)

        self.assert_invalid(inventory, recipes, "herb-toast: time must be an object")

    def test_imported_recipe_rejects_placeholder_author(self) -> None:
        categories, inventory, recipes = valid_documents()
        inventory["entries"].pop(0)
        inventory["source"]["expectedOutlineCount"] = 1
        recipes[0]["author"] = "Not stated in source"
        imports = [{
            "recipeId": "herb-toast",
            "source": recipes[0]["source"],
            "approvedAt": "2026-09-13",
        }]

        with self.assertRaisesRegex(ContentValidationError, "herb-toast: author cannot be Not stated in source"):
            validate_documents(categories, inventory, recipes, imports=imports)

    def test_recipe_time_requires_named_prep_and_cook_values(self) -> None:
        _, inventory, recipes = valid_documents()
        recipes[0]["time"] = {"prep": "5 minutes"}

        self.assert_invalid(
            inventory,
            recipes,
            "herb-toast: time.cook must be a non-empty string",
        )

    def test_malformed_graph_range_fails_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        recipes[0]["columns"][0]["actions"][0]["rows"] = [0, 1, 2]

        self.assert_invalid(inventory, recipes, "herb-toast: columns\\[0\\].actions\\[0\\].rows must contain two integers")

    def test_overlapping_graph_ranges_fail_with_the_record_named(self) -> None:
        _, inventory, recipes = valid_documents()
        recipes[0]["columns"][0]["actions"].append(
            {"rows": [0, 1], "label": "overlap"}
        )

        self.assert_invalid(
            inventory,
            recipes,
            r"herb-toast: columns\[0\]\.actions\[\d+\]\.rows overlaps",
        )

    def test_missing_diagram_asset_fails_when_assets_are_required(self) -> None:
        categories, inventory, recipes = valid_documents()
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaisesRegex(
                ContentValidationError, "herb-toast: missing diagram asset diagrams/herb-toast.png"
            ):
                validate_documents(
                    categories,
                    inventory,
                    recipes,
                    asset_root=Path(directory),
                    require_assets=True,
                )

    def test_missing_servings_is_counted_as_an_allowed_unknown(self) -> None:
        categories, inventory, recipes = valid_documents()
        recipes[0]["servings"] = None

        report = validate_documents(categories, inventory, recipes)

        self.assertEqual(report.allowed_unknowns, 1)

if __name__ == "__main__":
    unittest.main()
