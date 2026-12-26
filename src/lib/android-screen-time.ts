import {
  Capacitor,
  registerPlugin,
  type PluginListenerHandle,
} from "@capacitor/core";
import {
  classifyAppOrDomain,
  getRuleRootKeyword,
  getTodayLocalDateKey,
  loadCategoryOverrides,
  normalizeSiteRuleKey,
  type TrackedAppEntry,
} from "@/lib/screen-time";
import { supabase } from "@/lib/supabase";
import {
  getTodayTimerWindows,
  type ClosedTimerWindow,
} from "@/lib/timer-windows";

export type AndroidTrackingMode = "all_day" | "during_study";

const ANDROID_TRACKING_MODE_KEY = "studytracker_android_tracking_mode_v1";

type NativeAppUsage = {
  id: string;
  name: string;
  seconds: number;
};

type NativeTodayUsageResult = {
  granted: boolean;
  dateKey?: string;
  totalSeconds: number;
  apps: NativeAppUsage[];
};

type ScreenTimePluginInterface = {
  checkPermission(): Promise<{ granted: boolean }>;
  openUsageAccessSettings(): Promise<void>;
  openAppDetailsSettings(): Promise<void>;
  checkOverlayPermission(): Promise<{ granted: boolean }>;
  openOverlaySettings(): Promise<void>;
  startFocusBlocker(options?: {
    subject?: string;
    blockedPackages?: string[];
    allowedPackages?: string[];
  }): Promise<{ started: boolean; reason?: string }>;
  stopFocusBlocker(): Promise<void>;
  getTodayUsage(options?: {
    windows?: ClosedTimerWindow[];
  }): Promise<NativeTodayUsageResult>;
  updateWidgetData(options: {
    todaySeconds: number;
    goalSeconds: number;
    streakDays?: number;
    nextExamLabel?: string;
    updatedDateKey: string;
    timerRunning?: boolean;
    timerSubject?: string;
    timerBaseMs?: number;
  }): Promise<void>;
  consumePendingWidgetRoute(): Promise<{ route?: string | null }>;
  showLiveTimerNotification(options: {
    title: string;
    body: string;
    subText?: string;
    chronometerBaseMs: number;
    isCountDown: boolean;
    isBreak: boolean;
    progressPercent: number;
  }): Promise<void>;
  clearLiveTimerNotification(): Promise<void>;
  startFlipToFocus(): Promise<{ started: boolean }>;
  stopFlipToFocus(): Promise<void>;
  addListener(
    eventName: "flipToFocusChanged",
    listenerFunc: (event: { faceDown: boolean }) => void
  ): Promise<PluginListenerHandle>;
};

export const ScreenTime = registerPlugin<ScreenTimePluginInterface>("ScreenTime");

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export function loadAndroidTrackingMode(): AndroidTrackingMode {
  if (typeof window === "undefined") return "all_day";
  try {
    const raw = window.localStorage.getItem(ANDROID_TRACKING_MODE_KEY);
    return raw === "during_study" ? "during_study" : "all_day";
  } catch {
    return "all_day";
  }
}

export function saveAndroidTrackingMode(mode: AndroidTrackingMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ANDROID_TRACKING_MODE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export async function checkAndroidUsagePermission(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await ScreenTime.checkPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openAndroidUsageSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ScreenTime.openUsageAccessSettings();
}

export async function openAndroidAppInfoSettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ScreenTime.openAppDetailsSettings();
}

export async function checkAndroidOverlayPermission(): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const res = await ScreenTime.checkOverlayPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function openAndroidOverlaySettings(): Promise<void> {
  if (!isAndroidNative()) return;
  await ScreenTime.openOverlaySettings();
}

export async function startAndroidFocusBlocker(
  subject?: string | null
): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    const overrides = loadCategoryOverrides();
    const customDistracting = new Set<string>();
    const customAllowed = new Set<string>();

    for (const [rawKey, cat] of Object.entries(overrides)) {
      const cleanKey = normalizeSiteRuleKey(rawKey);
      const rootKw = getRuleRootKeyword(rawKey);
      if (cat === "distracting") {
        if (cleanKey) customDistracting.add(cleanKey);
        if (rootKw) customDistracting.add(rootKw);
      } else {
        if (cleanKey) customAllowed.add(cleanKey);
        if (rootKw) customAllowed.add(rootKw);
      }
    }

    const res = await ScreenTime.startFocusBlocker({
      subject: subject || "Focus Session",
      blockedPackages: Array.from(customDistracting),
      allowedPackages: Array.from(customAllowed),
    });
    return Boolean(res?.started);
  } catch {
    return false;
  }
}

export async function stopAndroidFocusBlocker(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await ScreenTime.stopFocusBlocker();
  } catch {
    // Ignore stop errors
  }
}

export async function getAndroidTodayUsage(options?: {
  scope?: AndroidTrackingMode;
}): Promise<{
  granted: boolean;
  dateKey: string;
  totalSeconds: number;
  distractingSeconds: number;
  studySeconds: number;
  apps: TrackedAppEntry[];
}> {
  const fallbackDateKey = getTodayLocalDateKey();
  if (!isAndroidNative()) {
    return {
      granted: false,
      dateKey: fallbackDateKey,
      totalSeconds: 0,
      distractingSeconds: 0,
      studySeconds: 0,
      apps: [],
    };
  }

  try {
    const scope = options?.scope ?? loadAndroidTrackingMode();
    const res =
      scope === "during_study"
        ? await ScreenTime.getTodayUsage({ windows: getTodayTimerWindows() })
        : await ScreenTime.getTodayUsage({});

    const overrides = loadCategoryOverrides();
    const rawApps = Array.isArray(res?.apps) ? res.apps : [];

    let totalSeconds = 0;
    let distractingSeconds = 0;
    let studySeconds = 0;

    const apps: TrackedAppEntry[] = rawApps
      .map((item) => {
        const seconds = Math.max(0, Math.round(Number(item.seconds) || 0));
        const category = classifyAppOrDomain(item.id, item.name, overrides);
        totalSeconds += seconds;
        if (category === "distracting") distractingSeconds += seconds;
        else if (category === "study") studySeconds += seconds;

        return {
          id: item.id,
          name: item.name || item.id,
          seconds,
          category,
          source: "android" as const,
        };
      })
      .sort((a, b) => b.seconds - a.seconds);

    return {
      granted: Boolean(res?.granted),
      dateKey: res?.dateKey || fallbackDateKey,
      totalSeconds,
      distractingSeconds,
      studySeconds,
      apps,
    };
  } catch {
    return {
      granted: false,
      dateKey: fallbackDateKey,
      totalSeconds: 0,
      distractingSeconds: 0,
      studySeconds: 0,
      apps: [],
    };
  }
}

let lastSyncedAndroidSig = "";
let lastSyncedAndroidAt = 0;
const ANDROID_MIN_UPSERT_INTERVAL_MS = 60_000;

export async function syncAndroidUsageToSupabase(
  userId: string,
  options?: { scope?: AndroidTrackingMode; force?: boolean }
): Promise<{
  granted: boolean;
  setupRequired: boolean;
  syncError?: string;
  dateKey: string;
  totalSeconds: number;
  distractingSeconds: number;
  studySeconds: number;
  apps: TrackedAppEntry[];
}> {
  const scope = options?.scope ?? loadAndroidTrackingMode();
  const usage = await getAndroidTodayUsage({ scope });
  if (!usage.granted) {
    return { ...usage, setupRequired: false };
  }

  if (
    (scope === "during_study" &&
      usage.totalSeconds === 0 &&
      getTodayTimerWindows().length === 0) ||
    (scope === "all_day" && usage.totalSeconds === 0)
  ) {
    return { ...usage, setupRequired: false };
  }

  const nextSig = `${userId}|${usage.dateKey}|${scope}|${usage.totalSeconds}|${usage.distractingSeconds}|${usage.studySeconds}`;
  const nowMs = Date.now();
  if (
    !options?.force &&
    (nextSig === lastSyncedAndroidSig ||
      nowMs - lastSyncedAndroidAt < ANDROID_MIN_UPSERT_INTERVAL_MS)
  ) {
    return { ...usage, setupRequired: false };
  }

  const { error } = await supabase.from("screen_time_logs").upsert(
    {
      user_id: userId,
      log_date: usage.dateKey,
      source: "android",
      total_seconds: usage.totalSeconds,
      distracting_seconds: usage.distractingSeconds,
      study_seconds: usage.studySeconds,
      apps: usage.apps.slice(0, 20),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,log_date,source" }
  );

  if (!error) {
    lastSyncedAndroidSig = nextSig;
    lastSyncedAndroidAt = nowMs;
  }

  const setupRequired = Boolean(
    error &&
      (error.code === "42P01" ||
        error.code === "PGRST205" ||
        error.message.includes("screen_time_logs"))
  );

  return {
    ...usage,
    setupRequired,
    syncError: error && !setupRequired ? error.message : undefined,
  };
}

export async function syncAndroidWidgetData(payload: {
  todaySeconds: number;
  goalSeconds: number;
  streakDays?: number;
  nextExamLabel?: string;
  timerRunning?: boolean;
  timerSubject?: string | null;
  timerBaseMs?: number;
}): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    const args: {
      todaySeconds: number;
      goalSeconds: number;
      streakDays?: number;
      nextExamLabel?: string;
      updatedDateKey: string;
      timerRunning?: boolean;
      timerSubject?: string;
      timerBaseMs?: number;
    } = {
      todaySeconds: Math.max(0, Math.floor(payload.todaySeconds)),
      goalSeconds: Math.max(60, Math.floor(payload.goalSeconds)),
      updatedDateKey: getTodayLocalDateKey(),
    };
    if (typeof payload.streakDays === "number") {
      args.streakDays = Math.max(0, Math.floor(payload.streakDays));
    }
    if (typeof payload.nextExamLabel === "string") {
      args.nextExamLabel = payload.nextExamLabel.slice(0, 80);
    }
    if (typeof payload.timerRunning === "boolean") {
      args.timerRunning = payload.timerRunning;
    }
    if (typeof payload.timerSubject === "string") {
      args.timerSubject = payload.timerSubject.slice(0, 60);
    }
    if (typeof payload.timerBaseMs === "number") {
      args.timerBaseMs = Math.max(0, Math.floor(payload.timerBaseMs));
    }
    await ScreenTime.updateWidgetData(args);
  } catch {
    // Ignore native widget update errors
  }
}

export async function consumeAndroidWidgetRoute(): Promise<string | null> {
  if (!isAndroidNative()) return null;
  try {
    const res = await ScreenTime.consumePendingWidgetRoute();
    const route = res?.route;
    if (typeof route === "string" && route.startsWith("/")) {
      return route;
    }
  } catch {
    // Ignore plugin unavailable errors
  }
  return null;
}

export async function showAndroidLiveTimerNotification(options: {
  title: string;
  body: string;
  subText?: string;
  chronometerBaseMs: number;
  isCountDown: boolean;
  isBreak: boolean;
  progressPercent: number;
}): Promise<boolean> {
  if (!isAndroidNative()) return false;
  try {
    await ScreenTime.showLiveTimerNotification(options);
    return true;
  } catch {
    return false;
  }
}

export async function clearAndroidLiveTimerNotification(): Promise<void> {
  if (!isAndroidNative()) return;
  try {
    await ScreenTime.clearLiveTimerNotification();
  } catch {
    // Ignore plugin unavailable errors
  }
}
