import { describe, expect, test } from "bun:test";

import {
  parseRoute,
  readDashboardHistoryState,
  recipeHref,
} from "../src/navigation";

describe("recipe routes", () => {
  test("treats a blank or unrelated hash as the dashboard", () => {
    expect(parseRoute("")).toEqual({ kind: "dashboard" });
    expect(parseRoute("#about")).toEqual({ kind: "dashboard" });
  });

  test("decodes a stable recipe identifier from the hash", () => {
    expect(parseRoute("#recipe=the-perfect-blt")).toEqual({
      kind: "recipe",
      recipeId: "the-perfect-blt",
    });
    expect(parseRoute("#recipe=fish%20tacos")).toEqual({
      kind: "recipe",
      recipeId: "fish tacos",
    });
  });

  test("builds an encoded recipe href", () => {
    expect(recipeHref("fish tacos & slaw")).toBe(
      "#recipe=fish%20tacos%20%26%20slaw",
    );
  });

  test("keeps a malformed encoded identifier recoverable", () => {
    expect(parseRoute("#recipe=%E0%A4%A")).toEqual({
      kind: "recipe",
      recipeId: "%E0%A4%A",
    });
  });
});

describe("dashboard history restoration", () => {
  test("accepts the dashboard entry needed to restore search and focus", () => {
    expect(
      readDashboardHistoryState({
        view: "dashboard",
        query: "fish",
        focusKey: "search:beer-battered-fish",
      }),
    ).toEqual({
      view: "dashboard",
      query: "fish",
      focusKey: "search:beer-battered-fish",
    });
  });

  test("ignores foreign or malformed browser history state", () => {
    expect(readDashboardHistoryState(null)).toBeNull();
    expect(readDashboardHistoryState({ view: "recipe" })).toBeNull();
    expect(
      readDashboardHistoryState({
        view: "dashboard",
        query: 42,
        focusKey: "search:herb-toast",
      }),
    ).toBeNull();
  });
});
