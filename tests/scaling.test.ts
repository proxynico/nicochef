import { describe, expect, test } from "bun:test";

import {
  scaleIngredient,
  servingMultiplier,
  servingRange,
} from "../src/scaling";

describe("servingRange", () => {
  test("keeps the source serving range", () => {
    expect(servingRange("4–6")).toEqual({ min: 4, max: 6 });
    expect(servingRange("about 9")).toEqual({ min: 9, max: 9 });
    expect(servingRange("4 (2 tacos per person)")).toEqual({ min: 4, max: 4 });
  });

  test("does not invent servings for batch yields", () => {
    expect(servingRange(null)).toBeNull();
    expect(servingRange("6–9 buns")).toBeNull();
  });

  test("treats every value in the source range as one full batch", () => {
    const range = { min: 4, max: 6 };
    expect(servingMultiplier(4, range)).toBe(1);
    expect(servingMultiplier(6, range)).toBe(1);
    expect(servingMultiplier(3, range)).toBe(0.75);
    expect(servingMultiplier(12, range)).toBe(2);
  });
});

describe("scaleIngredient", () => {
  test("scales imported slash fractions together with their metric equivalents", () => {
    expect(scaleIngredient("1/3 cup (80ml) vodka", 2)).toBe("⅔ cup (160ml) vodka");
    expect(scaleIngredient("3/4 cup (75g) Parmigiano-Reggiano", 2)).toBe(
      "1½ cup (150g) Parmigiano-Reggiano",
    );
  });

  test("scales the written amount and its immediate metric equivalent", () => {
    expect(scaleIngredient("¾ cup (90g) oats", 2)).toBe(
      "1½ cup (180g) oats",
    );
  });

  test("scales ranges after a component label", () => {
    expect(
      scaleIngredient("Frosting — ¼–½ cup (60–125ml) whole milk, to thin", 2),
    ).toBe("Frosting — ½–1 cup (120–250ml) whole milk, to thin");
  });

  test("leaves qualitative ingredients and package sizes intact", () => {
    expect(scaleIngredient("Kosher salt, to taste", 2)).toBe(
      "Kosher salt, to taste",
    );
    expect(scaleIngredient("1 (28 oz/800g) can crushed tomatoes", 2)).toBe(
      "2 (28 oz/800g) can crushed tomatoes",
    );
  });

  test("does not scale a dimension presented as the ingredient amount", () => {
    expect(scaleIngredient("2-inch (5-cm) piece fresh ginger", 2)).toBe(
      "2-inch (5-cm) piece fresh ginger",
    );
  });

  test("scales quantities introduced by juice and zest prose", () => {
    expect(
      scaleIngredient("Zest and juice of 2 Meyer or regular lemons", 2),
    ).toBe("Zest and juice of 4 Meyer or regular lemons");
    expect(scaleIngredient("Juice of ½ lemon", 2)).toBe("Juice of 1 lemon");
  });

  test("scales later equivalent weights and volumes", () => {
    expect(
      scaleIngredient(
        "6 large boneless, skinless chicken thighs, fat untrimmed, about ¾ lb (340g) total",
        2,
      ),
    ).toBe(
      "12 large boneless, skinless chicken thighs, fat untrimmed, about 1½ lb (680g) total",
    );
    expect(
      scaleIngredient("270g fresh mozzarella (about 3½ cups), grated", 2),
    ).toBe("540g fresh mozzarella (about 7 cups), grated");
    expect(
      scaleIngredient(
        "4 boneless, skinless chicken breasts or thighs (about 1½ lb/680g total)",
        2,
      ),
    ).toBe(
      "8 boneless, skinless chicken breasts or thighs (about 3 lb/1360g total)",
    );
    expect(scaleIngredient("1 whole chicken (about 3 lb/1.5kg)", 2)).toBe(
      "2 whole chicken (about 6 lb/3kg)",
    );
  });

  test("keeps frying oil at the source vessel quantity", () => {
    expect(
      scaleIngredient(
        "2 cups (500ml) high-heat oil (such as canola, avocado, vegetable, lard, etc.), for frying",
        2,
      ),
    ).toBe(
      "2 cups (500ml) high-heat oil (such as canola, avocado, vegetable, lard, etc.), for frying",
    );
  });
});
