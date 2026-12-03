import {
  cookingPlan,
  cookingOverview,
  timedPortion,
  type CookingStep,
} from "./cooking";
import { scaleIngredient } from "./scaling";
import type { Recipe } from "./types";

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function svgElement(tag: "svg" | "path", attributes: Record<string, string>) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes))
    node.setAttribute(key, value);
  return node;
}

export function createCookingLanes(recipe: Recipe) {
  const plan = cookingPlan(recipe);
  const overview = cookingOverview(plan);
  const section = element("section", "diagram-section");
  section.setAttribute("aria-labelledby", "diagram-title");
  const heading = element("h2", "diagram-title", "Cook");
  heading.id = "diagram-title";
  const intro = element("div", "cooking-heading");
  intro.append(
    heading,
    element(
      "p",
      "cooking-scale",
      "Cooking order → · times belong to each step",
    ),
  );
  section.append(intro);

  // A proportional strip compares stated timed portions, without treating unknown
  // prep, draining, or equipment warm-up as zero minutes in a total cook clock.
  let timingComparison: HTMLElement | undefined;
  const portions = plan.steps.flatMap((step) => {
    const time = timedPortion(step);
    return time ? [{ step, ...time }] : [];
  });
  if (portions.length) {
    const timing = element("details", "cooking-timing");
    timing.open = portions.length <= 5;
    timing.append(element("summary", "timing-heading", "Time by step"));
    const longest = Math.max(...portions.map(({ max }) => max));
    const unit = longest < 1 ? "seconds" : "minutes";
    const factor = longest < 1 ? 60 : 1;
    const axis = element("div", "timing-axis");
    axis.append(
      element("span", "", "Timed portions only"),
      element(
        "span",
        "",
        `0 → ${Number((longest * factor).toFixed(2))} ${unit}`,
      ),
    );
    timing.append(axis);
    for (const portion of portions) {
      const row = element("button", "timing-row");
      row.type = "button";
      row.setAttribute(
        "aria-label",
        `Step ${portion.step.id}: ${portion.step.label}`,
      );
      row.append(
        element(
          "span",
          "timing-label",
          `${String(portion.step.id).padStart(2, "0")} · ${portion.step.title}`,
        ),
      );
      const track = element("span", "timing-track");
      const range = element("span", "timing-range");
      range.style.width = `${(portion.max / longest) * 100}%`;
      const bar = element("span", "timing-bar");
      bar.style.width = `${(portion.min / longest) * 100}%`;
      track.append(range, bar);
      row.append(track, element("span", "timing-value", portion.text));
      row.addEventListener("click", () => selectStep(portion.step));
      timing.append(row);
    }
    timing.append(
      element(
        "p",
        "timing-note",
        "Bars compare stated durations, not start times. Dashed ends show ranges. Untimed work and conditional checks remain in the lanes below.",
      ),
    );
    timingComparison = timing;
  }

  const ingredientHeader = element("div", "ingredients-header");
  ingredientHeader.append(element("h3", "ingredients-title", "Ingredients"));
  const ingredients = element("aside", "cooking-ingredients");
  const ingredientList = element("ul", "cooking-ingredient-list");
  const ingredientItems = recipe.ingredients.map((text, index) => {
    const item = element(
      "li",
      "process-ingredient",
      text.replaceAll(" — ", " · "),
    );
    item.id = `process-ingredient-${index}`;
    ingredientList.append(item);
    return item;
  });
  ingredients.append(ingredientHeader, ingredientList);
  const instructions = element("div", "cooking-instructions");
  instructions.append(element("h3", "instructions-title", "Method"));
  const detailItems = new Map<number, HTMLElement>();

  function selectStep(step: CookingStep): void {
    for (const item of section.querySelectorAll<HTMLElement>(
      "[data-cooking-step]",
    )) {
      item.classList.toggle(
        "is-selected",
        item.dataset.cookingStep === String(step.id),
      );
    }
    ingredientItems.forEach((item, index) => {
      item.classList.toggle(
        "is-used",
        index >= step.rows[0] && index <= step.rows[1],
      );
    });
    const detail = detailItems.get(step.id);
    detail?.focus({ preventScroll: true });
    detail?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
  }

  // Keep overviews small. Large recipes get successive diagrams with stable step numbers.
  for (let start = 0; start < overview.stages;) {
    let end = start;
    let count = 0;
    while (end < overview.stages && end - start < 4) {
      const nextCount = overview.steps.filter(
        (step) => step.stage === end,
      ).length;
      if (end > start && count + nextCount > 8) break;
      count += nextCount;
      end++;
    }
    const visible = overview.steps.filter(
      (step) => step.stage >= start && step.stage < end,
    );
    const usedLanes = [...new Set(visible.map(({ lane }) => lane))].sort(
      (a, b) => a - b,
    );
    const panel = element("div", "cooking-panel");
    if (start > 0 || end < overview.stages) {
      panel.append(
        element(
          "p",
          "cooking-part",
          `Steps ${visible[0]?.id}–${Math.max(...visible.map(({ lastId }) => lastId))}`,
        ),
      );
    }
    const scroll = element("div", "cooking-scroll");
    scroll.tabIndex = 0;
    scroll.setAttribute("role", "region");
    scroll.setAttribute(
      "aria-label",
      "Cooking lanes; follow numbered steps and connecting arrows",
    );
    const chart = element("div", "cooking-chart");
    const width = 105 + (end - start) * 260;
    const height = 24 + usedLanes.length * 146;
    chart.style.width = `${width}px`;
    chart.style.height = `${height}px`;
    const connectors = svgElement("svg", {
      viewBox: `0 0 ${width} ${height}`,
      "aria-hidden": "true",
      class: "cooking-connectors",
    });
    chart.append(connectors);
    for (const [index, lane] of usedLanes.entries()) {
      const label = element("div", "cooking-lane-label", plan.lanes[lane]);
      label.style.top = `${24 + index * 146}px`;
      chart.append(label);
    }
    for (const step of visible) {
      const x = 105 + (step.stage - start) * 260;
      const y = 24 + usedLanes.indexOf(step.lane) * 146;
      for (const id of step.dependencies) {
        const prior = visible.find((candidate) => candidate.id === id);
        if (!prior) continue;
        const fromX = 105 + (prior.stage - start) * 260 + 230;
        const fromY = 24 + usedLanes.indexOf(prior.lane) * 146 + 63;
        const toY = y + 63;
        const midX = x - 15;
        connectors.append(
          svgElement("path", {
            d: `M${fromX},${fromY} H${midX} V${toY} H${x - 4} m-5,-4 l5,4 -5,4`,
            fill: "none",
            stroke: "#888",
            "stroke-width": "1.2",
          }),
        );
      }
      const button = element("button", "cooking-step");
      button.type = "button";
      button.dataset.cookingStep = String(step.id);
      button.style.left = `${x}px`;
      button.style.top = `${y}px`;
      button.style.width = "230px";
      button.classList.toggle("is-untimed", step.times.length === 0);
      const hasNext = overview.steps.some(({ dependencies }) =>
        dependencies.includes(step.id),
      );
      button.classList.toggle("is-finish", !hasNext);
      button.setAttribute(
        "aria-label",
        `Step ${step.id}. ${step.label}. Show method and ingredients.`,
      );
      button.setAttribute("aria-controls", `cooking-detail-${step.id}`);
      button.append(
        element(
          "span",
          "cooking-step-number",
          `${String(step.id).padStart(2, "0")}${step.lastId > step.id ? `–${String(step.lastId).padStart(2, "0")}` : ""}${step.dependencies.length > 1 ? " · Combine" : ""}`,
        ),
        element("span", "cooking-step-title", step.title),
        element(
          "span",
          "cooking-step-time",
          step.times.join(" · ") || "Time not stated",
        ),
      );
      button.addEventListener("click", () => selectStep(step));
      chart.append(button);
    }
    scroll.append(chart);
    panel.append(scroll);
    section.append(panel);
    start = end;
  }
  const note = element("p", "cooking-legend");
  note.append(
    element("span", "legend-timed", "Stated times"),
    element("span", "legend-untimed", "Dashed: time not stated"),
    element("span", "legend-finish", "Final step"),
  );
  section.append(
    note,
    element(
      "p",
      "cooking-scale-note",
      "Spacing shows order, not elapsed time. Steps on separate lanes can share a stage; follow the method for equipment and timing.",
    ),
  );

  for (const step of plan.steps) {
    const detail = element("section", "process-action cooking-detail");
    detail.id = `cooking-detail-${step.id}`;
    detail.tabIndex = -1;
    detail.dataset.step = String(step.stage + 1);
    detail.dataset.cookingStep = String(step.id);
    const top = element("div", "cooking-detail-heading");
    top.append(
      element(
        "h4",
        "cooking-detail-title",
        `${String(step.id).padStart(2, "0")} · ${plan.lanes[step.lane]}`,
      ),
    );
    if (step.times.length)
      top.append(
        element("span", "cooking-detail-time", step.times.join(" · ")),
      );
    detail.append(
      top,
      element("p", "cooking-detail-text", step.label.replaceAll(" — ", " · ")),
    );
    if (step.dependencies.length > 1) {
      detail.append(
        element(
          "p",
          "cooking-dependency",
          `After steps ${step.dependencies.join(" + ")}`,
        ),
      );
    }
    detailItems.set(step.id, detail);
    instructions.append(detail);
  }
  if (timingComparison) section.append(timingComparison);
  const body = element("div", "cooking-body");
  body.append(ingredients, instructions);
  section.append(body);

  function updateIngredients(multiplier: number): void {
    ingredientItems.forEach((item, index) => {
      item.textContent = scaleIngredient(
        recipe.ingredients[index],
        multiplier,
      ).replaceAll(" — ", " · ");
    });
  }
  return { section, ingredientHeader, updateIngredients };
}
