import { afterAll, expect, mock, test } from "bun:test";
import { Window } from "happy-dom";

import { groups, records } from "./fixtures/library";

mock.module("../src/catalog", () => ({ default: { recipes: records, groups } }));

const browser = new Window({ url: "http://localhost/" });
const previousGlobals = new Map<string, PropertyDescriptor | undefined>();

for (const [name, value] of Object.entries({
  window: browser,
  document: browser.document,
  history: browser.history,
  location: browser.location,
  CSS: browser.CSS,
  HTMLElement: browser.HTMLElement,
  HTMLAnchorElement: browser.HTMLAnchorElement,
  Event: browser.Event,
  HashChangeEvent: browser.HashChangeEvent,
  PopStateEvent: browser.PopStateEvent,
  requestAnimationFrame: browser.requestAnimationFrame.bind(browser),
})) {
  previousGlobals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
  Object.defineProperty(globalThis, name, {
    configurable: true,
    writable: true,
    value,
  });
}

afterAll(() => {
  for (const [name, descriptor] of previousGlobals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else delete (globalThis as Record<string, unknown>)[name];
  }
  browser.close();
});

browser.document.body.innerHTML = '<div id="app"></div>';
const appReady = import("../src/app");

async function openRecipe(title: string): Promise<void> {
  await appReady;
  browser.history.replaceState(null, "", "http://localhost/");
  browser.dispatchEvent(new browser.HashChangeEvent("hashchange"));
  await browser.happyDOM.waitUntilComplete();

  const search = browser.document.querySelector<HTMLInputElement>("#recipe-search");
  if (search) {
    search.value = title;
    search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  }

  const recipe = [
    ...browser.document.querySelectorAll<HTMLAnchorElement>(
      ".library-recipe-link",
    ),
  ].find(
    (link) =>
      link.querySelector(".library-recipe-title")?.textContent === title,
  );
  expect(recipe).toBeDefined();

  recipe!.click();
  await browser.happyDOM.waitUntilComplete();
}

test("Index shows every category and recipe, with starred rows first", async () => {
  await appReady;
  expect(browser.document.querySelector(".index-link[aria-current=page]")?.textContent).toBe("Index");
  const shelf = browser.document.querySelector('[data-category="sandwiches"]');
  expect(shelf?.querySelectorAll(".index-row").length).toBe(2);
  expect(browser.document.querySelector('[data-category="basics"]')).not.toBeNull();
  const first = shelf?.querySelector<HTMLButtonElement>(".star-button");
  expect(first?.getAttribute("aria-pressed")).toBe("false");
  first?.click();
  expect(browser.document.querySelector('[data-category="sandwiches"] .home-subhead')?.textContent).toBe("Your picks");
  expect(browser.document.querySelector('[data-category="sandwiches"] .star-button[aria-pressed=true]')).not.toBeNull();
  const search = browser.document.querySelector<HTMLInputElement>("#recipe-search")!;
  search.value = "oil";
  search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  expect(browser.document.querySelectorAll(".home-search-list .index-row").length).toBe(1);
  search.value = "no matching recipe";
  search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  expect(browser.document.querySelector(".home-empty")?.textContent).toBe("No recipes");
});

test("opening a recipe in another tab leaves Index history untouched", async () => {
  await appReady;
  browser.history.replaceState(null, "", "http://localhost/");
  browser.dispatchEvent(new browser.HashChangeEvent("hashchange"));
  const search = browser.document.querySelector<HTMLInputElement>("#recipe-search")!;
  search.value = "";
  search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  const link = browser.document.querySelector<HTMLAnchorElement>(
    '[data-focus-key="home:sandwiches:herb-toast"]',
  );
  expect(link).not.toBeNull();
  link!.addEventListener("click", event => event.preventDefault(), { capture: true, once: true });
  link!.dispatchEvent(new browser.MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true }));
  expect(browser.history.state).toBeNull();
});

test("recipe has no search rail and Index restores search and focus", async () => {
  await openRecipe("Herb Toast");
  expect(browser.location.hash).toBe("#recipe=herb-toast");
  expect(browser.document.querySelector(".recipe-title")?.textContent).toBe("Herb Toast");
  expect(browser.document.querySelector("#recipe-search")).toBeNull();
  expect(browser.document.querySelector(".library-pane")).toBeNull();
  expect(browser.document.querySelector(".recipe-star")).not.toBeNull();
  browser.document.querySelector<HTMLAnchorElement>(".index-link")?.click();
  await browser.happyDOM.waitUntilComplete();
  expect(browser.document.querySelector(".home-shell")).not.toBeNull();
  expect(browser.document.querySelector<HTMLInputElement>("#recipe-search")?.value).toBe("Herb Toast");
  expect(browser.document.activeElement?.getAttribute("data-focus-key")).toBe("search:herb-toast");
});

test("the recipe view scales ingredients for the selected serving count", async () => {
  await openRecipe("Herb Toast");
  expect(browser.location.hash).toBe("#recipe=herb-toast");

  expect(browser.document.title).toBe("Herb Toast · Chef Nico - Cookbook");

  const ingredients = browser.document.querySelector(".cooking-ingredients");
  expect(ingredients?.querySelector("h3")?.textContent).toBe("Ingredients");

  const servings = browser.document.querySelector<HTMLButtonElement>(
    '[data-serving="12"]',
  );
  expect(
    browser.document.querySelector('.serving-option[aria-pressed="true"]')
      ?.textContent,
  ).toBe("4");
  expect(ingredients?.querySelector(".process-ingredient")?.textContent).toBe(
    "4 slices bread",
  );

  servings!.click();
  expect(browser.document.querySelector(".serving-value")?.textContent).toBe(
    "12 servings",
  );
  expect(ingredients?.querySelector(".process-ingredient")?.textContent).toBe(
    "12 slices bread",
  );
});

test("the recipe workspace keeps ingredients, process, and time together", async () => {
  await openRecipe("Herb Toast");

  const diagram = browser.document.querySelector(".diagram-section");
  const time = browser.document.querySelector(".time-section");
  const ingredients = browser.document.querySelector(".cooking-ingredients");
  expect(ingredients?.closest(".diagram-section")).toBe(diagram);
  expect(diagram?.querySelector("img")).toBeNull();
  expect(diagram?.querySelector(".diagram-title")?.textContent).toBe("Cook");
  expect(ingredients?.querySelector(".ingredients-header .serving-control")).not.toBeNull();
  expect(diagram?.parentElement?.classList.contains("recipe-workspace")).toBe(true);
  expect(time?.parentElement?.classList.contains("recipe-facts")).toBe(true);
  expect(time?.querySelector("h2")?.textContent).toBe("Time");
  expect(time?.querySelector("[data-time=prep] dt")?.textContent).toBe("Prep");
  expect(time?.querySelector("[data-time=prep] dd")?.textContent).toBe(
    "2 minutes",
  );
  expect(time?.querySelector("[data-time=cook] dt")?.textContent).toBe("Cook");
  expect(time?.querySelector("[data-time=cook] dd")?.textContent).toBe(
    "5 minutes",
  );
});

test("recipe facts omit unavailable timing", async () => {
  await openRecipe("Mint Oil");

  expect(browser.document.querySelector("[data-time=prep]")).toBeNull();
  expect(browser.document.querySelector("[data-time=cook] dd")?.textContent).toBe(
    "5 minutes",
  );

  await openRecipe("Lemon Dip");
  expect(browser.document.querySelector(".time-section")).toBeNull();
});

test("a batch yield keeps the source quantities and omits the serving slider", async () => {
  await openRecipe("Mint Oil");

  const ingredients = browser.document.querySelector(".cooking-ingredients");
  expect(ingredients?.querySelector(".ingredient-yield")?.textContent).toBe(
    "One jar",
  );
  expect(browser.document.querySelector(".serving-note")?.textContent).toBe(
    "Quantities stay as written because the source gives a batch yield.",
  );
  expect(browser.document.querySelector(".serving-control")).toBeNull();
  expect(ingredients?.querySelector(".process-ingredient")?.textContent).toBe(
    "4 slices bread",
  );
});

test("chef credit appears once and cooking steps reveal their method and scaled ingredients", async () => {
  await openRecipe("Herb Toast");
  expect(browser.document.querySelector(".recipe-title")?.textContent).toBe("Herb Toast");
  const metadata = browser.document.querySelector(".metadata");
  expect(metadata?.querySelector("dt")?.textContent).toBe("Chef");
  expect(metadata?.textContent).toContain("SourceKitchen notebook");
  expect(browser.document.querySelector(".source-section")).toBeNull();
  const step = browser.document.querySelector<HTMLButtonElement>(".cooking-step");
  step?.click();
  expect(browser.document.activeElement?.id).toBe("cooking-detail-1");
  expect(browser.document.querySelectorAll(".process-ingredient.is-used").length).toBe(1);
  expect(browser.document.querySelector(".cooking-detail.is-selected")?.textContent).toContain("5 minutes");
});

test("recipe options switch the complete recipe, reset scaling, and preserve old links", async () => {
  await openRecipe("Salad");
  const pane = () => browser.document.querySelector(".recipe-pane");
  expect(pane()?.querySelector('[aria-pressed="true"].recipe-option')?.textContent).toContain("Green");
  expect(pane()?.textContent).toContain("4 slices bread");
  pane()?.querySelector<HTMLButtonElement>('[data-serving="12"]')?.click();
  expect(pane()?.textContent).toContain("12 slices bread");
  pane()?.querySelector<HTMLButtonElement>('[data-option-id="red-salad"]')?.click();
  await browser.happyDOM.waitUntilComplete();
  expect(browser.location.hash).toBe("#recipe=red-salad");
  expect(pane()?.querySelector(".recipe-title")?.textContent).toBe("Salad");
  expect(pane()?.textContent).toContain("4 tomatoes");
  expect(pane()?.textContent).not.toContain("slices bread");
  expect(pane()?.textContent).toContain("Test Kitchen");
  expect(pane()?.textContent).toContain("Use ripe tomatoes.");
  expect(pane()?.querySelector(".serving-value")?.textContent).toBe("4 servings");
  expect(pane()?.querySelector(".metadata")?.textContent).not.toContain("PDF");
  expect(browser.document.querySelector("#recipe-search")).toBeNull();
  expect(pane()?.querySelector(".recipe-star")?.getAttribute("data-star-id")).toBe("green-salad");
  browser.history.back();
  await browser.happyDOM.waitUntilComplete();
  expect(pane()?.textContent).toContain("4 slices bread");
  expect(pane()?.textContent).not.toContain("4 tomatoes");
});

test("A family has one entry with a direct list and each chef's recipe stays intact", async () => {
  await appReady;
  browser.history.replaceState(null, "", "http://localhost/");
  browser.dispatchEvent(new browser.HashChangeEvent("hashchange"));
  const search = browser.document.querySelector<HTMLInputElement>("#recipe-search")!;
  search.value = "Pea";
  search.dispatchEvent(new browser.Event("input", { bubbles: true }));
  const result = browser.document.querySelector<HTMLAnchorElement>(".home-search-list .family-recipe-link");
  expect(browser.document.querySelectorAll(".home-search-list .index-row")).toHaveLength(1);
  expect(result?.textContent).toContain("2 preparations · Test Kitchen / Garden Kitchen");
  expect(result?.getAttribute("href")).toBe("#recipe=pea-spread");
  await openRecipe("Spreads");
  const pane = () => browser.document.querySelector(".recipe-pane");
  expect(browser.location.hash).toBe("#recipe=bean-spread");
  expect(pane()?.querySelectorAll(".recipe-family-option")).toHaveLength(2);
  expect(pane()?.querySelector(".recipe-family-picker")?.textContent).toContain("Beans");
  expect(pane()?.querySelector(".recipe-family-picker")?.textContent).toContain("Peas");
  expect(pane()?.querySelector(".recipe-family-option[aria-pressed=true]")?.textContent).toContain("Test Kitchen");
  expect(pane()?.querySelector(".recipe-family-selected")?.textContent).toBe("Bean");
  expect(pane()?.querySelector(".metadata")?.textContent).toContain("Test Kitchen");
  pane()?.querySelector<HTMLButtonElement>('[data-option-id="pea-spread"]')?.click();
  await browser.happyDOM.waitUntilComplete();
  expect(browser.location.hash).toBe("#recipe=pea-spread");
  expect(pane()?.querySelector(".recipe-family-selected")?.textContent).toBe("Pea");
  expect(pane()?.querySelector(".metadata")?.textContent).toContain("Garden Kitchen");
  expect(pane()?.textContent).toContain("4 handfuls peas");
  pane()?.querySelector<HTMLButtonElement>('[data-option-id="bean-spread"]')?.click();
  await browser.happyDOM.waitUntilComplete();
  expect(browser.location.hash).toBe("#recipe=bean-spread");
  expect(pane()?.textContent).toContain("4 slices bread");
  expect(pane()?.textContent).not.toContain("4 handfuls peas");
  browser.history.back();
  await browser.happyDOM.waitUntilComplete();
  expect(pane()?.querySelector(".recipe-family-selected")?.textContent).toBe("Pea");
});
