import type { Recipe } from "./types";

export interface CookingStep {
  id: number;
  stage: number;
  column: number;
  action: number;
  lane: number;
  label: string;
  title: string;
  rows: Recipe["columns"][number]["actions"][number]["rows"];
  dependencies: number[];
  times: string[];
}

// These are source excerpts, never durations added together into a guessed total.
export function statedTimes(label: string): string[] {
  const number = String.raw`(?:\d+(?:\.\d+|\/\d+)?\s*[¼½¾⅓⅔]?|[¼½¾⅓⅔])`;
  const amount = `${number}(?:\\s*(?:[–−-]|to)\\s*${number})?`;
  const time = new RegExp(
    String.raw`(?:at least\s+|about\s+|up to\s+|every\s+)?${amount}\s*(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?)\b(?:\s+(?:fresh|dried|per batch|per side|longer|remaining|shy of al dente))?|overnight`,
    "gi",
  );
  return [...new Set([...label.matchAll(time)].map(([text]) => text.trim()))];
}

function stepTitle(label: string): string {
  const phrase = label.split(/[;:]|\.(?:\s|$)/)[0]?.trim() || label;
  const words = phrase.split(/\s+/);
  return words.length <= 8 ? phrase : `${words.slice(0, 8).join(" ")}…`;
}

function workArea(label: string): string | undefined {
  // Prefer the named vessel over ingredients that also appear in another lane.
  if (/\b(?:skillet|pan|bacon|guanciale)\b/i.test(label)) return "Pan";
  if (
    /\b(?:pot|stockpot|saucepan|water to a|(?:cook|boil|simmer)[^.;]{0,80}\bwater)\b/i.test(
      label,
    )
  )
    return "Pot";
  if (/\b(?:oven|bake|roast)\b/i.test(label)) return "Oven";
  if (/\b(?:grill|griddle)\b/i.test(label)) return "Grill";
  if (/\b(?:refrigerat|chill|freez)/i.test(label)) return "Chill";
  if (/\b(?:plate|serve|ladle)\b/i.test(label)) return "Finish";
  return undefined;
}

function laneName(recipe: Recipe, start: number, label: string): string {
  const ingredient = recipe.ingredients[start] ?? "";
  const group = /^\[([^\]]+)\]/.exec(ingredient)?.[1];
  if (group) return group.replace(/^Optional\s+/i, "");
  if (/toast|brioche/i.test(label) && !/pan|skillet/i.test(label))
    return "Toast";
  return workArea(label) ?? "Prep";
}

export function timedPortion(step: CookingStep) {
  if (/if needed|if necessary|optional/i.test(step.label)) return null;
  const times = step.times.filter(
    (text) =>
      !/every|longer|remaining|shy|per |overnight|days?|weeks?/i.test(text),
  );
  if (times.length !== 1) return null;
  const text = times[0];
  if (!text || /fresh|dried|up to|at least/i.test(text)) return null;
  const normalized = text
    .replace(/(\d)½/g, "$1.5")
    .replace(/½/g, "0.5")
    .replace(/(\d)¼/g, "$1.25")
    .replace(/¼/g, "0.25")
    .replace(/(\d)¾/g, "$1.75")
    .replace(/¾/g, "0.75");
  const match =
    /^(?:about\s+)?(\d+(?:\.\d+)?)(?:\s*(?:[–−-]|to)\s*(\d+(?:\.\d+)?))?\s*(seconds?|secs?|minutes?|mins?|hours?|hrs?)$/i.exec(
      normalized,
    );
  if (!match) return null;
  const factor = /^h/i.test(match[3] ?? "")
    ? 60
    : /^s/i.test(match[3] ?? "")
      ? 1 / 60
      : 1;
  const min = Number(match[1]) * factor;
  const max = Number(match[2] ?? match[1]) * factor;
  return min > 0 && max >= min ? { min, max, text } : null;
}

// Columns encode ordering; shared ingredient streams encode the joins between lanes.
// Split sentences, not cooking facts, so long imported paragraphs remain readable.
export function cookingPlan(recipe: Recipe) {
  const steps: CookingStep[] = [];
  const lanes: string[] = [];
  const previousByIngredient = new Map<number, CookingStep>();
  let stage = 0;
  let actionIndex = 0;
  for (const [columnIndex, column] of recipe.columns.entries()) {
    const beforeColumn = new Map(previousByIngredient);
    const usedLanes = new Set<number>();
    let depth = 0;
    for (const action of column.actions) {
      actionIndex++;
      const parents = new Map<number, CookingStep>();
      for (let row = action.rows[0]; row <= action.rows[1]; row++) {
        const prior = beforeColumn.get(row);
        if (prior) parents.set(prior.id, prior);
      }
      const parentSteps = [...parents.values()];
      const area = workArea(action.label);
      let lane = parentSteps.find(
        (parent) =>
          !usedLanes.has(parent.lane) &&
          (area === undefined ||
            area === "Finish" ||
            lanes[parent.lane] === area),
      )?.lane;
      if (lane === undefined && area !== undefined) {
        const existing = lanes.findIndex(
          (name, index) => name === area && !usedLanes.has(index),
        );
        if (existing >= 0) lane = existing;
      }
      if (lane === undefined) {
        lane = lanes.length;
        lanes.push(laneName(recipe, action.rows[0], action.label));
      }
      usedLanes.add(lane);
      const sentences = action.label
        .split(/(?<=\.)\s+(?=[A-Z])/)
        .filter(Boolean);
      let dependencies = parentSteps.map(({ id }) => id);
      let last: CookingStep | undefined;
      sentences.forEach((label, index) => {
        const step: CookingStep = {
          id: steps.length + 1,
          stage: stage + index,
          column: columnIndex,
          action: actionIndex,
          lane,
          label,
          title: stepTitle(label),
          rows: action.rows,
          dependencies,
          times: statedTimes(label),
        };
        steps.push(step);
        dependencies = [step.id];
        last = step;
      });
      if (last) {
        for (let row = action.rows[0]; row <= action.rows[1]; row++) {
          previousByIngredient.set(row, last);
        }
      }
      depth = Math.max(depth, sentences.length);
    }
    stage += depth;
  }
  return { steps, lanes, stages: stage };
}

// Overview nodes group up to three consecutive sentences from the same action.
// Detailed method numbers stay stable and every join still targets its producer.
export function cookingOverview(plan: ReturnType<typeof cookingPlan>) {
  const nodes: Array<CookingStep & { lastId: number }> = [];
  const groupByStep = new Map<number, number>();
  let stage = 0;
  const columns = [...new Set(plan.steps.map((step) => step.column))];
  for (const column of columns) {
    const columnSteps = plan.steps.filter((step) => step.column === column);
    const actions = [...new Set(columnSteps.map((step) => step.action))];
    let depth = 1;
    for (const action of actions) {
      const members = columnSteps.filter((step) => step.action === action);
      for (let start = 0; start < members.length; start += 3) {
        const chunk = members.slice(start, start + 3);
        const first = chunk[0];
        const last = chunk.at(-1);
        if (!first || !last) continue;
        nodes.push({
          ...first,
          stage: stage + start / 3,
          lastId: last.id,
          label: chunk.map((step) => step.label).join(" "),
          times: chunk.flatMap((step) => step.times),
        });
        for (const step of chunk) groupByStep.set(step.id, first.id);
      }
      depth = Math.max(depth, Math.ceil(members.length / 3));
    }
    stage += depth;
  }
  for (const node of nodes) {
    node.dependencies = [
      ...new Set(
        node.dependencies.flatMap((id) => {
          const group = groupByStep.get(id);
          return group === undefined ? [] : [group];
        }),
      ),
    ];
  }
  return { steps: nodes, stages: stage };
}
