export type ColorModePreference = "system" | "light" | "dark";
export type ResolvedColorMode = "light" | "dark";

export const COLOR_MODE_STORAGE_KEY = "studytracker_color_mode_v1";
export const COLOR_MODE_UPDATED_EVENT = "studytracker:color-mode-updated";

export const LIGHT_THEME_BG = "#f6f7f9";
export const DARK_THEME_BG = "#09090b";
export const OLED_THEME_BG = "#000000";

export function normalizeColorModePreference(
  raw: unknown
): ColorModePreference {
  if (raw === "light" || raw === "dark" || raw === "system") {
    return raw;
  }
  return "system";
}

export function resolveColorMode(
  pref: ColorModePreference,
  systemPrefersDark: boolean
): ResolvedColorMode {
  if (pref === "light") return "light";
  if (pref === "dark") return "dark";
  return systemPrefersDark ? "dark" : "light";
}

export function getThemeMetaColor(
  resolved: ResolvedColorMode,
  oledMode: boolean
): string {
  if (resolved === "light") return LIGHT_THEME_BG;
  return oledMode ? OLED_THEME_BG : DARK_THEME_BG;
}
