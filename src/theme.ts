export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "chef-nico-theme";

export function initialTheme(
  storedTheme: string | null,
  prefersDark: boolean,
): Theme {
  if (storedTheme === "light" || storedTheme === "dark") return storedTheme;
  return prefersDark ? "dark" : "light";
}
