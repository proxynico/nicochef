"""Draw a printable ingredient list and a step-by-step cooking diagram."""

import argparse
import json
import struct
import subprocess
import tempfile
import textwrap
from pathlib import Path
from xml.etree import ElementTree as ET

if __package__:
    from .library_data import library_root
    from .validate_content import validate_graph
else:
    from library_data import library_root
    from validate_content import validate_graph


def drawing(recipe, width=3840):
    errors = []
    validate_graph(recipe, recipe.get("id", "recipe"), errors)
    if errors:
        raise ValueError("\n".join(errors))
    for field in ("title", "yield"):
        if not isinstance(recipe.get(field), str):
            raise ValueError(f"Missing {field}")
    time = recipe.get("time")
    if not isinstance(time, dict) or any(not isinstance(time.get(k), str) for k in ("prep", "cook")):
        raise ValueError("Missing preparation or cooking time")
    if width < 1200:
        raise ValueError("Diagram width must be at least 1200 pixels")

    canvas = ET.Element("svg", xmlns="http://www.w3.org/2000/svg")
    ET.SubElement(canvas, "rect", width="100%", height="100%", fill="#faf8f4")
    y = 48

    def text(x, line, size, color="#201e1c"):
        node = ET.SubElement(canvas, "text", x=str(x), y=str(y), fill=color)
        node.set("font-family", "monospace")
        node.set("font-size", str(size))
        node.text = line

    def paragraph(value, x=36, size=20):
        nonlocal y
        columns = int((1160 - x) / (size * 0.67))
        for line in textwrap.wrap(value, width=columns, break_on_hyphens=False):
            text(x, line, size)
            y += size + 9

    def heading(label):
        nonlocal y
        y += 18
        text(36, label, 24, "#894321")
        y += 39

    paragraph(recipe["title"], size=34)
    paragraph(recipe["yield"])
    paragraph("Prep: " + time["prep"] + "     Cook: " + time["cook"])
    heading("Ingredients")
    for index, ingredient in enumerate(recipe["ingredients"], 1):
        text(36, str(index), 18, "#675e55")
        paragraph(ingredient, x=112)
    heading("Method")
    for stage, column in enumerate(recipe["columns"], 1):
        for action in column["actions"]:
            first, last = action["rows"]
            span = str(first + 1) if first == last else f"{first + 1}–{last + 1}"
            text(36, f"Step {stage}", 19)
            text(160, f"Use {span}", 18, "#675e55")
            paragraph(action["label"], x=348)
            y += 10

    height = round((y + 20) * width / 1200)
    canvas.set("width", str(width))
    canvas.set("height", str(height))
    canvas.set("viewBox", f"0 0 1200 {y + 20}")
    return ET.tostring(canvas, encoding="utf-8"), (width, height)


def png_size(path):
    with path.open("rb") as file:
        header = file.read(24)
    if len(header) != 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR":
        raise ValueError(f"{path}: invalid PNG header")
    return struct.unpack(">II", header[16:24])


def render(recipe, destination, *, check=False, width=3840):
    svg, expected = drawing(recipe, width)
    if check:
        if png_size(destination) != expected:
            raise ValueError(f"{destination}: diagram size differs from the recipe; redraw it")
        return
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination.parent) as directory:
        source = Path(directory) / "diagram.svg"
        source.write_bytes(svg)
        image = Path(directory) / "diagram.png"
        font = next((str(path) for path in (
            Path("/System/Library/Fonts/Menlo.ttc"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
        ) if path.is_file()), "monospace")
        subprocess.run(["magick", "-font", font, str(source), "-strip", "-depth", "8", "+dither", "-colors", "64", f"PNG8:{image}"], check=True)
        if png_size(image) != expected:
            raise ValueError("ImageMagick produced unexpected diagram dimensions")
        image.replace(destination)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    root = library_root()
    for path in sorted((root / "data/recipes").glob("*.json")):
        recipe = json.loads(path.read_text())
        if recipe["id"] != path.stem or recipe["diagram"] != f"/diagrams/{path.stem}.png":
            raise ValueError(f"{path}: mismatched recipe ID or diagram path")
        render(recipe, root / "public/diagrams" / (path.stem + ".png"), check=args.check)
