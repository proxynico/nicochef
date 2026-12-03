import type { Category, Recipe, RecipeShelf } from "./types";


// Keep the original record and route identity; attribution belongs in the credit.
export function recipeTitle(recipe: Pick<Recipe, "title" | "author">): string {
  const suffix = ` (${recipe.author.trim()})`;
  return recipe.title.endsWith(suffix)
    ? recipe.title.slice(0, -suffix.length).trim()
    : recipe.title;
}

// Orders recipe titles consistently across shelves, search, and the workspace index.
export function compareTitles(
  left: Pick<Recipe, "title">,
  right: Pick<Recipe, "title">,
): number {
  return left.title.localeCompare(right.title, "en", { sensitivity: "base" });
}

export function validateRecipe(
  recipe: Recipe,
  allowedCategories: readonly string[],
): Recipe {
  if (!recipe.id.trim()) {
    throw new Error("unknown recipe: id must not be empty");
  }
  if (!recipe.title.trim()) {
    throw new Error(`${recipe.id}: title must not be empty`);
  }
  if (recipe.categories.length === 0) {
    throw new Error(`${recipe.id}: at least one category is required`);
  }

  const seen = new Set<string>();
  for (const category of recipe.categories) {
    if (!allowedCategories.includes(category)) {
      throw new Error(`${recipe.id}: unknown category ${category}`);
    }
    if (seen.has(category)) {
      throw new Error(`${recipe.id}: duplicate category ${category}`);
    }
    seen.add(category);
  }

  return recipe;
}

export function groupRecipesByCategory(
  recipes: readonly Recipe[],
  categories: readonly string[],
): RecipeShelf[] {
  return categories.map((category) => {
    const recipesById = new Map<string, Recipe>();
    for (const recipe of recipes) {
      if (recipe.categories.includes(category as Category)) {
        recipesById.set(recipe.id, recipe);
      }
    }

    return {
      category: category as Category,
      recipes: [...recipesById.values()].sort(compareTitles),
    };
  });
}

export function searchRecipes<T extends Recipe & { searchTerms?: string[] }>(
  recipes: readonly T[],
  rawQuery: string,
): T[] | null {
  const query = rawQuery.trim().toLocaleLowerCase("en");
  if (!query) {
    return null;
  }

  const matches = new Map<string, T>();
  for (const recipe of recipes) {
    const titleMatches = recipe.title.toLocaleLowerCase("en").includes(query);
    const categoryMatches = recipe.categories.some((category) => category.includes(query));
    const optionMatches = recipe.searchTerms?.some(term => term.toLocaleLowerCase("en").includes(query));
    if (titleMatches || categoryMatches || optionMatches) {
      matches.set(recipe.id, recipe);
    }
  }

  return [...matches.values()].sort(compareTitles);
}
