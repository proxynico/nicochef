import { compareTitles } from "./library";
import type { Recipe } from "./types";

export const STAR_STORAGE_KEY = "chef-nico:stars:v1";

export function readStars(
  storage: Pick<Storage, "getItem"> | null,
  validIds: ReadonlySet<string>,
): Set<string> {
  try {
    const raw = storage?.getItem(STAR_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(
      parsed.filter((id): id is string => typeof id === "string" && validIds.has(id)),
    );
  } catch {
    return new Set();
  }
}

export function writeStars(
  storage: Pick<Storage, "setItem"> | null,
  stars: ReadonlySet<string>,
): void {
  try {
    storage?.setItem(STAR_STORAGE_KEY, JSON.stringify([...stars]));
  } catch {}
}

export function sortStarredFirst<T extends Pick<Recipe, "id" | "title">>(
  recipes: readonly T[],
  stars: ReadonlySet<string>,
): T[] {
  return [...recipes].sort((left, right) =>
    Number(stars.has(right.id)) - Number(stars.has(left.id)) || compareTitles(left, right),
  );
}
