import collection from "../.chef-build/catalog.json";
import type { RecipeGroup } from "./recipe-groups";
import type { Recipe } from "./types";

export default collection as { recipes: Recipe[]; groups: RecipeGroup[] };
