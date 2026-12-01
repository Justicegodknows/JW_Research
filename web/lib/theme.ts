/*
 * Theme: light / dark / system (ADR 0054, docs/design-system/02-foundations.md#dark-mode).
 *
 * The device decides (D-474, 15 Oct 2026, the founder's word: "make all
 * other pages automatically follow the device setup"): with nothing stored
 * the mode is "system", which follows `prefers-color-scheme` — and keeps
 * following it while the page is open, so a phone that turns dark at sunset
 * turns the page with it. Light and Dark stay explicit choices that hold
 * until changed. The landing and ng.vlincta.com follow it as well since
 * D-520, and every public page carries a switch (marketing/theme-switch.tsx).
 *
 * The DOM is the source of truth at boot: THEME_SCRIPT runs inline in the root
 * layout's <head>, before first paint, and puts BOTH `.dark` and
 * `data-theme` on <html>. Components read the mode through `readThemeMode` in
 * an effect, never during the first render, so the server HTML and the client
 * agree. Keep the storage key in the script and in `THEME_STORAGE_KEY` equal.
 *
 * This module is safe to import from server components (it touches `window`
 * only inside the functions that say so).
 */

export type ThemeMode = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "jw-research.theme";

const MODES: readonly ThemeMode[] = ["light", "dark", "system"];

export function isThemeMode(value: unknown): value is ThemeMode {
  return typeof value === "string" && (MODES as readonly string[]).includes(value);
}

/** Inline, synchronous, no dependencies: the no-flash boot. */
export const THEME_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)},q=window.matchMedia("(prefers-color-scheme: dark)"),r=document.documentElement;function mode(){var m=localStorage.getItem(k);return m==="light"||m==="dark"||m==="system"?m:"system";}function paint(){var m=mode(),d=m==="dark"||(m==="system"&&q.matches);r.classList.toggle("dark",d);r.dataset.theme=d?"dark":"light";r.style.colorScheme=d?"dark":"light";}paint();q.addEventListener&&q.addEventListener("change",function(){if(mode()==="system")paint();});}catch(e){}})();`;

function prefersDark(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveMode(mode: ThemeMode): ResolvedTheme {
  if (mode === "system") return prefersDark() ? "dark" : "light";
  return mode;
}

/** Browser only. What the user chose, defaulting to the device ("system", D-474). */
export function readThemeMode(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(raw) ? raw : "system";
  } catch {
    return "system";
  }
}

/** Browser only. Paints the resolved theme onto <html> — mirrors THEME_SCRIPT. */
export function applyTheme(resolved: ResolvedTheme): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
}

/** Browser only. Stores the choice and paints it. */
export function setThemeMode(mode: ThemeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // private mode / quota — the preference just does not survive a reload
  }
  applyTheme(resolveMode(mode));
}
