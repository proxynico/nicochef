<p align="center">
  <img src="assets/brand/favicon.svg" width="96" height="96" alt="A white chef’s hat with an orange band">
</p>

<h1 align="center">nicochef</h1>

<p align="center"><b>Turn your own recipes into a searchable cookbook with adjustable servings and step-by-step cooking diagrams.</b></p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT license"></a>
  <a href="#install"><img src="https://img.shields.io/badge/platform-Web-lightgrey" alt="Web platform"></a>
</p>

<p align="center">
  <img src="assets/readme-demo.png" width="720" alt="Herb Toast preview. Bread toasts while oil and herbs are mixed, then all three come together.">
</p>

A new installation opens with an empty library. Add a recipe on your computer and browse it locally, or build a static site to share your collection.

## Why this one

- See which ingredients go into each step. Select a step to highlight them.
- Change the serving count to scale quantities. A recipe with a batch yield keeps its original amounts.
- Keep variations together. Each preparation retains its own ingredients, method and source.

## Try asking

With a coding assistant in this checkout, try “Turn this recipe into a draft” or “Show me its diagram before adding it.” Review the draft and approve the recipe when it is ready.

## Routines

| To | Do this |
| --- | --- |
| Find dinner | Search for a title, category or preparation. |
| Save a favorite | Star it on the index. Stars stay in that browser. |
| Cook for more people | Open the recipe and choose a serving count beside Ingredients. |

## Install

Install [Bun](https://bun.sh/) and Python 3.11 or later. To draw recipe previews, install [ImageMagick](https://imagemagick.org/) with the `magick` command. On Ubuntu, install `librsvg2-bin` as well.

~~~sh
git clone https://github.com/proxynico/nicochef-framework.git
cd nicochef-framework
bun install --frozen-lockfile
bun run dev
~~~

Open the local address printed by Bun. To add your first recipe, follow the [recipe workflow](docs/ADD-RECIPE.md).

## Tools

| Command | Result |
| --- | --- |
| `bun run recipe:preview -- draft.json` | Draws a PNG beside the draft. |
| `bun run recipe:publish -- draft.json --approved` | Adds the reviewed recipe to your selected library. |
| `bun run validate:content` | Checks recipe records, source references, groups and diagrams. |
| `bun run release` | Validates your selected library and builds the site in `dist/`. |

## How it works

The importer saves recipe files, their source records and diagrams in your library folder. At build time, the app reads the recipes and their preparation groups. Search, serving controls and ingredient highlighting then run in the browser.

Anyone who can open a hosted build can read the recipes included in it. Choose the collection intended for that site's visitors when you build it.

## Configuration

| Variable | Purpose | Default |
| --- | --- | --- |
| `CHEF_LIBRARY` | Path outside this checkout to a collection containing `data/recipes/` | `.chef-library/` in this checkout |
| `PORT` | Local development port | `3000` |

Git ignores the default library, generated catalog and built site. Back up the library separately. To use an existing collection, set `CHEF_LIBRARY` before importing, running the development server or building.

## Development

~~~sh
bun run check
~~~

The check runs the browser and Python tests, validates the selected collection, checks diagram dimensions and builds the site. The tests use fictional records. After editing a recipe by hand, run `python3 scripts/diagrams.py` to redraw diagrams, then restart the development server.

## License

The framework is distributed under the [MIT License](LICENSE). Each installation supplies its own recipes and is responsible for permission to share them.
