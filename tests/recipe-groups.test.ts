import { expect, test } from 'bun:test';
import { groups, records } from './fixtures/library';
import { buildRecipeLibrary } from '../src/recipe-groups';

test('the curated catalog retains every source route and each option uses its own source facts', () => {
  const { recipes, recipeById } = buildRecipeLibrary(records, groups);
  expect(recipes).toHaveLength(5);
  expect(recipeById.size).toBe(records.length);
  expect(recipes.filter(recipe => recipe.categories.includes('sauces'))).toHaveLength(2);
  for (const group of groups) {
    for (const option of group.options) {
      const original = records.find(recipe => recipe.id === option.recipeId);
      const resolved = recipeById.get(option.recipeId);
      expect(resolved?.id).toBe(group.defaultId);
      expect(resolved?.ingredients).toEqual(original?.ingredients);
      expect(resolved?.columns).toEqual(original?.columns);
      expect(resolved?.time).toEqual(original?.time);
      expect(resolved?.servings).toEqual(original?.servings);
      expect(resolved?.source).toEqual(original?.source);
      expect(resolved?.author).toBe(original?.author);
    }
    for (const alias of group.aliases) expect(recipeById.get(alias)).toBe(recipeById.get(group.defaultId));
  }
  expect(() => buildRecipeLibrary(records, [{ defaultId: 'missing', title: 'Invalid', options: [], aliases: [] }])).toThrow('missing recipe');
  const spreads = recipes.find(recipe => recipe.id === 'bean-spread');
  expect(spreads?.title).toBe('Spreads');
  expect(spreads?.categories).toContain('basics');
  expect(spreads?.options.map(option => option.author)).toEqual(['Test Kitchen', 'Garden Kitchen']);
});
