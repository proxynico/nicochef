import toast from "./herb-toast.json";
import type { Recipe } from "../../src/types";
import type { RecipeGroup } from "../../src/recipe-groups";

export const base = toast as Recipe;

function variant(id: string, title: string, changes: Partial<Recipe> = {}): Recipe {
  return { ...base, id, title, diagram: `/diagrams/${id}.png`, ...changes };
}

export const records = [
  base,
  variant("mint-oil", "Mint Oil", {
    servings: null, yield: "One jar", categories: ["sauces"],
    columns: ["Warm the oil", "Add mint", "Stir", "Cool", "Strain", "Fill the jar"].map(label => ({
      actions: [{ rows: [0, 2], label }],
    })),
    time: { prep: "Not stated in source", cook: "5 minutes" },
  }),
  variant("lemon-dip", "Lemon Dip", { categories: ["sauces"], time: { prep: "Not stated in source", cook: "Not stated in source" } }),
  variant("bean-spread", "Bean Spread", { categories: ["basics"], source: { kind: "file", title: "Test notes, PDF p. 3", fileName: "notes.pdf", mediaType: "pdf" } }),
  variant("pea-spread", "Pea Spread", { categories: ["basics"], author: "Garden Kitchen", ingredients: ["4 handfuls peas", "2 tsp oil", "1 tsp salt"] }),
  variant("bean-spread-alias", "Beans for Toast"),
  variant("green-salad", "Green Salad"),
  variant("red-salad", "Red Salad", { ingredients: ["4 tomatoes", "2 tsp oil", "1 tsp salt"] }),
];

export const groups: RecipeGroup[] = [
  {
    title: "Spreads", defaultId: "bean-spread", aliases: ["bean-spread-alias"],
    options: [{ recipeId: "bean-spread", label: "Bean", note: "" }, { recipeId: "pea-spread", label: "Pea", note: "" }],
    sections: [{ heading: "Beans", recipeIds: ["bean-spread"] }, { heading: "Peas", recipeIds: ["pea-spread"] }],
  },
  {
    title: "Salad", defaultId: "green-salad", aliases: [],
    options: [{ recipeId: "green-salad", label: "Green", note: "" }, { recipeId: "red-salad", label: "Red", note: "Use ripe tomatoes." }],
  },
];
