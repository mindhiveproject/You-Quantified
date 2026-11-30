import { useSyncExternalStore } from "react";

// The theme is the `data-bs-theme` attribute on <html>, which Bootstrap's color
// modes and the app's own colors (`--yq-*`, see scss/custom.scss) both follow.
// public/index.html sets it before the page paints: the saved choice, else the
// system's.
const STORAGE_KEY = "yq-theme";
const listeners = new Set();

const getTheme = () => document.documentElement.getAttribute("data-bs-theme");

function applyTheme(theme) {
  document.documentElement.setAttribute("data-bs-theme", theme);
  listeners.forEach((listener) => listener());
}

function setTheme(theme) {
  localStorage.setItem(STORAGE_KEY, theme);
  applyTheme(theme);
}

// Until someone picks a theme, the page follows the system's.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", ({ matches }) => {
  if (!localStorage.getItem(STORAGE_KEY)) applyTheme(matches ? "dark" : "light");
});

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The current theme, "light" or "dark", and a function that switches it.
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme);
  return [theme, () => setTheme(theme === "dark" ? "light" : "dark")];
}
