export type NameplateEffectId =
  | "slate_mist"
  | "abyssal_tide"
  | "zephyr_gale"
  | "storm_lightning"
  | "amethyst_veil"
  | "cobalt_eclipse"
  | "phantom_squall"
  | "void_nebula"
  | "glacial_monolith"
  | "sovereign_gold";

export type NameplateEffectPreference = "auto" | "none" | NameplateEffectId;

export type NameplateEffectDefinition = {
  id: NameplateEffectId;
  achievementId: string;
  tier: number;
  name: string;
  themeTag: string;
  description: string;
  icon: string;
  accentHex: string;
  borderClass: string;
  avatarRingClass: string;
  badgeClass: string;
  isMythic?: boolean;
};

export const NAMEPLATE_EFFECTS: readonly NameplateEffectDefinition[] = [
  {
    id: "slate_mist",
    achievementId: "iron_day_6h",
    tier: 1,
    name: "Obsidian Mist",
    themeTag: "Grey · Mist",
    description: "Drifting charcoal mountain mist and rising silver ash motes.",
    icon: "⛰️",
    accentHex: "#94a3b8",
    borderClass: "border-slate-400/45 hover:border-slate-300/70",
    avatarRingClass:
      "ring-[1.5px] ring-slate-300/75 shadow-[0_0_10px_rgba(148,163,184,0.45)]",
    badgeClass: "border-slate-400/40 bg-slate-500/15 text-slate-200",
  },
  {
    id: "abyssal_tide",
    achievementId: "marathon_3h",
    tier: 2,
    name: "Abyssal Tide",
    themeTag: "Dark Blue · Ocean",
    description: "Curling midnight ocean swells with glowing sapphire crests.",
    icon: "🌊",
    accentHex: "#2563eb",
    borderClass: "border-blue-500/45 hover:border-blue-400/75",
    avatarRingClass:
      "ring-[1.5px] ring-blue-500/80 shadow-[0_0_11px_rgba(37,99,235,0.5)]",
    badgeClass: "border-blue-500/40 bg-blue-500/15 text-blue-200",
  },
  {
    id: "zephyr_gale",
    achievementId: "streak_14",
    tier: 3,
    name: "Zephyr Gale",
    themeTag: "Wind · Silver-Teal",
    description: "Sweeping aerodynamic wind ribbons and silver-teal gust trails.",
    icon: "🌬️",
    accentHex: "#67e8f9",
    borderClass: "border-cyan-300/45 hover:border-cyan-200/75",
    avatarRingClass:
      "ring-[1.5px] ring-cyan-300/75 shadow-[0_0_10px_rgba(103,232,249,0.45)]",
    badgeClass: "border-cyan-300/40 bg-cyan-500/15 text-cyan-200",
  },
  {
    id: "storm_lightning",
    achievementId: "week_30h",
    tier: 4,
    name: "Volt Tempest",
    themeTag: "Lightning · Storm Blue",
    description: "Forked electric-blue lightning flashing across storm clouds.",
    icon: "⚡",
    accentHex: "#38bdf8",
    borderClass: "border-sky-400/55 hover:border-sky-300/80",
    avatarRingClass:
      "ring-[1.5px] ring-sky-400/85 shadow-[0_0_12px_rgba(56,189,248,0.55)]",
    badgeClass: "border-sky-400/45 bg-sky-500/15 text-sky-200",
  },
  {
    id: "amethyst_veil",
    achievementId: "total_200h",
    tier: 5,
    name: "Amethyst Veil",
    themeTag: "Purple · Crystal",
    description: "Faceted royal-purple crystal spires with twinkling violet dust.",
    icon: "🔮",
    accentHex: "#a855f7",
    borderClass: "border-purple-500/50 hover:border-purple-400/75",
    avatarRingClass:
      "ring-[1.5px] ring-purple-400/80 shadow-[0_0_11px_rgba(168,85,247,0.5)]",
    badgeClass: "border-purple-400/45 bg-purple-500/15 text-purple-200",
  },
  {
    id: "cobalt_eclipse",
    achievementId: "streak_30",
    tier: 6,
    name: "Midnight Eclipse",
    themeTag: "Dark Blue · Lunar",
    description: "Deep sapphire crescent eclipse wrapped in pulsing corona rings.",
    icon: "🌒",
    accentHex: "#4f46e5",
    borderClass: "border-indigo-500/50 hover:border-indigo-400/80",
    avatarRingClass:
      "ring-[1.5px] ring-indigo-400/85 shadow-[0_0_12px_rgba(79,70,229,0.55)]",
    badgeClass: "border-indigo-400/45 bg-indigo-500/15 text-indigo-200",
  },
  {
    id: "phantom_squall",
    achievementId: "iron_day_10h",
    tier: 7,
    name: "Phantom Storm",
    themeTag: "Grey · Violet Lightning",
    description: "Slate storm clouds sliced by violet lightning and wind shear.",
    icon: "🌩️",
    accentHex: "#a1a1aa",
    borderClass: "border-zinc-400/50 hover:border-violet-400/75",
    avatarRingClass:
      "ring-[1.5px] ring-violet-300/80 shadow-[0_0_12px_rgba(167,139,250,0.5)]",
    badgeClass: "border-violet-400/40 bg-zinc-500/20 text-violet-200",
  },
  {
    id: "void_nebula",
    achievementId: "week_50h",
    tier: 8,
    name: "Void Nebula",
    themeTag: "Deep Purple · Cosmic",
    description: "Swirling ultraviolet nebula clouds and distant orbital starlight.",
    icon: "🌀",
    accentHex: "#c026d3",
    borderClass: "border-fuchsia-500/50 hover:border-purple-400/80",
    avatarRingClass:
      "ring-[1.5px] ring-fuchsia-400/80 shadow-[0_0_12px_rgba(192,38,211,0.5)]",
    badgeClass: "border-fuchsia-400/45 bg-fuchsia-500/15 text-fuchsia-200",
  },
  {
    id: "glacial_monolith",
    achievementId: "streak_60",
    tier: 9,
    name: "Glacial Steel",
    themeTag: "Frosted Grey · Ice",
    description: "Razor frost peaks swept by a cold metallic silver sheen.",
    icon: "❄️",
    accentHex: "#cbd5e1",
    borderClass: "border-slate-300/55 hover:border-sky-200/80",
    avatarRingClass:
      "ring-[1.5px] ring-slate-200/85 shadow-[0_0_12px_rgba(203,213,225,0.52)]",
    badgeClass: "border-slate-300/45 bg-slate-400/15 text-slate-100",
  },
  {
    id: "sovereign_gold",
    achievementId: "total_500h",
    tier: 10,
    name: "Sovereign Gold",
    themeTag: "Golden · Mythic",
    description: "Royal gilded horizon, luxury metallic gold sweep, and stardust.",
    icon: "👑",
    accentHex: "#facc15",
    borderClass:
      "border-amber-400/65 hover:border-yellow-300/90 shadow-[0_0_18px_-6px_rgba(250,204,21,0.35)]",
    avatarRingClass:
      "ring-[2px] ring-amber-300/90 shadow-[0_0_14px_rgba(250,204,21,0.65)]",
    badgeClass: "border-amber-300/55 bg-amber-400/20 text-amber-100",
    isMythic: true,
  },
] as const;

const BUNDLE_PREFIX = "STPE1:";
const NAMEPLATE_PREF_STORAGE_KEY = "studytracker_nameplate_effect_pref_v1";
const NAMEPLATE_RESOLVED_STORAGE_KEY = "studytracker_resolved_nameplate_v1";
export const NAMEPLATE_EFFECT_UPDATED_EVENT =
  "studytracker-nameplate-effect-updated";

export function getNameplateEffectById(
  id: string | null | undefined
): NameplateEffectDefinition | null {
  if (!id) return null;
  return NAMEPLATE_EFFECTS.find((effect) => effect.id === id) ?? null;
}

export function getNameplateEffectForAchievement(
  achievementId: string
): NameplateEffectDefinition | null {
  return (
    NAMEPLATE_EFFECTS.find(
      (effect) => effect.achievementId === achievementId
    ) ?? null
  );
}

export function parseNameplateEffectPreference(
  raw: string | null | undefined
): NameplateEffectPreference {
  if (!raw) return "auto";
  if (raw === "auto" || raw === "none") return raw;
  const matched = getNameplateEffectById(raw);
  return matched ? matched.id : "auto";
}

export function getHighestUnlockedNameplate(
  unlockedAchievementIds: Iterable<string>
): NameplateEffectDefinition | null {
  const unlockedSet = new Set(unlockedAchievementIds);
  let best: NameplateEffectDefinition | null = null;
  for (const effect of NAMEPLATE_EFFECTS) {
    if (unlockedSet.has(effect.achievementId)) {
      if (!best || effect.tier >= best.tier) {
        best = effect;
      }
    }
  }
  return best;
}

export function resolveActiveNameplateEffect(
  preference: NameplateEffectPreference | string | null | undefined,
  unlockedAchievementIds: Iterable<string>
): NameplateEffectDefinition | null {
  const unlockedSet = new Set(unlockedAchievementIds);
  const pref = parseNameplateEffectPreference(preference);

  if (pref === "none") {
    return null;
  }

  if (pref !== "auto") {
    const specific = getNameplateEffectById(pref);
    if (specific && unlockedSet.has(specific.achievementId)) {
      return specific;
    }
  }

  return getHighestUnlockedNameplate(unlockedSet);
}

export function resolveDisplayNameplateFromBundleFields(
  nameplatePref: NameplateEffectPreference | string | null | undefined,
  resolvedNameplateId: NameplateEffectId | string | null | undefined
): NameplateEffectId | null {
  const pref = parseNameplateEffectPreference(nameplatePref);
  if (pref === "none") return null;
  if (pref !== "auto") return pref;
  return getNameplateEffectById(resolvedNameplateId)?.id ?? null;
}

export function resolveDisplayNameplateFromProfileEffect(
  rawProfileEffect: string | null | undefined
): NameplateEffectId | null {
  if (!rawProfileEffect) return null;
  const trimmed = rawProfileEffect.trim();
  if (!trimmed.startsWith(BUNDLE_PREFIX)) return null;
  try {
    const parsed = JSON.parse(trimmed.slice(BUNDLE_PREFIX.length)) as {
      n?: unknown;
      nr?: unknown;
    };
    const pref = typeof parsed?.n === "string" ? parsed.n : "auto";
    const resolved = typeof parsed?.nr === "string" ? parsed.nr : null;
    return resolveDisplayNameplateFromBundleFields(pref, resolved);
  } catch {
    return null;
  }
}

export function loadLocalNameplatePref(): NameplateEffectPreference {
  if (typeof window === "undefined") return "auto";
  try {
    return parseNameplateEffectPreference(
      window.localStorage.getItem(NAMEPLATE_PREF_STORAGE_KEY)
    );
  } catch {
    return "auto";
  }
}

export function saveLocalNameplatePref(pref: NameplateEffectPreference): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NAMEPLATE_PREF_STORAGE_KEY, pref);
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function loadLocalResolvedNameplate(): NameplateEffectId | null {
  if (typeof window === "undefined") return null;
  try {
    return (
      getNameplateEffectById(
        window.localStorage.getItem(NAMEPLATE_RESOLVED_STORAGE_KEY)
      )?.id ?? null
    );
  } catch {
    return null;
  }
}

export function saveLocalResolvedNameplate(
  id: NameplateEffectId | null
): void {
  if (typeof window === "undefined") return;
  try {
    if (id) {
      window.localStorage.setItem(NAMEPLATE_RESOLVED_STORAGE_KEY, id);
    } else {
      window.localStorage.removeItem(NAMEPLATE_RESOLVED_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function notifyNameplateEffectUpdated(
  pref: NameplateEffectPreference,
  resolvedId: NameplateEffectId | null
): void {
  saveLocalNameplatePref(pref);
  saveLocalResolvedNameplate(resolvedId);
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(NAMEPLATE_EFFECT_UPDATED_EVENT, {
        detail: { preference: pref, resolvedNameplateId: resolvedId },
      })
    );
  }
}

export type NextNameplateHint = {
  id: NameplateEffectId;
  name: string;
  icon: string;
  tier: number;
  accentHex: string;
  achievementTitle: string;
  progressText: string;
  themeTag: string;
};

export function findNextNameplateUnlock(
  achievements: ReadonlyArray<{
    id: string;
    title: string;
    unlocked: boolean;
    progressText: string;
  }>
): NextNameplateHint | null {
  const byId = new Map(achievements.map((a) => [a.id, a]));
  const sorted = [...NAMEPLATE_EFFECTS].sort((a, b) => a.tier - b.tier);
  for (const effect of sorted) {
    const ach = byId.get(effect.achievementId);
    if (ach && !ach.unlocked) {
      return {
        id: effect.id,
        name: effect.name,
        icon: effect.icon,
        tier: effect.tier,
        accentHex: effect.accentHex,
        achievementTitle: ach.title,
        progressText: ach.progressText,
        themeTag: effect.themeTag,
      };
    }
  }
  return null;
}
