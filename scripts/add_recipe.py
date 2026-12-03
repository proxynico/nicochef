#!/usr/bin/env python3
"""Preview or publish a Chef Nico recipe draft."""

from __future__ import annotations

import argparse
from pathlib import Path

if __package__:
    from .library_data import library_root
    from .recipe_intake import RecipeIntake, RecipeIntakeError
else:
    from library_data import library_root
    from recipe_intake import RecipeIntake, RecipeIntakeError


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)

    preview = commands.add_parser("preview", help="validate and redraw an edited draft")
    preview.add_argument("draft", type=Path)

    publish = commands.add_parser("publish", help="add an approved draft to the library")
    publish.add_argument("draft", type=Path)
    publish.add_argument("--approved", action="store_true")
    publish.add_argument("--accept-unknowns", action="store_true")
    return parser


def main(argv: list[str] | None = None) -> int:
    arguments = _parser().parse_args(argv)
    try:
        intake = RecipeIntake(library_root())
        if arguments.command == "preview":
            print(f"preview={intake.preview(arguments.draft)}")
            return 0
        recipe_path = intake.publish(
            arguments.draft,
            approved=arguments.approved,
            accept_unknowns=arguments.accept_unknowns,
        )
        print(f"published={recipe_path}")
        return 0
    except RecipeIntakeError as error:
        print(f"Recipe intake failed: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
