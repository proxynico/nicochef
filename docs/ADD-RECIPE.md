# Add a recipe

Use this workflow when the library owner supplies a recipe as pasted text, a web link, a photo, or a PDF. The project agent reads the supplied source and converts it directly into the Chef Nico format.

## Draft

1. Read only the source the owner supplied. Do not borrow facts from another version of the recipe. If a web page cannot be read, ask the owner for pasted text, a screenshot, or a downloaded PDF.
2. Create `.recipe-intake/<id>.draft.json` with this shape. Keep raw uploads and drafts outside version control.

   ```json
   {
     "draftVersion": 1,
     "status": "ready",
     "recipe": {
       "id": "recipe-title",
       "title": "Recipe title",
       "servings": "4",
       "categories": ["one-pot"],
       "author": "Source author",
       "source": {"kind": "text", "title": "Family note"},
       "diagram": "/diagrams/recipe-title.png",
       "yield": "Serves 4",
       "time": {"prep": "15 minutes", "cook": "30 minutes"},
       "ingredients": ["1 tbsp olive oil"],
       "columns": [
         {"actions": [{"rows": [0, 0], "label": "Heat the oil"}]}
       ]
     },
     "questions": []
   }
   ```

3. In the selected library folder, compare the draft with `data/recipes/` and `data/recipe-groups.json`, then apply the category and variant rules below. Every draft must have an explicit category and a decision to stand alone or join an existing recipe.
4. Preserve every stated quantity, temperature, duration, and yield. Never infer a missing cooking fact. Use `"Not stated in source"` for missing time or yield, `"Uncredited"` when no chef is stated, and `null` for missing servings.
5. Keep ingredients in cooking order. Build left-to-right action columns with inclusive ingredient row indexes. Every ingredient must connect to at least one action.
6. Put each ambiguity that could affect the cooked result in `questions` and set `status` to `needs-review`.
7. Record provenance with one of these source shapes:

   ```json
   {"kind": "web", "title": "Page title", "url": "https://example.com/recipe"}
   {"kind": "file", "title": "Recipe card", "fileName": "card.jpg", "mediaType": "image"}
   {"kind": "file", "title": "Recipe PDF", "fileName": "recipe.pdf", "mediaType": "pdf"}
   {"kind": "text", "title": "Pasted recipe"}
   ```

8. Validate and draw the draft:

   ```sh
   bun run recipe:preview -- '.recipe-intake/<id>.draft.json'
   ```

Show the owner the title, categories, yield, time, ingredients, unresolved questions, and preview diagram.

## Categories and variants

- Classify the dish by its purpose. Sauces, dressings, and marinades belong in `sauces`; stocks, seasonings, doughs, and fillings in `basics`; vegetables and salads in `sides`; egg dishes in `eggs`; dumplings in `dumplings`; finished soups in `soups`. Keep relevant existing categories too. A stock or condiment ingredient does not make the dish a meat or fish main.
- Use `one-pot` only when the dish cooks in one main pot without a required separately cooked component. Prepared stock and optional serving accompaniments are allowed. An unresolved category needs review; it never defaults to `one-pot`.
- Group the same chef's recipe when only its filling, main ingredient, finish, or serving changes. Prefer the source's meat or seafood option as the default, and keep other options within the recipe. Preserve genuinely different formulas from different chefs as separate entries unless the owner chooses one named recipe family across chefs.
- For a recipe family, use a direct visible list grouped by cooking purpose. Name the chef beside every preparation before selection; selecting one replaces the complete recipe and its source. Keep the direct list as the picker for future recipe families, not a compact menu or chef columns.
- Use `data/recipe-groups.json` for groups. Put the default first; retain source records and old recipe IDs. Each selectable option supplies its complete ingredients, method, servings, time, and source. A duplicate without a distinct option becomes an alias. Verify switching options, old links, and a search by the alternate recipe name before publication.
- Keep file and page references in provenance. Show only the source title in the app. Label an option vegetarian only when all its ingredients support that description; a mushroom filling containing oyster sauce is not vegetarian.

## Review

Apply the owner’s corrections only to the temporary draft, then rerun the preview command. Review is complete when the draft validates, the diagram shows the intended cooking flow, and the owner has answered or accepted every question.

## Publish

Publish once the owner approves:

```sh
bun run recipe:publish -- '.recipe-intake/<id>.draft.json' --approved
```

Add `--accept-unknowns` only when the owner explicitly accepts unresolved questions. Otherwise publishing must stop.

Run `bun run check`, then restart `bun run dev`. Back up the recipe, its source record and PNG in the selected library. Build with `bun run release` when you want to deploy that collection.
