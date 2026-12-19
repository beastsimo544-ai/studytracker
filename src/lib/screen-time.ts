export type ScreenTimeCategory = "distracting" | "study" | "neutral";
export type ScreenTimeSource = "android" | "extension" | "desktop";
export type ScreenTimeRiskLevel =
  | "safe"
  | "caution"
  | "warning"
  | "danger"
  | "critical";

export type TrackedAppEntry = {
  id: string;
  name: string;
  seconds: number;
  category: ScreenTimeCategory;
  source: ScreenTimeSource;
};

export type ScreenTimeLogRow = {
  id?: number;
  user_id?: string;
  log_date: string;
  source: ScreenTimeSource;
  total_seconds: number;
  distracting_seconds: number;
  study_seconds: number;
  apps: TrackedAppEntry[];
  updated_at?: string;
};

export type ScreenTimeRiskSummary = {
  level: ScreenTimeRiskLevel;
  score: number;
  label: string;
  badgeClass: string;
  barColor: string;
  borderClass: string;
  headline: string;
  advice: string;
};

const OVERRIDES_STORAGE_KEY = "studytracker_screentime_overrides";

export const SCREEN_TIME_OVERRIDES_UPDATED_EVENT =
  "studytracker-screentime-overrides-updated";

export const POPULAR_SITE_PRESETS: {
  id: string;
  name: string;
  defaultCategory: ScreenTimeCategory;
  hint?: string;
}[] = [
  {
    id: "youtube.com",
    name: "YouTube",
    defaultCategory: "distracting",
    hint: "Switch to Study if you watch lectures or study tutorials here",
  },
  { id: "tiktok.com", name: "TikTok", defaultCategory: "distracting" },
  { id: "instagram.com", name: "Instagram", defaultCategory: "distracting" },
  { id: "reddit.com", name: "Reddit", defaultCategory: "distracting" },
  { id: "x.com", name: "X / Twitter", defaultCategory: "distracting" },
  { id: "twitch.tv", name: "Twitch", defaultCategory: "distracting" },
  { id: "netflix.com", name: "Netflix", defaultCategory: "distracting" },
  { id: "discord.com", name: "Discord", defaultCategory: "distracting" },
  { id: "facebook.com", name: "Facebook", defaultCategory: "distracting" },
  { id: "pinterest.com", name: "Pinterest", defaultCategory: "distracting" },
  { id: "roblox.com", name: "Roblox", defaultCategory: "distracting" },
  { id: "crunchyroll.com", name: "Crunchyroll", defaultCategory: "distracting" },
];

export function normalizeSiteRuleKey(raw: string): string {
  let clean = (raw || "").toLowerCase().trim();
  if (!clean) return "";
  clean = clean.replace(/^site:/, "");
  clean = clean.replace(/^https?:\/\//, "");
  clean = clean.split(/[/?#]/)[0]?.trim() || "";
  clean = clean.replace(/^(www|m)\./, "");
  clean = clean.replace(/:\d+$/, "");
  return clean;
}

export function getRuleRootKeyword(ruleKey: string): string | null {
  const normalized = normalizeSiteRuleKey(ruleKey);
  if (!normalized) return null;
  if (!normalized.includes(".")) {
    return normalized.length >= 4 ? normalized : null;
  }
  const parts = normalized.split(".").filter(Boolean);
  if (
    parts.length >= 3 &&
    (parts[0] === "com" || parts[0] === "org" || parts[0] === "net")
  ) {
    const last = parts[parts.length - 1];
    return last && last.length >= 4 ? last : null;
  }
  const candidate = parts.length >= 2 ? parts[parts.length - 2] : parts[0];
  if (!candidate || candidate.length < 4) return null;
  if (
    ["co", "com", "org", "net", "edu", "gov"].includes(candidate) &&
    parts.length >= 3
  ) {
    const fallback = parts[parts.length - 3];
    return fallback && fallback.length >= 4 ? fallback : null;
  }
  return candidate;
}

const DISTRACTING_KEYWORDS = [
  "tiktok",
  "musically",
  "instagram",
  "youtube",
  "snapchat",
  "facebook",
  "fb.",
  "twitter",
  "x.com",
  "reddit",
  "twitch",
  "netflix",
  "disneyplus",
  "disney+",
  "crunchyroll",
  "pinterest",
  "kick.com",
  "9gag",
  "imgur",
  "tumblr",
  "threads.net",
  "roblox",
  "brawlstars",
  "clashroyale",
  "clashofclans",
  "pubg",
  "freefire",
  "minecraft",
  "steampowered",
  "store.steam",
  "epicgames",
  "supercell",
  "mobilelegends",
  "hoyoverse",
  "genshin",
  "valorant",
  "riotgames",
  "primevideo",
  "hulu",
  "hbomax",
  "max.com",
  "vlc",
  "stremio",
  "plex",
  "potplayer",
  "mpv",
  "kodi",
  "hianime",
  "aniwatch",
  "fortnite",
  "leagueoflegends",
  "cs2",
  "overwatch",
  "apex",
  "gtav",
  "battle.net",
  "ubisoft",
  "ea app",
  "discord",
  "ss.android.ugc.trill",
  "zhiliaoapp",
  "callofduty",
  "facebook.orca",
  "instagram.barcelona",
  "twitter.android",
];

const STUDY_KEYWORDS = [
  "studyingtracker",
  "studytracker",
  "com.studytracker.mohamed.app",
  "com.studytracker.app",
  "notion",
  "docs.google",
  "drive.google",
  "classroom.google",
  "scholar.google",
  "anki",
  "quizlet",
  "khanacademy",
  "coursera",
  "edx.org",
  "udemy",
  "instructure",
  "canvas",
  "blackboard",
  "moodle",
  "obsidian",
  "duolingo",
  "wikipedia",
  "github.com",
  "stackoverflow",
  "developer.mozilla",
  "mdn",
  "chatgpt",
  "claude.ai",
  "gemini.google",
  "perplexity",
  "overleaf",
  "desmos",
  "wolframalpha",
  "onenote",
  "microsoft.office.word",
  "microsoft.office.powerpoint",
  "goodnotes",
  "notability",
  "readwise",
  "zotero",
  "arxiv",
  "mit.edu",
  "vscode",
  "visual studio",
  "pycharm",
  "intellij",
  "acrobat",
  "powerpoint",
  "microsoft excel",
  "microsoft word",
  "localhost",
];

export function getTodayLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function formatScreenDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;
  const totalMinutes = Math.floor(safe / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

export function loadCategoryOverrides(): Record<string, ScreenTimeCategory> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, ScreenTimeCategory> = {};
    Object.entries(parsed).forEach(([key, val]) => {
      if (val === "distracting" || val === "study" || val === "neutral") {
        out[key.toLowerCase()] = val;
      }
    });
    return out;
  } catch {
    return {};
  }
}

function persistAndBroadcastOverrides(
  next: Record<string, ScreenTimeCategory>
): Record<string, ScreenTimeCategory> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(OVERRIDES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
    window.dispatchEvent(
      new CustomEvent(SCREEN_TIME_OVERRIDES_UPDATED_EVENT, { detail: next })
    );
    window.postMessage(
      { type: "STUDYTRACKER_EXT_SET_OVERRIDES", overrides: next },
      window.location.origin
    );
  }
  return next;
}

export function saveCategoryOverrides(
  next: Record<string, ScreenTimeCategory>
): Record<string, ScreenTimeCategory> {
  const sanitized: Record<string, ScreenTimeCategory> = {};
  Object.entries(next).forEach(([key, val]) => {
    const cleanKey = normalizeSiteRuleKey(key);
    if (
      cleanKey &&
      (val === "distracting" || val === "study" || val === "neutral")
    ) {
      sanitized[cleanKey] = val;
    }
  });
  return persistAndBroadcastOverrides(sanitized);
}

export function saveCategoryOverride(
  appId: string,
  category: ScreenTimeCategory
): Record<string, ScreenTimeCategory> {
  const cleanKey = normalizeSiteRuleKey(appId);
  const current = loadCategoryOverrides();
  if (!cleanKey) return current;
  const next = {
    ...current,
    [cleanKey]: category,
  };
  return persistAndBroadcastOverrides(next);
}

export function removeCategoryOverride(
  appId: string
): Record<string, ScreenTimeCategory> {
  const cleanKey = normalizeSiteRuleKey(appId);
  const rawKey = (appId || "").toLowerCase().trim();
  const current = loadCategoryOverrides();
  const next: Record<string, ScreenTimeCategory> = {};
  Object.entries(current).forEach(([key, val]) => {
    if (key !== cleanKey && key !== rawKey) {
      next[key] = val;
    }
  });
  return persistAndBroadcastOverrides(next);
}

export function resetAllCategoryOverrides(): Record<string, ScreenTimeCategory> {
  return persistAndBroadcastOverrides({});
}

export function resolveOverrideCategory(
  id: string,
  name: string,
  overrides?: Record<string, ScreenTimeCategory>
): ScreenTimeCategory | null {
  if (!overrides) return null;
  const rawId = (id || "").toLowerCase().trim();
  const cleanId = normalizeSiteRuleKey(id);

  if (rawId && overrides[rawId]) return overrides[rawId];
  if (cleanId && overrides[cleanId]) return overrides[cleanId];

  // Subdomain match (e.g. m.youtube.com or music.youtube.com matches youtube.com)
  const entries = Object.entries(overrides);
  for (const [ruleKey, cat] of entries) {
    const cleanRule = normalizeSiteRuleKey(ruleKey);
    if (!cleanRule) continue;
    if (
      (cleanId && cleanId.endsWith(`.${cleanRule}`)) ||
      (rawId && rawId.endsWith(`.${cleanRule}`))
    ) {
      return cat;
    }
  }

  // Cross-platform root keyword match (e.g. youtube.com rule also covers YouTube Android app / PC Guard title)
  const combined = `${rawId} ${(name || "").toLowerCase().trim()}`;
  for (const [ruleKey, cat] of entries) {
    const root = getRuleRootKeyword(ruleKey);
    if (root && combined.includes(root)) {
      return cat;
    }
  }

  return null;
}

export function classifyAppOrDomain(
  id: string,
  name: string,
  overrides?: Record<string, ScreenTimeCategory>
): ScreenTimeCategory {
  const overrideCat = resolveOverrideCategory(id, name, overrides);
  if (overrideCat) {
    return overrideCat;
  }

  const normalizedId = (id || "").toLowerCase().trim();
  const normalizedName = (name || "").toLowerCase().trim();
  const combined = `${normalizedId} ${normalizedName}`;

  if (STUDY_KEYWORDS.some((kw) => combined.includes(kw))) {
    return "study";
  }

  if (DISTRACTING_KEYWORDS.some((kw) => combined.includes(kw))) {
    return "distracting";
  }

  return "neutral";
}

export function recomputeTotalsWithOverrides(
  apps: TrackedAppEntry[],
  overrides: Record<string, ScreenTimeCategory>
): {
  apps: TrackedAppEntry[];
  totalSeconds: number;
  distractingSeconds: number;
  studySeconds: number;
} {
  let totalSeconds = 0;
  let distractingSeconds = 0;
  let studySeconds = 0;

  const updatedApps = apps.map((app) => {
    const seconds = Math.max(0, Math.round(Number(app.seconds) || 0));
    const category =
      resolveOverrideCategory(app.id, app.name, overrides) ?? app.category;
    totalSeconds += seconds;
    if (category === "distracting") distractingSeconds += seconds;
    else if (category === "study") studySeconds += seconds;
    return {
      ...app,
      seconds,
      category,
    };
  });

  return {
    apps: updatedApps.sort((a, b) => b.seconds - a.seconds),
    totalSeconds,
    distractingSeconds,
    studySeconds,
  };
}

export function evaluateScreenTimeRisk({
  distractingSeconds,
  totalScreenSeconds,
  studySecondsToday,
  dailyGoalSeconds,
}: {
  distractingSeconds: number;
  totalScreenSeconds: number;
  studySecondsToday: number;
  dailyGoalSeconds: number;
}): ScreenTimeRiskSummary {
  if (distractingSeconds <= 0) {
    return {
      level: "safe",
      score: 0,
      label: "Safe",
      badgeClass:
        "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
      barColor: "#10b981",
      borderClass: "border-emerald-500/25",
      headline: "Locked in — zero distractions during study time.",
      advice: "Keep your focus timer running and distracting tabs/apps closed.",
    };
  }

  const distractMins = Math.max(0, distractingSeconds) / 60;
  const totalMins = Math.max(totalScreenSeconds, distractingSeconds) / 60;
  const studyMins = Math.max(0, studySecondsToday) / 60;
  const effectiveStudyMins = Math.max(studyMins, totalMins);
  const distractRatio =
    effectiveStudyMins > 0 ? Math.min(1, distractMins / effectiveStudyMins) : 0;

  let rawScore = (distractMins / 45) * 65;
  if (distractMins >= 2) {
    rawScore += Math.min(35, distractRatio * 55);
  }

  const goalMins = Math.max(30, dailyGoalSeconds / 60);
  const goalProgress = studyMins / goalMins;
  if (goalProgress >= 1 && distractRatio < 0.25) {
    rawScore -= 10;
  }

  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  if (score <= 22) {
    return {
      level: "safe",
      score,
      label: "Safe",
      badgeClass:
        "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
      barColor: "#10b981",
      borderClass: "border-emerald-500/25",
      headline: "Locked in — distractions stayed minimal during study time.",
      advice:
        distractMins < 3
          ? "Nearly zero off-task browsing while your timer was running."
          : "Minor checks stayed low compared to your study sessions.",
    };
  }

  if (score <= 44) {
    return {
      level: "caution",
      score,
      label: "Moderate",
      badgeClass: "border-yellow-500/35 bg-yellow-500/15 text-yellow-300",
      barColor: "#eab308",
      borderClass: "border-yellow-500/30",
      headline: "Distractions are creeping into your study sessions.",
      advice:
        "Save casual browsing for breaks so your active timer reflects real focus.",
    };
  }

  if (score <= 66) {
    return {
      level: "warning",
      score,
      label: "High Risk",
      badgeClass: "border-orange-500/40 bg-orange-500/15 text-orange-300",
      barColor: "#f97316",
      borderClass: "border-orange-500/35",
      headline: "Noticeable study timer time is going to distractions.",
      advice:
        "Close distracting tabs/apps now before finishing your current focus block.",
    };
  }

  if (score <= 84) {
    return {
      level: "danger",
      score,
      label: "Dangerous",
      badgeClass: "border-red-500/45 bg-red-500/15 text-red-300",
      barColor: "#ef4444",
      borderClass: "border-red-500/45",
      headline: "Too much study timer time is being lost to distractions.",
      advice:
        "Switch into Minimal Focus Mode or pause your timer until you are ready to lock in.",
    };
  }

  return {
    level: "critical",
    score,
    label: "Extremely Dangerous",
    badgeClass:
      "border-rose-500/60 bg-rose-500/20 text-rose-200 animate-pulse",
    barColor: "#e11d48",
    borderClass: "border-rose-500/55",
    headline: "Critical distraction overload during study sessions!",
    advice:
      "Put your phone down / close distracting tabs immediately, or reset and restart a clean focus block.",
  };
}
