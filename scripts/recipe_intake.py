#!/usr/bin/env python3
"""Preview and publish agent-authored Chef Nico recipe drafts."""

from __future__ import annotations

import json
import re
import subprocess
import tempfile
import unicodedata
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

if __package__:
    from .library_data import CATEGORIES
    from .diagrams import render
    from .validate_content import validate_graph, validate_library
else:
    from library_data import CATEGORIES
    from diagrams import render
    from validate_content import validate_graph, validate_library


UNKNOWN = "Not stated in source"
DEFAULT_CHEF = "Uncredited"


class RecipeIntakeError(ValueError):
    """Reports a draft, preview, or publishing failure."""


def _slugify(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode()
    slug = re.sub(r"[^a-z0-9]+", "-", normalized.lower()).strip("-")
    if not slug:
        raise RecipeIntakeError("recipe title could not produce a stable id")
    return slug[:80].rstrip("-")


def _required_string(value: object, field: str, errors: list[str]) -> str:
    if not isinstance(value, str) or not value.strip():
        errors.append(f"{field} must be a non-empty string")
        return ""
    return value.strip()


def canonical_recipe(
    payload: object,
    source: dict[str, Any],
) -> tuple[dict[str, Any], list[str]]:
    if not isinstance(payload, dict):
        raise RecipeIntakeError("recipe draft must contain a recipe object")
    errors: list[str] = []
    title = _required_string(payload.get("title"), "title", errors)
    recipe_id = _slugify(title) if title else "invalid-recipe"

    servings = payload.get("servings")
    if servings is not None and (not isinstance(servings, str) or not servings.strip()):
        errors.append("servings must be a non-empty string or null")
    recipe_yield = payload.get("yield")
    if not isinstance(recipe_yield, str) or not recipe_yield.strip():
        recipe_yield = UNKNOWN
    author = payload.get("author")
    if not isinstance(author, str) or not author.strip() or author.strip() == UNKNOWN:
        author = DEFAULT_CHEF

    categories = payload.get("categories")
    if not isinstance(categories, list) or not categories:
        errors.append("categories must contain at least one existing category")
        categories = []
    else:
        seen: set[str] = set()
        for category in categories:
            if category not in CATEGORIES:
                errors.append(f"unknown category {category}")
            elif category in seen:
                errors.append(f"duplicate category {category}")
            else:
                seen.add(category)

    time_value = payload.get("time")
    if not isinstance(time_value, dict):
        time_value = {}
    prep = time_value.get("prep")
    cook = time_value.get("cook")
    if not isinstance(prep, str) or not prep.strip():
        prep = UNKNOWN
    if not isinstance(cook, str) or not cook.strip():
        cook = UNKNOWN

    ingredients = payload.get("ingredients")
    if not isinstance(ingredients, list) or not ingredients:
        errors.append("ingredients must be a non-empty array")
        ingredients = []
    elif any(not isinstance(item, str) or not item.strip() for item in ingredients):
        errors.append("every ingredient must be a non-empty string")

    columns = payload.get("columns")
    if not isinstance(columns, list) or not columns:
        errors.append("columns must be a non-empty array")
        columns = []

    recipe = {
        "id": recipe_id,
        "title": title,
        "servings": servings.strip() if isinstance(servings, str) else None,
        "categories": categories,
        "author": author.strip(),
        "source": source,
        "diagram": f"/diagrams/{recipe_id}.png",
        "yield": recipe_yield.strip(),
        "time": {"prep": prep.strip(), "cook": cook.strip()},
        "ingredients": ingredients,
        "columns": columns,
    }

    if not errors:
        validate_graph(recipe, recipe_id, errors)
    return recipe, errors


def _questions(payload: object) -> list[str]:
    if not isinstance(payload, dict):
        return []
    questions = payload.get("questions", [])
    if not isinstance(questions, list):
        raise RecipeIntakeError("questions must be an array of strings")
    if any(not isinstance(question, str) or not question.strip() for question in questions):
        raise RecipeIntakeError("questions must contain only non-empty strings")
    return [question.strip() for question in questions]


class RecipeIntake:
    """Validate review drafts and publish approved canonical recipes."""

    def __init__(self, root: Path) -> None:
        self.root = root.resolve()

    def _read_draft(self, draft_path: Path) -> tuple[dict[str, Any], dict[str, Any]]:
        try:
            draft = json.loads(draft_path.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as error:
            raise RecipeIntakeError(f"could not read recipe draft: {error}") from error
        if not isinstance(draft, dict) or draft.get("draftVersion") != 1:
            raise RecipeIntakeError("recipe draft must use draftVersion 1")
        recipe_value = draft.get("recipe")
        source = recipe_value.get("source") if isinstance(recipe_value, dict) else None
        if not isinstance(source, dict):
            raise RecipeIntakeError("recipe draft is missing source metadata")
        recipe, errors = canonical_recipe(recipe_value, source)
        if errors:
            raise RecipeIntakeError("recipe draft failed validation:\n- " + "\n- ".join(errors))
        return draft, recipe

    def preview(self, draft_path: Path) -> Path:
        _, recipe = self._read_draft(draft_path)
        preview_path = draft_path.with_name(draft_path.name.removesuffix(".json").removesuffix(".draft") + ".preview.png")
        try:
            render(recipe, preview_path)
        except (OSError, RuntimeError, ValueError, subprocess.CalledProcessError) as error:
            raise RecipeIntakeError(f"could not render recipe preview: {error}") from error
        return preview_path

    def publish(
        self,
        draft_path: Path,
        *,
        approved: bool,
        accept_unknowns: bool = False,
    ) -> Path:
        if not approved:
            raise RecipeIntakeError("publishing requires explicit approval")
        draft, recipe = self._read_draft(draft_path)
        questions = _questions(draft)
        if questions and not accept_unknowns:
            raise RecipeIntakeError(
                "recipe draft still has review questions:\n- " + "\n- ".join(questions)
            )

        recipe_id = recipe["id"]
        recipe_path = self.root / "data" / "recipes" / f"{recipe_id}.json"
        import_path = self.root / "data" / "imports" / f"{recipe_id}.json"
        diagram_path = self.root / "public" / "diagrams" / f"{recipe_id}.png"
        collisions = [path for path in (recipe_path, import_path, diagram_path) if path.exists()]
        if collisions:
            raise RecipeIntakeError(
                "recipe already exists: " + ", ".join(str(path) for path in collisions)
            )

        import_record = {
            "recipeId": recipe_id,
            "source": recipe["source"],
            "approvedAt": datetime.now(UTC).isoformat(),
        }
        created: list[Path] = []
        try:
            _atomic_json(recipe_path, recipe)
            created.append(recipe_path)
            _atomic_json(import_path, import_record)
            created.append(import_path)
            render(recipe, diagram_path)
            created.append(diagram_path)
            validate_library(self.root)
        except Exception as error:
            for path in reversed(created):
                path.unlink(missing_ok=True)
            if isinstance(error, RecipeIntakeError):
                raise
            raise RecipeIntakeError(f"could not publish recipe: {error}") from error
        return recipe_path


def _atomic_text(path: Path, value: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=path.parent, delete=False) as file:
        file.write(value)
        temporary = Path(file.name)
    temporary.replace(path)


def _atomic_json(path: Path, value: object) -> None:
    _atomic_text(path, json.dumps(value, ensure_ascii=False, indent=2) + "\n")
