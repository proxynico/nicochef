import { expect, test } from "bun:test";
import { readStars, sortStarredFirst, STAR_STORAGE_KEY, writeStars } from "../src/stars";

const recipes = [
  { id: "b", title: "Beta" },
  { id: "a", title: "Alpha" },
  { id: "c", title: "Charlie" },
];

test("stars persist valid IDs and sort ahead of alphabetical recipes", () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
  writeStars(storage, new Set(["b", "missing"]));
  expect(values.get(STAR_STORAGE_KEY)).toBe('["b","missing"]');
  const stars = readStars(storage, new Set(["a", "b", "c"]));
  expect([...stars]).toEqual(["b"]);
  expect(sortStarredFirst(recipes, stars).map(recipe => recipe.id)).toEqual(["b", "a", "c"]);
});

test("bad or blocked storage starts with no stars", () => {
  expect(readStars({ getItem: () => "not json" }, new Set(["a"])).size).toBe(0);
  expect(readStars({ getItem: () => { throw new Error("blocked"); } }, new Set(["a"])).size).toBe(0);
  expect(() => writeStars({ setItem: () => { throw new Error("blocked"); } }, new Set(["a"]))).not.toThrow();
});
