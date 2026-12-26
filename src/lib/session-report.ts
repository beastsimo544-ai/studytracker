import {
  isAndroidNative,
  syncAndroidUsageToSupabase,
} from "@/lib/android-screen-time";
import { computeSessionFocusScore } from "@/lib/focus-score";
import type { NextNameplateHint } from "@/lib/nameplate-effects";
import {
  getTodayLocalDateKey,
  loadCategoryOverrides,
  recomputeTotalsWithOverrides,
  type ScreenTimeLogRow,
  type ScreenTimeSource,
  type TrackedAppEntry,
} from "@/lib/screen-time";
import { supabase } from "@/lib/supabase";
import { getStudyDayStartDate } from "@/lib/study-day";
import { computeSessionTimeRange } from "@/lib/session-time-range";

export { computeSessionFocusScore, getStudyDayStartDate };

const BASELINE_STORAGE_KEY = "studytracker_session_baseline_v1";

export type ScreenTimeBaseline = {
  capturedAt: number;
  dateKey: string;
  totalDistractingSeconds: number;
  appSecondsByKey: Record<string, number>;
  appMetaByKey: Record<string, { id: string; name: string; source: ScreenTimeSource }>;
  hasTrackingSource: boolean;
};

export type SessionDistractionApp = {
  id: string;
  name: string;
  seconds: number;
  source: ScreenTimeSource;
};

export type SessionGrade = {
  code: string;
  label: string;
  accentColor: string;
  badgeClass: string;
  ringColor: string;
  summaryLine: string;
};

export type SessionReportData = {
  subject: string;
  subjectColor: string;
  durationSeconds: number;
  mode: "stopwatch" | "pomodoro" | "focus";
  pomodoroMinutes?: number;
  note: string | null;
  startedAtIso?: string;
  completedAtIso: string;
  dayFirstStartIso?: string | null;
  dayLastFinishIso?: string | null;
  sessionsTodayCount: number;
  todayStudySeconds: number;
  beforeSessionStudySeconds: number;
  dailyGoalSeconds: number;
  goalPercentBefore: number;
  goalPercentAfter: number;
  goalDeltaPercent: number;
  remainingGoalSeconds: number;
  overGoalSeconds: number;
  distractionTracked: boolean;
  sessionDistractingSeconds: number;
  todayDistractingSeconds: number;
  pureFocusSeconds: number;
  focusPurityPercent: number;
  topDistractions: SessionDistractionApp[];
  grade: SessionGrade;
  focusScore?: number;
  longestBlockMinutes?: number;
  earlySwitches?: number;
  plannedBreaks?: number;
  weightedMinutes?: number;
  blockDurationsSeconds?: number[];
  nextNameplateHint?: NextNameplateHint | null;
  pauseCount?: number | null;
  avgPausesPerSession?: number | null;
  isPomodoroBreakNext: boolean;
  breakMinutes: number;
  sessionId?: number | null;
  personalRecords?: Array<{ icon: string; title: string; detail: string }>;
  queuedOffline?: boolean;
};

export function formatReportDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;

  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }

  if (minutes < 10 && secs > 0) {
    return `${minutes}m ${secs}s`;
  }

  return `${minutes}m`;
}

export function formatCompactTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return "";
  return parsed.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function computeSessionGrade(
  focusPurityPercent: number,
  distractionTracked: boolean
): SessionGrade {
  if (!distractionTracked) {
    return {
      code: "LOG",
      label: "Session Logged",
      accentColor: "#10b981",
      badgeClass:
        "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
      ringColor: "#10b981",
      summaryLine:
        "Study block saved cleanly. Connect Screen Time Guard to score distraction purity automatically.",
    };
  }

  if (focusPurityPercent >= 95) {
    return {
      code: "S+",
      label: "Deep Flow",
      accentColor: "#10b981",
      badgeClass:
        "border-emerald-400/45 bg-emerald-500/15 text-emerald-300",
      ringColor: "#10b981",
      summaryLine:
        "Elite focus discipline. Nearly zero distraction broke into this session.",
    };
  }

  if (focusPurityPercent >= 85) {
    return {
      code: "A",
      label: "Locked In",
      accentColor: "#34d399",
      badgeClass:
        "border-emerald-500/35 bg-emerald-500/12 text-emerald-300",
      ringColor: "#34d399",
      summaryLine:
        "Strong lock-in. Distractions stayed tiny compared to your study time.",
    };
  }

  if (focusPurityPercent >= 70) {
    return {
      code: "B",
      label: "Solid Focus",
      accentColor: "#38bdf8",
      badgeClass: "border-sky-400/40 bg-sky-500/15 text-sky-300",
      ringColor: "#38bdf8",
      summaryLine:
        "Good momentum overall, with a few brief context switches along the way.",
    };
  }

  if (focusPurityPercent >= 50) {
    return {
      code: "C",
      label: "Mixed Focus",
      accentColor: "#fbbf24",
      badgeClass: "border-amber-400/40 bg-amber-500/15 text-amber-300",
      ringColor: "#fbbf24",
      summaryLine:
        "Noticeable distraction drift. Try Focus Mode or silencing notifications next block.",
    };
  }

  return {
    code: "D",
    label: "High Drift",
    accentColor: "#fb7185",
    badgeClass: "border-rose-500/45 bg-rose-500/15 text-rose-300",
    ringColor: "#fb7185",
    summaryLine:
      "Heavy off-task screen time cut into this block. Reset with a shorter 25m sprint.",
  };
}

export function saveSessionBaseline(baseline: ScreenTimeBaseline): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      BASELINE_STORAGE_KEY,
      JSON.stringify(baseline)
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSessionBaseline(): ScreenTimeBaseline | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(BASELINE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ScreenTimeBaseline>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.dateKey !== "string" ||
      typeof parsed.totalDistractingSeconds !== "number"
    ) {
      return null;
    }
    return {
      capturedAt:
        typeof parsed.capturedAt === "number" ? parsed.capturedAt : Date.now(),
      dateKey: parsed.dateKey,
      totalDistractingSeconds: Math.max(0, parsed.totalDistractingSeconds),
      appSecondsByKey:
        parsed.appSecondsByKey && typeof parsed.appSecondsByKey === "object"
          ? parsed.appSecondsByKey
          : {},
      appMetaByKey:
        parsed.appMetaByKey && typeof parsed.appMetaByKey === "object"
          ? parsed.appMetaByKey
          : {},
      hasTrackingSource: Boolean(parsed.hasTrackingSource),
    };
  } catch {
    return null;
  }
}

export function clearSessionBaseline(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(BASELINE_STORAGE_KEY);
  } catch {
    // Ignore storage quota errors
  }
}

function sumSeconds(apps: TrackedAppEntry[]): number {
  return apps.reduce((sum, item) => sum + (Number(item.seconds) || 0), 0);
}

function isLogFromToday(row: ScreenTimeLogRow, todayKey: string): boolean {
  if (row.log_date === todayKey) return true;
  if (row.updated_at) {
    const parsed = new Date(row.updated_at);
    if (!Number.isNaN(parsed.getTime())) {
      return getTodayLocalDateKey(parsed) === todayKey;
    }
  }
  return false;
}

export async function captureScreenTimeSnapshot(
  userId: string | null,
  liveExtApps: TrackedAppEntry[] = []
): Promise<ScreenTimeBaseline> {
  const now = Date.now();
  const todayKey = getTodayLocalDateKey(new Date(now));
  const overrides = loadCategoryOverrides();

  let androidApps: TrackedAppEntry[] = [];
  let desktopApps: TrackedAppEntry[] = [];
  let dbExtApps: TrackedAppEntry[] = [];
  let hasAndroidSource = false;
  let hasDbRow = false;

  if (userId) {
    if (isAndroidNative()) {
      try {
        const androidRes = await syncAndroidUsageToSupabase(userId);
        if (androidRes.granted) {
          hasAndroidSource = true;
          androidApps = androidRes.apps;
        }
      } catch {
        // Ignore native screen-time read errors
      }
    }

    try {
      const { data, error } = await supabase
        .from("screen_time_logs")
        .select(
          "source, log_date, total_seconds, distracting_seconds, study_seconds, apps, updated_at"
        )
        .eq("user_id", userId)
        .order("updated_at", { ascending: false })
        .limit(8);

      if (!error && Array.isArray(data)) {
        const todayRows = (data as ScreenTimeLogRow[]).filter((row) =>
          isLogFromToday(row, todayKey)
        );
        if (todayRows.length > 0) {
          hasDbRow = true;
        }

        const extRow = todayRows.find((r) => r.source === "extension");
        const andRow = todayRows.find((r) => r.source === "android");
        const deskRow = todayRows.find((r) => r.source === "desktop");

        if (extRow && Array.isArray(extRow.apps)) {
          dbExtApps = extRow.apps.map((app) => ({
            ...app,
            source: "extension" as const,
          }));
        }

        if (deskRow && Array.isArray(deskRow.apps)) {
          desktopApps = deskRow.apps.map((app) => ({
            ...app,
            source: "desktop" as const,
          }));
        }

        if (!isAndroidNative() && andRow && Array.isArray(andRow.apps)) {
          androidApps = andRow.apps.map((app) => ({
            ...app,
            source: "android" as const,
          }));
        }
      }
    } catch {
      // Ignore screen_time_logs errors when table is missing
    }
  }

  const normalizedLiveExt = liveExtApps.map((app) => ({
    ...app,
    source: "extension" as const,
  }));

  const effectiveExtApps =
    normalizedLiveExt.length > 0 &&
    sumSeconds(normalizedLiveExt) >= sumSeconds(dbExtApps)
      ? normalizedLiveExt
      : dbExtApps;

  const combined = recomputeTotalsWithOverrides(
    [...androidApps, ...desktopApps, ...effectiveExtApps],
    overrides
  );

  const appSecondsByKey: Record<string, number> = {};
  const appMetaByKey: Record<
    string,
    { id: string; name: string; source: ScreenTimeSource }
  > = {};

  for (const app of combined.apps) {
    if (app.category !== "distracting" || app.seconds <= 0) continue;
    const key = `${app.source}:${app.id.toLowerCase()}`;
    appSecondsByKey[key] = (appSecondsByKey[key] ?? 0) + app.seconds;
    appMetaByKey[key] = {
      id: app.id,
      name: app.name,
      source: app.source,
    };
  }

  const hasTrackingSource =
    hasAndroidSource ||
    hasDbRow ||
    normalizedLiveExt.length > 0 ||
    combined.apps.length > 0;

  return {
    capturedAt: now,
    dateKey: todayKey,
    totalDistractingSeconds: combined.distractingSeconds,
    appSecondsByKey,
    appMetaByKey,
    hasTrackingSource,
  };
}

export async function buildSessionReport({
  userId,
  subject,
  subjectColor,
  durationSeconds,
  mode,
  pomodoroMinutes,
  note,
  baseline,
  liveExtApps = [],
  isPomodoroBreakNext = false,
  breakMinutes = 5,
  trackDistractions = true,
  sessionCreatedAtIso,
  sessionStartedAtIso,
  todayContributionSeconds,
  pauseCount = null,
  avgPausesPerSession = null,
  blockDurationsSeconds,
  earlySwitches = 0,
  plannedBreaks = 0,
}: {
  userId: string;
  subject: string;
  subjectColor: string;
  durationSeconds: number;
  mode: "stopwatch" | "pomodoro" | "focus";
  pomodoroMinutes?: number;
  note: string | null;
  baseline: ScreenTimeBaseline | null;
  liveExtApps?: TrackedAppEntry[];
  isPomodoroBreakNext?: boolean;
  breakMinutes?: number;
  trackDistractions?: boolean;
  sessionCreatedAtIso?: string;
  sessionStartedAtIso?: string | null;
  todayContributionSeconds?: number;
  pauseCount?: number | null;
  avgPausesPerSession?: number | null;
  blockDurationsSeconds?: number[];
  earlySwitches?: number;
  plannedBreaks?: number;
}): Promise<SessionReportData> {
  const safeDuration = Math.max(1, Math.floor(durationSeconds));
  const now = new Date();
  const todayKey = getTodayLocalDateKey(now);
  const startOfToday = getStudyDayStartDate(now);
  const isSessionForToday =
    !sessionCreatedAtIso ||
    getTodayLocalDateKey(new Date(sessionCreatedAtIso)) === todayKey;

  const emptySnapshot: ScreenTimeBaseline = {
    capturedAt: now.getTime(),
    dateKey: todayKey,
    totalDistractingSeconds: 0,
    appSecondsByKey: {},
    appMetaByKey: {},
    hasTrackingSource: false,
  };

  const [profileRes, sessionsRes, freshSnapshot] = await Promise.all([
    supabase
      .from("profiles")
      .select("daily_goal_minutes")
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("study_sessions")
      .select("duration, created_at")
      .eq("user_id", userId)
      .gte("created_at", startOfToday.toISOString()),
    trackDistractions
      ? captureScreenTimeSnapshot(userId, liveExtApps)
      : Promise.resolve(emptySnapshot),
  ]);

  const dailyGoalMinutes =
    typeof profileRes.data?.daily_goal_minutes === "number" &&
    profileRes.data.daily_goal_minutes > 0
      ? profileRes.data.daily_goal_minutes
      : 120;
  const dailyGoalSeconds = Math.max(60, Math.round(dailyGoalMinutes * 60));

  const todayRows = Array.isArray(sessionsRes.data) ? sessionsRes.data : [];
  const rawTodaySeconds = todayRows.reduce(
    (sum, row) => sum + Math.max(0, Number(row.duration) || 0),
    0
  );

  const effectiveTodayContribution = isSessionForToday
    ? Math.max(0, Math.floor(todayContributionSeconds ?? safeDuration))
    : 0;
  const todayStudySeconds = isSessionForToday
    ? Math.max(effectiveTodayContribution, rawTodaySeconds)
    : rawTodaySeconds;
  const sessionsTodayCount = isSessionForToday
    ? Math.max(1, todayRows.length)
    : todayRows.length;
  const beforeSessionStudySeconds = isSessionForToday
    ? Math.max(0, todayStudySeconds - effectiveTodayContribution)
    : todayStudySeconds;

  const goalPercentBefore = Math.min(
    100,
    Math.round((beforeSessionStudySeconds / dailyGoalSeconds) * 100)
  );
  const goalPercentAfter = Math.min(
    100,
    Math.round((todayStudySeconds / dailyGoalSeconds) * 100)
  );
  const goalDeltaPercent = Math.max(0, goalPercentAfter - goalPercentBefore);
  const remainingGoalSeconds = Math.max(0, dailyGoalSeconds - todayStudySeconds);
  const overGoalSeconds = Math.max(0, todayStudySeconds - dailyGoalSeconds);

  const distractionTracked = freshSnapshot.hasTrackingSource;
  const todayDistractingSeconds = freshSnapshot.totalDistractingSeconds;

  let sessionDistractingSeconds = 0;
  const topDistractions: SessionDistractionApp[] = [];

  if (distractionTracked) {
    const canDiffBaseline = Boolean(baseline && baseline.dateKey === todayKey);

    if (canDiffBaseline && baseline) {
      const rawDelta = Math.max(
        0,
        todayDistractingSeconds - baseline.totalDistractingSeconds
      );
      sessionDistractingSeconds = Math.min(safeDuration, rawDelta);

      const appDeltas: SessionDistractionApp[] = [];
      for (const [key, currentSecs] of Object.entries(
        freshSnapshot.appSecondsByKey
      )) {
        const prevSecs = baseline.appSecondsByKey[key] ?? 0;
        const diff = Math.max(0, currentSecs - prevSecs);
        const meta = freshSnapshot.appMetaByKey[key];
        if (diff > 0 && meta) {
          appDeltas.push({
            id: meta.id,
            name: meta.name,
            seconds: Math.min(safeDuration, diff),
            source: meta.source,
          });
        }
      }

      appDeltas.sort((a, b) => b.seconds - a.seconds);
      topDistractions.push(...appDeltas.slice(0, 4));
    } else {
      sessionDistractingSeconds = Math.min(
        safeDuration,
        todayDistractingSeconds
      );
      const appList: SessionDistractionApp[] = [];
      for (const [key, secs] of Object.entries(freshSnapshot.appSecondsByKey)) {
        const meta = freshSnapshot.appMetaByKey[key];
        if (secs > 0 && meta) {
          appList.push({
            id: meta.id,
            name: meta.name,
            seconds: Math.min(safeDuration, secs),
            source: meta.source,
          });
        }
      }
      appList.sort((a, b) => b.seconds - a.seconds);
      topDistractions.push(...appList.slice(0, 4));
    }
  }

  const pureFocusSeconds = Math.max(
    0,
    safeDuration - sessionDistractingSeconds
  );
  const focusPurityPercent = distractionTracked
    ? Math.max(
        0,
        Math.min(100, Math.round((pureFocusSeconds / safeDuration) * 100))
      )
    : 100;

  const grade = computeSessionGrade(focusPurityPercent, distractionTracked);
  const focusScoreResult = computeSessionFocusScore({
    durationSeconds: safeDuration,
    blockDurationsSeconds,
    earlySwitches,
    plannedBreaks,
    distractingSeconds: sessionDistractingSeconds,
    distractionTracked,
  });

  const resolvedCompletedAtIso = sessionCreatedAtIso || now.toISOString();
  const completedAtMs = Date.parse(resolvedCompletedAtIso);
  const safeCompletedMs = Number.isFinite(completedAtMs)
    ? completedAtMs
    : now.getTime();
  const parsedExplicitStartMs = sessionStartedAtIso
    ? Date.parse(sessionStartedAtIso)
    : Number.NaN;
  const resolvedStartedAtIso =
    Number.isFinite(parsedExplicitStartMs) &&
    parsedExplicitStartMs <= safeCompletedMs
      ? new Date(parsedExplicitStartMs).toISOString()
      : new Date(safeCompletedMs - safeDuration * 1000).toISOString();

  const dayRangeEntries = todayRows.map((row) => ({
    created_at: String(row.created_at),
    duration: Math.max(0, Number(row.duration) || 0),
  }));
  if (isSessionForToday) {
    dayRangeEntries.push({
      created_at: resolvedCompletedAtIso,
      duration: safeDuration,
      ...(sessionStartedAtIso ? { started_at: resolvedStartedAtIso } : {}),
    });
  }
  const dayRange = computeSessionTimeRange(dayRangeEntries);

  return {
    subject,
    subjectColor,
    durationSeconds: safeDuration,
    mode,
    pomodoroMinutes,
    note,
    startedAtIso: resolvedStartedAtIso,
    completedAtIso: resolvedCompletedAtIso,
    dayFirstStartIso: dayRange?.startIso ?? null,
    dayLastFinishIso: dayRange?.endIso ?? null,
    sessionsTodayCount,
    todayStudySeconds,
    beforeSessionStudySeconds,
    dailyGoalSeconds,
    goalPercentBefore,
    goalPercentAfter,
    goalDeltaPercent,
    remainingGoalSeconds,
    overGoalSeconds,
    distractionTracked,
    sessionDistractingSeconds,
    todayDistractingSeconds,
    pureFocusSeconds,
    focusPurityPercent,
    topDistractions,
    grade,
    focusScore: focusScoreResult.score,
    longestBlockMinutes: focusScoreResult.longestBlockMinutes,
    earlySwitches: focusScoreResult.earlySwitches,
    plannedBreaks: focusScoreResult.plannedBreaks,
    weightedMinutes: focusScoreResult.weightedMinutes,
    blockDurationsSeconds:
      Array.isArray(blockDurationsSeconds) && blockDurationsSeconds.length > 0
        ? blockDurationsSeconds.filter((sec) => Number.isFinite(sec) && sec > 0)
        : [safeDuration],
    pauseCount,
    avgPausesPerSession,
    isPomodoroBreakNext,
    breakMinutes,
  };
}
