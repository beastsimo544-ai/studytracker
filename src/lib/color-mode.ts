import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";
import {
  COLOR_MODE_STORAGE_KEY,
  COLOR_MODE_UPDATED_EVENT,
  DARK_THEME_BG,
  getThemeMetaColor,
  LIGHT_THEME_BG,
  normalizeColorModePreference,
  OLED_THEME_BG,
  resolveColorMode,
  type ColorModePreference,
  type ResolvedColorMode,
} from "@/lib/color-mode-math";
import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import { loadOledMode } from "@/lib/pro-theme";

export {
  COLOR_MODE_STORAGE_KEY,
  COLOR_MODE_UPDATED_EVENT,
  DARK_THEME_BG,
  getThemeMetaColor,
  LIGHT_THEME_BG,
  normalizeColorModePreference,
  OLED_THEME_BG,
  resolveColorMode,
  type ColorModePreference,
  type ResolvedColorMode,
};

export function getSystemPrefersDark(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return true;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function loadColorModePreference(): ColorModePreference {
  if (typeof window === "undefined") return "system";
  try {
    return normalizeColorModePreference(
      window.localStorage.getItem(COLOR_MODE_STORAGE_KEY)
    );
  } catch {
    return "system";
  }
}

export function getResolvedColorMode(
  pref?: ColorModePreference
): ResolvedColorMode {
  const effectivePref = pref ?? loadColorModePreference();
  return resolveColorMode(effectivePref, getSystemPrefersDark());
}

function updateThemeColorMetaTag(color: string): void {
  if (typeof document === "undefined") return;
  const metas = document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]'
  );
  if (metas.length === 0) {
    const meta = document.createElement("meta");
    meta.name = "theme-color";
    meta.content = color;
    document.head.appendChild(meta);
    return;
  }
  metas.forEach((meta) => {
    if (!meta.media) {
      meta.content = color;
    }
  });
}

export function applyColorModeToDocument(
  pref?: ColorModePreference
): ResolvedColorMode {
  const effectivePref = pref ?? loadColorModePreference();
  const resolved = resolveColorMode(effectivePref, getSystemPrefersDark());
  const oled = resolved === "dark" && loadOledMode();
  const metaColor = getThemeMetaColor(resolved, oled);

  if (typeof document !== "undefined") {
    const root = document.documentElement;
    root.dataset.colorMode = resolved;
    root.dataset.colorModePref = effectivePref;
    if (oled) {
      root.dataset.oled = "1";
    } else if (resolved === "light") {
      delete root.dataset.oled;
    }
    updateThemeColorMetaTag(metaColor);
  }

  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    StatusBar.setStyle({
      style: resolved === "light" ? Style.Light : Style.Dark,
    }).catch(() => {});
    StatusBar.setBackgroundColor({ color: metaColor }).catch(() => {});
  }

  return resolved;
}

export function saveAndApplyColorMode(
  pref: ColorModePreference
): ResolvedColorMode {
  const normalized = normalizeColorModePreference(pref);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COLOR_MODE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage quota / private-mode errors
    }
  }

  const resolved = applyColorModeToDocument(normalized);

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(COLOR_MODE_UPDATED_EVENT, {
        detail: { preference: normalized, resolved },
      })
    );
    notifyLocalPrefChanged();
  }

  return resolved;
}
