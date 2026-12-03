import { expect, test } from "bun:test";
import { cookingPlan, statedTimes, timedPortion } from "../src/cooking";
import { recipeTitle } from "../src/library";
import { base, records as recipes } from "./fixtures/library";

test("only a matching chef credit is removed from a title", () => {
  expect(recipeTitle({ title: "Toast (Test Kitchen)", author: "Test Kitchen" })).toBe("Toast");
  expect(recipeTitle({ title: "Toast (overnight)", author: "Test Kitchen" })).toBe("Toast (overnight)");
});

test("timing keeps ranges, alternatives, intervals and conditional checks distinct", () => {
  const step = cookingPlan(base).steps[0]!;
  for (const [label, expected] of [
    ["Bake 1–1½ hr; check every 15 min", { min: 60, max: 90, text: "1–1½ hr" }],
    ["Cook about 4 minutes fresh or 12 minutes dried", null],
    ["Bake 3 minutes longer if needed", null],
  ] as const) {
    expect(timedPortion({ ...step, label, times: statedTimes(label) })).toEqual(expected);
  }
  const plan = cookingPlan(base);
  expect(plan.steps[0]?.stage).toBe(plan.steps[1]?.stage);
  expect(plan.steps[0]?.lane).not.toBe(plan.steps[1]?.lane);
  expect(plan.steps.at(-1)?.dependencies).toHaveLength(2);
});

test("all catalog instructions survive lane layout with ordered, reachable dependencies", () => {
  for (const source of recipes) {
    const plan = cookingPlan(source);
    expect(plan.steps.map((step) => step.label).join(" ")).toBe(
      source.columns
        .flatMap((col) => col.actions.map((action) => action.label))
        .join(" "),
    );
    const positions = new Set<string>();
    for (const step of plan.steps) {
      const position = `${step.stage}:${step.lane}`;
      expect(positions.has(position)).toBe(false);
      positions.add(position);
      for (const id of step.dependencies) {
        const dependency = plan.steps.find((candidate) => candidate.id === id);
        expect(dependency).toBeDefined();
        expect(dependency?.stage).toBeLessThan(step.stage);
      }
    }
  }
});
