import { recipeTitle } from "./library";
import type { Recipe } from "./types";

export interface RecipeOption {
  recipeId: string;
  label: string;
  note: string;
}

export interface RecipeSection {
  heading: string;
  recipeIds: string[];
}

export interface RecipeGroup {
  defaultId: string;
  title: string;
  options: RecipeOption[];
  aliases: string[];
  sections?: RecipeSection[];
}

export interface LibraryRecipe extends Recipe {
  options: (RecipeOption & Pick<Recipe, "author">)[];
  sections: RecipeSection[];
  selectedOptionId: string;
  searchTerms: string[];
}

// Keep each source record intact; group only the browsing entries and route aliases.
export function buildRecipeLibrary(records: Recipe[], groups: RecipeGroup[]) {
  const recordsById = new Map(records.map(recipe => [recipe.id, recipe]));
  const recipeById = new Map<string, LibraryRecipe>();
  const grouped = new Set<string>();
  const recipes: LibraryRecipe[] = [];

  function record(id: string): Recipe {
    const recipe = recordsById.get(id);
    if (!recipe) throw new Error(`Recipe group references missing recipe: ${id}`);
    return recipe;
  }

  for (const group of groups) {
    const primary = record(group.defaultId);
    if (group.options[0]?.recipeId !== primary.id) {
      throw new Error(`${primary.id}: first option must be the default`);
    }
    if (group.sections) {
      const sectionIds = group.sections.flatMap(section => section.recipeIds);
      const optionIds = group.options.map(option => option.recipeId);
      if (
        group.sections.length === 0 ||
        group.sections.some(section => !section.heading.trim() || section.recipeIds.length === 0) ||
        sectionIds.length !== optionIds.length ||
        new Set(sectionIds).size !== optionIds.length ||
        sectionIds.some(id => !optionIds.includes(id))
      ) throw new Error(`${primary.id}: sections must contain each option exactly once`);
    }
    const ids = [...group.options.map(option => option.recipeId), ...group.aliases];
    for (const id of ids) {
      if (grouped.has(id)) throw new Error(`Recipe appears in multiple groups: ${id}`);
      if (!group.sections && record(id).author !== primary.author) {
        throw new Error(`${id}: group mixes chefs`);
      }
      grouped.add(id);
    }
    const options = group.options.map(option => ({
      ...option,
      author: record(option.recipeId).author,
    }));
    const searchTerms = [
      group.title,
      ...ids.map(id => recipeTitle(record(id))),
      ...options.map(option => option.label),
      ...(group.sections ? options.map(option => option.author) : []),
    ];
    const categories = group.sections
      ? [...new Set(group.options.flatMap(option => record(option.recipeId).categories))]
      : null;
    for (const option of group.options) {
      const selected: LibraryRecipe = {
        ...record(option.recipeId),
        id: primary.id,
        title: group.title,
        categories: categories ?? record(option.recipeId).categories,
        options,
        sections: group.sections ?? [],
        selectedOptionId: option.recipeId,
        searchTerms,
      };
      recipeById.set(option.recipeId, selected);
      if (option.recipeId === primary.id) {
        recipes.push(selected);
        for (const alias of group.aliases) recipeById.set(alias, selected);
      }
    }
  }
  for (const recipe of records) {
    if (grouped.has(recipe.id)) continue;
    const entry: LibraryRecipe = {
      ...recipe,
      title: recipeTitle(recipe),
      options: [],
      sections: [],
      selectedOptionId: recipe.id,
      searchTerms: [],
    };
    recipes.push(entry);
    recipeById.set(recipe.id, entry);
  }
  return { recipes, recipeById };
}
