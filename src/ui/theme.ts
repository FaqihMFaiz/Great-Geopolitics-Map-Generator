import { hsl } from "d3";
import { Options } from "@/model/options/options-model";
import { t } from "@/utils/i18n";
import { minmax } from "@/utils/number-utils";

export type UiTheme = "light" | "dark" | "parchment";

export const UI_THEMES: readonly UiTheme[] = ["light", "dark", "parchment"] as const;

export const UI_THEME_META: Record<UiTheme, { icon: string; label: () => string; shortLabel: () => string }> = {
  light: { icon: "☀", label: () => t("Atlas Light"), shortLabel: () => t("Light") },
  dark: { icon: "☾", label: () => t("Grand Strategy Dark"), shortLabel: () => t("Dark") },
  parchment: { icon: "📜", label: () => t("Imperial Parchment"), shortLabel: () => t("Parchment") }
};

export function isUiTheme(value: unknown): value is UiTheme {
  return value === "light" || value === "dark" || value === "parchment";
}

const listeners = new Set<(theme: UiTheme) => void>();

export function onUiThemeChange(listener: (theme: UiTheme) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Apply UI surface theme (Light, Dark, Parchment) alongside the accent color and transparency */
export function applyUiTheme(themeMode: UiTheme, themeColor: string, transparency: number): void {
  const mode: UiTheme = isUiTheme(themeMode) ? themeMode : "parchment";
  document.documentElement.dataset.theme = mode;

  const alpha = minmax((100 - transparency) / 100, 0.05, 1);
  const alphaReduced = Math.min(alpha + 0.3, 1);
  const parsed = hsl(themeColor);
  const h = Number.isFinite(parsed.h) ? parsed.h : 332;
  const s = Number.isFinite(parsed.s) ? parsed.s : 0.14;
  const l = Number.isFinite(parsed.l) ? parsed.l : 0.53;

  let variables: [string, string][];
  if (mode === "dark") {
    const darkHue = Number.isFinite(parsed.h) ? h : 220;
    const darkSat = Math.min(s, 0.28);
    const accentSat = minmax(s, 0.24, 0.55);
    const accentLight = minmax(l - 0.12, 0.26, 0.42);
    variables = [
      ["--bg-opacity", String(alpha)],
      ["--bg-main", hsl(darkHue, darkSat, 0.19, alpha).toString()],
      ["--bg-lighter", hsl(darkHue, darkSat, 0.23, alpha).toString()],
      ["--bg-light", hsl(darkHue, darkSat * 0.9, 0.15, alpha).toString()],
      ["--light-solid", hsl(darkHue, 0.16, 0.23, 1).toString()],
      ["--dark-solid", hsl(darkHue, 0.2, 0.58, 1).toString()],
      ["--header", hsl(h, accentSat, accentLight, alphaReduced).toString()],
      ["--header-active", hsl(h, accentSat, Math.max(0.18, accentLight - 0.07), alphaReduced).toString()],
      ["--bg-disabled", hsl(darkHue, 0.1, 0.14).toString()],
      ["--bg-dialogs", `rgba(21, 25, 34, ${Math.max(0.75, alpha)})`]
    ];
  } else if (mode === "parchment") {
    const pHue = 38;
    const headerLight = minmax(l - 0.05, 0.32, 0.48);
    variables = [
      ["--bg-opacity", String(alpha)],
      ["--bg-main", hsl(pHue, 0.38, 0.87, alpha).toString()],
      ["--bg-lighter", hsl(pHue, 0.42, 0.91, alpha).toString()],
      ["--bg-light", hsl(pHue, 0.44, 0.93, alpha).toString()],
      ["--light-solid", hsl(pHue, 0.42, 0.9, 1).toString()],
      ["--dark-solid", hsl(30, 0.34, 0.36, 1).toString()],
      ["--header", hsl(h, minmax(s, 0.2, 0.55), headerLight, alphaReduced).toString()],
      ["--header-active", hsl(h, minmax(s, 0.2, 0.55), Math.max(0.24, headerLight - 0.08), alphaReduced).toString()],
      ["--bg-disabled", hsl(pHue, 0.2, 0.82).toString()],
      ["--bg-dialogs", `rgba(246, 239, 224, ${Math.max(0.75, alpha)})`]
    ];
  } else {
    variables = [
      ["--bg-opacity", String(alpha)],
      ["--bg-main", hsl(h, s, l, alpha).toString()],
      ["--bg-lighter", hsl(h, s, l + 0.02, alpha).toString()],
      ["--bg-light", hsl(h, s - 0.02, l + 0.06, alpha).toString()],
      ["--light-solid", hsl(h, s + 0.01, l + 0.05, 1).toString()],
      ["--dark-solid", hsl(h, s, l - 0.2, 1).toString()],
      ["--header", hsl(h, s, l - 0.03, alphaReduced).toString()],
      ["--header-active", hsl(h, s, l - 0.09, alphaReduced).toString()],
      ["--bg-disabled", hsl(h, s - 0.04, l + 0.09).toString()],
      ["--bg-dialogs", `rgba(250, 251, 253, ${Math.max(0.75, alpha)})`]
    ];
  }

  for (const [name, value] of variables) document.documentElement.style.setProperty(name, value);
  for (const listener of listeners) listener(mode);
}

/** Update options, persist, and apply a new UI theme mode */
export function setUiTheme(themeMode: UiTheme): void {
  Options.set(config => {
    config.app.ui.themeMode = themeMode;
  });
  Options.persist();
  applyUiTheme(themeMode, options.app.ui.themeColor, options.app.ui.transparency);
}

/** Cycle Light -> Dark -> Parchment -> Light */
export function cycleUiTheme(): UiTheme {
  const current = options.app.ui.themeMode ?? "parchment";
  const next = UI_THEMES[(UI_THEMES.indexOf(current) + 1) % UI_THEMES.length];
  setUiTheme(next);
  return next;
}
