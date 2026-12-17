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
const MAX_TICK_SECONDS = 300;
const SYNC_INTERVAL_MS = 30 * 1000;
const CLOUD_TIMER_CHECK_INTERVAL_MS = 15 * 1000;
const WARNING_COOLDOWN_MS = 15 * 60 * 1000;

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

async function getStore() {
  const data = await chrome.storage.local.get([
    "dailyUsage",
    "overrides",
    "activeSession",
    "auth",
    "studyMeta",
    "lastSyncAt",
    "lastSyncError",
    "lastWarningAt",
    "isIdle",
    "localTimer",
    "cloudTimer",
    "timerStoppedLocallyAt",
    "lastCloudCheckAt",
    "strictBlockerEnabled",
    "strictSnoozeUntil",
    "isPro",
    "shareListening",
    "musicTabs",
    "lastNowPlayingSync",
    "currentNowPlaying",
    "lastNowPlayingError",
  ]);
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
    localTimer: data.localTimer || null,
    cloudTimer: data.cloudTimer || null,
    timerStoppedLocallyAt: data.timerStoppedLocallyAt || 0,
    lastCloudCheckAt: data.lastCloudCheckAt || 0,
    strictBlockerEnabled: Boolean(data.strictBlockerEnabled),
    strictSnoozeUntil: Number(data.strictSnoozeUntil) || 0,
    isPro: Boolean(data.isPro),
    shareListening: data.shareListening !== false,
    musicTabs:
      data.musicTabs && typeof data.musicTabs === "object" ? data.musicTabs : {},
    lastNowPlayingSync: data.lastNowPlayingSync || null,
    currentNowPlaying: data.currentNowPlaying || null,
    lastNowPlayingError: data.lastNowPlayingError || "",
  };
}

function getEffectiveTimerStatus(store, now = Date.now()) {
  const local = store.localTimer;
  if (local && local.active && (!local.endsAt || now < local.endsAt)) {
    return {
      active: true,
      subject: local.subject || null,
      source: "local",
      endsAt: local.endsAt || null,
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
    return {
      active: true,
      subject: cloud.subject || null,
      source: "cloud",
      endsAt: null,
    };
  }

  return {
    active: false,
    subject: null,
    source: "none",
    endsAt: null,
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
  if (!store.isPro) {
    try {
      await chrome.action.setBadgeText({ text: "" });
      await chrome.action.setTitle({
        title: "StudyTracker — Screen Time Guard (Pro)",
      });
    } catch {
      // Ignore badge update errors
    }
    return summary;
  }

  const timerStatus = getEffectiveTimerStatus(store);

  if (!timerStatus.active) {
    try {
      await chrome.action.setBadgeText({ text: "" });
      await chrome.action.setTitle({
        title: "StudyTracker — Standby (Start Focus Timer to track)",
      });
    } catch {
      // Ignore badge update errors
    }
    return summary;
  }

  try {
    await chrome.action.setBadgeBackgroundColor({ color: summary.risk.color });
    const compact = formatCompactBadge(
      summary.distractingSeconds || summary.totalSeconds
    );
    await chrome.action.setBadgeText({ text: compact || "ON" });
    await chrome.action.setTitle({
      title: `StudyTracker — Tracking (${timerStatus.subject || "Focus"})`,
    });
  } catch {
    // Ignore badge update errors
  }

  const now = Date.now();
  const isRiskyLevel =
    summary.risk.level === "danger" || summary.risk.level === "critical";
  const onDistractingSite =
    activeDomain &&
    classifyDomain(activeDomain, store.overrides) === "distracting";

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
    await chrome.storage.local.remove("auth");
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
  return refreshed;
}

async function fetchProfileRow(auth) {
  const headers = {
    apikey: CONFIG.SUPABASE_ANON_KEY,
    Authorization: `Bearer ${auth.accessToken}`,
  };
  const encodedId = encodeURIComponent(auth.userId);
  let res = await fetch(
    `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at,share_listening&user_id=eq.${encodedId}`,
    { headers }
  );

  if (!res.ok && res.status === 400) {
    res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=daily_goal_minutes,studying_subject,studying_started_at,plan,is_comped,premium_expires_at&user_id=eq.${encodedId}`,
      { headers }
    );
  }

  if (!res.ok && res.status === 400) {
    res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=daily_goal_minutes,studying_subject,studying_started_at&user_id=eq.${encodedId}`,
      { headers }
    );
  }

  if (!res.ok && res.status === 400) {
    res = await fetch(
      `${CONFIG.SUPABASE_URL}/rest/v1/profiles?select=daily_goal_minutes&user_id=eq.${encodedId}`,
      { headers }
    );
  }

  if (!res.ok) return null;
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}

const VALID_MUSIC_SOURCES = new Set(["spotify", "youtube_music", "soundcloud"]);
const MUSIC_HEARTBEAT_MS = 2 * 60 * 1000;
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

  const auth = await ensureValidAccessToken(store.auth);
  if (!auth) return;

  const encodedId = encodeURIComponent(auth.userId);
  try {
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
      await chrome.storage.local.set({
        lastNowPlayingSync: { sig: nextSig, syncedAt: now },
        lastNowPlayingError: "",
      });
    } else {
      const errText = await res.text().catch(() => "");
      await chrome.storage.local.set({
        lastNowPlayingError: errText
          ? errText.slice(0, 140)
          : `NowPlaying sync failed (${res.status})`,
      });
    }
  } catch {
    await chrome.storage.local.set({
      lastNowPlayingError: "Network error syncing music status.",
    });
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

async function maybeBlockDistractingTab(tabId, url, store) {
  if (!tabId || !url || !store) return false;
  if (!store.strictBlockerEnabled || !store.isPro) return false;
  const now = Date.now();
  if (now < (store.strictSnoozeUntil || 0)) return false;
  const timerStatus = getEffectiveTimerStatus(store, now);
  if (!timerStatus.active) return false;

  const domain = getHostnameFromUrl(url);
  if (!domain) return false;
  if (classifyDomain(domain, store.overrides) !== "distracting") return false;

  const timerUrl = (CONFIG.DASHBOARD_URL || "https://studyingtracker.com/dashboard").replace(
    /\/dashboard\/?$/,
    "/timer"
  );
  const blockedPage = chrome.runtime.getURL(
    `blocked.html?domain=${encodeURIComponent(domain)}&subject=${encodeURIComponent(
      timerStatus.subject || "Focus Timer"
    )}&timerUrl=${encodeURIComponent(timerUrl)}`
  );

  try {
    await chrome.tabs.update(tabId, { url: blockedPage });
    return true;
  } catch {
    return false;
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
  const store = await getStore();
  if (!store.auth) return false;

  const now = Date.now();
  if (
    !force &&
    now - (store.lastCloudCheckAt || 0) < CLOUD_TIMER_CHECK_INTERVAL_MS
  ) {
    return false;
  }

  const auth = await ensureValidAccessToken(store.auth);
  if (!auth) return false;

  try {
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

    const patch = {
      lastCloudCheckAt: now,
      isPro: isProfilePro(profileRow),
      ...(Object.prototype.hasOwnProperty.call(profileRow, "share_listening")
        ? { shareListening: profileRow.share_listening !== false }
        : {}),
    };
    if (cloudTimerUpdate) {
      patch.cloudTimer = cloudTimerUpdate;
    }
    await chrome.storage.local.set(patch);

    const nextStore = await getStore();
    const nextActive = getEffectiveTimerStatus(nextStore, now).active;
    if (prevActive !== nextActive) {
      const domain = nextActive ? await detectCurrentFocusedDomain() : null;
      await flushElapsedTime(domain);
    }
    return true;
  } catch {
    return false;
  }
}

async function syncTodayToSupabase(force = false) {
  const store = await getStore();
  if (!store.auth) return { ok: false, error: "Not signed in" };
  if (!force && Date.now() - store.lastSyncAt < SYNC_INTERVAL_MS) {
    return { ok: true, skipped: true };
  }

  const auth = await ensureValidAccessToken(store.auth);
  if (!auth) {
    const errMsg = "Session expired — please sign in again.";
    await chrome.storage.local.set({ lastSyncError: errMsg });
    return { ok: false, error: errMsg };
  }

  const summary = buildTodaySummary(store);

  try {
    // 1. Pull today's study sessions + profile (goal & cross-device timer status)
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const [sessionsRes, profileRow] = await Promise.all([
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
    ]);

    let studySecondsToday = store.studyMeta.studySecondsToday || 0;
    if (sessionsRes.ok) {
      const sRows = await sessionsRes.json();
      if (Array.isArray(sRows)) {
        studySecondsToday = sRows.reduce(
          (sum, r) => sum + (Number(r.duration) || 0),
          0
        );
      }
    }

    const now = Date.now();
    const { dailyGoalSeconds, cloudTimerUpdate } = applyProfileToCloudTimer(
      store,
      profileRow,
      now
    );

    const resolvedIsPro = isProfilePro(profileRow);
    const metaPatch = {
      studyMeta: {
        dateKey: summary.dateKey,
        studySecondsToday,
        dailyGoalSeconds,
      },
      lastCloudCheckAt: now,
      isPro: resolvedIsPro,
    };
    if (cloudTimerUpdate) {
      metaPatch.cloudTimer = cloudTimerUpdate;
    }
    await chrome.storage.local.set(metaPatch);

    // 2. Push today's browser usage row to screen_time_logs (Pro only, skip empty writes unless forced)
    if (resolvedIsPro && (summary.totalSeconds > 0 || force)) {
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
    const errMsg = "Network error while syncing.";
    await chrome.storage.local.set({ lastSyncError: errMsg });
    return { ok: false, error: errMsg };
  }
}

async function ensureHeartbeat() {
  chrome.idle.setDetectionInterval(60);
  const existing = await chrome.alarms.get(ALARM_NAME);
  if (!existing) {
    try {
      chrome.alarms.create(ALARM_NAME, { periodInMinutes: 0.5 });
    } catch {
      chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
    }
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await ensureHeartbeat();
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  await syncNowPlayingFromExtension(false);
});

chrome.runtime.onStartup.addListener(async () => {
  await ensureHeartbeat();
  const domain = await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  await syncNowPlayingFromExtension(false);
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    const domain = getHostnameFromUrl(tab?.url);
    const nextStore = await flushElapsedTime(domain);
    await maybeBlockDistractingTab(activeInfo.tabId, tab?.url, nextStore);
    if (nextStore.auth && !getEffectiveTimerStatus(nextStore).active) {
      void checkCloudTimerStatus(false);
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
    void syncNowPlayingFromExtension(false);
  }
  if (!changeInfo.url && changeInfo.status !== "complete") return;
  if (!tab?.active) return;
  const win = await chrome.windows.get(tab.windowId).catch(() => null);
  if (!win?.focused) return;
  const nextStore = await flushElapsedTime(getHostnameFromUrl(tab.url));
  await maybeBlockDistractingTab(tabId, tab.url, nextStore);
  if (nextStore.auth && !getEffectiveTimerStatus(nextStore).active) {
    void checkCloudTimerStatus(false);
  }
});

chrome.windows.onFocusChanged.addListener(async (windowId) => {
  if (windowId === chrome.windows.WINDOW_ID_NONE) {
    await flushElapsedTime(null);
    return;
  }
  const domain = await detectCurrentFocusedDomain();
  const nextStore = await flushElapsedTime(domain);
  if (nextStore.auth && !getEffectiveTimerStatus(nextStore).active) {
    void checkCloudTimerStatus(false);
  }
});

chrome.idle.onStateChanged.addListener(async (newState) => {
  const isIdle = newState !== "active";
  await chrome.storage.local.set({ isIdle });
  const domain = isIdle ? null : await detectCurrentFocusedDomain();
  await flushElapsedTime(domain);
  if (isIdle) {
    await syncTodayToSupabase(true);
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
        subject: typeof raw.subject === "string" && raw.subject ? raw.subject : null,
        timerMode: raw.timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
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
        strictBlockerEnabled: Boolean(store.strictBlockerEnabled),
        isPro: Boolean(store.isPro),
        nowPlaying: store.currentNowPlaying,
        shareListening: store.shareListening !== false,
        lastNowPlayingError: store.lastNowPlayingError || "",
        summary,
      });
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
      ]);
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

    sendResponse({ ok: false, error: "Unknown command" });
  })();

  return true;
});
