import { describe, expect, test } from "bun:test";

import categories from "../data/categories.json";
import { base as toast } from "./fixtures/library";
import {
  groupRecipesByCategory,
  searchRecipes,
  validateRecipe,
} from "../src/library";
import { CATEGORY_NAMES } from "../src/types";
import type { Recipe } from "../src/types";

const recipes = [toast] as Recipe[];

describe("canonical recipe contracts", () => {
  test("keeps the required category order", () => {
    expect(categories).toEqual([...CATEGORY_NAMES]);
  });

  test("rejects invalid inputs with the recipe id in the reason", () => {
    const invalid = { ...toast, categories: ["breakfast"] } as unknown as Recipe;
    expect(() => validateRecipe(invalid, categories)).toThrow(
      "herb-toast: unknown category breakfast",
    );
  });
});

describe("library selectors", () => {
  test("places a multi-category recipe once on every matching shelf", () => {
    const shelves = groupRecipesByCategory(recipes, categories);

    expect(shelves.map((shelf) => shelf.category)).toEqual(categories);
    expect(shelves.find((shelf) => shelf.category === "sides")?.recipes).toEqual([
      toast,
    ]);
    expect(shelves.find((shelf) => shelf.category === "sandwiches")?.recipes).toEqual([
      toast,
    ]);
  });

  test("sorts recipe names alphabetically within a shelf", () => {
    const later = { ...toast, id: "z-toast", title: "Z Herb Toast" } as Recipe;
    const shelves = groupRecipesByCategory([later, toast], categories);

    expect(
      shelves.find((shelf) => shelf.category === "sides")?.recipes.map(({ title }) => title),
    ).toEqual(["Herb Toast", "Z Herb Toast"]);
  });

  test("trims and ignores case when searching titles", () => {
    expect(searchRecipes(recipes, " HERB ")).toEqual([toast]);
  });

  test("matches assigned category names without duplicating results", () => {
    expect(searchRecipes(recipes, "sandwiches")).toEqual([toast]);
    expect(searchRecipes(recipes, "o")).toEqual([toast]);
  });

  test("returns blank search as the signal to restore shelves", () => {
    expect(searchRecipes(recipes, "   ")).toBeNull();
  });

  test("returns an empty result list for no matches", () => {
    expect(searchRecipes(recipes, "pasta")).toEqual([]);
  });
});
