const UNICODE_FRACTIONS = {
  "⅛": 1 / 8,
  "¼": 1 / 4,
  "⅓": 1 / 3,
  "⅜": 3 / 8,
  "½": 1 / 2,
  "⅝": 5 / 8,
  "⅔": 2 / 3,
  "¾": 3 / 4,
  "⅞": 7 / 8,
} as const;

const FRACTION_CHARACTER = Object.keys(UNICODE_FRACTIONS).join("");
const AMOUNT_PATTERN = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?[${FRACTION_CHARACTER}]?|[${FRACTION_CHARACTER}])`;
const LEADING_AMOUNT = new RegExp(`^(${AMOUNT_PATTERN})(?:–(${AMOUNT_PATTERN}))?`);
const ANY_AMOUNT = new RegExp(`(${AMOUNT_PATTERN})(?:–(${AMOUNT_PATTERN}))?`, "g");
const MEASUREMENT = String.raw`(?:cups?|tbsp|tsp|fl\s*oz|oz|lb|qt|liters?|ml|g|kg)`;
const IMMEDIATE_MEASUREMENT = new RegExp(
  String.raw`^\s*${MEASUREMENT}\b\s*$`,
  "i",
);
const MEASUREMENT_IN_TEXT = new RegExp(String.raw`${MEASUREMENT}\b`, "i");
const PROSE_TOTAL_AMOUNT = new RegExp(
  String.raw`(about\s+)(${AMOUNT_PATTERN})(?:–(${AMOUNT_PATTERN}))?(\s*(?:lb|oz|kg|g)\b)(?=\s*(?:\([^)]*\)\s*)?total\b)`,
  "gi",
);
const PACKAGE_AFTER_AMOUNT = /^\s*(?:bag|bottle|box|can|jar|package)\b/i;

const DISPLAY_FRACTIONS = Object.entries(UNICODE_FRACTIONS).map(
  ([glyph, value]) => [value, glyph] as const,
);

export interface ServingRange {
  min: number;
  max: number;
}

export function servingRange(servings: string | null): ServingRange | null {
  if (servings === null) return null;

  const match = servings.match(
    /^\s*(?:about\s+)?(\d+)(?:–(\d+))?(?:\s*\([^)]*\))?\s*$/i,
  );
  if (!match) return null;

  return {
    min: Number(match[1]),
    max: Number(match[2] ?? match[1]),
  };
}

export function servingMultiplier(
  targetServings: number,
  range: ServingRange,
): number {
  if (!Number.isFinite(targetServings) || targetServings <= 0) {
    throw new Error("Target servings must be a positive number");
  }

  if (targetServings < range.min) return targetServings / range.min;
  if (targetServings > range.max) return targetServings / range.max;
  return 1;
}

function parseAmount(amount: string): number {
  const asciiFraction = amount.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (asciiFraction) {
    return (
      Number(asciiFraction[1]) +
      Number(asciiFraction[2]) / Number(asciiFraction[3])
    );
  }

  const simpleFraction = amount.match(/^(\d+)\/(\d+)$/);
  if (simpleFraction) return Number(simpleFraction[1]) / Number(simpleFraction[2]);

  const fraction = amount.at(-1) as keyof typeof UNICODE_FRACTIONS;
  if (fraction in UNICODE_FRACTIONS) {
    const whole = amount.slice(0, -1);
    return (whole ? Number(whole) : 0) + UNICODE_FRACTIONS[fraction];
  }

  return Number(amount);
}

function formatAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded);
  const remainder = rounded - whole;

  if (remainder < 0.01) return String(whole);

  const displayFraction = DISPLAY_FRACTIONS.find(
    ([fraction]) => Math.abs(remainder - fraction) < 0.02,
  );
  if (displayFraction) return `${whole || ""}${displayFraction[1]}`;

  return String(rounded);
}

function scaleMatchedAmount(
  first: string,
  second: string | undefined,
  multiplier: number,
): string {
  const scaledFirst = formatAmount(parseAmount(first) * multiplier);
  if (!second) return scaledFirst;
  return `${scaledFirst}–${formatAmount(parseAmount(second) * multiplier)}`;
}

function scaleAmounts(text: string, multiplier: number): string {
  return text.replace(ANY_AMOUNT, (_, first: string, second: string | undefined) =>
    scaleMatchedAmount(first, second, multiplier),
  );
}

function ingredientPrefixLength(ingredient: string): number {
  let prefixLength = 0;
  const bracketed = ingredient.match(/^\[[^\]]+\]\s*/);
  if (bracketed) {
    prefixLength = bracketed[0].length;
  } else {
    const componentSeparator = ingredient.indexOf(" — ");
    if (componentSeparator !== -1) prefixLength = componentSeparator + 3;
  }

  const prose = ingredient
    .slice(prefixLength)
    .match(/^(?:zest and juice|zest|juice) of\s+/i);
  return prefixLength + (prose?.[0].length ?? 0);
}

function scaleEquivalentAnnotations(text: string, multiplier: number): string {
  const withProseTotals = text.replace(
    PROSE_TOTAL_AMOUNT,
    (_, prefix: string, first: string, second: string | undefined, unit: string) =>
      `${prefix}${scaleMatchedAmount(first, second, multiplier)}${unit}`,
  );

  return withProseTotals.replace(
    /\(([^)]*)\)/g,
    (parenthetical: string, content: string, offset: number, source: string) => {
      const before = source.slice(0, offset);
      const after = source.slice(offset + parenthetical.length);
      const isImmediateEquivalent = IMMEDIATE_MEASUREMENT.test(before);
      const isDescribedEquivalent =
        /^about\b/i.test(content) ||
        /\btotal\b/i.test(content) ||
        /^\s*total\b/i.test(after) ||
        (content.includes("/") && !PACKAGE_AFTER_AMOUNT.test(after));

      if (
        !MEASUREMENT_IN_TEXT.test(content) ||
        (!isImmediateEquivalent && !isDescribedEquivalent)
      ) {
        return parenthetical;
      }

      return `(${scaleAmounts(content, multiplier)})`;
    },
  );
}

export function scaleIngredient(ingredient: string, multiplier: number): string {
  if (!Number.isFinite(multiplier) || multiplier <= 0) {
    throw new Error("Ingredient multiplier must be a positive number");
  }

  if (/\bfor frying\s*$/i.test(ingredient)) return ingredient;

  const prefixLength = ingredientPrefixLength(ingredient);
  const prefix = ingredient.slice(0, prefixLength);
  const scalable = ingredient.slice(prefixLength);
  const amount = scalable.match(LEADING_AMOUNT);
  if (!amount) return ingredient;

  const remainder = scalable.slice(amount[0].length);
  if (remainder.startsWith("-")) return ingredient;

  const scaledAmount = scaleMatchedAmount(amount[1], amount[2], multiplier);
  return `${prefix}${scaledAmount}${scaleEquivalentAnnotations(remainder, multiplier)}`;
}
