import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";

export type ProAccentThemeId =
  | "emerald"
  | "sky"
  | "violet"
  | "amber"
  | "rose";

export interface ProAccentTheme {
  id: ProAccentThemeId;
  name: string;
  description: string;
  swatch: string;
  glow: string;
  border: string;
  proOnly: boolean;
}

export const PRO_ACCENT_THEMES: ProAccentTheme[] = [
  {
    id: "emerald",
    name: "Classic Emerald",
    description: "Signature StudyTracker green",
    swatch: "#10b981",
    glow: "rgba(16, 185, 129, 0.14)",
    border: "rgba(16, 185, 129, 0.35)",
    proOnly: false,
  },
  {
    id: "sky",
    name: "Cyber Sky",
    description: "Crisp electric cyan backdrop",
    swatch: "#38bdf8",
    glow: "rgba(56, 189, 248, 0.16)",
    border: "rgba(56, 189, 248, 0.38)",
    proOnly: true,
  },
  {
    id: "violet",
    name: "Amethyst Midnight",
    description: "Calm midnight violet aura",
    swatch: "#a855f7",
    glow: "rgba(168, 85, 247, 0.17)",
    border: "rgba(168, 85, 247, 0.38)",
    proOnly: true,
  },
  {
    id: "amber",
    name: "Solar Amber",
    description: "Warm late-night desk lamp glow",
    swatch: "#f59e0b",
    glow: "rgba(245, 158, 11, 0.16)",
    border: "rgba(245, 158, 11, 0.38)",
    proOnly: true,
  },
  {
    id: "rose",
    name: "Crimson Cherry",
    description: "Bold ruby study aesthetic",
    swatch: "#f43f5e",
    glow: "rgba(244, 63, 94, 0.16)",
    border: "rgba(244, 63, 94, 0.38)",
    proOnly: true,
  },
];

const THEME_STORAGE_KEY = "studytracker_pro_accent_theme_v1";
const OLED_STORAGE_KEY = "studytracker_oled_mode_v1";
export const THEME_UPDATED_EVENT = "studytracker:theme-updated";

export function loadOledMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(OLED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function applyOledModeToDocument(enabled: boolean): void {
  if (typeof document === "undefined") return;
  if (enabled) {
    document.documentElement.dataset.oled = "1";
  } else {
    delete document.documentElement.dataset.oled;
  }
}

export function saveAndApplyOledMode(enabled: boolean): void {
  if (typeof window !== "undefined") {
    try {
      if (enabled) {
        window.localStorage.setItem(OLED_STORAGE_KEY, "1");
      } else {
        window.localStorage.removeItem(OLED_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors
    }
    applyOledModeToDocument(enabled);
    if (typeof document !== "undefined" && enabled) {
      document.documentElement.dataset.ambientBg = "off";
      if (document.documentElement.dataset.colorMode === "light") {
        try {
          window.localStorage.setItem("studytracker_color_mode_v1", "dark");
        } catch {
          // Ignore storage quota errors
        }
        document.documentElement.dataset.colorMode = "dark";
        document.documentElement.dataset.colorModePref = "dark";
      }
    }
    window.dispatchEvent(new CustomEvent("studytracker:color-mode-updated"));
    window.dispatchEvent(new CustomEvent("studytracker:ambient-bg-updated"));
    notifyLocalPrefChanged();
  }
}

export function isValidProThemeId(val: unknown): val is ProAccentThemeId {
  return (
    val === "emerald" ||
    val === "sky" ||
    val === "violet" ||
    val === "amber" ||
    val === "rose"
  );
}

export function loadSavedProTheme(): ProAccentThemeId {
  if (typeof window === "undefined") return "emerald";
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidProThemeId(raw) ? raw : "emerald";
  } catch {
    return "emerald";
  }
}

export function applyProThemeToDocument(themeId: ProAccentThemeId): void {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.accentTheme = themeId;
  const found =
    PRO_ACCENT_THEMES.find((t) => t.id === themeId) ?? PRO_ACCENT_THEMES[0];
  document.documentElement.style.setProperty("--st-accent", found.swatch);
  document.documentElement.style.setProperty("--st-accent-glow", found.glow);
  document.documentElement.style.setProperty(
    "--st-accent-border",
    found.border
  );
}

export function saveAndApplyProTheme(themeId: ProAccentThemeId): void {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, themeId);
    } catch {
      // Ignore storage quota errors
    }
    applyProThemeToDocument(themeId);
    window.dispatchEvent(
      new CustomEvent(THEME_UPDATED_EVENT, { detail: { themeId } })
    );
    notifyLocalPrefChanged();
  }
}
