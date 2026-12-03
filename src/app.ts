import catalog from "./catalog";
import { buildRecipeLibrary, type LibraryRecipe } from "./recipe-groups";
import { createCookingLanes } from "./process";
import { compareTitles, groupRecipesByCategory, searchRecipes } from "./library";
import { readStars, sortStarredFirst, writeStars } from "./stars";
import {
  parseRoute,
  readDashboardHistoryState,
  recipeHref,
  type DashboardHistoryState,
} from "./navigation";
import {
  servingMultiplier,
  servingRange,
} from "./scaling";
import {
  type Category,
  type Recipe,
  type RecipeSource,
} from "./types";

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) {
  throw new Error("Missing #app root");
}

const { recipes, recipeById } = buildRecipeLibrary(catalog.recipes, catalog.groups);
function browserStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
const stars = new Set<string>();
for (const id of readStars(browserStorage(), new Set(recipeById.keys()))) {
  const canonicalId = recipeById.get(id)?.id;
  if (canonicalId) stars.add(canonicalId);
}
let indexScrollY = 0;
const CATEGORY_LABELS = {
  sandwiches: "Sandwiches",
  pasta: "Pasta",
  arroz: "Arroz",
  carnes: "Carnes",
  chancho: "Chancho",
  fish: "Fish",
  "one-pot": "One-pot",
  desserts: "Desserts",
  cake: "Cake",
  drinks: "Drinks",
  sauces: "Sauces",
  sides: "Sides",
  basics: "Basics",
  eggs: "Eggs",
  dumplings: "Dumplings",
  soups: "Soups",
} satisfies Record<Category, string>;
const TIME_NOT_STATED = "Not stated in source";

let dashboardQuery = "";
let pendingDashboardState: DashboardHistoryState | null = null;

// Creates a typed DOM element with optional class and text content.
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Keeps the toque mark and wordmark consistent across views.
function brandLink(): HTMLAnchorElement {
  const home = element("a", "app-brand");
  home.href = "#";
  const logo = element("span", "brand-logo");
  logo.setAttribute("aria-hidden", "true");
  home.append(logo, element("span", "brand-name", "Chef Nico"));
  return home;
}

// Returns the display label for a canonical category identifier.
function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}

// Formats source provenance without forcing every recipe into a book locator.
function sourceDescription(source: RecipeSource): string {
  switch (source.kind) {
    case "book":
      return source.title;
    case "web":
      return source.title;
    case "file":
      return source.title.replace(/,?\s*PDF\s+(?:pp?\.?|pages?)\s*\d.*$/i, "").trim();
    case "text":
      return source.title;
    default: {
      const _exhaustive: never = source;
      return _exhaustive;
    }
  }
}

// Formats a numeric serving target with the correct singular or plural label.
function formatServingCount(count: number): string {
  return `${count} ${count === 1 ? "serving" : "servings"}`;
}

// Moves route focus without changing the current scroll position.
function focusHeading(heading: HTMLElement): void {
  requestAnimationFrame(() => heading.focus({ preventScroll: true }));
}

// Builds a library row that preserves search and focus context across recipe routes.
function recipeLink(
  recipe: Recipe,
  { focusKey = `library:${recipe.id}` }: { focusKey?: string } = {},
): HTMLAnchorElement {
  const link = element("a", "library-recipe-link");
  const grouped = recipeById.get(recipe.id);
  const family = grouped?.sections.length ? grouped : null;
  const query = dashboardQuery.trim().toLocaleLowerCase("en");
  const matchingOption = query && family
    ? family.options.find(option => option.label.toLocaleLowerCase("en").includes(query))
      ?? family.options.find(option => option.author.toLocaleLowerCase("en").includes(query))
    : null;
  link.href = recipeHref(matchingOption?.recipeId ?? recipe.id);
  link.dataset.focusKey = focusKey;
  link.dataset.recipeId = recipe.id;
  if (family) link.classList.add("family-recipe-link");
  link.append(
    element("span", "library-recipe-title", recipe.title),
    element(
      "span", family ? "library-recipe-meta family-recipe-meta" : "library-recipe-meta",
      family
        ? `${family.options.length} preparations · ${[...new Set(family.options.map(option => option.author))].join(" / ")}`
        : recipe.categories.map(categoryLabel).join(" · "),
    ),
  );
  const arrow = element("span", "home-recipe-arrow", "↗");
  arrow.setAttribute("aria-hidden", "true");
  link.append(arrow);
  link.addEventListener("click", (event) => {
    if (
      event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.shiftKey || event.altKey
    ) return;
    const state: DashboardHistoryState = {
      view: "dashboard",
      query: dashboardQuery,
      focusKey,
    };
    indexScrollY = window.scrollY;
    pendingDashboardState = state;
    history.replaceState(state, "", location.href);
  });
  return link;
}

const alphabeticalRecipes = [...recipes].sort(compareTitles);

// Builds the Index search.
function searchControl(initialValue: string): {
  region: HTMLElement;
  input: HTMLInputElement;
  clear: HTMLButtonElement;
} {
  const region = element("div", "app-search");
  region.setAttribute("role", "search");
  const label = element("label", "visually-hidden", "Search recipes");
  label.htmlFor = "recipe-search";
  const input = element("input", "search-input");
  input.id = "recipe-search";
  input.type = "search";
  input.placeholder = "Search recipes";
  input.autocomplete = "off";
  input.value = initialValue;
  const shortcut = element("span", "search-shortcut", "⌘ K");
  shortcut.setAttribute("aria-hidden", "true");
  const clear = element("button", "clear-search", "Clear");
  clear.type = "button";
  clear.setAttribute("aria-label", "Clear search");
  clear.hidden = initialValue.trim().length === 0;
  region.append(label, input, shortcut, clear);
  return { region, input, clear };
}

function starButton(
  recipe: Recipe,
  className = "star-button",
  onChange?: () => void,
): HTMLButtonElement {
  const button = element("button", className);
  button.type = "button";
  button.dataset.starId = recipe.id;
  function update(): void {
    const active = stars.has(recipe.id);
    button.setAttribute("aria-pressed", String(active));
    button.setAttribute("aria-label", `${active ? "Unstar" : "Star"} ${recipe.title}`);
    button.replaceChildren(element("span", "star-symbol", active ? "★" : "☆"));
    if (className === "recipe-star") {
      button.append(element("span", "star-label", active ? "Starred" : "Star"));
    }
  }
  button.addEventListener("click", () => {
    if (stars.has(recipe.id)) stars.delete(recipe.id);
    else stars.add(recipe.id);
    writeStars(browserStorage(), stars);
    if (onChange) onChange();
    else update();
  });
  update();
  return button;
}

function indexRow(
  recipe: Recipe,
  focusKey: string,
  onChange: () => void,
): HTMLLIElement {
  const item = element("li", "index-row");
  item.append(
    recipeLink(recipe, { focusKey }),
    starButton(recipe, "star-button", () => {
      const category = item.closest<HTMLElement>("[data-category]")?.dataset.category;
      const scrollY = window.scrollY;
      onChange();
      const scope = category
        ? document.querySelector<HTMLElement>(`[data-category="${CSS.escape(category)}"]`)
        : document.querySelector<HTMLElement>(".home-search-list");
      scope
        ?.querySelector<HTMLButtonElement>(`[data-star-id="${CSS.escape(recipe.id)}"]`)
        ?.focus({ preventScroll: true });
      window.scrollTo?.(0, scrollY);
    }),
  );
  return item;
}

// Builds the cooking pane as one dense recipe workspace.
function recipePane(recipe: LibraryRecipe): HTMLElement {
  const article = element("article", "recipe-pane");
  const header = element("header", "recipe-header");
  const titleBlock = element("div", "recipe-title-block");
  const eyebrow = element(
    "p",
    "eyebrow",
    recipe.categories.map(categoryLabel).join(" · "),
  );
  const heading = element("h1", "recipe-title", recipe.title);
  heading.tabIndex = -1;
  const metadata = element("dl", "metadata");
  const fields: Array<[string, string]> = [
    ["Chef", recipe.author.replace(/^Chef\s+/i, "")],
  ];
  const description = sourceDescription(recipe.source);
  if (description !== "Original recipe requested by Nico") fields.push(["Source", description]);
  for (const [term, description] of fields) {
    const field = element("div", "metadata-field");
    field.append(
      element("dt", undefined, term),
      element("dd", undefined, description),
    );
    metadata.append(field);
  }
  const titleRow = element("div", "recipe-title-row");
  titleRow.append(heading, starButton(recipe, "recipe-star"));
  titleBlock.append(eyebrow, titleRow);
  if (!recipe.sections.length) titleBlock.append(metadata);
  const recipeIndex = alphabeticalRecipes.findIndex(
    (candidate) => candidate.id === recipe.id,
  );
  header.append(
    titleBlock,
    element("span", "recipe-index", String(recipeIndex + 1).padStart(2, "0")),
  );

  const process = createCookingLanes(recipe);
  const recipeWorkspace = element("div", "recipe-workspace");
  recipeWorkspace.append(process.section);

  const facts = element("aside", "recipe-facts");
  facts.setAttribute("aria-label", "Recipe details");
  const sourceServings = servingRange(recipe.servings);
  const servingSection = element("div", "serving-section");
  servingSection.append(element("p", "fact-label", "Servings"));
  if (sourceServings === null) {
    servingSection.append(
      element("strong", "ingredient-yield", recipe.yield),
      element(
        "p",
        "serving-note",
        "Quantities stay as written because the source gives a batch yield.",
      ),
    );
  } else {
    const servingValue = element(
      "output",
      "serving-value fact-value",
      formatServingCount(sourceServings.min),
    );
    const servingControl = element("div", "serving-control");
    servingControl.setAttribute("aria-label", "Scale servings");
    const base = sourceServings.min;
    const optionValues = [
      Math.max(1, Math.round(base / 2)),
      base,
      Math.max(base + 1, base * 2),
      Math.max(base + 2, base * 3),
    ].filter((value, index, values) => values.indexOf(value) === index);
    const optionButtons = optionValues.map((value) => {
      const button = element("button", "serving-option", String(value));
      button.type = "button";
      button.dataset.serving = String(value);
      button.setAttribute("aria-label", formatServingCount(value));
      button.setAttribute("aria-pressed", String(value === base));
      button.addEventListener("click", () => {
        servingValue.textContent = formatServingCount(value);
        process.updateIngredients(servingMultiplier(value, sourceServings));
        for (const option of optionButtons) {
          option.setAttribute(
            "aria-pressed",
            String(option === button),
          );
        }
      });
      return button;
    });
    servingControl.append(...optionButtons);
    servingSection.append(servingValue, servingControl);
  }

  const timeFields = [
    ["prep", "Prep"],
    ["cook", "Cook"],
  ] as const satisfies ReadonlyArray<readonly [keyof Recipe["time"], string]>;
  const knownTimeFields = timeFields.filter(
    ([key]) => recipe.time[key] !== TIME_NOT_STATED,
  );
  if (knownTimeFields.length > 0) {
    const timeSection = element("section", "fact-section time-section");
    timeSection.setAttribute("aria-labelledby", "time-title");
    const timeHeading = element("h2", "fact-label", "Time");
    timeHeading.id = "time-title";
    const timeList = element("dl", "time-list");
    for (const [key, label] of knownTimeFields) {
      const timeItem = element("div", "time-item");
      timeItem.dataset.time = key;
      timeItem.append(
        element("dt", "time-label", label),
        element("dd", "time-value", recipe.time[key]),
      );
      timeList.append(timeItem);
    }
    timeSection.append(timeHeading, timeList);
    facts.append(timeSection);
  }

  process.ingredientHeader.append(servingSection);

  const body = element("div", "recipe-body");
  body.append(facts, recipeWorkspace);
  article.append(header);
  if (recipe.sections.length) {
    const family = element("div", "recipe-family-layout");
    const picker = element("div", "recipe-family-picker");
    picker.setAttribute("role", "group");
    picker.setAttribute("aria-label", `${recipe.title} preparations`);
    for (const section of recipe.sections) {
      const sectionElement = element("section", "recipe-family-section");
      sectionElement.append(element("h2", "recipe-family-section-title", section.heading));
      for (const id of section.recipeIds) {
        const option = recipe.options.find(candidate => candidate.recipeId === id);
        if (!option) throw new Error(`Missing recipe preparation: ${id}`);
        const button = element("button", "recipe-family-option");
        button.type = "button";
        button.dataset.optionId = option.recipeId;
        button.setAttribute("aria-pressed", String(option.recipeId === recipe.selectedOptionId));
        button.append(
          element("span", "recipe-family-option-name", option.label),
          element("span", "recipe-family-option-chef", option.author),
        );
        button.addEventListener("click", () => { location.hash = recipeHref(option.recipeId); });
        sectionElement.append(button);
      }
      picker.append(sectionElement);
    }
    const selected = recipe.options.find(option => option.recipeId === recipe.selectedOptionId);
    if (!selected) throw new Error(`Missing selected recipe: ${recipe.selectedOptionId}`);
    const current = element("div", "recipe-family-current");
    current.append(element("h2", "recipe-family-selected", selected.label), metadata);
    family.append(picker, current);
    article.append(family);
  } else if (recipe.options.length > 1) {
    const options = element("div", "recipe-options");
    options.setAttribute("role", "group");
    options.setAttribute("aria-label", "Recipe options");
    for (const option of recipe.options) {
      const button = element("button", "recipe-option", option.label);
      button.type = "button";
      button.dataset.optionId = option.recipeId;
      button.setAttribute("aria-pressed", String(option.recipeId === recipe.selectedOptionId));
      button.addEventListener("click", () => { location.hash = recipeHref(option.recipeId); });
      options.append(button);
    }
    article.append(options);
  }
  const note = recipe.options.find(option => option.recipeId === recipe.selectedOptionId)?.note;
  if (note) article.append(element("p", "recipe-option-note", note));
  article.append(body);

  return article;
}

function indexNav(active: boolean): HTMLAnchorElement {
  const link = element("a", "index-link", "Index");
  link.href = "#";
  if (active) link.setAttribute("aria-current", "page");
  return link;
}

function renderRecipe(recipe: LibraryRecipe): void {
  document.title = `${recipe.title} · Chef Nico - Cookbook`;
  const main = element("main", "kitchen-shell");
  const bar = element("header", "app-bar");
  bar.append(brandLink(), indexNav(false), element("span", "app-count", `${recipes.length} recipes`));
  main.append(bar, recipePane(recipe));
  app.replaceChildren(main);
  const heading = main.querySelector<HTMLElement>(".recipe-title");
  if (heading) focusHeading(heading);
}

function renderDashboard(restoredState?: DashboardHistoryState | null): void {
  document.title = "Chef Nico - Cookbook";
  dashboardQuery = restoredState?.query ?? dashboardQuery;
  const main = element("main", "home-shell");
  const bar = element("header", "app-bar home-bar");
  bar.append(brandLink(), indexNav(true), element("span", "app-count", `${recipes.length} recipes`));
  const body = element("div", "home-body");
  const heading = element("h1", undefined, "Recipes");
  heading.tabIndex = -1;
  const search = searchControl(dashboardQuery);
  const jumps = element("nav", "category-jumps");
  jumps.setAttribute("aria-label", "Categories");
  const results = element("div", "home-results");
  const categoryOrder: readonly Category[] = [
    "pasta", "carnes", "sandwiches", "fish", "one-pot", "desserts",
    "arroz", "chancho", "dumplings", "soups", "eggs", "sides",
    "sauces", "basics", "cake", "drinks",
  ];
  const shelves = groupRecipesByCategory(recipes, categoryOrder);
  for (const shelf of shelves) {
    if (!shelf.recipes.length) continue;
    const jump = element("a", undefined, categoryLabel(shelf.category));
    jump.href = `#home-category-${shelf.category}`;
    jumps.append(jump);
  }

  function updateHome(): void {
    dashboardQuery = search.input.value;
    const matches = searchRecipes(recipes, dashboardQuery);
    search.clear.hidden = matches === null;
    jumps.hidden = matches !== null;
    results.replaceChildren();
    if (matches !== null) {
      results.append(element("h2", "home-results-title", `Search · ${matches.length}`));
      const list = element("ul", "home-search-list");
      for (const recipe of matches) {
        list.append(indexRow(recipe, `search:${recipe.id}`, updateHome));
      }
      results.append(list);
      if (matches.length === 0) results.append(element("p", "home-empty", "No recipes"));
      return;
    }

    const grid = element("div", "home-shelves");
    if (!recipes.length) grid.append(element("p", "home-empty", "Your recipe library is empty."));
    for (const shelf of shelves) {
      if (shelf.recipes.length === 0) continue;
      const section = element("section", "home-shelf");
      section.dataset.category = shelf.category;
      const label = categoryLabel(shelf.category);
      const shelfHeading = element("h2", "home-shelf-title", label);
      shelfHeading.id = `home-category-${shelf.category}`;
      shelfHeading.append(element("span", "category-count", `${shelf.recipes.length} ${shelf.recipes.length === 1 ? "recipe" : "recipes"}`));
      section.setAttribute("aria-labelledby", shelfHeading.id);
      section.append(shelfHeading);
      const ordered = sortStarredFirst(shelf.recipes, stars);
      const picks = ordered.filter(recipe => stars.has(recipe.id));
      const other = ordered.filter(recipe => !stars.has(recipe.id));
      if (picks.length) {
        section.append(element("h3", "home-subhead", "Your picks"));
        const list = element("ul", "home-recipe-list");
        for (const recipe of picks) list.append(indexRow(recipe, `home:${shelf.category}:${recipe.id}`, updateHome));
        section.append(list);
      }
      if (other.length) {
        section.append(element("h3", "home-subhead", `Other ${label}`));
        const list = element("ul", "home-recipe-list");
        for (const recipe of other) list.append(indexRow(recipe, `home:${shelf.category}:${recipe.id}`, updateHome));
        section.append(list);
      }
      grid.append(section);
    }
    results.append(grid);
  }

  search.input.addEventListener("input", updateHome);
  search.clear.addEventListener("click", () => {
    search.input.value = "";
    updateHome();
    search.input.focus();
  });
  updateHome();
  body.append(heading, search.region, jumps, results);
  main.append(bar, body);
  app.replaceChildren(main);
  if (restoredState) {
    requestAnimationFrame(() => {
      const key = CSS.escape(restoredState.focusKey);
      const target = main.querySelector<HTMLElement>(`[data-focus-key="${key}"]`);
      (target ?? search.input).focus({ preventScroll: true });
      window.scrollTo?.(0, indexScrollY);
    });
  } else focusHeading(heading);
}

// Shows a recoverable route error without attempting to render recipe content.
function renderNotFound(recipeId: string): void {
  document.title = "Recipe not found · Chef Nico - Cookbook";
  const main = element("main", "shell centered-state");
  const eyebrow = element("p", "eyebrow", "Recipe not found");
  const heading = element("h1", "page-title", "That recipe is not in the library");
  heading.tabIndex = -1;
  const message = element(
    "p",
    "intro",
    recipeId
      ? `No recipe matches “${recipeId}”.`
      : "The recipe link is incomplete.",
  );
  const back = element("a", "primary-action", "Return to the library");
  back.href = "#";
  main.append(eyebrow, heading, message, back);
  app.replaceChildren(main);
  focusHeading(heading);
}

// Resolves the current hash into the workspace or the recoverable not-found view.
function renderRoute(): void {
  const route = parseRoute(location.hash);
  if (route.kind === "dashboard") {
    const restored =
      pendingDashboardState ?? readDashboardHistoryState(history.state);
    pendingDashboardState = null;
    renderDashboard(restored);
    return;
  }

  const recipe = recipeById.get(route.recipeId);
  if (recipe) renderRecipe(recipe);
  else renderNotFound(route.recipeId);
}

window.addEventListener("popstate", (event) => {
  pendingDashboardState = readDashboardHistoryState(event.state);
});
window.addEventListener("hashchange", renderRoute);
window.addEventListener("keydown", (event) => {
  if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
  const search = app.querySelector<HTMLInputElement>("#recipe-search");
  if (!search) return;
  event.preventDefault();
  search.focus();
});

renderRoute();
