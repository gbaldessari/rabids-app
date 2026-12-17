import { getCurrentWindow } from "@tauri-apps/api/window";
import { disk } from "../services/store/store";

export type ThemePref = "system" | "light" | "dark";

const KEY = "rabids-theme";

export function savedTheme(): ThemePref {
  const value = disk.getItem(KEY);
  return value === "light" || value === "dark" ? value : "system";
}

let media: MediaQueryList | null = null;
let onScheme: (() => void) | null = null;

function resolved(pref: ThemePref): "light" | "dark" {
  if (pref !== "system") return pref;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

/** Light is paper, dark is the black terminal. "System" follows Windows, including the title bar. */
export function applyTheme(pref: ThemePref) {
  disk.setItem(KEY, pref);
  if (media && onScheme) media.removeEventListener("change", onScheme);
  media = null;
  onScheme = null;
  const paint = () => {
    document.documentElement.dataset.theme = resolved(pref);
  };
  paint();
  if (pref === "system") {
    media = window.matchMedia("(prefers-color-scheme: light)");
    onScheme = paint;
    media.addEventListener("change", onScheme);
  }
  try {
    return getCurrentWindow().setTheme(pref === "system" ? null : pref);
  } catch {
    return Promise.resolve();
  }
}
