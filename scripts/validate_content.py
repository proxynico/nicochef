#!/usr/bin/env python3
"""Fail-fast integrity checks for inventory, recipe graphs, and diagram assets."""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path
from typing import Any


if __package__:
    from .library_data import CATEGORIES, documents, library_root, optional_document
else:
    from library_data import CATEGORIES, documents, library_root, optional_document


class ContentValidationError(ValueError):
    """Reports one or more content errors with searchable record identifiers."""


@dataclass(frozen=True)
class ValidationReport:
    outline: int
    included: int
    excluded: int
    undecided: int
    allowed_unknowns: int
    imported: int = 0

    def summary(self) -> str:
        return (
            f"outline={self.outline} included={self.included} "
            f"excluded={self.excluded} undecided={self.undecided} "
            f"imported={self.imported} allowed_unknowns={self.allowed_unknowns}"
        )


def _record_name(value: object, fallback: str) -> str:
    if isinstance(value, str) and value.strip():
        return value
    return fallback


def validate_graph(recipe: dict[str, Any], recipe_id: str, errors: list[str]) -> None:
    ingredients = recipe.get("ingredients")
    if not isinstance(ingredients, list) or not ingredients:
        errors.append(f"{recipe_id}: ingredients must be a non-empty array")
        return
    for index, ingredient in enumerate(ingredients):
        if not isinstance(ingredient, str) or not ingredient.strip():
            errors.append(f"{recipe_id}: ingredients[{index}] must be a non-empty string")

    columns = recipe.get("columns")
    if not isinstance(columns, list) or not columns:
        errors.append(f"{recipe_id}: columns must be a non-empty array")
        return
    connected_rows: set[int] = set()
    for column_index, column in enumerate(columns):
        if not isinstance(column, dict):
            errors.append(f"{recipe_id}: columns[{column_index}] must be an object")
            continue
        actions = column.get("actions")
        if not isinstance(actions, list):
            errors.append(f"{recipe_id}: columns[{column_index}].actions must be an array")
            continue
        occupied_rows: set[int] = set()
        for action_index, action in enumerate(actions):
            prefix = f"{recipe_id}: columns[{column_index}].actions[{action_index}]"
            if not isinstance(action, dict):
                errors.append(f"{prefix} must be an object")
                continue
            rows = action.get("rows")
            if (
                not isinstance(rows, list)
                or len(rows) != 2
                or any(isinstance(row, bool) or not isinstance(row, int) for row in rows)
            ):
                errors.append(f"{prefix}.rows must contain two integers")
                continue
            start, end = rows
            if start < 0 or end < start or end >= len(ingredients):
                errors.append(
                    f"{prefix}.rows must be an inclusive range within 0..{len(ingredients) - 1}"
                )
                continue
            action_rows = set(range(start, end + 1))
            if occupied_rows.intersection(action_rows):
                errors.append(f"{prefix}.rows overlaps another action in column {column_index}")
            occupied_rows.update(action_rows)
            connected_rows.update(action_rows)
            label = action.get("label")
            if not isinstance(label, str) or not label.strip():
                errors.append(f"{prefix}.label must be a non-empty string")

    if len(connected_rows) != len(ingredients):
        errors.append(f"{recipe_id}: every ingredient must connect to an action")


def _validate_source(source: object, prefix: str, errors: list[str]) -> None:
    if not isinstance(source, dict):
        errors.append(f"{prefix} must be an object")
        return

    kind = source.get("kind")
    if kind not in {"book", "web", "file", "text"}:
        errors.append(f"{prefix}.kind must be book, web, file, or text")
        return
    if not isinstance(source.get("title"), str) or not source["title"].strip():
        errors.append(f"{prefix}.title must be a non-empty string")

    if kind == "book":
        if not isinstance(source.get("heading"), str) or not source["heading"].strip():
            errors.append(f"{prefix}.heading must be a non-empty string")
        page = source.get("pdfPage")
        if isinstance(page, bool) or not isinstance(page, int) or page < 1:
            errors.append(f"{prefix}.pdfPage must be a positive integer")
    elif kind == "web":
        url = source.get("url")
        if not isinstance(url, str) or not url.startswith(("http://", "https://")):
            errors.append(f"{prefix}.url must be an HTTP or HTTPS URL")
    elif kind == "file":
        if not isinstance(source.get("fileName"), str) or not source["fileName"].strip():
            errors.append(f"{prefix}.fileName must be a non-empty string")
        if source.get("mediaType") not in {"image", "pdf", "text"}:
            errors.append(f"{prefix}.mediaType must be image, pdf, or text")


def _import_records(imports: object) -> tuple[dict[str, dict[str, Any]], list[str]]:
    errors: list[str] = []
    if not isinstance(imports, list):
        return {}, ["imports must be an array"]

    by_recipe_id: dict[str, dict[str, Any]] = {}
    for index, record in enumerate(imports):
        prefix = f"imports[{index}]"
        if not isinstance(record, dict):
            errors.append(f"{prefix} must be an object")
            continue
        recipe_id = record.get("recipeId")
        if not isinstance(recipe_id, str) or not recipe_id.strip():
            errors.append(f"{prefix}.recipeId must be a non-empty string")
            continue
        if recipe_id in by_recipe_id:
            errors.append(f"{recipe_id}: duplicate import record")
        by_recipe_id[recipe_id] = record
        _validate_source(record.get("source"), f"{recipe_id}: import source", errors)
        approved_at = record.get("approvedAt")
        if not isinstance(approved_at, str) or not approved_at.strip():
            errors.append(f"{recipe_id}: import approvedAt must be a non-empty string")
    return by_recipe_id, errors


def _inventory_report(
    categories: object, inventory: object
) -> tuple[ValidationReport, list[str], dict[str, dict[str, Any]], set[str]]:
    errors: list[str] = []
    if (
        not isinstance(categories, list)
        or not categories
        or any(not isinstance(category, str) or not category for category in categories)
    ):
        raise ContentValidationError("categories must be a non-empty array of strings")
    if len(set(categories)) != len(categories):
        errors.append("categories: duplicate category")
    allowed_categories = set(categories)

    if inventory is None:
        return ValidationReport(0, 0, 0, 0, 0), errors, {}, allowed_categories
    if not isinstance(inventory, dict):
        raise ContentValidationError("inventory must be an object")
    source = inventory.get("source")
    if not isinstance(source, dict):
        errors.append("inventory: source must be an object")
        source = {}
    for field in ("title", "author"):
        if not isinstance(source.get(field), str) or not source[field].strip():
            errors.append(f"inventory: source.{field} must be a non-empty string")

    entries = inventory.get("entries")
    if not isinstance(entries, list):
        raise ContentValidationError("inventory entries must be an array")
    expected_outline_count = source.get("expectedOutlineCount")
    if (
        isinstance(expected_outline_count, bool)
        or not isinstance(expected_outline_count, int)
        or expected_outline_count < 1
    ):
        errors.append("inventory: source.expectedOutlineCount must be a positive integer")
    elif len(entries) != expected_outline_count:
        errors.append(
            f"inventory: expected {expected_outline_count} outline entries, found {len(entries)}"
        )

    entries_by_recipe_id: dict[str, dict[str, Any]] = {}
    seen_outline_ids: set[str] = set()
    included = 0
    excluded = 0
    undecided = 0
    for index, entry in enumerate(entries):
        if not isinstance(entry, dict):
            errors.append(f"inventory[{index}]: entry must be an object")
            continue
        raw_outline_id = entry.get("outlineId")
        outline_id = _record_name(raw_outline_id, f"inventory[{index}]")
        if not isinstance(raw_outline_id, str) or not raw_outline_id.strip():
            errors.append(f"{outline_id}: outlineId must be a non-empty string")
        if outline_id in seen_outline_ids:
            errors.append(f"{outline_id}: duplicate outlineId")
        seen_outline_ids.add(outline_id)
        for field in ("heading", "section"):
            if not isinstance(entry.get(field), str) or not entry[field].strip():
                errors.append(f"{outline_id}: {field} must be a non-empty string")
        page = entry.get("pdfPage")
        if isinstance(page, bool) or not isinstance(page, int) or page < 1:
            errors.append(f"{outline_id}: pdfPage must be a positive integer")

        decision = entry.get("decision")
        if decision == "include":
            included += 1
            recipe_id = entry.get("recipeId")
            if not isinstance(recipe_id, str) or not recipe_id.strip():
                errors.append(f"{outline_id}: included entry requires recipeId")
            else:
                if recipe_id in entries_by_recipe_id:
                    errors.append(f"{recipe_id}: duplicate inventory recipeId")
                entries_by_recipe_id[recipe_id] = entry
            entry_categories = entry.get("categories")
            if not isinstance(entry_categories, list) or not entry_categories:
                errors.append(f"{outline_id}: included entry requires categories")
            else:
                for category in entry_categories:
                    if category not in allowed_categories:
                        errors.append(f"{outline_id}: unknown category {category}")
        elif decision == "exclude":
            excluded += 1
            if not isinstance(entry.get("exclusionReason"), str) or not entry[
                "exclusionReason"
            ].strip():
                errors.append(f"{outline_id}: excluded entry requires exclusionReason")
        else:
            undecided += 1
            if decision is None:
                errors.append(f"{outline_id}: missing decision")
            else:
                errors.append(f"{outline_id}: invalid decision {decision}")

    return (
        ValidationReport(
            outline=len(entries),
            included=included,
            excluded=excluded,
            undecided=undecided,
            allowed_unknowns=0,
        ),
        errors,
        entries_by_recipe_id,
        allowed_categories,
    )


def validate_inventory(categories: object, inventory: object) -> ValidationReport:
    report, errors, _, _ = _inventory_report(categories, inventory)
    if errors:
        raise ContentValidationError("\n".join(errors))
    return report


def validate_documents(
    categories: object,
    inventory: object,
    recipes: object,
    *,
    imports: object | None = None,
    asset_root: Path | None = None,
    require_assets: bool = False,
) -> ValidationReport:
    report, errors, entries_by_recipe_id, allowed_categories = _inventory_report(
        categories, inventory
    )
    source = inventory["source"] if inventory and isinstance(inventory.get("source"), dict) else {}
    if not isinstance(recipes, list):
        raise ContentValidationError("recipes must be an array")
    imports_by_recipe_id, import_errors = _import_records(imports or [])
    errors.extend(import_errors)

    recipes_by_id: dict[str, dict[str, Any]] = {}
    allowed_unknowns = 0
    for index, recipe in enumerate(recipes):
        if not isinstance(recipe, dict):
            errors.append(f"recipes[{index}]: recipe must be an object")
            continue
        recipe_id = _record_name(recipe.get("id"), f"recipes[{index}]")
        if recipe_id in recipes_by_id:
            errors.append(f"{recipe_id}: duplicate recipe id")
        recipes_by_id[recipe_id] = recipe
        entry = entries_by_recipe_id.get(recipe_id)
        import_record = imports_by_recipe_id.get(recipe_id)
        if entry is None and import_record is None:
            errors.append(f"{recipe_id}: recipe is not linked from inventory or imports")
        elif entry is not None and import_record is not None:
            errors.append(f"{recipe_id}: recipe is linked from both inventory and imports")

        title = recipe.get("title")
        if not isinstance(title, str) or not title.strip():
            errors.append(f"{recipe_id}: title must be a non-empty string")
        if recipe.get("servings") is None:
            allowed_unknowns += 1
        elif not isinstance(recipe.get("servings"), str) or not recipe["servings"].strip():
            errors.append(f"{recipe_id}: servings must be a non-empty string or null")
        author = recipe.get("author")
        if not isinstance(author, str) or not author.strip():
            errors.append(f"{recipe_id}: author must be a non-empty string")
        elif import_record is not None and author.strip() == "Not stated in source":
            errors.append(f"{recipe_id}: author cannot be Not stated in source")
        elif entry is not None and author != source.get("author"):
            errors.append(f"{recipe_id}: author does not match inventory source")

        recipe_time = recipe.get("time")
        if not isinstance(recipe_time, dict):
            errors.append(f"{recipe_id}: time must be an object")
        else:
            for field in ("prep", "cook"):
                value = recipe_time.get(field)
                if not isinstance(value, str) or not value.strip():
                    errors.append(
                        f"{recipe_id}: time.{field} must be a non-empty string"
                    )

        recipe_categories = recipe.get("categories")
        if not isinstance(recipe_categories, list) or not recipe_categories:
            errors.append(f"{recipe_id}: categories must be a non-empty array")
        else:
            for category in recipe_categories:
                if category not in allowed_categories:
                    errors.append(f"{recipe_id}: unknown category {category}")
            if entry is not None and recipe_categories != entry.get("categories"):
                errors.append(f"{recipe_id}: categories do not match inventory")

        recipe_source = recipe.get("source")
        _validate_source(recipe_source, f"{recipe_id}: source", errors)
        if isinstance(recipe_source, dict):
            if entry is not None:
                if recipe_source.get("kind") != "book":
                    errors.append(f"{recipe_id}: inventory source must use kind book")
                if recipe_source.get("title") != source.get("title"):
                    errors.append(f"{recipe_id}: source.title does not match inventory source")
                if recipe_source.get("heading") != entry.get("heading"):
                    errors.append(f"{recipe_id}: source.heading does not match inventory")
                if recipe_source.get("pdfPage") != entry.get("pdfPage"):
                    errors.append(f"{recipe_id}: source.pdfPage does not match inventory")
            elif import_record is not None and recipe_source != import_record.get("source"):
                errors.append(f"{recipe_id}: source does not match import record")

        validate_graph(recipe, recipe_id, errors)

        diagram = recipe.get("diagram")
        if not isinstance(diagram, str) or not diagram.startswith("/diagrams/"):
            errors.append(f"{recipe_id}: diagram must start with /diagrams/")
        elif require_assets:
            if asset_root is None:
                raise ValueError("asset_root is required when require_assets is true")
            asset_path = asset_root / diagram.removeprefix("/")
            if not asset_path.is_file():
                errors.append(f"{recipe_id}: missing diagram asset {diagram.removeprefix('/')}")

    for recipe_id in entries_by_recipe_id:
        if recipe_id not in recipes_by_id:
            errors.append(f"{recipe_id}: included inventory entry has no recipe")
    for recipe_id in imports_by_recipe_id:
        if recipe_id not in recipes_by_id:
            errors.append(f"{recipe_id}: import record has no recipe")

    if errors:
        raise ContentValidationError("\n".join(errors))
    return ValidationReport(
        outline=report.outline,
        included=report.included,
        excluded=report.excluded,
        undecided=report.undecided,
        allowed_unknowns=allowed_unknowns,
        imported=len(imports_by_recipe_id),
    )


def validate_recipe_groups(groups: object, recipes: list[dict[str, Any]]) -> None:
    if not isinstance(groups, list):
        raise ContentValidationError("recipe groups must be an array")
    records = {recipe["id"]: recipe for recipe in recipes}
    seen: set[str] = set()
    for group in groups:
        if not isinstance(group, dict) or not isinstance(group.get("title"), str) or not group["title"].strip():
            raise ContentValidationError("recipe group requires a title")
        options = group.get("options")
        aliases = group.get("aliases")
        if not isinstance(options, list) or not options or not isinstance(aliases, list):
            raise ContentValidationError("recipe group requires options and aliases")
        for option in options:
            if not isinstance(option, dict) or any(not isinstance(option.get(k), str) for k in ("recipeId", "label", "note")) or not option["label"].strip():
                raise ContentValidationError("invalid recipe group option")
        primary = group.get("defaultId")
        if not isinstance(primary, str) or primary not in records or options[0]["recipeId"] != primary:
            raise ContentValidationError("first recipe group option must be its existing default")
        sections = group.get("sections")
        if sections is not None:
            if not isinstance(sections, list) or not sections:
                raise ContentValidationError(f"{primary}: recipe sections must be a non-empty array")
            section_ids: list[str] = []
            for section in sections:
                if (not isinstance(section, dict) or not isinstance(section.get("heading"), str)
                        or not section["heading"].strip() or not isinstance(section.get("recipeIds"), list)
                        or not section["recipeIds"] or any(not isinstance(id, str) for id in section["recipeIds"])):
                    raise ContentValidationError(f"{primary}: invalid recipe section")
                section_ids.extend(section["recipeIds"])
            option_ids = [option["recipeId"] for option in options]
            if len(section_ids) != len(option_ids) or len(set(section_ids)) != len(option_ids) or set(section_ids) != set(option_ids):
                raise ContentValidationError(f"{primary}: sections must contain each option exactly once")
        for recipe_id in [o["recipeId"] for o in options] + aliases:
            if not isinstance(recipe_id, str) or recipe_id not in records:
                raise ContentValidationError("recipe group references a missing recipe")
            if recipe_id in seen:
                raise ContentValidationError(f"{recipe_id}: recipe belongs to multiple groups")
            if sections is None and records[recipe_id]["author"] != records[primary]["author"]:
                raise ContentValidationError(f"{recipe_id}: recipe group mixes chefs")
            seen.add(recipe_id)


def validate_library(root: Path, *, require_assets: bool = True) -> ValidationReport:
    recipes = documents(root, "recipes")
    validate_recipe_groups(optional_document(root / "data/recipe-groups.json", []), recipes)
    return validate_documents(
        CATEGORIES, optional_document(root / "data/source-inventory.json", None), recipes,
        imports=documents(root, "imports"), asset_root=root / "public", require_assets=require_assets,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-assets", action="store_true")
    print(validate_library(library_root(), require_assets=not parser.parse_args().skip_assets).summary())
