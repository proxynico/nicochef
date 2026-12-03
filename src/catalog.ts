import collection from "../.chef-build/catalog.json";
import type { RecipeGroup } from "./recipe-groups";
import type { Recipe } from "./types";

type Catalog = { recipes: Recipe[]; groups: RecipeGroup[] };

async function loadCatalog(): Promise<Catalog> {
  if (!("fromDatabase" in collection)) return collection as Catalog;
  try {
    const response = await fetch("./api/catalog");
    if (!response.ok) throw new Error(`Library request failed (${response.status})`);
    const catalog = await response.json();
    if (!Array.isArray(catalog?.recipes) || !Array.isArray(catalog.groups)) {
      throw new Error("Invalid library response");
    }
    return catalog;
  } catch (error) {
    const message = document.querySelector("#app .status");
    if (message) message.textContent = "Couldn’t load the cookbook. Reload to try again.";
    throw error;
  }
}

export default await loadCatalog();
