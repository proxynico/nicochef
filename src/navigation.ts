export type AppRoute =
  | { kind: "dashboard" }
  | { kind: "recipe"; recipeId: string };

export interface DashboardHistoryState {
  view: "dashboard";
  query: string;
  focusKey: string;
}

export function parseRoute(hash: string): AppRoute {
  const recipeMatch = hash.match(/^#recipe=(.*)$/);
  if (!recipeMatch) {
    return { kind: "dashboard" };
  }

  let recipeId = recipeMatch[1];
  try {
    recipeId = decodeURIComponent(recipeId);
  } catch {
    // Preserve malformed user input so the app can show its recoverable
    // not-found state instead of failing during route parsing.
  }

  return {
    kind: "recipe",
    recipeId,
  };
}

export function recipeHref(recipeId: string): string {
  return `#recipe=${encodeURIComponent(recipeId)}`;
}

export function readDashboardHistoryState(
  state: unknown,
): DashboardHistoryState | null {
  if (
    typeof state !== "object" ||
    state === null ||
    !("view" in state) ||
    state.view !== "dashboard" ||
    !("query" in state) ||
    typeof state.query !== "string" ||
    !("focusKey" in state) ||
    typeof state.focusKey !== "string"
  ) {
    return null;
  }

  return {
    view: "dashboard",
    query: state.query,
    focusKey: state.focusKey,
  };
}
