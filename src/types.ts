export const CATEGORY_NAMES = [
  "sandwiches",
  "pasta",
  "arroz",
  "carnes",
  "chancho",
  "fish",
  "one-pot",
  "desserts",
  "cake",
  "drinks",
  "sauces",
  "sides",
  "basics",
  "eggs",
  "dumplings",
  "soups",
] as const;

export type Category = (typeof CATEGORY_NAMES)[number];

export interface RecipeAction {
  rows: [number, number];
  label: string;
}

export interface RecipeColumn {
  actions: RecipeAction[];
}

export interface BookRecipeSource {
  kind: "book";
  title: string;
  heading: string;
  pdfPage: number;
}

export interface WebRecipeSource {
  kind: "web";
  title: string;
  url: string;
}

export interface FileRecipeSource {
  kind: "file";
  title: string;
  fileName: string;
  mediaType: "image" | "pdf" | "text";
}

export interface TextRecipeSource {
  kind: "text";
  title: string;
}

export type RecipeSource =
  | BookRecipeSource
  | WebRecipeSource
  | FileRecipeSource
  | TextRecipeSource;

export interface RecipeTime {
  prep: string;
  cook: string;
}

export interface Recipe {
  id: string;
  title: string;
  servings: string | null;
  categories: Category[];
  author: string;
  source: RecipeSource;
  diagram: string;
  yield: string;
  time: RecipeTime;
  ingredients: string[];
  columns: RecipeColumn[];
}

export interface RecipeShelf {
  category: Category;
  recipes: Recipe[];
}
