try {
  importScripts("config.js");
} catch {
  // Handled cleanly via fallback
}

const CONFIG = self.STUDYTRACKER_CONFIG || {
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  DASHBOARD_URL: "https://studyingtracker.com/dashboard",
};

const ALARM_NAME = "st-heartbeat";
const ALARM_PERIOD_MINUTES = 2;
const MAX_TICK_SECONDS = 300;
const SYNC_INTERVAL_MS = 5 * 60 * 1000;
const CLOUD_TIMER_CHECK_INTERVAL_MS = 3 * 60 * 1000;
const META_REFRESH_INTERVAL_MS = 10 * 60 * 1000;
const WARNING_COOLDOWN_MS = 15 * 60 * 1000;
const STUDY_PROMPT_COOLDOWN_MS = 30 * 60 * 1000;
const STUDY_PROMPT_NOTIF_ID = "st-study-prompt";
const NOW_PLAYING_STALE_MS = 5 * 60 * 1000;
const DEFAULT_IDLE_AUTO_PAUSE_MINUTES = 10;

let refreshTokenPromise = null;
let cloudCheckInFlight = false;
let syncTodayInFlight = false;
let nowPlayingInFlight = false;
let networkBackoffUntilMs = 0;
let networkErrorStreak = 0;
let cachedProfileSelectCols = null;
let cachedSubjectsSelectCols = null;
let cachedFriendsProfileSelectCols = null;
let selectColsHydrated = false;
let scheduledMusicSyncTimer = 0;

function isInNetworkBackoff() {
  return Date.now() < networkBackoffUntilMs;
}

function recordNetworkSuccess() {
  networkErrorStreak = 0;
  networkBackoffUntilMs = 0;
}

function recordNetworkFailure(status) {
  if (status === 401 || status === 403 || status === 429 || status >= 500) {
    networkErrorStreak = Math.min(networkErrorStreak + 1, 5);
    const delayMs = Math.min(30_000 * Math.pow(2, networkErrorStreak - 1), 300_000);
    networkBackoffUntilMs = Date.now() + delayMs;
  }
}

async function hydrateCachedSelectCols() {
  if (selectColsHydrated) return;
  selectColsHydrated = true;
  try {
    const saved = await chrome.storage.local.get([
      "cachedProfileSelectCols",
      "cachedSubjectsSelectCols",
      "cachedFriendsProfileSelectCols",
    ]);
    if (typeof saved.cachedProfileSelectCols === "string") {
      cachedProfileSelectCols = saved.cachedProfileSelectCols;
    }
    if (typeof saved.cachedSubjectsSelectCols === "string") {
      cachedSubjectsSelectCols = saved.cachedSubjectsSelectCols;
    }
    if (typeof saved.cachedFriendsProfileSelectCols === "string") {
      cachedFriendsProfileSelectCols = saved.cachedFriendsProfileSelectCols;
    }
  } catch {
    // Ignore storage errors
  }
}

function scheduleMusicSync(delayMs = 1500) {
  if (scheduledMusicSyncTimer) {
    clearTimeout(scheduledMusicSyncTimer);
  }
  scheduledMusicSyncTimer = setTimeout(() => {
    scheduledMusicSyncTimer = 0;
    void syncNowPlayingFromExtension(false);
  }, delayMs);
}

const STUDY_PROMPT_KEYWORDS = [
  "notion.so",
  "notion.site",
  "docs.google.com",
  "overleaf.com",
  "coursera.org",
  "udemy.com",
  "edx.org",
  "khanacademy.org",
  "canvas",
  "instructure.com",
  "moodle",
  "blackboard",
  "arxiv.org",
  "scholar.google.com",
  "ankiweb.net",
  "quizlet.com",
  "developer.mozilla.org",
  "stackoverflow.com",
  "wolframalpha.com",
  "desmos.com",
];

const DISTRACTING_KEYWORDS = [
  "tiktok",
  "instagram",
  "youtube",
  "snapchat",
  "facebook",
  "twitter",
  "x.com",
  "reddit",
  "twitch",
  "netflix",
  "disneyplus",
  "crunchyroll",
  "pinterest",
  "kick.com",
  "9gag",
  "imgur",
  "tumblr",
  "threads.net",
  "roblox",
  "steampowered",
  "store.steam",
  "epicgames",
  "primevideo",
  "hulu",
  "hbomax",
  "max.com",
];

const STUDY_KEYWORDS = [
  "studyingtracker",
  "studytracker",
  "studytracker-e2vs.vercel.app",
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
  "arxiv",
  "localhost",
];

// Always whitelisted during Deep Focus Mode so the user never gets locked out of the timer.
const ALWAYS_ALLOWED_DOMAINS = [
  "studyingtracker.com",
  "studytracker-e2vs.vercel.app",
  "localhost",
  "127.0.0.1",
];

function isAlwaysAllowedDomain(domain) {
  const key = String(domain || "")
    .toLowerCase()
    .trim()
    .replace(/^www\./, "");
  if (!key) return false;
  return ALWAYS_ALLOWED_DOMAINS.some(
    (allowed) => key === allowed || key.endsWith(`.${allowed}`)
  );
}

function getTodayDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getHostnameFromUrl(url) {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.hostname.replace(/^www\./i, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

function classifyDomain(domain, overrides = {}) {
  const key = (domain || "").toLowerCase().trim().replace(/^www\./, "");
  if (!key) return "neutral";
  if (overrides[key]) return overrides[key];
  for (const [rawRule, cat] of Object.entries(overrides)) {
    const rule = String(rawRule || "")
      .toLowerCase()
      .trim()
      .replace(/^www\./, "");
    if (rule && (key === rule || key.endsWith("." + rule))) {
      return cat;
    }
  }
  if (STUDY_KEYWORDS.some((kw) => key.includes(kw))) return "study";
  if (DISTRACTING_KEYWORDS.some((kw) => key.includes(kw))) return "distracting";
  return "neutral";
}

function formatCompactBadge(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return "";
  const mins = Math.floor(safe / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h`;
}

function evaluateRisk({
  distractingSeconds,
  totalScreenSeconds,
  studySecondsToday,
  dailyGoalSeconds,
}) {
  if (distractingSeconds <= 0) {
    return {
      level: "safe",
      label: "Safe",
      score: 0,
      color: "#10b981",
      headline: "Locked in — zero distractions during study time.",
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
      label: "Safe",
      score,
      color: "#10b981",
      headline: "Locked in — distractions stayed minimal during study time.",
    };
  }
  if (score <= 44) {
    return {
      level: "caution",
      label: "Moderate",
      score,
      color: "#eab308",
      headline: "Distractions are creeping into your study sessions.",
    };
  }
  if (score <= 66) {
    return {
      level: "warning",
      label: "High Risk",
      score,
      color: "#f97316",
      headline: "Noticeable study timer time is going to distractions.",
    };
  }
  if (score <= 84) {
    return {
      level: "danger",
      label: "Dangerous",
      score,
      color: "#ef4444",
      headline: "Too much study timer time is being lost to distractions.",
    };
  }
  return {
    level: "critical",
    label: "Extremely Dangerous",
    score,
    color: "#e11d48",
    headline: "Critical distraction overload during study sessions!",
  };
}

function createEmptyExtTimer(subject = null, timerMode = "stopwatch", focusMinutes = 25) {
  return {
    status: "idle",
    timerMode: timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
    focusMinutes: Math.max(5, Math.min(180, Math.floor(Number(focusMinutes) || 25))),
    subject: subject || null,
    accumulatedMs: 0,
    startedAt: null,
    sessionStartedAt: null,
    pauseCount: 0,
    studySegments: [],
    updatedAtMs: 0,
  };
}

function getOrInitExtDeviceId(raw) {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  return `ext_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

const STORE_KEYS = [
  "dailyUsage",
  "overrides",
  "activeSession",
  "auth",
  "studyMeta",
  "lastSyncAt",
  "lastSyncError",
  "lastWarningAt",
  "isIdle",
  "idleSinceMs",
  "localTimer",
  "cloudTimer",
  "extTimer",
  "extDeviceId",
  "timerStoppedLocallyAt",
  "lastCloudCheckAt",
  "strictBlockerEnabled",
  "strictSnoozeUntil",
  "deepFocusEnabled",
  "distractionSwitchCount",
  "lastDistractionSwitchKey",
  "lastDistractionSwitchAt",
  "isPro",
  "shareListening",
  "musicTabs",
  "lastNowPlayingSync",
  "currentNowPlaying",
  "lastNowPlayingError",
  "userSubjects",
  "userStudyField",
  "ytFocusMode",
  "idleAutoPauseMinutes",
  "studyPromptEnabled",
  "lastStudyPromptAt",
  "cleanDeskEnabled",
  "parkedTabs",
  "allowMusicInDeepFocus",
  "floatingTimerEnabled",
  "autoStartStudySites",
  "customWhitelist",
  "unblockPassDateKey",
  "unblockPassesUsedToday",
  "unblockPassesByDomain",
];

let rawStoreCache = null;
const STORE_KEY_SET = new Set(STORE_KEYS);

if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !rawStoreCache) return;
    for (const [key, change] of Object.entries(changes)) {
      if (!STORE_KEY_SET.has(key)) continue;
      if (Object.prototype.hasOwnProperty.call(change, "newValue")) {
        rawStoreCache[key] = change.newValue;
      } else {
        delete rawStoreCache[key];
      }
    }
  });
}

async function getStore() {
  if (!rawStoreCache) {
    const loaded = await chrome.storage.local.get(STORE_KEYS);
    rawStoreCache = { ...loaded };
  }
  const data = rawStoreCache;
  const ytMode = data.ytFocusMode;
  const idleMins =
    typeof data.idleAutoPauseMinutes === "number" && Number.isFinite(data.idleAutoPauseMinutes)
      ? Math.max(0, Math.min(60, Math.floor(data.idleAutoPauseMinutes)))
      : DEFAULT_IDLE_AUTO_PAUSE_MINUTES;
  return {
    dailyUsage: data.dailyUsage || {},
    overrides: data.overrides || {},
    activeSession: data.activeSession || null,
    auth: data.auth || null,
    studyMeta: data.studyMeta || {
      dateKey: "",
      studySecondsToday: 0,
      dailyGoalSeconds: 7200,
    },
    lastSyncAt: data.lastSyncAt || 0,
    lastSyncError: data.lastSyncError || "",
    lastWarningAt: data.lastWarningAt || 0,
    isIdle: Boolean(data.isIdle),
    idleSinceMs: Number(data.idleSinceMs) || 0,
    localTimer: data.localTimer || null,
    cloudTimer: data.cloudTimer || null,
    extTimer: data.extTimer || createEmptyExtTimer(),
    extDeviceId: getOrInitExtDeviceId(data.extDeviceId),
    timerStoppedLocallyAt: data.timerStoppedLocallyAt || 0,
    lastCloudCheckAt: data.lastCloudCheckAt || 0,
    strictBlockerEnabled: Boolean(data.strictBlockerEnabled),
    strictSnoozeUntil: Number(data.strictSnoozeUntil) || 0,
    deepFocusEnabled: Boolean(data.deepFocusEnabled),
    distractionSwitchCount: Number(data.distractionSwitchCount) || 0,
    lastDistractionSwitchKey: String(data.lastDistractionSwitchKey || ""),
    lastDistractionSwitchAt: Number(data.lastDistractionSwitchAt) || 0,
    isPro: Boolean(data.isPro),
    shareListening: data.shareListening !== false,
    musicTabs:
      data.musicTabs && typeof data.musicTabs === "object" ? data.musicTabs : {},
    lastNowPlayingSync: data.lastNowPlayingSync || null,
    currentNowPlaying: data.currentNowPlaying || null,
    lastNowPlayingError: data.lastNowPlayingError || "",
    userSubjects: Array.isArray(data.userSubjects) ? data.userSubjects : [],
    userStudyField: typeof data.userStudyField === "string" ? data.userStudyField : null,
    ytFocusMode: ytMode === "always" || ytMode === "off" ? ytMode : "timer",
    idleAutoPauseMinutes: idleMins,
    studyPromptEnabled: data.studyPromptEnabled !== false,
    lastStudyPromptAt: Number(data.lastStudyPromptAt) || 0,
    cleanDeskEnabled: Boolean(data.cleanDeskEnabled),
    parkedTabs: Array.isArray(data.parkedTabs) ? data.parkedTabs : [],
    allowMusicInDeepFocus: data.allowMusicInDeepFocus !== false,
    floatingTimerEnabled: data.floatingTimerEnabled !== false,
    autoStartStudySites: Boolean(data.autoStartStudySites),
    customWhitelist: Array.isArray(data.customWhitelist) ? data.customWhitelist : [],
    unblockPassDateKey: String(data.unblockPassDateKey || ""),
    unblockPassesUsedToday: Number(data.unblockPassesUsedToday) || 0,
    unblockPassesByDomain:
      data.unblockPassesByDomain && typeof data.unblockPassesByDomain === "object"
        ? data.unblockPassesByDomain
        : {},
  };
}

function computeExtTimerElapsedMs(ext, now = Date.now()) {
  if (!ext || ext.status === "idle") return 0;
  const base = Math.max(0, Number(ext.accumulatedMs) || 0);
  if (ext.status === "running" && typeof ext.startedAt === "number" && ext.startedAt > 0) {
    return base + Math.max(0, now - ext.startedAt);
  }
  return base;
}

function getEffectiveTimerStatus(store, now = Date.now()) {
  const ext = store.extTimer;
  if (ext && ext.status === "running") {
    const elapsedMs = computeExtTimerElapsedMs(ext, now);
    const focusMs = Math.max(5, Number(ext.focusMinutes) || 25) * 60 * 1000;
    const isPomodoro = ext.timerMode === "pomodoro";
    const endsAt =
      isPomodoro && typeof ext.startedAt === "number"
        ? ext.startedAt + Math.max(0, focusMs - Math.max(0, Number(ext.accumulatedMs) || 0))
        : null;
    if (!isPomodoro || endsAt === null || now < endsAt) {
      return {
        active: true,
        paused: false,
        status: "running",
        subject: ext.subject || null,
        timerMode: isPomodoro ? "pomodoro" : "stopwatch",
        focusMinutes: Number(ext.focusMinutes) || 25,
        accumulatedMs: Math.max(0, Number(ext.accumulatedMs) || 0),
        elapsedSeconds: Math.floor(elapsedMs / 1000),
        startedAt: ext.startedAt || null,
        endsAt,
        source: "extension",
      };
    }
  }

  const local = store.localTimer;
  if (local && local.active && (!local.endsAt || now < local.endsAt)) {
    const accumulatedMs = Math.max(0, Number(local.accumulatedMs) || 0);
    const elapsedSeconds =
      typeof local.startedAt === "number" && local.startedAt > 0
        ? Math.floor((accumulatedMs + Math.max(0, now - local.startedAt)) / 1000)
        : Math.floor(accumulatedMs / 1000);
    return {
      active: true,
      paused: false,
      status: "running",
      subject: local.subject || null,
      timerMode: local.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      focusMinutes: 25,
      accumulatedMs,
      elapsedSeconds,
      startedAt: local.startedAt || null,
      endsAt: local.endsAt || null,
      source: "local",
    };
  }

  const cloud = store.cloudTimer;
  const stoppedRecently = now - (store.timerStoppedLocallyAt || 0) < 15000;
  if (
    cloud &&
    cloud.active &&
    !stoppedRecently &&
    (!cloud.startedAt || now - cloud.startedAt < 12 * 3600 * 1000)
  ) {
    const elapsedSeconds =
      typeof cloud.startedAt === "number" && cloud.startedAt > 0
        ? Math.floor(Math.max(0, now - cloud.startedAt) / 1000)
        : 0;
    return {
      active: true,
      paused: false,
      status: "running",
      subject: cloud.subject || null,
      timerMode: cloud.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      focusMinutes: Number(cloud.focusMinutes) || 25,
      elapsedSeconds,
      startedAt: cloud.startedAt || null,
      endsAt: null,
      source: "cloud",
    };
  }

  if (ext && ext.status === "paused") {
    const accumulatedMs = Math.max(0, Number(ext.accumulatedMs) || 0);
    return {
      active: false,
      paused: true,
      status: "paused",
      subject: ext.subject || null,
      timerMode: ext.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      focusMinutes: Number(ext.focusMinutes) || 25,
      accumulatedMs,
      elapsedSeconds: Math.floor(accumulatedMs / 1000),
      startedAt: null,
      endsAt: null,
      source: "extension",
    };
  }

  if (local && local.paused && Number(local.accumulatedMs) > 0) {
    const accumulatedMs = Math.max(0, Number(local.accumulatedMs) || 0);
    return {
      active: false,
      paused: true,
      status: "paused",
      subject: local.subject || null,
      timerMode: local.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      focusMinutes: 25,
      accumulatedMs,
      elapsedSeconds: Math.floor(accumulatedMs / 1000),
      startedAt: null,
      endsAt: null,
      source: "local",
    };
  }

  return {
    active: false,
    paused: false,
    status: "idle",
    subject: ext?.subject || null,
    timerMode: ext?.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
    focusMinutes: Number(ext?.focusMinutes) || 25,
    elapsedSeconds: 0,
    startedAt: null,
    endsAt: null,
    source: "none",
  };
}

function buildTodaySummary(store) {
  const dateKey = getTodayDateKey();
  const domainMap = store.dailyUsage[dateKey] || {};
  const apps = Object.entries(domainMap)
    .map(([domain, secs]) => ({
      id: domain,
      name: domain,
      seconds: Math.max(0, Math.round(Number(secs) || 0)),
      category: classifyDomain(domain, store.overrides),
      source: "extension",
    }))
    .filter((a) => a.seconds > 0)
    .sort((a, b) => b.seconds - a.seconds);

  let totalSeconds = 0;
  let distractingSeconds = 0;
  let studySeconds = 0;
  for (const app of apps) {
    totalSeconds += app.seconds;
    if (app.category === "distracting") distractingSeconds += app.seconds;
    else if (app.category === "study") studySeconds += app.seconds;
  }

  const studySecondsToday =
    store.studyMeta.dateKey === dateKey
      ? Number(store.studyMeta.studySecondsToday) || 0
      : 0;
  const dailyGoalSeconds = Number(store.studyMeta.dailyGoalSeconds) || 7200;

  const risk = evaluateRisk({
    distractingSeconds,
    totalScreenSeconds: totalSeconds,
    studySecondsToday,
    dailyGoalSeconds,
  });

  return {
    dateKey,
    totalSeconds,
    distractingSeconds,
    studySeconds,
    studySecondsToday,
    dailyGoalSeconds,
    apps,
    risk,
  };
}

async function updateBadgeAndAlert(store, activeDomain) {
  const summary = buildTodaySummary(store);
  const timerStatus = getEffectiveTimerStatus(store);

  if (timerStatus.paused) {
    try {
      await chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
      await chrome.action.setBadgeText({ text: "||" });
      await chrome.action.setTitle({
        title: `StudyTracker — Paused (${timerStatus.subject || "Focus"})`,
      });
    } catch {
      // Ignore badge update errors
    }
    return summary;
  }

  if (store.deepFocusEnabled) {
    const timerBadge = formatCompactBadge(timerStatus.elapsedSeconds);
    try {
      await chrome.action.setBadgeText({ text: timerBadge || "DF" });
      await chrome.action.setBadgeBackgroundColor({ color: "#7c3aed" });
      await chrome.action.setTitle({
        title: `StudyTracker — Deep Focus Mode ON${timerStatus.subject ? ` (${timerStatus.subject})` : ""}`,
      });
    } catch {
      // Ignore badge API errors
    }
    return summary;
  }

  if (!timerStatus.active) {
    try {
      await chrome.action.setBadgeText({ text: "" });
      await chrome.action.setTitle({
        title: "StudyTracker — Focus Timer & Guard",
      });
    } catch {
      // Ignore badge update errors
    }
    return summary;
  }

  const onDistractingSite = Boolean(
    activeDomain &&
      classifyDomain(activeDomain, store.overrides) === "distracting"
  );
  const isRiskyLevel =
    summary.risk.level === "danger" || summary.risk.level === "critical";

  const badgeColor =
    store.isPro && onDistractingSite && isRiskyLevel
      ? summary.risk.color
      : "#10b981";
  const timerBadge = formatCompactBadge(timerStatus.elapsedSeconds);

  try {
    await chrome.action.setBadgeBackgroundColor({ color: badgeColor });
    await chrome.action.setBadgeText({ text: timerBadge || "0m" });
    await chrome.action.setTitle({
      title: `StudyTracker — Studying ${timerStatus.subject || "Focus"} (${timerBadge || "<1m"})`,
    });
  } catch {
    // Ignore badge update errors
  }

  if (!store.isPro) {
    return summary;
  }

  const now = Date.now();
  if (
    isRiskyLevel &&
    onDistractingSite &&
    now - store.lastWarningAt > WARNING_COOLDOWN_MS
  ) {
    await chrome.storage.local.set({ lastWarningAt: now });
    try {
      chrome.notifications.create(`st-risk-${now}`, {
        type: "basic",
        iconUrl: "icon.png",
        title: `StudyTracker Alert: ${summary.risk.label}`,
        message: `${activeDomain} is cutting into your focus timer. Close distracting tabs to stay locked in.`,
        priority: 2,
      });
    } catch {
      // Ignore notification errors
    }
  }

  return summary;
}

async function flushElapsedTime(nextDomainOrNull, opts = {}) {
  const store = await getStore();
  if (!store.isPro) {
    if (store.activeSession) {
      await chrome.storage.local.set({ activeSession: null });
    }
    const freeStore = { ...store, activeSession: null };
    await updateBadgeAndAlert(freeStore, null);
    return freeStore;
  }

  const now = Date.now();
  const timerStatus = getEffectiveTimerStatus(store, now);
  let updatedDailyUsage = { ...store.dailyUsage };

  if (store.activeSession && store.activeSession.domain && !store.isIdle) {
    let endTs = opts.forceCloseAt ? Math.min(now, opts.forceCloseAt) : now;
    if (
      !timerStatus.active &&
      store.localTimer?.endsAt &&
      store.localTimer.endsAt > store.activeSession.startedAt &&
      store.localTimer.endsAt < endTs
    ) {
      endTs = store.localTimer.endsAt;
    }

    const elapsedSec = Math.min(
      MAX_TICK_SECONDS,
      Math.max(0, Math.round((endTs - store.activeSession.startedAt) / 1000))
    );
    if (elapsedSec > 0) {
      const dateKey = getTodayDateKey();
      const todayMap = { ...(updatedDailyUsage[dateKey] || {}) };
      const domain = store.activeSession.domain;
      todayMap[domain] = (todayMap[domain] || 0) + elapsedSec;
      updatedDailyUsage[dateKey] = todayMap;

      // Keep last 14 days only
      const keys = Object.keys(updatedDailyUsage).sort();
      if (keys.length > 14) {
        const nextTrimmed = {};
        for (const k of keys.slice(-14)) {
          nextTrimmed[k] = updatedDailyUsage[k];
        }
        updatedDailyUsage = nextTrimmed;
      }
    }
  }

  const nextActive =
    timerStatus.active && nextDomainOrNull && !store.isIdle
      ? { domain: nextDomainOrNull, startedAt: now }
      : null;

  await chrome.storage.local.set({
    dailyUsage: updatedDailyUsage,
    activeSession: nextActive,
  });

  const nextStore = {
    ...store,
    dailyUsage: updatedDailyUsage,
    activeSession: nextActive,
  };
  await updateBadgeAndAlert(nextStore, nextActive?.domain || null);
  return nextStore;
}

async function detectCurrentFocusedDomain() {
  try {
    const win = await chrome.windows.getLastFocused({ populate: false });
    if (!win || !win.focused) return null;
    const tabs = await chrome.tabs.query({ active: true, windowId: win.id });
    if (!tabs || tabs.length === 0) return null;
    return getHostnameFromUrl(tabs[0].url);
  } catch {
    return null;
  }
}

async function ensureValidAccessToken(auth) {
  if (!auth || !auth.accessToken) return null;
  if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) return null;

  if (auth.expiresAt && Date.now() < auth.expiresAt - 60 * 1000) {
    return auth;
  }

  if (!auth.refreshToken) return null;
  if (isInNetworkBackoff()) return null;

  if (refreshTokenPromise) {
    return refreshTokenPromise;
  }

  refreshTokenPromise = (async () => {
    try {
      const res = await fetch(
        `${CONFIG.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ refresh_token: auth.refreshToken }),
        }
      );

      if (!res.ok) {
        if (res.status === 400 || res.status === 401) {
          await chrome.storage.local.remove("auth");
          recordNetworkFailure(401);
        } else {
          recordNetworkFailure(res.status);
        }
        return null;
      }

      const json = await res.json();
      const refreshed = {
        accessToken: json.access_token,
        refreshToken: json.refresh_token || auth.refreshToken,
        expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
        userId: json.user?.id || auth.userId,
        email: json.user?.email || auth.email,
      };
      await chrome.storage.local.set({ auth: refreshed });
      recordNetworkSuccess();
      return refreshed;
    } catch {
      recordNetworkFailure(503);
      return null;
    } finally {
      refreshTokenPromise = null;
    }
  })();

  return refreshTokenPromise;
}

async function fetchProfileRow(auth) {
  await hydrateCachedSelectCols();
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${auth.accessToken}`,
  };
  const encodedId = encodeURIComponent(auth.userId);
  const baseAttempts = [
    "daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at,share_listening,active_timer_state,study_field,deep_focus_enabled",
    "daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at,share_listening,active_timer_state,study_field",
    "daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at,share_listening,study_field",
    "daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at,share_listening",
    "daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at",
    "daily_goal_minutes,studying_subject,studying_started_at",
    "daily_goal_minutes",
  ];
  const selectAttempts = cachedProfileSelectCols
    ? [
        cachedProfileSelectCols,
        ...baseAttempts.filter((c) => c !== cachedProfileSelectCols),
      ]
    : baseAttempts;

  for (const cols of selectAttempts) {
    const res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=${cols}&user_id=eq.${encodedId}`,
      { headers }
    );
    if (res.ok) {
      if (cachedProfileSelectCols !== cols) {
        cachedProfileSelectCols = cols;
        void chrome.storage.local.set({ cachedProfileSelectCols: cols });
      }
      recordNetworkSuccess();
      const rows = await res.json().catch(() => []);
      return Array.isArray(rows) && rows[0] ? rows[0] : null;
    }
    if (res.status !== 400) {
      recordNetworkFailure(res.status);
      return null;
    }
    if (cols === cachedProfileSelectCols) {
      cachedProfileSelectCols = null;
      void chrome.storage.local.remove("cachedProfileSelectCols");
    }
  }
  return null;
}

async function fetchUserSubjects(auth) {
  if (!auth) return [];
  await hydrateCachedSelectCols();
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${auth.accessToken}`,
  };
  const encodedId = encodeURIComponent(auth.userId);
  const baseAttempts = ["name,color", "name"];
  const attempts = cachedSubjectsSelectCols
    ? [
        cachedSubjectsSelectCols,
        ...baseAttempts.filter((c) => c !== cachedSubjectsSelectCols),
      ]
    : baseAttempts;

  let res = null;
  for (const cols of attempts) {
    res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/subjects?select=${cols}&user_id=eq.${encodedId}&order=created_at.asc`,
      { headers }
    );
    if (res.ok) {
      if (cachedSubjectsSelectCols !== cols) {
        cachedSubjectsSelectCols = cols;
        void chrome.storage.local.set({ cachedSubjectsSelectCols: cols });
      }
      recordNetworkSuccess();
      break;
    }
    if (res.status !== 400) {
      recordNetworkFailure(res.status);
      return null;
    }
    if (cols === cachedSubjectsSelectCols) {
      cachedSubjectsSelectCols = null;
      void chrome.storage.local.remove("cachedSubjectsSelectCols");
    }
  }
  if (!res || !res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows)
    ? rows.filter((r) => r && typeof r.name === "string" && r.name.trim())
    : [];
}

function buildSyncedTimerPayload(ext, deviceId, idleReason = null) {
  const now = Date.now();
  const isRunning = ext.status === "running";
  return {
    v: 1,
    deviceId,
    updatedAtMs: now,
    status: ext.status,
    timerMode: ext.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
    pomodoroPhase: "focus",
    focusMinutes: Math.max(5, Math.min(180, Number(ext.focusMinutes) || 25)),
    breakMinutes: 5,
    targetMinutes: 60,
    preset: Number(ext.focusMinutes) === 50 ? "50-10" : "25-5",
    completedPomodoros: 0,
    selectedSubject: ext.subject || "",
    sessionIntention: "",
    accumulatedMs: Math.max(0, Math.floor(Number(ext.accumulatedMs) || 0)),
    startedAt: isRunning ? ext.startedAt || now : null,
    sessionStartedAt: ext.sessionStartedAt || null,
    studySegments: Array.isArray(ext.studySegments) ? ext.studySegments.slice(-60) : [],
    pauseCount: Math.max(0, Math.floor(Number(ext.pauseCount) || 0)),
    activeBreakStartedAtMs: null,
    activeBreakAutoResume: false,
    idleReason,
    lastFinishedAtMs: idleReason === "finished" ? now : null,
  };
}

async function pushExtTimerToCloud(auth, ext, deviceId, idleReason = null) {
  if (!auth) return;
  const encodedId = encodeURIComponent(auth.userId);
  const headers = {
    "Content-Type": "application/json",
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${auth.accessToken}`,
  };
  const isRunning = ext.status === "running";
  const legacyPatch = {
    studying_subject: isRunning && ext.subject ? ext.subject : null,
    studying_started_at:
      isRunning && ext.startedAt ? new Date(ext.startedAt).toISOString() : null,
  };
  const fullPatch = {
    ...legacyPatch,
    active_timer_state: buildSyncedTimerPayload(ext, deviceId, idleReason),
  };

  try {
    let res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodedId}`,
      { method: "PATCH", headers, body: JSON.stringify(fullPatch) }
    );
    if (!res.ok && res.status === 400) {
      await fetch(
        `${CONFIG.SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodedId}`,
        { method: "PATCH", headers, body: JSON.stringify(legacyPatch) }
      );
    }
  } catch {
    // Ignore transient network errors
  }
}

function isDomainDistractingWithPrefs(domain, store) {
  if (!domain) return false;
  const key = domain.toLowerCase().trim().replace(/^www\./, "");
  const hasExplicitYoutubeOverride = Object.keys(store.overrides || {}).some((rawRule) => {
    const rule = String(rawRule || "").toLowerCase().trim().replace(/^www\./, "");
    return rule === "youtube.com" || rule === "m.youtube.com" || rule === "www.youtube.com";
  });
  if (
    store.ytFocusMode !== "off" &&
    !hasExplicitYoutubeOverride &&
    (key === "youtube.com" || key.endsWith(".youtube.com")) &&
    key !== "music.youtube.com"
  ) {
    return false;
  }
  return classifyDomain(key, store.overrides) === "distracting";
}

function isStudyPromptUrl(url) {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const pathLower = parsed.pathname.toLowerCase();
    if (pathLower.endsWith(".pdf")) return true;
    return STUDY_PROMPT_KEYWORDS.some((kw) => host === kw || host.includes(kw));
  } catch {
    return false;
  }
}

async function parkDistractingTabs(storeInput) {
  const store = storeInput || (await getStore());
  try {
    const win = await chrome.windows.getLastFocused({ populate: true });
    if (!win?.tabs || win.tabs.length <= 1) {
      return { parkedCount: 0, parkedTabs: store.parkedTabs };
    }

    const toPark = [];
    for (const tab of win.tabs) {
      if (!tab || typeof tab.id !== "number" || tab.pinned || !tab.url) continue;
      const domain = getHostnameFromUrl(tab.url);
      if (!domain) continue;
      if (detectMusicSourceFromUrl(tab.url)) continue;
      if (!isDomainDistractingWithPrefs(domain, store)) continue;
      toPark.push({
        id: `pt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        url: tab.url,
        title: String(tab.title || domain).slice(0, 140),
        domain,
        parkedAt: Date.now(),
        _tabId: tab.id,
      });
    }

    if (toPark.length === 0) {
      return { parkedCount: 0, parkedTabs: store.parkedTabs };
    }

    // Always leave at least 1 tab open in the window
    const maxClose = Math.max(0, win.tabs.length - 1);
    const closing = toPark.slice(0, maxClose);
    if (closing.length === 0) {
      return { parkedCount: 0, parkedTabs: store.parkedTabs };
    }

    const nextParked = [
      ...closing.map(({ _tabId, ...rest }) => rest),
      ...(store.parkedTabs || []),
    ].slice(0, 40);

    await chrome.storage.local.set({ parkedTabs: nextParked });
    await chrome.tabs.remove(closing.map((t) => t._tabId)).catch(() => {});
    return { parkedCount: closing.length, parkedTabs: nextParked };
  } catch {
    return { parkedCount: 0, parkedTabs: store.parkedTabs || [] };
  }
}

async function restoreParkedTabs(singleId = null) {
  const store = await getStore();
  const list = store.parkedTabs || [];
  if (list.length === 0) return { restoredCount: 0, parkedTabs: [] };

  const targets = singleId ? list.filter((t) => t.id === singleId) : list;
  const remaining = singleId ? list.filter((t) => t.id !== singleId) : [];

  for (const item of targets) {
    if (item.url && (item.url.startsWith("https://") || item.url.startsWith("http://"))) {
      await chrome.tabs.create({ url: item.url, active: Boolean(singleId) }).catch(() => {});
    }
  }

  await chrome.storage.local.set({ parkedTabs: remaining });
  return { restoredCount: targets.length, parkedTabs: remaining };
}

async function forwardWebTimerCommand(msgType) {
  let forwardedCount = 0;
  try {
    const tabs = await chrome.tabs.query({});
    const matchingTabs = tabs
      .filter((tab) => {
        const url = String(tab.url || "").toLowerCase();
        return (
          Boolean(tab.id) &&
          (url.includes("studyingtracker.com") ||
            url.includes("studytracker-e2vs.vercel.app") ||
            url.includes("localhost:3000"))
        );
      })
      .sort((a, b) => {
        const aIsTimer = String(a.url || "").toLowerCase().includes("/timer") ? 0 : 1;
        const bIsTimer = String(b.url || "").toLowerCase().includes("/timer") ? 0 : 1;
        return aIsTimer - bIsTimer;
      });

    for (const tab of matchingTabs) {
      try {
        await chrome.tabs.sendMessage(tab.id, { type: msgType });
        forwardedCount += 1;
      } catch {
        // Tab may not have content bridge loaded
      }
    }
  } catch {
    // Ignore tab query errors
  }
  return forwardedCount;
}

async function startExtTimer(options = {}) {
  const store = await getStore();
  const now = Date.now();
  const prev = store.extTimer || createEmptyExtTimer();
  const isResumingExt = prev.status === "paused";

  if (!isResumingExt && store.localTimer?.paused) {
    const forwardedCount = await forwardWebTimerCommand("ST_RESUME_WEB_TIMER");
    if (forwardedCount > 0) {
      const nextLocal = {
        ...store.localTimer,
        active: true,
        paused: false,
        startedAt: now,
        updatedAt: now,
      };
      await chrome.storage.local.set({
        localTimer: nextLocal,
        timerStoppedLocallyAt: 0,
        idleSinceMs: 0,
      });
      const nextStore = await getStore();
      await updateBadgeAndAlert(nextStore, nextStore.activeSession?.domain || null);
      return {
        ok: true,
        forwardedToWeb: true,
        timerStatus: getEffectiveTimerStatus(nextStore),
      };
    }
  }

  const isResuming = isResumingExt;
  const nextSubject =
    typeof options.subject === "string" && options.subject.trim()
      ? options.subject.trim()
      : prev.subject || store.userSubjects?.[0]?.name || "Study";
  const nextMode =
    options.timerMode === "pomodoro" || options.timerMode === "stopwatch"
      ? options.timerMode
      : prev.timerMode || "stopwatch";
  const nextFocusMins =
    typeof options.focusMinutes === "number" && Number.isFinite(options.focusMinutes)
      ? Math.max(5, Math.min(180, Math.floor(options.focusMinutes)))
      : prev.focusMinutes || 25;

  const nextExt = {
    status: "running",
    timerMode: isResuming ? prev.timerMode : nextMode,
    focusMinutes: isResuming ? prev.focusMinutes : nextFocusMins,
    subject: nextSubject,
    accumulatedMs: isResuming ? Math.max(0, Number(prev.accumulatedMs) || 0) : 0,
    startedAt: now,
    sessionStartedAt: isResuming && prev.sessionStartedAt ? prev.sessionStartedAt : now,
    pauseCount: isResuming ? Number(prev.pauseCount) || 0 : 0,
    studySegments: isResuming && Array.isArray(prev.studySegments) ? prev.studySegments : [],
    updatedAtMs: now,
  };

  await chrome.storage.local.set({
    extTimer: nextExt,
    extDeviceId: store.extDeviceId,
    timerStoppedLocallyAt: 0,
    idleSinceMs: 0,
    localTimer: null,
  });

  if (store.cleanDeskEnabled && !isResuming) {
    await parkDistractingTabs(store);
  }

  const activeDomain = await detectCurrentFocusedDomain();
  const nextStore = await flushElapsedTime(activeDomain);

  if (store.auth) {
    const auth = await ensureValidAccessToken(store.auth);
    if (auth) {
      void pushExtTimerToCloud(auth, nextExt, store.extDeviceId, null);
    }
  }

  return { ok: true, extTimer: nextExt, timerStatus: getEffectiveTimerStatus(nextStore) };
}

async function pauseExtTimer(opts = {}) {
  const store = await getStore();
  const now = Date.now();
  const prev = store.extTimer || createEmptyExtTimer();
  const hasRunningExt = prev.status === "running";
  const hasActiveLocal = Boolean(store.localTimer?.active);
  const hasActiveCloud = Boolean(store.cloudTimer?.active);

  if (!hasRunningExt && !hasActiveLocal && !hasActiveCloud) {
    return { ok: true, extTimer: prev, timerStatus: getEffectiveTimerStatus(store) };
  }

  const forwardedCount = opts.skipWebForward
    ? 0
    : await forwardWebTimerCommand("ST_PAUSE_WEB_TIMER");

  await flushElapsedTime(null, { forceCloseAt: now });

  if (!hasRunningExt) {
    const sourceTimer = hasActiveLocal ? store.localTimer : store.cloudTimer;
    const baseMs = Math.max(0, Number(sourceTimer?.accumulatedMs) || 0);
    const startedAt =
      typeof sourceTimer?.startedAt === "number" && sourceTimer.startedAt > 0
        ? sourceTimer.startedAt
        : now;
    const totalMs = baseMs + Math.max(0, now - startedAt);
    const nextLocal = {
      ...(store.localTimer || {}),
      active: false,
      paused: totalMs > 0,
      subject: sourceTimer?.subject || store.localTimer?.subject || null,
      timerMode:
        sourceTimer?.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      accumulatedMs: totalMs,
      startedAt: null,
      endsAt: null,
      updatedAt: now,
    };

    await chrome.storage.local.set({
      localTimer: nextLocal,
      cloudTimer: { active: false, subject: null, startedAt: null },
      timerStoppedLocallyAt: now,
      activeSession: null,
    });

    const nextStore = await getStore();
    await updateBadgeAndAlert(nextStore, null);

    if (forwardedCount === 0 && store.auth) {
      const auth = await ensureValidAccessToken(store.auth);
      if (auth) {
        const pausedCloudSnapshot = {
          status: "paused",
          timerMode: nextLocal.timerMode,
          focusMinutes: Number(sourceTimer?.focusMinutes) || 25,
          subject: nextLocal.subject || "Study",
          accumulatedMs: totalMs,
          startedAt: null,
          sessionStartedAt: startedAt,
          pauseCount: 1,
          studySegments: [],
          updatedAtMs: now,
        };
        void pushExtTimerToCloud(auth, pausedCloudSnapshot, store.extDeviceId, null);
      }
    }

    return {
      ok: true,
      forwardedCount,
      extTimer: prev,
      timerStatus: getEffectiveTimerStatus(nextStore),
    };
  }

  const segmentEnd = opts.fromIdle && opts.pauseAtMs ? Math.min(now, opts.pauseAtMs) : now;
  const startedAt = typeof prev.startedAt === "number" && prev.startedAt > 0 ? prev.startedAt : now;
  const deltaMs = Math.max(0, segmentEnd - startedAt);
  const nextSegments = Array.isArray(prev.studySegments) ? [...prev.studySegments] : [];
  if (deltaMs > 1000) {
    nextSegments.push({ startMs: startedAt, endMs: segmentEnd });
  }

  const nextExt = {
    ...prev,
    status: "paused",
    accumulatedMs: Math.max(0, Number(prev.accumulatedMs) || 0) + deltaMs,
    startedAt: null,
    pauseCount: (Number(prev.pauseCount) || 0) + 1,
    studySegments: nextSegments.slice(-60),
    updatedAtMs: now,
  };

  await chrome.storage.local.set({
    extTimer: nextExt,
    extDeviceId: store.extDeviceId,
    localTimer: store.localTimer
      ? { ...store.localTimer, active: false, startedAt: null, updatedAt: now }
      : null,
    cloudTimer: { active: false, subject: null, startedAt: null },
    timerStoppedLocallyAt: now,
    activeSession: null,
  });

  const nextStore = await getStore();
  await updateBadgeAndAlert(nextStore, null);

  if (store.auth) {
    const auth = await ensureValidAccessToken(store.auth);
    if (auth) {
      void pushExtTimerToCloud(auth, nextExt, store.extDeviceId, null);
    }
  }

  if (opts.fromIdle) {
    try {
      chrome.notifications.create(`st-idle-pause-${now}`, {
        type: "basic",
        iconUrl: "icon.png",
        title: "StudyTracker Timer Auto-Paused",
        message: `Paused "${nextExt.subject || "Study"}" after ${store.idleAutoPauseMinutes}m of inactivity so your hours stay accurate.`,
        priority: 1,
      });
    } catch {
      // Ignore notification errors
    }
  }

  return { ok: true, extTimer: nextExt, timerStatus: getEffectiveTimerStatus(nextStore) };
}

async function finishExtTimer() {
  const store = await getStore();
  const now = Date.now();
  const prev = store.extTimer || createEmptyExtTimer();

  if (prev.status === "idle" && (store.localTimer?.active || store.localTimer?.paused)) {
    const forwardedCount = await forwardWebTimerCommand("ST_FINISH_WEB_TIMER");
    if (forwardedCount > 0) {
      await flushElapsedTime(null, { forceCloseAt: now });
      await chrome.storage.local.set({
        localTimer: null,
        cloudTimer: { active: false, subject: null, startedAt: null },
        timerStoppedLocallyAt: now,
        activeSession: null,
      });
      const nextStore = await getStore();
      await updateBadgeAndAlert(nextStore, null);
      return {
        ok: true,
        forwardedToWeb: true,
        savedSession: false,
        durationSeconds: 0,
        error: "",
        extTimer: prev,
        timerStatus: getEffectiveTimerStatus(nextStore),
      };
    }
  }

  const totalMs = computeExtTimerElapsedMs(prev, now);
  const durationSeconds = Math.max(0, Math.round(totalMs / 1000));
  const subject = prev.subject || store.userSubjects?.[0]?.name || "Study";

  await flushElapsedTime(null, { forceCloseAt: now });

  const resetExt = createEmptyExtTimer(subject, prev.timerMode, prev.focusMinutes);
  resetExt.updatedAtMs = now;

  let savedSession = false;
  let saveError = "";

  if (durationSeconds >= 10 && store.auth) {
    const auth = await ensureValidAccessToken(store.auth);
    if (auth) {
      const note =
        (Number(prev.pauseCount) || 0) > 0
          ? `[pauses:${Math.min(999, Math.floor(prev.pauseCount))}]`
          : null;
      try {
        const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/study_sessions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${auth.accessToken}`,
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            user_id: auth.userId,
            subject,
            duration: durationSeconds,
            ...(note ? { note } : {}),
            created_at: new Date(now).toISOString(),
          }),
        });
        if (res.ok) {
          savedSession = true;
        } else {
          const fallbackRes = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/study_sessions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: CONFIG.SUPABASE_ANON_KEY,
              Authorization: `Bearer ${auth.accessToken}`,
            },
            body: JSON.stringify({
              user_id: auth.userId,
              subject,
              duration: durationSeconds,
              created_at: new Date(now).toISOString(),
            }),
          });
          savedSession = fallbackRes.ok;
          if (!fallbackRes.ok) saveError = `Could not save session (${fallbackRes.status})`;
        }
      } catch {
        saveError = "Network error saving study session.";
      }

      void pushExtTimerToCloud(auth, resetExt, store.extDeviceId, "finished");
    }
  } else if (store.auth) {
    const auth = await ensureValidAccessToken(store.auth);
    if (auth) {
      void pushExtTimerToCloud(auth, resetExt, store.extDeviceId, "finished");
    }
  }

  const dateKey = getTodayDateKey();
  const nextStudyToday =
    savedSession && store.studyMeta.dateKey === dateKey
      ? (Number(store.studyMeta.studySecondsToday) || 0) + durationSeconds
      : store.studyMeta.studySecondsToday || 0;

  await chrome.storage.local.set({
    extTimer: resetExt,
    localTimer: null,
    cloudTimer: { active: false, subject: null, startedAt: null },
    timerStoppedLocallyAt: now,
    activeSession: null,
    studyMeta: {
      ...store.studyMeta,
      dateKey,
      studySecondsToday: nextStudyToday,
    },
  });

  const nextStore = await getStore();
  await updateBadgeAndAlert(nextStore, null);
  return {
    ok: !saveError,
    savedSession,
    durationSeconds,
    error: saveError,
    extTimer: resetExt,
    timerStatus: getEffectiveTimerStatus(nextStore),
  };
}

async function resetExtTimer() {
  const store = await getStore();
  const now = Date.now();
  const prev = store.extTimer || createEmptyExtTimer();
  const resetExt = createEmptyExtTimer(prev.subject, prev.timerMode, prev.focusMinutes);
  resetExt.updatedAtMs = now;

  await flushElapsedTime(null, { forceCloseAt: now });
  if (store.localTimer?.active || store.localTimer?.paused) {
    await forwardWebTimerCommand("ST_RESET_WEB_TIMER");
  }
  await chrome.storage.local.set({
    extTimer: resetExt,
    localTimer: null,
    cloudTimer: { active: false, subject: null, startedAt: null },
    timerStoppedLocallyAt: now,
    activeSession: null,
  });

  const nextStore = await getStore();
  await updateBadgeAndAlert(nextStore, null);
  if (store.auth) {
    const auth = await ensureValidAccessToken(store.auth);
    if (auth) {
      void pushExtTimerToCloud(auth, resetExt, store.extDeviceId, "reset");
    }
  }
  return { ok: true, extTimer: resetExt, timerStatus: getEffectiveTimerStatus(nextStore) };
}

function isFriendGhostMode(profile) {
  const prefs = profile?.privacy_prefs;
  return Boolean(prefs && typeof prefs === "object" && prefs.ghostMode === true);
}

function resolveFreshNowPlaying(profile, now = Date.now()) {
  if (!profile || profile.share_listening === false) return null;
  const np = profile.now_playing;
  if (!np || typeof np !== "object" || typeof np.title !== "string" || !np.title.trim()) {
    return null;
  }
  if (!VALID_MUSIC_SOURCES.has(np.source)) return null;
  const updatedMs = np.updated_at ? Date.parse(np.updated_at) : 0;
  if (!Number.isFinite(updatedMs) || now - updatedMs > NOW_PLAYING_STALE_MS) return null;
  return {
    title: np.title.trim().slice(0, 120),
    artist: typeof np.artist === "string" ? np.artist.trim().slice(0, 120) : "",
    source: np.source,
  };
}

async function fetchLiveFriends(authInput) {
  const auth = await ensureValidAccessToken(authInput);
  if (!auth) return { ok: false, error: "Sign in to see live friends.", friends: [] };
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${auth.accessToken}`,
  };
  const encodedId = encodeURIComponent(auth.userId);
  try {
    const frRes = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/friendships?select=requester_id,addressee_id&status=eq.accepted&or=(requester_id.eq.${encodedId},addressee_id.eq.${encodedId})`,
      { headers }
    );
    if (!frRes.ok) {
      return { ok: false, error: `Could not load friends (${frRes.status}).`, friends: [] };
    }
    const rows = await frRes.json().catch(() => []);
    const friendIds = Array.from(
      new Set(
        (Array.isArray(rows) ? rows : [])
          .map((r) => (r.requester_id === auth.userId ? r.addressee_id : r.requester_id))
          .filter((id) => typeof id === "string" && id && id !== auth.userId)
      )
    );
    if (friendIds.length === 0) return { ok: true, friends: [] };

    await hydrateCachedSelectCols();
    const inList = friendIds.map((id) => encodeURIComponent(id)).join(",");
    const baseProfileColsAttempts = [
      "user_id,username,avatar_url,studying_subject,studying_started_at,now_playing,share_listening,privacy_prefs,plan,is_comped,premium_expires_at",
      "user_id,username,avatar_url,studying_subject,studying_started_at,now_playing,share_listening,plan,is_comped,premium_expires_at",
      "user_id,username,studying_subject,studying_started_at,now_playing,share_listening,plan,is_comped,premium_expires_at",
      "user_id,username,studying_subject,studying_started_at",
    ];
    const profileColsAttempts = cachedFriendsProfileSelectCols
      ? [
          cachedFriendsProfileSelectCols,
          ...baseProfileColsAttempts.filter((c) => c !== cachedFriendsProfileSelectCols),
        ]
      : baseProfileColsAttempts;
    let profileRows = [];
    for (const cols of profileColsAttempts) {
      const pRes = await fetch(
        `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=${cols}&user_id=in.(${inList})`,
        { headers }
      );
      if (pRes.ok) {
        if (cachedFriendsProfileSelectCols !== cols) {
          cachedFriendsProfileSelectCols = cols;
          void chrome.storage.local.set({ cachedFriendsProfileSelectCols: cols });
        }
        profileRows = await pRes.json().catch(() => []);
        break;
      }
      if (pRes.status !== 400) break;
      if (cols === cachedFriendsProfileSelectCols) {
        cachedFriendsProfileSelectCols = null;
        void chrome.storage.local.remove("cachedFriendsProfileSelectCols");
      }
    }

    const now = Date.now();
    const friends = (Array.isArray(profileRows) ? profileRows : []).map((p) => {
      const ghost = isFriendGhostMode(p);
      const rawSubject = typeof p.studying_subject === "string" ? p.studying_subject.trim() : "";
      const isBreak = rawSubject.startsWith("__BREAK__");
      const startedMs = p.studying_started_at ? Date.parse(p.studying_started_at) : 0;
      const isFreshLive =
        !ghost &&
        Boolean(rawSubject) &&
        Number.isFinite(startedMs) &&
        startedMs > 0 &&
        now - startedMs < 12 * 3600 * 1000;
      const nowPlaying = resolveFreshNowPlaying(p, now);
      return {
        userId: p.user_id,
        username: p.username || "Student",
        avatarUrl:
          typeof p.avatar_url === "string" && /^https?:\/\//i.test(p.avatar_url)
            ? p.avatar_url
            : null,
        isPro: isProfilePro(p),
        isStudying: isFreshLive && !isBreak,
        isOnBreak: isFreshLive && isBreak,
        subject: isFreshLive && !isBreak ? rawSubject : null,
        startedAtMs: isFreshLive ? startedMs : null,
        nowPlaying,
      };
    });

    friends.sort((a, b) => {
      const score = (f) => (f.isStudying ? 3 : f.isOnBreak ? 2 : f.nowPlaying ? 1 : 0);
      const diff = score(b) - score(a);
      if (diff !== 0) return diff;
      return String(a.username).localeCompare(String(b.username));
    });

    return { ok: true, friends };
  } catch {
    return { ok: false, error: "Network error loading friends.", friends: [] };
  }
}

function detectResourcePlatformFromUrl(url) {
  const lower = String(url || "").toLowerCase();
  if (lower.includes("notion.so") || lower.includes("notion.site")) return "notion";
  if (lower.includes("drive.google.com") || lower.includes("docs.google.com")) return "google_drive";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "youtube";
  if (lower.includes("github.com")) return "github";
  if (lower.split("?")[0].endsWith(".pdf")) return "pdf";
  return "web";
}

async function saveLinkToCourseHub(authInput, payload) {
  const auth = await ensureValidAccessToken(authInput);
  if (!auth) return { ok: false, error: "Sign in first to save resources." };

  const title = String(payload?.title || "").trim().slice(0, 120);
  const url = String(payload?.url || "").trim().slice(0, 500);
  const description = String(payload?.description || "").trim().slice(0, 280);
  const subject = String(payload?.subject || "").trim().slice(0, 60);
  const studyField = String(payload?.studyField || "other").trim() || "other";

  if (title.length < 2) {
    return { ok: false, error: "Title must be at least 2 characters." };
  }
  if (!/^https:\/\//i.test(url)) {
    return { ok: false, error: "Only https:// links can be saved to Course Hub." };
  }

  try {
    const res = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/course_resources`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: CONFIG.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${auth.accessToken}`,
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        user_id: auth.userId,
        study_field: studyField,
        subject,
        title,
        description,
        url,
        platform: detectResourcePlatformFromUrl(url),
      }),
    });

    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      return {
        ok: false,
        error: txt.includes("course_resources")
          ? "Course Hub table not set up yet."
          : `Could not save link (${res.status}).`,
      };
    }

    return { ok: true };
  } catch {
    return { ok: false, error: "Network error saving resource." };
  }
}

async function maybePromptStudySite(url) {
  const store = await getStore();
  if (!store.auth) return;
  if (getEffectiveTimerStatus(store).active) return;
  if (!isStudyPromptUrl(url)) return;
  const now = Date.now();
  const domain = getHostnameFromUrl(url) || "study site";

  // Optional Auto-Start Timer on Study Sites (with 15m grace after manual stop)
  if (
    store.autoStartStudySites &&
    !store.isIdle &&
    now - (store.timerStoppedLocallyAt || 0) >= 15 * 60 * 1000
  ) {
    const subject =
      store.extTimer?.subject || store.userSubjects?.[0]?.name || "Study";
    await startExtTimer({ subject });
    try {
      chrome.notifications.create(`st-autostart-${now}`, {
        type: "basic",
        iconUrl: "icon.png",
        title: `Auto-started ${subject} timer`,
        message: `Detected study site (${domain}). Pause anytime from the popup or floating pill.`,
        priority: 0,
      });
    } catch {
      // Ignore notification errors
    }
    return;
  }

  if (!store.studyPromptEnabled) return;
  if (now - (store.lastStudyPromptAt || 0) < STUDY_PROMPT_COOLDOWN_MS) return;

  await chrome.storage.local.set({ lastStudyPromptAt: now });
  try {
    chrome.notifications.create(STUDY_PROMPT_NOTIF_ID, {
      type: "basic",
      iconUrl: "icon.png",
      title: `Studying on ${domain}?`,
      message: "Start your StudyTracker focus timer to track this session.",
      buttons: [{ title: "▶ Start Timer" }, { title: "Dismiss" }],
      priority: 1,
    });
  } catch {
    // Ignore notification errors
  }
}

const VALID_MUSIC_SOURCES = new Set(["spotify", "youtube_music", "soundcloud"]);
const MUSIC_HEARTBEAT_MS = 210 * 1000;
const MUSIC_TAB_STALE_MS = 3 * 60 * 1000;

function detectMusicSourceFromUrl(url) {
  const host = getHostnameFromUrl(url);
  if (!host) return null;
  if (host === "open.spotify.com" || host.endsWith(".open.spotify.com")) {
    return "spotify";
  }
  if (host === "music.youtube.com") {
    return "youtube_music";
  }
  if (host === "soundcloud.com" || host.endsWith(".soundcloud.com")) {
    return "soundcloud";
  }
  return null;
}

function normalizeTrackText(raw) {
  return String(raw || "").toLowerCase().replace(/\s+/g, " ").trim();
}

function parseTrackFromTabTitle(rawTitle, source) {
  const cleaned = String(rawTitle || "").replace(/\s+/g, " ").trim();
  if (!cleaned) return null;

  if (source === "youtube_music") {
    const stripped = cleaned
      .replace(/\s*[-–—|]\s*YouTube Music$/i, "")
      .trim();
    if (
      !stripped ||
      /^(YouTube Music|Home|Accueil|Explorer|Library|Bibliothèque)$/i.test(
        stripped
      )
    ) {
      return null;
    }
    return { title: stripped.slice(0, 160), artist: "" };
  }

  if (source === "spotify") {
    if (/^Spotify(?:\s*[–—-]\s*Web Player.*)?$/i.test(cleaned)) {
      return null;
    }
    const bulletMatch = cleaned.match(/^(.+?)\s*[•·]\s*(.+)$/);
    if (bulletMatch) {
      return {
        title: bulletMatch[1].trim().slice(0, 160),
        artist: bulletMatch[2].trim().slice(0, 160),
      };
    }
    const dashMatch = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (dashMatch) {
      return {
        title: dashMatch[1].trim().slice(0, 160),
        artist: dashMatch[2].trim().slice(0, 160),
      };
    }
    return { title: cleaned.slice(0, 160), artist: "" };
  }

  if (source === "soundcloud") {
    const stripped = cleaned
      .replace(/^[▶►]\s*/, "")
      .replace(/\s*[|]\s*Listen online.*$/i, "")
      .replace(/\s*[-–—|]\s*Free Listening on SoundCloud$/i, "")
      .replace(/\s*[-–—|]\s*SoundCloud$/i, "")
      .trim();
    if (!stripped || /^SoundCloud$/i.test(stripped)) {
      return null;
    }
    const byMatch = stripped.match(/^(.+?)\s+by\s+(.+)$/i);
    if (byMatch) {
      return {
        title: byMatch[1].trim().slice(0, 160),
        artist: byMatch[2].trim().slice(0, 160),
      };
    }
    return { title: stripped.slice(0, 160), artist: "" };
  }

  return null;
}

async function pruneAndPickActiveMusicTab(rawMusicTabs) {
  const now = Date.now();
  const cleaned = {};
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const seenTabKeys = new Set();

  for (const tab of tabs) {
    if (!tab || typeof tab.id !== "number") continue;
    const key = String(tab.id);
    const sourceFromUrl = detectMusicSourceFromUrl(tab.url);
    if (!sourceFromUrl) continue;

    seenTabKeys.add(key);
    const existing = rawMusicTabs?.[key];
    const isFreshDomEntry = Boolean(
      existing &&
        existing.fromDom === true &&
        existing.playing &&
        existing.title &&
        VALID_MUSIC_SOURCES.has(existing.source) &&
        now - (existing.receivedAt || 0) <= MUSIC_TAB_STALE_MS
    );

    if (tab.audible) {
      const titleFallback = parseTrackFromTabTitle(tab.title, sourceFromUrl);
      const tabTitleChanged = Boolean(
        existing?.tabTitleAtReport &&
          tab.title &&
          existing.tabTitleAtReport !== tab.title
      );
      const fallbackDiffersFromDom = Boolean(
        titleFallback?.title &&
          existing?.title &&
          normalizeTrackText(titleFallback.title) !==
            normalizeTrackText(existing.title)
      );

      if (isFreshDomEntry && !(tabTitleChanged && fallbackDiffersFromDom)) {
        cleaned[key] = {
          ...existing,
          source: sourceFromUrl,
          audible: true,
        };
      } else if (titleFallback && titleFallback.title) {
        cleaned[key] = {
          playing: true,
          title: titleFallback.title,
          artist: titleFallback.artist || "",
          source: sourceFromUrl,
          audible: true,
          fromDom: false,
          tabTitleAtReport: String(tab.title || ""),
          receivedAt: now,
        };
      } else if (isFreshDomEntry) {
        cleaned[key] = {
          ...existing,
          source: sourceFromUrl,
          audible: true,
        };
      }
      continue;
    }

    // Not currently audible: keep only for a very short grace window (8s) in case
    // Chrome hasn't flipped tab.audible yet right as playback starts, then clear.
    if (isFreshDomEntry && now - (existing.receivedAt || 0) <= 8000) {
      cleaned[key] = {
        ...existing,
        source: sourceFromUrl,
        audible: false,
      };
    }
  }

  const candidates = Object.values(cleaned).sort((a, b) => {
    if (Boolean(b.audible) !== Boolean(a.audible)) {
      return b.audible ? 1 : -1;
    }
    const bHasArtist = Boolean(b.artist);
    const aHasArtist = Boolean(a.artist);
    if (bHasArtist !== aHasArtist) {
      return bHasArtist ? 1 : -1;
    }
    return (b.receivedAt || 0) - (a.receivedAt || 0);
  });

  return { cleaned, best: candidates[0] || null };
}

async function syncNowPlayingFromExtension(force = false) {
  const store = await getStore();
  const { cleaned, best } = await pruneAndPickActiveMusicTab(store.musicTabs);
  const now = Date.now();
  const shareEnabled = store.shareListening !== false;
  const targetTrack =
    shareEnabled && best
      ? {
          title: String(best.title).trim().slice(0, 160),
          artist: String(best.artist || "").trim().slice(0, 160),
          source: best.source,
          updated_at: new Date(now).toISOString(),
        }
      : null;

  await chrome.storage.local.set({
    musicTabs: cleaned,
    currentNowPlaying: targetTrack,
  });

  if (!store.auth) return;

  const nextSig = targetTrack
    ? `${targetTrack.source}|${targetTrack.title}|${targetTrack.artist}`
    : "";
  const prevSync = store.lastNowPlayingSync || { sig: "", syncedAt: 0 };

  const shouldPush = force
    ? true
    : nextSig !== prevSync.sig ||
      (nextSig !== "" && now - (prevSync.syncedAt || 0) >= MUSIC_HEARTBEAT_MS);

  if (!shouldPush) return;
  if (!force && nextSig === "" && prevSync.sig === "") return;
  if (nowPlayingInFlight || (!force && isInNetworkBackoff())) return;

  nowPlayingInFlight = true;
  try {
    const auth = await ensureValidAccessToken(store.auth);
    if (!auth) return;

    const encodedId = encodeURIComponent(auth.userId);
    const res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodedId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({ now_playing: targetTrack }),
      }
    );

    if (res.ok) {
      recordNetworkSuccess();
      await chrome.storage.local.set({
        lastNowPlayingSync: { sig: nextSig, syncedAt: now },
        lastNowPlayingError: "",
      });
    } else {
      recordNetworkFailure(res.status);
      const errText = await res.text().catch(() => "");
      await chrome.storage.local.set({
        lastNowPlayingError: errText
          ? errText.slice(0, 140)
          : `NowPlaying sync failed (${res.status})`,
      });
    }
  } catch {
    recordNetworkFailure(503);
    await chrome.storage.local.set({
      lastNowPlayingError: "Network error syncing music status.",
    });
  } finally {
    nowPlayingInFlight = false;
  }
}

function isProfilePro(profileRow) {
  if (!profileRow) return false;
  if (profileRow.plan === "pro" || Boolean(profileRow.is_comped)) return true;
  if (profileRow.premium_expires_at) {
    const expMs = Date.parse(profileRow.premium_expires_at);
    if (Number.isFinite(expMs) && expMs > Date.now()) {
      return true;
    }
  }
  return false;
}

const MAX_UNBLOCK_PASSES_PER_DAY = 2;
const UNBLOCK_PASS_DURATION_MS = 5 * 60 * 1000;

function isMusicDomain(domain) {
  const key = String(domain || "").toLowerCase().trim().replace(/^www\./, "");
  if (!key) return false;
  return (
    key === "open.spotify.com" ||
    key.endsWith(".open.spotify.com") ||
    key === "music.youtube.com" ||
    key === "soundcloud.com" ||
    key.endsWith(".soundcloud.com")
  );
}

function isDomainWhitelisted(domain, whitelist) {
  if (!Array.isArray(whitelist) || whitelist.length === 0) return false;
  const key = String(domain || "").toLowerCase().trim().replace(/^www\./, "");
  return whitelist.some((entry) => {
    const clean = String(entry || "").toLowerCase().trim().replace(/^www\./, "");
    return clean && (key === clean || key.endsWith(`.${clean}`));
  });
}

function hasActiveUnblockPass(domain, store, now = Date.now()) {
  const passes = store?.unblockPassesByDomain || {};
  const key = String(domain || "").toLowerCase().trim().replace(/^www\./, "");
  return Number(passes[key] || 0) > now;
}

function getTabBlockDecision(domain, store, now = Date.now()) {
  if (!domain || !store) return { shouldBlock: false, mode: null, category: null };
  if (isAlwaysAllowedDomain(domain)) {
    return { shouldBlock: false, mode: null, category: "study" };
  }
  if (store.allowMusicInDeepFocus !== false && isMusicDomain(domain)) {
    return { shouldBlock: false, mode: null, category: "study" };
  }
  if (isDomainWhitelisted(domain, store.customWhitelist)) {
    return { shouldBlock: false, mode: null, category: "study" };
  }
  if (hasActiveUnblockPass(domain, store, now)) {
    return { shouldBlock: false, mode: null, category: "neutral" };
  }

  const category = classifyDomain(domain, store.overrides);

  // Strict Deep Focus Mode: blocks BOTH Distracting and Neutral sites/tabs.
  // Only Study-categorized sites and always-allowed StudyTracker domains stay open.
  if (store.deepFocusEnabled) {
    if (category === "distracting" || category === "neutral") {
      return { shouldBlock: true, mode: "deep_focus", category };
    }
    return { shouldBlock: false, mode: null, category };
  }

  // Standard Pro Strict Shield: blocks Distracting sites while Focus Timer runs.
  if (!store.strictBlockerEnabled || !store.isPro) {
    return { shouldBlock: false, mode: null, category };
  }
  if (now < (store.strictSnoozeUntil || 0)) {
    return { shouldBlock: false, mode: null, category };
  }
  const timerStatus = getEffectiveTimerStatus(store, now);
  if (timerStatus.active && category === "distracting") {
    return { shouldBlock: true, mode: "strict", category };
  }

  return { shouldBlock: false, mode: null, category };
}

function buildBlockedPageUrl({ domain, category, mode, timerStatus }) {
  const timerUrl = (CONFIG.DASHBOARD_URL || "https://studyingtracker.com/dashboard").replace(
    /\/dashboard\/?$/,
    "/timer"
  );
  const qs = new URLSearchParams({
    domain: domain || "Blocked site",
    category: category || "distracting",
    mode: mode || "strict",
    subject: timerStatus?.subject || "Focus Timer",
    timerUrl,
    blockTargetMin: "90",
  });
  if (timerStatus?.startedAt) qs.set("startedAt", String(timerStatus.startedAt));
  if (timerStatus?.endsAt) qs.set("endsAt", String(timerStatus.endsAt));
  return chrome.runtime.getURL(`blocked.html?${qs.toString()}`);
}

async function recordDistractionSwitchIfNeeded(domain, store, now = Date.now()) {
  if (!domain || !store) return store;
  const timerStatus = getEffectiveTimerStatus(store, now);
  if (!timerStatus.active) return store;
  if (isAlwaysAllowedDomain(domain)) return store;
  if (store.allowMusicInDeepFocus !== false && isMusicDomain(domain)) return store;
  if (isDomainWhitelisted(domain, store.customWhitelist)) return store;
  const category = classifyDomain(domain, store.overrides);
  if (category !== "distracting") return store;

  const switchKey = `${domain}`;
  const isDebounced =
    store.lastDistractionSwitchKey === switchKey &&
    now - (store.lastDistractionSwitchAt || 0) < 15_000;
  if (isDebounced) return store;

  const nextCount = (Number(store.distractionSwitchCount) || 0) + 1;
  await chrome.storage.local.set({
    distractionSwitchCount: nextCount,
    lastDistractionSwitchKey: switchKey,
    lastDistractionSwitchAt: now,
  });
  return {
    ...store,
    distractionSwitchCount: nextCount,
    lastDistractionSwitchKey: switchKey,
    lastDistractionSwitchAt: now,
  };
}

async function maybeBlockDistractingTab(tabId, url, store) {
  if (!tabId || !url || !store) return false;
  if (String(url).startsWith("chrome-extension://")) return false;

  const domain = getHostnameFromUrl(url);
  if (!domain) return false;

  const now = Date.now();
  const decision = getTabBlockDecision(domain, store, now);
  if (!decision.shouldBlock) return false;

  await recordDistractionSwitchIfNeeded(domain, store, now);
  const timerStatus = getEffectiveTimerStatus(store, now);
  const blockedPage = buildBlockedPageUrl({
    domain,
    category: decision.category,
    mode: decision.mode,
    timerStatus,
  });

  try {
    await chrome.tabs.update(tabId, { url: blockedPage });
    return true;
  } catch {
    return false;
  }
}

async function enforceDeepFocusOnAllOpenTabs(store) {
  if (!store?.deepFocusEnabled) return 0;
  let blockedCount = 0;
  try {
    const allTabs = await chrome.tabs.query({});
    for (const tab of allTabs) {
      if (!tab?.id) continue;
      const targetUrl = tab.pendingUrl || tab.url || "";
      if (!targetUrl) continue;
      const didBlock = await maybeBlockDistractingTab(tab.id, targetUrl, store);
      if (didBlock) blockedCount += 1;
    }
  } catch {
    // Ignore tab query errors
  }
  return blockedCount;
}

async function pushDeepFocusToCloud(authInput, enabled) {
  const auth = await ensureValidAccessToken(authInput);
  if (!auth) return;
  const encodedId = encodeURIComponent(auth.userId);
  try {
    await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?user_id=eq.${encodedId}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          apikey: CONFIG.SUPABASE_ANON_KEY,
          Authorization: `Bearer ${auth.accessToken}`,
        },
        body: JSON.stringify({
          deep_focus_enabled: Boolean(enabled),
          deep_focus_updated_at: new Date().toISOString(),
        }),
      }
    );
  } catch {
    // Best-effort sync (safe before migration is applied)
  }
}

function applyProfileToCloudTimer(store, profileRow, now = Date.now()) {
  let dailyGoalSeconds = store.studyMeta.dailyGoalSeconds || 7200;
  let cloudTimerUpdate = null;

  if (profileRow) {
    if (profileRow.daily_goal_minutes) {
      dailyGoalSeconds = Number(profileRow.daily_goal_minutes) * 60;
    }
    if (
      Object.prototype.hasOwnProperty.call(profileRow, "studying_subject") &&
      now - (store.timerStoppedLocallyAt || 0) >= 15000
    ) {
      const subject =
        typeof profileRow.studying_subject === "string" &&
        profileRow.studying_subject
          ? profileRow.studying_subject
          : null;
      const startedAt = profileRow.studying_started_at
        ? Date.parse(profileRow.studying_started_at) || null
        : null;
      cloudTimerUpdate = {
        active: Boolean(subject && startedAt),
        subject,
        startedAt,
      };
    }
  }

  return { dailyGoalSeconds, cloudTimerUpdate };
}

async function checkCloudTimerStatus(force = false) {
  if (cloudCheckInFlight) return false;
  if (!force && isInNetworkBackoff()) return false;
  const store = await getStore();
  if (!store.auth) return false;

  const now = Date.now();
  if (
    !force &&
    now - (store.lastCloudCheckAt || 0) < CLOUD_TIMER_CHECK_INTERVAL_MS
  ) {
    return false;
  }

  cloudCheckInFlight = true;
  try {
    const auth = await ensureValidAccessToken(store.auth);
    if (!auth) return false;

    const profileRow = await fetchProfileRow(auth);
    if (!profileRow) {
      await chrome.storage.local.set({ lastCloudCheckAt: now });
      return false;
    }

    const prevActive = getEffectiveTimerStatus(store, now).active;
    const { cloudTimerUpdate } = applyProfileToCloudTimer(
      store,
      profileRow,
      now
    );

    const prevDeepFocus = Boolean(store.deepFocusEnabled);
    const hasRemoteDeepFocus = Object.prototype.hasOwnProperty.call(
      profileRow,
      "deep_focus_enabled"
    );
    const patch = {
      lastCloudCheckAt: now,
      isPro: isProfilePro(profileRow),
      ...(Object.prototype.hasOwnProperty.call(profileRow, "share_listening")
        ? { shareListening: profileRow.share_listening !== false }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(profileRow, "study_field") &&
      typeof profileRow.study_field === "string"
        ? { userStudyField: profileRow.study_field }
        : {}),
      ...(hasRemoteDeepFocus
        ? { deepFocusEnabled: Boolean(profileRow.deep_focus_enabled) }
        : {}),
    };
    if (cloudTimerUpdate) {
      patch.cloudTimer = cloudTimerUpdate;
    }
    await chrome.storage.local.set(patch);

    const nextStore = await getStore();
    if (!prevDeepFocus && nextStore.deepFocusEnabled) {
      await enforceDeepFocusOnAllOpenTabs(nextStore);
    }
    const nextActive = getEffectiveTimerStatus(nextStore, now).active;
    if (prevActive !== nextActive) {
      const domain = nextActive ? await detectCurrentFocusedDomain() : null;
      await flushElapsedTime(domain);
    }
    return true;
  } catch {
    recordNetworkFailure(503);
    return false;
  } finally {
    cloudCheckInFlight = false;
  }
}

async function syncTodayToSupabase(force = false) {
  if (syncTodayInFlight) return { ok: true, skipped: true };
  if (!force && isInNetworkBackoff()) return { ok: false, error: "Backing off after error." };
  const store = await getStore();
  if (!store.auth) return { ok: false, error: "Not signed in" };
  const nowStart = Date.now();
  if (!force && nowStart - store.lastSyncAt < SYNC_INTERVAL_MS) {
    return { ok: true, skipped: true };
  }

  const summary = buildTodaySummary(store);
  const usageSig = `${summary.dateKey}|${summary.totalSeconds}|${summary.distractingSeconds}|${summary.studySeconds}|${summary.apps.length}`;
  const timerActive = getEffectiveTimerStatus(store, nowStart).active;
  const shouldRefreshMeta =
    force ||
    timerActive ||
    nowStart - (store.lastMetaSyncAt || 0) >= META_REFRESH_INTERVAL_MS;
  const shouldUpsertUsage =
    Boolean(store.isPro) &&
    (force || (summary.totalSeconds > 0 && usageSig !== store.lastSyncedUsageSig));

  if (!shouldRefreshMeta && !shouldUpsertUsage) {
    return { ok: true, skipped: true };
  }

  syncTodayInFlight = true;
  try {
    const auth = await ensureValidAccessToken(store.auth);
    if (!auth) {
      const errMsg = "Session expired — please sign in again.";
      await chrome.storage.local.set({ lastSyncError: errMsg });
      return { ok: false, error: errMsg };
    }

    let resolvedIsPro = Boolean(store.isPro);
    const now = Date.now();

    if (shouldRefreshMeta) {
      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);

      const [sessionsRes, profileRow, fetchedSubjects] = await Promise.all([
        fetch(
          `${CONFIG.SUPABASE_URL}/rest/v1/study_sessions?select=duration&user_id=eq.${encodeURIComponent(
            auth.userId
          )}&created_at=gte.${encodeURIComponent(startOfDay.toISOString())}`,
          {
            headers: {
              apikey: CONFIG.SUPABASE_ANON_KEY,
              Authorization: `Bearer ${auth.accessToken}`,
            },
          }
        ),
        fetchProfileRow(auth),
        fetchUserSubjects(auth),
      ]);

      let studySecondsToday = store.studyMeta.studySecondsToday || 0;
      if (sessionsRes.ok) {
        recordNetworkSuccess();
        const sRows = await sessionsRes.json();
        if (Array.isArray(sRows)) {
          studySecondsToday = sRows.reduce(
            (sum, r) => sum + (Number(r.duration) || 0),
            0
          );
        }
      } else {
        recordNetworkFailure(sessionsRes.status);
      }

      const { dailyGoalSeconds, cloudTimerUpdate } = applyProfileToCloudTimer(
        store,
        profileRow,
        now
      );

      if (profileRow) {
        resolvedIsPro = isProfilePro(profileRow);
      }
      const metaPatch = {
        studyMeta: {
          dateKey: summary.dateKey,
          studySecondsToday,
          dailyGoalSeconds,
        },
        lastCloudCheckAt: now,
        lastMetaSyncAt: now,
        isPro: resolvedIsPro,
        ...(Array.isArray(fetchedSubjects) ? { userSubjects: fetchedSubjects } : {}),
        ...(profileRow && typeof profileRow.study_field === "string"
          ? { userStudyField: profileRow.study_field }
          : {}),
      };
      if (cloudTimerUpdate) {
        metaPatch.cloudTimer = cloudTimerUpdate;
      }
      await chrome.storage.local.set(metaPatch);
    }

    // 2. Push today's browser usage row to screen_time_logs ONLY when usage actually changed
    if (
      resolvedIsPro &&
      (summary.totalSeconds > 0 || force) &&
      (force || usageSig !== store.lastSyncedUsageSig)
    ) {
      const payload = {
        user_id: auth.userId,
        log_date: summary.dateKey,
        source: "extension",
        total_seconds: summary.totalSeconds,
        distracting_seconds: summary.distractingSeconds,
        study_seconds: summary.studySeconds,
        apps: summary.apps.slice(0, 20),
        updated_at: new Date().toISOString(),
      };

      const upsertRes = await fetch(
        `${CONFIG.SUPABASE_URL}/rest/v1/screen_time_logs?on_conflict=user_id,log_date,source`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
            Authorization: `Bearer ${auth.accessToken}`,
            Prefer: "resolution=merge-duplicates,return=representation",
          },
          body: JSON.stringify(payload),
        }
      );

      if (!upsertRes.ok) {
        recordNetworkFailure(upsertRes.status);
        const text = await upsertRes.text();
        let detail = `Sync failed (${upsertRes.status})`;
        try {
          const parsed = JSON.parse(text);
          if (parsed?.message) detail = parsed.message;
        } catch {
          if (text) detail = text.slice(0, 120);
        }
        const friendly =
          detail.includes("screen_time_logs") ||
          text.includes("42P01") ||
          text.includes("PGRST205")
            ? "Run supabase-screen-time-setup.sql in Supabase SQL Editor first."
            : detail;
        await chrome.storage.local.set({ lastSyncError: friendly });
        return { ok: false, error: friendly };
      }

      const savedRows = await upsertRes.json().catch(() => []);
      if (!Array.isArray(savedRows) || savedRows.length === 0) {
        const errMsg = "Sync blocked by database policy — check Supabase setup.";
        await chrome.storage.local.set({ lastSyncError: errMsg });
        return { ok: false, error: errMsg };
      }

      recordNetworkSuccess();
      await chrome.storage.local.set({ lastSyncedUsageSig: usageSig });
    }

    await chrome.storage.local.set({
      lastSyncAt: Date.now(),
      lastSyncError: "",
    });
    const refreshedStore = await getStore();
    await updateBadgeAndAlert(
      refreshedStore,
      refreshedStore.activeSession?.domain || null
    );
    return { ok: true };
  } catch {
    recordNetworkFailure(503);
    const errMsg = "Network error while syncing.";
    await chrome.storage.local.set({ lastSyncError: errMsg });
    return { ok: false, error: errMsg };
  } finally {
    syncTodayInFlight = false;
  }
}

async function ensureHeartbeat() {
  chrome.idle.setDetectionInterval(60);
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (
    !existing ||
    typeof existing.periodInMinutes !== "number" ||
    existing.periodInMinutes < ALARM_PERIOD_MINUTES
  ) {
    await chrome.alarms.clear(ALARM_NAME).catch(() => {});
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: ALARM_PERIOD_MINUTES });
  }
}

function ensureContextMenus() {
  if (!chrome.contextMenus) return;
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: "st-pin-course-hub",
        title: "Pin to StudyTracker Course Hub",
        contexts: ["page", "link"],
      });
    });
  } catch {
    // Ignore context menu errors
  }
}

if (chrome.contextMenus && chrome.contextMenus.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    if (info.menuItemId !== "st-pin-course-hub") return;
    const url = info.linkUrl || tab?.url || "";
    const title = tab?.title || url || "Saved resource";
    const store = await getStore();
    if (!store.auth) {
      chrome.notifications.create(`st-pin-${Date.now()}`, {
        type: "basic",
        iconUrl: "icon.png",
        title: "Sign in to pin links",
        message: "Open the StudyTracker extension popup to sign in first.",
      });
      return;
    }
    const res = await saveLinkToCourseHub(store.auth, {
      title: String(title).slice(0, 120),
      url,
      studyField: store.userStudyField || "other",
      subject: store.extTimer?.subject || store.userSubjects?.[0]?.name || "",
    });
    chrome.notifications.create(`st-pin-${Date.now()}`, {
      type: "basic",
      iconUrl: "icon.png",
      title: res.ok ? "Pinned to Course Hub! 📚" : "Could not pin link",
      message: res.ok ? String(title).slice(0, 100) : res.error || "Try again from the popup.",
    });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  cachedProfileSelectCols = null;
  cachedSubjectsSelectCols = null;
  cachedFriendsProfileSelectCols = null;
  await chrome.storage.local.remove([
    "cachedProfileSelectCols",
    "cachedSubjectsSelectCols",
    "cachedFriendsProfileSelectCols",
  ]);
  ensureContextMenus();
  await ensureHeartbeat();
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  await syncNowPlayingFromExtension(false);
});

chrome.runtime.onStartup.addListener(async () => {
  ensureContextMenus();
  await ensureHeartbeat();
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  await syncNowPlayingFromExtension(false);
});

chrome.tabs.onCreated.addListener(async (tab) => {
  try {
    const store = await getStore();
    if (!store.deepFocusEnabled && !store.strictBlockerEnabled) return;
    const targetUrl = tab?.pendingUrl || tab?.url || "";
    if (tab?.id && targetUrl) {
      await maybeBlockDistractingTab(tab.id, targetUrl, store);
    }
  } catch {
    // Ignore tab creation race errors
  }
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const domain = getHostnameFromUrl(tab?.url);
    const nextStore = await flushElapsedTime(domain);
    await recordDistractionSwitchIfNeeded(domain, nextStore);
    await maybeBlockDistractingTab(activeInfo.tabId, tab?.url, nextStore);
    if (nextStore.auth && !getEffectiveTimerStatus(nextStore).active) {
      void maybePromptStudySite(tab?.url);
    }
  } catch {
    await flushElapsedTime(null);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (
    detectMusicSourceFromUrl(tab?.url) &&
    (changeInfo.audible !== undefined ||
      typeof changeInfo.title === "string" ||
      changeInfo.url ||
      changeInfo.status === "complete")
  ) {
    scheduleMusicSync(1500);
  }
  if (!changeInfo.url && changeInfo.status !== "loading" && changeInfo.status !== "complete") {
    return;
  }

  const targetUrl = changeInfo.url || tab?.url || "";
  const storeNow = await getStore();
  if (storeNow.deepFocusEnabled && targetUrl) {
    await maybeBlockDistractingTab(tabId, targetUrl, storeNow);
  }

  if (!tab?.active) return;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  if (!win?.focused) return;
  const domain = getHostnameFromUrl(targetUrl);
  const nextStore = await flushElapsedTime(domain);
  await recordDistractionSwitchIfNeeded(domain, nextStore);
  await maybeBlockDistractingTab(tabId, targetUrl, nextStore);
  if (nextStore.auth && !getEffectiveTimerStatus(nextStore).active) {
    void maybePromptStudySite(targetUrl);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await flushElapsedTime(null);
    return;
  }
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
});

chrome.idle.onStateChanged.addListener(async (newState) => {
  const isIdle = newState !== "active";
  const now = Date.now();
  await chrome.storage.local.set({
    isIdle,
    idleSinceMs: isIdle ? now : 0,
  });
  const domain = isIdle ? null : await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  if (isIdle) {
    await syncTodayToSupabase(false);
  }
});

chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (notificationId === STUDY_PROMPT_NOTIF_ID) {
    chrome.notifications.clear(notificationId);
    if (buttonIndex === 0) {
      const store = await getStore();
      await startExtTimer({
        subject: store.extTimer?.subject || store.userSubjects?.[0]?.name || "Study",
      });
    }
  }
});

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const store = await getStore();
  const key = String(tabId);
  if (store.musicTabs && Object.prototype.hasOwnProperty.call(store.musicTabs, key)) {
    const nextMusicTabs = { ...store.musicTabs };
    delete nextMusicTabs[key];
    await chrome.storage.local.set({ musicTabs: nextMusicTabs });
    await syncNowPlayingFromExtension(false);
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== ALARM_NAME) return;
  const preStore = await getStore();
  const now = Date.now();
  if (
    preStore.isIdle &&
    preStore.idleSinceMs > 0 &&
    preStore.idleAutoPauseMinutes > 0 &&
    preStore.extTimer?.status === "running" &&
    now - preStore.idleSinceMs >= preStore.idleAutoPauseMinutes * 60 * 1000
  ) {
    await pauseExtTimer({ fromIdle: true, pauseAtMs: preStore.idleSinceMs });
  }
  await checkCloudTimerStatus(false);
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  await syncTodayToSupabase(false);
  await syncNowPlayingFromExtension(false);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message?.type === "SET_TIMER_STATUS") {
      const store = await getStore();
      const now = Date.now();
      const prevStatus = getEffectiveTimerStatus(store, now);
      const raw = message.timerStatus || {};
      const nextLocalTimer = {
        active: Boolean(raw.active),
        paused: Boolean(raw.paused),
        subject: typeof raw.subject === "string" && raw.subject ? raw.subject : null,
        timerMode: raw.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
        accumulatedMs: Math.max(0, Number(raw.accumulatedMs) || 0),
        startedAt: typeof raw.startedAt === "number" ? raw.startedAt : null,
        endsAt: typeof raw.endsAt === "number" ? raw.endsAt : null,
        updatedAt: now,
      };

      if (prevStatus.active && !nextLocalTimer.active) {
        await flushElapsedTime(null, { forceCloseAt: now });
        await chrome.storage.local.set({
          localTimer: nextLocalTimer,
          cloudTimer: { active: false, subject: null, startedAt: null },
          timerStoppedLocallyAt: now,
          activeSession: null,
        });
        const stoppedStore = await getStore();
        await updateBadgeAndAlert(stoppedStore, null);
        await syncTodayToSupabase(true);
      } else if (!prevStatus.active && nextLocalTimer.active) {
        await chrome.storage.local.set({
          localTimer: nextLocalTimer,
          timerStoppedLocallyAt: 0,
          activeSession: null,
        });
        const domain = await detectCurrentFocusedDomain();
        const startedStore = await flushElapsedTime(domain);
        try {
          const win = await chrome.windows.getLastFocused({ populate: false });
          if (win?.id) {
            const tabs = await chrome.tabs.query({ active: true, windowId: win.id });
            if (tabs?.[0]?.id && tabs?.[0]?.url) {
              await maybeBlockDistractingTab(tabs[0].id, tabs[0].url, startedStore);
            }
          }
        } catch {
          // Ignore tab lookup errors
        }
      } else {
        await chrome.storage.local.set({ localTimer: nextLocalTimer });
        const refreshed = await getStore();
        await updateBadgeAndAlert(
          refreshed,
          refreshed.activeSession?.domain || null
        );
      }

      const finalStore = await getStore();
      sendResponse({
        ok: true,
        timerStatus: getEffectiveTimerStatus(finalStore),
      });
      return;
    }

    if (message?.type === "GET_STATE") {
      let store = await getStore();
      if (store.auth && !getEffectiveTimerStatus(store).active) {
        await checkCloudTimerStatus(false);
      }
      const domain = await detectCurrentFocusedDomain();
      store = await flushElapsedTime(domain);
      if (
        store.auth &&
        (message.triggerSync || Date.now() - store.lastSyncAt > 15000)
      ) {
        await syncTodayToSupabase(true);
      }
      await syncNowPlayingFromExtension(Boolean(message.triggerSync));
      store = await getStore();
      const summary = buildTodaySummary(store);
      sendResponse({
        ok: true,
        dashboardUrl: CONFIG.DASHBOARD_URL,
        auth: store.auth
          ? { email: store.auth.email, userId: store.auth.userId }
          : null,
        lastSyncAt: store.lastSyncAt,
        lastSyncError: store.lastSyncError,
        activeDomain: domain,
        timerStatus: getEffectiveTimerStatus(store),
        extTimer: store.extTimer,
        userSubjects: store.userSubjects,
        userStudyField: store.userStudyField,
        ytFocusMode: store.ytFocusMode,
        idleAutoPauseMinutes: store.idleAutoPauseMinutes,
        studyPromptEnabled: store.studyPromptEnabled,
        cleanDeskEnabled: store.cleanDeskEnabled,
        allowMusicInDeepFocus: store.allowMusicInDeepFocus !== false,
        floatingTimerEnabled: store.floatingTimerEnabled !== false,
        autoStartStudySites: Boolean(store.autoStartStudySites),
        customWhitelist: store.customWhitelist || [],
        parkedTabs: store.parkedTabs,
        strictBlockerEnabled: Boolean(store.strictBlockerEnabled),
        deepFocusEnabled: Boolean(store.deepFocusEnabled),
        distractionSwitchCount: Number(store.distractionSwitchCount) || 0,
        lastDistractionSwitchAt: Number(store.lastDistractionSwitchAt) || 0,
        isPro: Boolean(store.isPro),
        nowPlaying: store.currentNowPlaying,
        shareListening: store.shareListening !== false,
        lastNowPlayingError: store.lastNowPlayingError || "",
        summary,
      });
      return;
    }

    if (message?.type === "TIMER_START") {
      const result = await startExtTimer({
        subject: message.subject,
        timerMode: message.timerMode,
        focusMinutes: message.focusMinutes,
      });
      sendResponse(result);
      return;
    }

    if (message?.type === "TIMER_PAUSE") {
      const result = await pauseExtTimer();
      sendResponse(result);
      return;
    }

    if (message?.type === "PAUSE_WEB_TIMER") {
      const result = await pauseExtTimer();
      sendResponse(result);
      return;
    }

    if (message?.type === "TIMER_FINISH") {
      const result = await finishExtTimer();
      sendResponse(result);
      return;
    }

    if (message?.type === "OPEN_TIMER_TAB") {
      try {
        const tabs = await chrome.tabs.query({});
        const match = tabs.find((tab) => {
          const url = String(tab.url || "").toLowerCase();
          return (
            url.includes("studyingtracker.com/timer") ||
            url.includes("studytracker-e2vs.vercel.app/timer") ||
            url.includes("localhost:3000/timer")
          );
        });
        if (match && match.id) {
          await chrome.tabs.update(match.id, { active: true });
          if (match.windowId) {
            await chrome.windows.update(match.windowId, { focused: true });
          }
        } else {
          const timerUrl = (CONFIG.DASHBOARD_URL || "https://studyingtracker.com/dashboard").replace(
            /\/dashboard\/?$/,
            "/timer"
          );
          await chrome.tabs.create({ url: timerUrl });
        }
        sendResponse({ ok: true });
      } catch {
        sendResponse({ ok: false });
      }
      return;
    }

    if (message?.type === "PIN_YOUTUBE_TIMESTAMP") {
      const store = await getStore();
      if (!store.auth) {
        sendResponse({ ok: false, error: "Sign in first to pin lecture timestamps." });
        return;
      }
      const subject =
        store.extTimer?.subject || store.localTimer?.subject || "Lectures";
      const result = await saveLinkToCourseHub(store.auth, {
        title: message.title || "YouTube Lecture",
        url: message.url || "",
        subject,
        description: `Pinned lecture timestamp at ${message.timestampLabel || "00:00"}`,
      });
      if (result.ok) {
        try {
          chrome.notifications.create(`st_yt_pin_${Date.now()}`, {
            type: "basic",
            iconUrl: "icon.png",
            title: "Pinned to Course Hub",
            message: `${message.title || "Lecture"} saved with timestamp.`,
          });
        } catch {
          // Ignore notification errors
        }
      }
      sendResponse(result);
      return;
    }

    if (message?.type === "TIMER_RESET") {
      const result = await resetExtTimer();
      sendResponse(result);
      return;
    }

    if (message?.type === "GET_LIVE_FRIENDS") {
      const store = await getStore();
      if (!store.auth) {
        sendResponse({ ok: false, error: "Sign in to see live friends.", friends: [] });
        return;
      }
      const result = await fetchLiveFriends(store.auth);
      sendResponse(result);
      return;
    }

    if (message?.type === "SAVE_COURSE_RESOURCE") {
      const store = await getStore();
      if (!store.auth) {
        sendResponse({ ok: false, error: "Sign in first to save links." });
        return;
      }
      const result = await saveLinkToCourseHub(store.auth, message.resource || {});
      sendResponse(result);
      return;
    }

    if (message?.type === "SET_EXTENSION_PREFS") {
      const prefs = message.prefs || {};
      const patch = {};
      if (prefs.ytFocusMode === "timer" || prefs.ytFocusMode === "always" || prefs.ytFocusMode === "off") {
        patch.ytFocusMode = prefs.ytFocusMode;
      }
      if (typeof prefs.idleAutoPauseMinutes === "number" && Number.isFinite(prefs.idleAutoPauseMinutes)) {
        patch.idleAutoPauseMinutes = Math.max(0, Math.min(60, Math.floor(prefs.idleAutoPauseMinutes)));
      }
      if (typeof prefs.studyPromptEnabled === "boolean") {
        patch.studyPromptEnabled = prefs.studyPromptEnabled;
      }
      if (typeof prefs.cleanDeskEnabled === "boolean") {
        patch.cleanDeskEnabled = prefs.cleanDeskEnabled;
      }
      if (typeof prefs.allowMusicInDeepFocus === "boolean") {
        patch.allowMusicInDeepFocus = prefs.allowMusicInDeepFocus;
      }
      if (typeof prefs.floatingTimerEnabled === "boolean") {
        patch.floatingTimerEnabled = prefs.floatingTimerEnabled;
      }
      if (typeof prefs.autoStartStudySites === "boolean") {
        patch.autoStartStudySites = prefs.autoStartStudySites;
      }
      if (Array.isArray(prefs.customWhitelist)) {
        patch.customWhitelist = prefs.customWhitelist
          .map((d) => String(d || "").toLowerCase().trim().replace(/^www\./, ""))
          .filter(Boolean)
          .slice(0, 40);
      }
      if (Object.keys(patch).length > 0) {
        await chrome.storage.local.set(patch);
      }
      const updatedStore = await getStore();
      sendResponse({
        ok: true,
        ytFocusMode: updatedStore.ytFocusMode,
        idleAutoPauseMinutes: updatedStore.idleAutoPauseMinutes,
        studyPromptEnabled: updatedStore.studyPromptEnabled,
        cleanDeskEnabled: updatedStore.cleanDeskEnabled,
        allowMusicInDeepFocus: updatedStore.allowMusicInDeepFocus !== false,
        floatingTimerEnabled: updatedStore.floatingTimerEnabled !== false,
        autoStartStudySites: Boolean(updatedStore.autoStartStudySites),
        customWhitelist: updatedStore.customWhitelist || [],
      });
      return;
    }

    if (message?.type === "PARK_DISTRACTING_TABS") {
      const result = await parkDistractingTabs();
      sendResponse({ ok: true, ...result });
      return;
    }

    if (message?.type === "RESTORE_PARKED_TABS") {
      const result = await restoreParkedTabs(message.id || null);
      sendResponse({ ok: true, ...result });
      return;
    }

    if (message?.type === "CLEAR_PARKED_TABS") {
      await chrome.storage.local.set({ parkedTabs: [] });
      sendResponse({ ok: true, parkedTabs: [] });
      return;
    }

    if (message?.type === "SIGN_IN") {
      const { email, password } = message;
      if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_ANON_KEY) {
        sendResponse({ ok: false, error: "Extension config missing." });
        return;
      }
      const res = await fetch(
        `${CONFIG.SUPABASE_URL}/auth/v1/token?grant_type=password`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: CONFIG.SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ email, password }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.access_token) {
        sendResponse({
          ok: false,
          error:
            json.error_description || json.msg || "Invalid email or password.",
        });
        return;
      }
      const auth = {
        accessToken: json.access_token,
        refreshToken: json.refresh_token,
        expiresAt: Date.now() + (Number(json.expires_in) || 3600) * 1000,
        userId: json.user?.id,
        email: json.user?.email || email,
      };
      await chrome.storage.local.set({ auth, lastSyncError: "" });
      await checkCloudTimerStatus(true);
      const activeDomain = await detectCurrentFocusedDomain();
      await flushElapsedTime(activeDomain);
      const syncResult = await syncTodayToSupabase(true);
      await syncNowPlayingFromExtension(true);
      sendResponse({ ok: true, syncResult });
      return;
    }

    if (message?.type === "SIGN_OUT") {
      await chrome.storage.local.remove([
        "auth",
        "lastSyncError",
        "lastSyncAt",
        "cloudTimer",
        "lastCloudCheckAt",
        "isPro",
        "strictBlockerEnabled",
        "shareListening",
        "musicTabs",
        "lastNowPlayingSync",
        "currentNowPlaying",
        "lastNowPlayingError",
        "extTimer",
        "userSubjects",
        "userStudyField",
        "idleSinceMs",
      ]);
      await chrome.action.setBadgeText({ text: "" }).catch(() => {});
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === "NOW_PLAYING_UPDATE") {
      const tabKey = String(_sender?.tab?.id ?? "unknown");
      const store = await getStore();
      const nextMusicTabs = { ...(store.musicTabs || {}) };
      const source = VALID_MUSIC_SOURCES.has(message.source)
        ? message.source
        : null;

      if (message.playing && source && message.title) {
        nextMusicTabs[tabKey] = {
          playing: true,
          title: String(message.title).trim().slice(0, 160),
          artist: String(message.artist || "").trim().slice(0, 160),
          source,
          fromDom: true,
          tabTitleAtReport: String(_sender?.tab?.title || ""),
          receivedAt: Date.now(),
        };
      } else {
        delete nextMusicTabs[tabKey];
      }

      await chrome.storage.local.set({ musicTabs: nextMusicTabs });
      await syncNowPlayingFromExtension(false);
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === "SYNC_NOW") {
      await checkCloudTimerStatus(true);
      const domain = await detectCurrentFocusedDomain();
      await flushElapsedTime(domain);
      const result = await syncTodayToSupabase(true);
      await syncNowPlayingFromExtension(true);
      sendResponse(result);
      return;
    }

    if (message?.type === "SET_CATEGORY") {
      const store = await getStore();
      if (!store.isPro) {
        sendResponse({ ok: false, error: "StudyTracker Pro required." });
        return;
      }
      const nextOverrides = {
        ...store.overrides,
        [String(message.domain || "").toLowerCase()]: message.category,
      };
      await chrome.storage.local.set({ overrides: nextOverrides });
      const updatedStore = { ...store, overrides: nextOverrides };
      const summary = await updateBadgeAndAlert(
        updatedStore,
        updatedStore.activeSession?.domain || null
      );
      await syncTodayToSupabase(true);
      sendResponse({ ok: true, summary });
      return;
    }

    if (message?.type === "SET_OVERRIDES") {
      const store = await getStore();
      const rawOverrides =
        message.overrides && typeof message.overrides === "object"
          ? message.overrides
          : {};
      const nextOverrides = {};
      for (const [rawKey, val] of Object.entries(rawOverrides)) {
        const cleanKey = String(rawKey || "")
          .toLowerCase()
          .trim()
          .replace(/^www\./, "");
        if (
          cleanKey &&
          (val === "distracting" || val === "study" || val === "neutral")
        ) {
          nextOverrides[cleanKey] = val;
        }
      }
      await chrome.storage.local.set({ overrides: nextOverrides });
      const updatedStore = { ...store, overrides: nextOverrides };
      const summary = await updateBadgeAndAlert(
        updatedStore,
        updatedStore.activeSession?.domain || null
      );
      if (store.isPro) {
        await syncTodayToSupabase(true);
      }
      sendResponse({ ok: true, summary });
      return;
    }

    if (message?.type === "SET_DEEP_FOCUS") {
      const wantEnabled = Boolean(message.enabled);
      await chrome.storage.local.set({ deepFocusEnabled: wantEnabled });
      const updatedStore = await getStore();
      let blockedCount = 0;
      if (wantEnabled) {
        blockedCount = await enforceDeepFocusOnAllOpenTabs(updatedStore);
      }
      await updateBadgeAndAlert(updatedStore, updatedStore.activeSession?.domain || null);
      if (updatedStore.auth) {
        void pushDeepFocusToCloud(updatedStore.auth, wantEnabled);
      }
      sendResponse({
        ok: true,
        deepFocusEnabled: wantEnabled,
        blockedCount,
      });
      return;
    }

    if (message?.type === "SET_STRICT_BLOCKER") {
      const store = await getStore();
      const wantEnabled = Boolean(message.enabled);
      if (wantEnabled && !store.isPro) {
        sendResponse({
          ok: false,
          error: "Strict Distraction Blocker requires StudyTracker Pro.",
        });
        return;
      }
      await chrome.storage.local.set({ strictBlockerEnabled: wantEnabled });
      sendResponse({ ok: true, strictBlockerEnabled: wantEnabled });
      return;
    }

    if (message?.type === "SNOOZE_STRICT_BLOCKER") {
      await chrome.storage.local.set({
        strictSnoozeUntil: Date.now() + 5 * 60 * 1000,
      });
      sendResponse({ ok: true });
      return;
    }

    if (message?.type === "GET_UNBLOCK_PASS_STATUS") {
      const store = await getStore();
      const todayKey = getTodayDateKey();
      const used = store.unblockPassDateKey === todayKey ? store.unblockPassesUsedToday : 0;
      const remaining = Math.max(0, MAX_UNBLOCK_PASSES_PER_DAY - used);
      sendResponse({ ok: true, usedToday: used, remainingToday: remaining, limit: MAX_UNBLOCK_PASSES_PER_DAY });
      return;
    }

    if (message?.type === "USE_UNBLOCK_PASS") {
      const store = await getStore();
      const now = Date.now();
      const todayKey = getTodayDateKey();
      const used = store.unblockPassDateKey === todayKey ? store.unblockPassesUsedToday : 0;
      if (used >= MAX_UNBLOCK_PASSES_PER_DAY) {
        sendResponse({ ok: false, remainingToday: 0, error: "Daily unblock pass limit reached (2/day)." });
        return;
      }
      const domain = String(message.domain || "").toLowerCase().trim().replace(/^www\./, "");
      const expiresAt = now + UNBLOCK_PASS_DURATION_MS;
      const nextByDomain = { ...(store.unblockPassesByDomain || {}), ...(domain ? { [domain]: expiresAt } : {}) };
      const nextUsed = used + 1;
      const nextSwitches = (Number(store.distractionSwitchCount) || 0) + 1;
      await chrome.storage.local.set({
        unblockPassDateKey: todayKey,
        unblockPassesUsedToday: nextUsed,
        unblockPassesByDomain: nextByDomain,
        distractionSwitchCount: nextSwitches,
        lastDistractionSwitchAt: now,
      });
      sendResponse({
        ok: true,
        remainingToday: Math.max(0, MAX_UNBLOCK_PASSES_PER_DAY - nextUsed),
        expiresAt,
      });
      return;
    }

    sendResponse({ ok: false, error: "Unknown command" });
  })();

  return true;
});
