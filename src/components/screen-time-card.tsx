"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import DistractionSitesManager from "@/components/distraction-sites-manager";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge, ProChartGate } from "@/components/pro-gate-badge";
import {
  checkAndroidOverlayPermission,
  isAndroidNative,
  loadAndroidTrackingMode,
  openAndroidAppInfoSettings,
  openAndroidOverlaySettings,
  openAndroidUsageSettings,
  saveAndroidTrackingMode,
  syncAndroidUsageToSupabase,
  type AndroidTrackingMode,
} from "@/lib/android-screen-time";
import { sendInstantSystemNotification } from "@/lib/notifications";
import {
  evaluateScreenTimeRisk,
  formatScreenDuration,
  getTodayLocalDateKey,
  loadCategoryOverrides,
  recomputeTotalsWithOverrides,
  saveCategoryOverride,
  SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
  type ScreenTimeCategory,
  type ScreenTimeLogRow,
  type TrackedAppEntry,
} from "@/lib/screen-time";
import { getFastSessionUser, supabase } from "@/lib/supabase";
import { readActiveTimerStatusFromStorage } from "@/lib/timer-windows";

const CATEGORY_CYCLE: Record<ScreenTimeCategory, ScreenTimeCategory> = {
  distracting: "study",
  study: "neutral",
  neutral: "distracting",
};

const CATEGORY_BADGE: Record<
  ScreenTimeCategory,
  { label: string; className: string }
> = {
  distracting: {
    label: "Distracting",
    className: "border-red-500/35 bg-red-500/15 text-red-300",
  },
  study: {
    label: "Study",
    className: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
  },
  neutral: {
    label: "Neutral",
    className: "border-white/15 bg-white/[0.06] text-white/75",
  },
};

type ExtensionBridgeState = {
  ok?: boolean;
  auth?: { email?: string; userId?: string } | null;
  lastSyncError?: string;
  strictBlockerEnabled?: boolean;
  isPro?: boolean;
  timerStatus?: {
    active?: boolean;
    subject?: string | null;
    source?: string;
  };
  summary?: {
    apps?: TrackedAppEntry[];
  };
};

const STRICT_FOCUS_STORAGE_KEY = "studytracker_strict_focus_v1";

const FREE_PREVIEW_APPS: TrackedAppEntry[] = [
  {
    id: "youtube.com",
    name: "YouTube",
    seconds: 18 * 60,
    category: "distracting",
    source: "extension",
  },
  {
    id: "com.zhiliaoapp.musically",
    name: "TikTok",
    seconds: 12 * 60,
    category: "distracting",
    source: "android",
  },
  {
    id: "com.instagram.android",
    name: "Instagram",
    seconds: 8 * 60,
    category: "distracting",
    source: "android",
  },
  {
    id: "studyingtracker.com",
    name: "StudyTracker",
    seconds: 85 * 60,
    category: "study",
    source: "extension",
  },
];

function sumAppSeconds(apps: TrackedAppEntry[]): number {
  return apps.reduce((sum, a) => sum + (Number(a.seconds) || 0), 0);
}

function isRowFromToday(row: ScreenTimeLogRow, todayKey: string): boolean {
  if (row.log_date === todayKey) return true;
  if (row.updated_at) {
    const parsed = new Date(row.updated_at);
    if (!Number.isNaN(parsed.getTime())) {
      return getTodayLocalDateKey(parsed) === todayKey;
    }
  }
  return false;
}

const ScreenTimeCard = memo(function ScreenTimeCard({
  userId,
  todayStudySeconds,
  dailyGoalSeconds,
  isPro = false,
}: {
  userId: string | null;
  todayStudySeconds: number;
  dailyGoalSeconds: number;
  isPro?: boolean;
}) {
  const { toast, allNotificationsMuted } = useNotifications();
  const [strictFocusEnabled, setStrictFocusEnabled] = useState(false);
  const lastStrictDistractSecondsRef = useRef<number | null>(null);
  const lastStrictAlertAtRef = useRef<number>(0);
  const inFlightLoadRef = useRef<boolean>(false);
  const lastLoadAtRef = useRef<number>(0);
  const userEmailRef = useRef<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isAndroid, setIsAndroid] = useState(false);
  const [androidPermissionGranted, setAndroidPermissionGranted] =
    useState(false);
  const [androidOverlayGranted, setAndroidOverlayGranted] = useState(false);
  const [androidTrackingMode, setAndroidTrackingMode] =
    useState<AndroidTrackingMode>("all_day");
  const [setupRequired, setSetupRequired] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [extSyncError, setExtSyncError] = useState("");
  const [extAccountEmail, setExtAccountEmail] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [sourceFilter, setSourceFilter] = useState<
    "all" | "android" | "desktop" | "extension"
  >("all");
  const [overrides, setOverrides] = useState<
    Record<string, ScreenTimeCategory>
  >({});
  const [showSiteRules, setShowSiteRules] = useState(false);

  const [androidApps, setAndroidApps] = useState<TrackedAppEntry[]>([]);
  const [desktopApps, setDesktopApps] = useState<TrackedAppEntry[]>([]);
  const [dbExtApps, setDbExtApps] = useState<TrackedAppEntry[]>([]);
  const [liveExtApps, setLiveExtApps] = useState<TrackedAppEntry[]>([]);
  const [hasExtensionBridge, setHasExtensionBridge] = useState(false);
  const [localTimerActive, setLocalTimerActive] = useState(false);
  const [localTimerSubject, setLocalTimerSubject] = useState<string | null>(
    null
  );
  const [extTimerActive, setExtTimerActive] = useState(false);
  const [extTimerSubject, setExtTimerSubject] = useState<string | null>(null);

  const syncLocalTimerStatus = useCallback(() => {
    const status = readActiveTimerStatusFromStorage();
    setLocalTimerActive(status.active);
    setLocalTimerSubject(status.subject);
  }, []);

  const pingBrowserExtension = useCallback(() => {
    if (typeof window === "undefined") return;
    window.postMessage({ type: "STUDYTRACKER_EXT_PING" }, window.location.origin);
  }, []);

  const loadAllUsage = useCallback(
    async (options?: {
      overrideMode?: AndroidTrackingMode;
      force?: boolean;
      skipAndroidWrite?: boolean;
    }) => {
      if (!userId || !isPro) return;
      const force = Boolean(options?.force);
      const nowMs = Date.now();
      if (inFlightLoadRef.current) return;
      if (!force && nowMs - lastLoadAtRef.current < 15_000) return;

      inFlightLoadRef.current = true;
      lastLoadAtRef.current = nowMs;
      setIsRefreshing(true);
      setLoadError("");
      syncLocalTimerStatus();
      pingBrowserExtension();

      try {
        const nativeAndroid = isAndroidNative();
        setIsAndroid(nativeAndroid);
        const effectiveMode = options?.overrideMode ?? loadAndroidTrackingMode();
        setAndroidTrackingMode(effectiveMode);
        const localOverrides = loadCategoryOverrides();
        setOverrides(localOverrides);

        let nextAndroidApps: TrackedAppEntry[] = [];
        let tableMissing = false;

        if (nativeAndroid && !options?.skipAndroidWrite) {
          const [nativeRes, overlayGranted] = await Promise.all([
            syncAndroidUsageToSupabase(userId, {
              scope: effectiveMode,
              force,
            }),
            checkAndroidOverlayPermission(),
          ]);
          setAndroidPermissionGranted(nativeRes.granted);
          setAndroidOverlayGranted(overlayGranted);
          if (nativeRes.setupRequired) tableMissing = true;
          if (nativeRes.syncError) {
            setLoadError(nativeRes.syncError);
          }
          if (nativeRes.granted) {
            nextAndroidApps = nativeRes.apps;
          }
        }

        const shouldFetchUserEmail = !userEmailRef.current;
        const [sessionUser, { data, error }] = await Promise.all([
          shouldFetchUserEmail ? getFastSessionUser() : Promise.resolve(null),
          supabase
            .from("screen_time_logs")
            .select(
              "source, log_date, total_seconds, distracting_seconds, study_seconds, apps, updated_at"
            )
            .eq("user_id", userId)
            .order("updated_at", { ascending: false })
            .limit(8),
        ]);

        if (sessionUser?.email) {
          userEmailRef.current = sessionUser.email;
          setUserEmail(sessionUser.email);
        }

        const todayKey = getTodayLocalDateKey();

        if (error) {
          if (
            error.code === "42P01" ||
            error.code === "PGRST205" ||
            error.message.includes("screen_time_logs")
          ) {
            tableMissing = true;
          } else {
            setLoadError(error.message);
          }
        } else if (data) {
          const rows = (data as ScreenTimeLogRow[]).filter((r) =>
            isRowFromToday(r, todayKey)
          );
          const extRow = rows.find((r) => r.source === "extension");
          const andRow = rows.find((r) => r.source === "android");
          const deskRow = rows.find((r) => r.source === "desktop");

          if (extRow && Array.isArray(extRow.apps)) {
            setDbExtApps(
              extRow.apps.map((a) => ({
                ...a,
                source: "extension",
              }))
            );
          } else {
            setDbExtApps([]);
          }

          if (deskRow && Array.isArray(deskRow.apps)) {
            setDesktopApps(
              deskRow.apps.map((a) => ({
                ...a,
                source: "desktop",
              }))
            );
          } else {
            setDesktopApps([]);
          }

          if (!nativeAndroid && andRow && Array.isArray(andRow.apps)) {
            nextAndroidApps = andRow.apps.map((a) => ({
              ...a,
              source: "android",
            }));
          }
        }

        if (!nativeAndroid || !options?.skipAndroidWrite) {
          setAndroidApps(nextAndroidApps);
        }
        setSetupRequired(tableMissing);
      } finally {
        inFlightLoadRef.current = false;
        setIsRefreshing(false);
      }
    },
    [userId, isPro, pingBrowserExtension, syncLocalTimerStatus]
  );

  const handleAndroidModeChange = (nextMode: AndroidTrackingMode) => {
    if (!isPro || nextMode === androidTrackingMode) return;
    saveAndroidTrackingMode(nextMode);
    setAndroidTrackingMode(nextMode);
    void loadAllUsage({ overrideMode: nextMode, force: true });
  };

  useEffect(() => {
    const syncStrictPref = async () => {
      await Promise.resolve();
      try {
        const stored =
          window.localStorage.getItem(STRICT_FOCUS_STORAGE_KEY) === "1";
        setStrictFocusEnabled(Boolean(isPro && stored));
      } catch {
        setStrictFocusEnabled(false);
      }
    };
    void syncStrictPref();
  }, [isPro]);

  useEffect(() => {
    if (!isPro) return;

    const timer = setTimeout(() => {
      loadAllUsage();
    }, 0);

    const handleExtensionMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const msg = event.data as {
        type?: string;
        payload?: ExtensionBridgeState;
      };
      if (!msg || msg.type !== "STUDYTRACKER_EXT_STATE" || !msg.payload?.ok) {
        return;
      }

      setHasExtensionBridge(true);
      setExtAccountEmail(msg.payload.auth?.email ?? null);
      setExtSyncError(msg.payload.lastSyncError || "");
      setExtTimerActive(Boolean(msg.payload.timerStatus?.active));
      setExtTimerSubject(msg.payload.timerStatus?.subject ?? null);
      if (typeof msg.payload.strictBlockerEnabled === "boolean" && isPro) {
        setStrictFocusEnabled(msg.payload.strictBlockerEnabled);
      }

      const rawApps = msg.payload.summary?.apps;
      if (Array.isArray(rawApps)) {
        setLiveExtApps(
          rawApps.map((a) => ({
            ...a,
            source: "extension" as const,
          }))
        );
      }
    };

    const handleResume = () => {
      loadAllUsage();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        loadAllUsage();
      }
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "studyTimer") {
        syncLocalTimerStatus();
        pingBrowserExtension();
      }
    };

    const handleOverridesEvent = (event: Event) => {
      const custom = event as CustomEvent<Record<string, ScreenTimeCategory>>;
      if (custom.detail && typeof custom.detail === "object") {
        setOverrides(custom.detail);
      } else {
        setOverrides(loadCategoryOverrides());
      }
    };

    window.addEventListener(
      SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
      handleOverridesEvent
    );
    window.addEventListener("message", handleExtensionMessage);
    window.addEventListener("focus", handleResume);
    window.addEventListener("storage", handleStorage);
    document.addEventListener("visibilitychange", handleVisibility);

    let channel: ReturnType<typeof supabase.channel> | null = null;
    let realtimeDebounceTimer: number | null = null;
    if (userId) {
      channel = supabase
        .channel(`screen-time-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "screen_time_logs",
            filter: `user_id=eq.${userId}`,
          },
          (payload) => {
            const row = payload.new as { source?: string } | null;
            if (isAndroidNative() && row?.source === "android") return;
            if (realtimeDebounceTimer !== null) {
              window.clearTimeout(realtimeDebounceTimer);
            }
            realtimeDebounceTimer = window.setTimeout(() => {
              realtimeDebounceTimer = null;
              void loadAllUsage({ skipAndroidWrite: true });
            }, 2500);
          }
        )
        .subscribe();
    }

    return () => {
      clearTimeout(timer);
      if (realtimeDebounceTimer !== null) {
        window.clearTimeout(realtimeDebounceTimer);
      }
      window.removeEventListener(
        SCREEN_TIME_OVERRIDES_UPDATED_EVENT,
        handleOverridesEvent
      );
      window.removeEventListener("message", handleExtensionMessage);
      window.removeEventListener("focus", handleResume);
      window.removeEventListener("storage", handleStorage);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [userId, isPro, loadAllUsage, syncLocalTimerStatus, pingBrowserExtension]);

  const effectiveExtensionApps = useMemo(() => {
    const liveTotal = sumAppSeconds(liveExtApps);
    const dbTotal = sumAppSeconds(dbExtApps);
    return liveTotal >= dbTotal && liveExtApps.length > 0
      ? liveExtApps
      : dbExtApps;
  }, [liveExtApps, dbExtApps]);

  const hasExtensionData =
    hasExtensionBridge || effectiveExtensionApps.length > 0;
  const hasDesktopData = desktopApps.length > 0;

  const combined = useMemo(() => {
    const sourceEntries = isPro
      ? [...androidApps, ...desktopApps, ...effectiveExtensionApps]
      : FREE_PREVIEW_APPS;
    const merged = recomputeTotalsWithOverrides(
      sourceEntries,
      isPro ? overrides : {}
    );
    const filteredApps =
      sourceFilter === "all"
        ? merged.apps
        : merged.apps.filter((a) => a.source === sourceFilter);

    const risk = evaluateScreenTimeRisk({
      distractingSeconds: merged.distractingSeconds,
      totalScreenSeconds: merged.totalSeconds,
      studySecondsToday: isPro ? todayStudySeconds : Math.max(todayStudySeconds, 85 * 60),
      dailyGoalSeconds,
    });

    return {
      ...merged,
      filteredApps,
      risk,
    };
  }, [
    isPro,
    androidApps,
    desktopApps,
    effectiveExtensionApps,
    overrides,
    sourceFilter,
    todayStudySeconds,
    dailyGoalSeconds,
  ]);

  // Throttled daily alert when Screen Time reaches Dangerous or Extremely Dangerous
  useEffect(() => {
    if (
      allNotificationsMuted ||
      !isPro ||
      combined.totalSeconds === 0 ||
      (combined.risk.level !== "danger" && combined.risk.level !== "critical")
    ) {
      return;
    }
    const todayKey = getTodayLocalDateKey();
    const alertKey = `studytracker_screentime_alert_${todayKey}`;
    try {
      if (window.localStorage.getItem(alertKey) === combined.risk.level) {
        return;
      }
      window.localStorage.setItem(alertKey, combined.risk.level);
    } catch {
      return;
    }

    toast.error(
      `Screen Time Alert: ${combined.risk.label}`,
      `${formatScreenDuration(combined.distractingSeconds)} of distracting apps/sites today is hurting your study goal.`
    );

    sendInstantSystemNotification({
      title: `StudyTracker: ${combined.risk.label} Screen Time`,
      body: `${formatScreenDuration(combined.distractingSeconds)} distracted today — open your Focus Timer to protect your streak.`,
    });
  }, [
    allNotificationsMuted,
    isPro,
    combined.totalSeconds,
    combined.distractingSeconds,
    combined.risk.level,
    combined.risk.label,
    toast,
  ]);

  // Strict Focus immediate alert (Pro) when distracting seconds rise during active focus timer
  useEffect(() => {
    const active = localTimerActive || extTimerActive;
    if (allNotificationsMuted || !isPro || !strictFocusEnabled || !active) {
      lastStrictDistractSecondsRef.current = combined.distractingSeconds;
      return;
    }

    const prev = lastStrictDistractSecondsRef.current;
    lastStrictDistractSecondsRef.current = combined.distractingSeconds;

    if (prev !== null && combined.distractingSeconds > prev) {
      const now = Date.now();
      if (now - lastStrictAlertAtRef.current >= 60 * 1000) {
        lastStrictAlertAtRef.current = now;
        toast.error(
          "Strict Focus Shield Triggered!",
          "Distracting activity detected during your Focus Timer — close distracting apps/tabs immediately."
        );
        sendInstantSystemNotification({
          title: "Strict Focus Alert ⚡",
          body: "Distracting app/site detected while your Focus Timer is running. Return to StudyTracker!",
        });
      }
    }
  }, [
    allNotificationsMuted,
    isPro,
    strictFocusEnabled,
    localTimerActive,
    extTimerActive,
    combined.distractingSeconds,
    toast,
  ]);

  const handleToggleStrictFocus = () => {
    if (!isPro) {
      toast.info(
        "Strict Focus Blocker is a Pro feature",
        "Upgrade to Pro or activate your 1-month free trial to block distracting sites while your timer runs.",
        "/pricing"
      );
      return;
    }

    const next = !strictFocusEnabled;
    setStrictFocusEnabled(next);
    try {
      window.localStorage.setItem(STRICT_FOCUS_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage quota errors
    }

    if (typeof window !== "undefined") {
      window.postMessage(
        { type: "STUDYTRACKER_EXT_SET_STRICT_BLOCKER", enabled: next },
        window.location.origin
      );
    }

    toast.success(
      next ? "Strict Focus Blocker enabled" : "Strict Focus Blocker paused",
      next
        ? "Distracting sites are auto-blocked in Chrome & urgent alerts fire on Android during your timer."
        : "Screen time continues tracking passively without blocking."
    );
  };

  const handleToggleCategory = async (app: TrackedAppEntry) => {
    if (!isPro) return;
    const nextCat = CATEGORY_CYCLE[app.category];
    const nextOverrides = saveCategoryOverride(app.id, nextCat);
    setOverrides(nextOverrides);

    if (app.source === "extension" && typeof window !== "undefined") {
      window.postMessage(
        {
          type: "STUDYTRACKER_EXT_SET_CATEGORY",
          domain: app.id,
          category: nextCat,
        },
        window.location.origin
      );
    }

    if (!userId) return;

    const sourceList =
      app.source === "android"
        ? recomputeTotalsWithOverrides(androidApps, nextOverrides)
        : app.source === "desktop"
          ? recomputeTotalsWithOverrides(desktopApps, nextOverrides)
          : recomputeTotalsWithOverrides(effectiveExtensionApps, nextOverrides);

    await supabase.from("screen_time_logs").upsert(
      {
        user_id: userId,
        log_date: getTodayLocalDateKey(),
        source: app.source,
        total_seconds: sourceList.totalSeconds,
        distracting_seconds: sourceList.distractingSeconds,
        study_seconds: sourceList.studySeconds,
        apps: sourceList.apps.slice(0, 20),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,log_date,source" }
    );
  };

  const handleOverridesBulkUpdate = async (
    nextOverrides: Record<string, ScreenTimeCategory>
  ) => {
    setOverrides(nextOverrides);
    if (!userId || !isPro) return;

    const todayKey = getTodayLocalDateKey();
    const nowIso = new Date().toISOString();
    const sourceBatches: {
      source: "android" | "desktop" | "extension";
      apps: TrackedAppEntry[];
    }[] = [
      { source: "android", apps: androidApps },
      { source: "desktop", apps: desktopApps },
      { source: "extension", apps: effectiveExtensionApps },
    ];

    const rowsToUpsert = sourceBatches
      .filter((batch) => batch.apps.length > 0)
      .map((batch) => {
        const computed = recomputeTotalsWithOverrides(batch.apps, nextOverrides);
        return {
          user_id: userId,
          log_date: todayKey,
          source: batch.source,
          total_seconds: computed.totalSeconds,
          distracting_seconds: computed.distractingSeconds,
          study_seconds: computed.studySeconds,
          apps: computed.apps.slice(0, 20),
          updated_at: nowIso,
        };
      });

    if (rowsToUpsert.length > 0) {
      await supabase
        .from("screen_time_logs")
        .upsert(rowsToUpsert, { onConflict: "user_id,log_date,source" });
    }
  };

  const hasAccountMismatch = Boolean(
    extAccountEmail &&
      userEmail &&
      extAccountEmail.toLowerCase() !== userEmail.toLowerCase()
  );

  const isTrackingLive = localTimerActive || extTimerActive;
  const activeSubject = localTimerSubject || extTimerSubject;
  const showDangerStartTimer =
    combined.risk.level === "warning" ||
    combined.risk.level === "danger" ||
    combined.risk.level === "critical";
  const hasAnyData = combined.apps.length > 0;

  return (
    <section className="mt-6 sm:mt-8">
      <ProChartGate
        isPro={isPro}
        title="Distraction Tracker & Strict Blocker"
        description="Track distracting phone apps & websites during study sessions, get real-time risk alerts, and auto-block TikTok, YouTube & Instagram with StudyTracker Pro."
        teaserPill={
          combined.distractingSeconds > 0
            ? `${formatScreenDuration(combined.distractingSeconds)} distractions detected today`
            : "Live phone, PC & browser focus telemetry"
        }
        highlights={[
          "Per-app & site distraction breakdown",
          "Strict Blocker lock screen while timer runs",
          "Custom allow/block rules per website",
        ]}
      >
        <div
          className={`rounded-2xl border bg-[#111113] p-5 transition sm:p-6 ${combined.risk.borderClass}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold sm:text-lg">
                  Screen Time &amp; Study Impact
                </h2>
                {!isPro && <ProBadge size="xs" />}
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${combined.risk.badgeClass}`}
                >
                  {combined.risk.label}
                </span>
              </div>
            <p className="mt-1 text-xs text-white/60">
              {combined.totalSeconds === 0
                ? isAndroid &&
                  androidTrackingMode === "all_day" &&
                  androidPermissionGranted
                  ? "Tracking your phone app distractions today."
                  : "Tracks distractions only while your Focus Timer is running."
                : combined.risk.headline}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAndroid && (
              <div className="inline-flex h-8 items-center rounded-xl border border-white/15 bg-[#09090b] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => handleAndroidModeChange("all_day")}
                  className={`h-full rounded-lg px-2.5 font-medium transition ${
                    androidTrackingMode === "all_day"
                      ? "bg-white text-black"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  All Day
                </button>
                <button
                  type="button"
                  onClick={() => handleAndroidModeChange("during_study")}
                  className={`h-full rounded-lg px-2.5 font-medium transition ${
                    androidTrackingMode === "during_study"
                      ? "bg-white text-black"
                      : "text-white/65 hover:text-white"
                  }`}
                >
                  Timer Only
                </button>
              </div>
            )}

            {showDangerStartTimer && (
              <Link
                href="/timer"
                className="inline-flex h-8 items-center rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Start Focus Timer →
              </Link>
            )}

            <button
              type="button"
              onClick={() => setShowSiteRules((prev) => !prev)}
              className={`h-8 rounded-xl border px-3 text-xs font-medium transition ${
                showSiteRules
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  : "border-white/15 bg-[#09090b] text-white/80 hover:border-white/30 hover:text-white"
              }`}
            >
              {showSiteRules ? "Hide Sites" : "Customize Sites"}
            </button>

            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => void loadAllUsage({ force: true })}
              className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white disabled:opacity-50"
            >
              {isRefreshing ? "Syncing..." : "Refresh"}
            </button>
          </div>
        </div>

        {showSiteRules && (
          <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#111113]/95 p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-white">
                Distracting &amp; Study Sites
              </p>
              <Link
                href="/settings#distraction-sites"
                className="text-[11px] text-white/55 transition hover:text-white"
              >
                Open full list in Settings &rarr;
              </Link>
            </div>
            <DistractionSitesManager
              compact
              onOverridesChange={handleOverridesBulkUpdate}
            />
          </div>
        )}

        {/* Green -> Red Danger Meter */}
        <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-medium text-white/70">
              Distraction Risk Level
            </span>
            <span
              className="font-mono font-bold tabular-nums"
              style={{ color: combined.risk.barColor }}
            >
              {combined.risk.score} / 100
            </span>
          </div>

          <div className="relative mt-2.5 h-2.5 w-full rounded-full bg-gradient-to-r from-emerald-500 via-yellow-500 via-orange-500 to-rose-600">
            <span
              aria-hidden="true"
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#09090b] bg-white shadow-[0_0_10px_rgba(0,0,0,0.8)] transition-all duration-300"
              style={{ left: `${combined.risk.score}%` }}
            />
          </div>

          <div className="mt-1.5 flex justify-between text-[10px] text-white/45">
            <span>Safe</span>
            <span>Moderate</span>
            <span>High Risk</span>
            <span>Dangerous</span>
            <span>Critical</span>
          </div>

          <p className="mt-2.5 text-xs text-white/65">{combined.risk.advice}</p>
        </div>

        {/* Strict Focus Blocker Control (Pro) */}
        <div className="mt-3.5 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="text-xs font-semibold text-white">
                  🛡️ Strict Distraction Blocker
                </p>
                {!isPro && <ProBadge size="xs" />}
              </div>
              <p className="mt-0.5 text-[11px] text-white/55">
                {isAndroid
                  ? "Blocks distracting Android apps (TikTok, Instagram, YouTube) with a native lock overlay while your Focus Timer runs."
                  : hasExtensionBridge
                    ? "Auto-redirects distracting sites (YouTube, TikTok, IG, X) to a lock screen & triggers Android strict focus alerts while your timer runs."
                    : "Blocks distracting phone apps & Chrome sites with a strict lock screen during active timers."}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={strictFocusEnabled && isPro}
              onClick={handleToggleStrictFocus}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition ${
                strictFocusEnabled && isPro
                  ? "border-emerald-400/45 bg-emerald-400 text-black"
                  : "border-white/15 bg-[#111113] text-white/75 hover:border-white/30 hover:text-white"
              }`}
            >
              {strictFocusEnabled && isPro
                ? "Shield Active ✓"
                : isPro
                  ? "Enable Shield"
                  : "Unlock Pro"}
            </button>
          </div>

          {isAndroid && isPro && strictFocusEnabled && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-[11px]">
              {androidOverlayGranted ? (
                <span className="font-medium text-emerald-300">
                  📱 Native Android Lock Overlay Ready ✓
                </span>
              ) : (
                <>
                  <span className="text-amber-200/90">
                    Allow &quot;Display over other apps&quot; so StudyTracker can
                    lock distracting apps during your timer:
                  </span>
                  <button
                    type="button"
                    onClick={() => void openAndroidOverlaySettings()}
                    className="h-7 rounded-lg bg-amber-300 px-2.5 font-semibold text-black transition hover:bg-amber-200"
                  >
                    Grant Overlay Permission
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 3 Summary Metrics */}
        <div className="mt-3.5 grid grid-cols-3 gap-2.5 sm:gap-3">
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/50">Distracting Time</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
              {formatScreenDuration(combined.distractingSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/50">Study Screen</p>
            <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
              {formatScreenDuration(combined.totalSeconds)}
            </p>
          </div>

          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
            <p className="text-[11px] text-white/50">Studied Today</p>
            <p className="mt-1 font-mono text-base font-bold text-emerald-300 tabular-nums sm:text-lg">
              {formatScreenDuration(todayStudySeconds)}
            </p>
          </div>
        </div>

        {/* Source Setup & Timer Status Prompts */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          {isTrackingLive ? (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 text-[11px] font-medium text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Tracking live · {activeSubject || "Focus Timer"}
            </span>
          ) : isAndroid &&
            androidTrackingMode === "all_day" &&
            androidPermissionGranted ? (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-300">
              📱 All-Day Phone Monitoring Active
            </span>
          ) : (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-white/12 bg-[#09090b] px-2.5 text-[11px] font-medium text-white/65">
              ⏸️ Standby · tracks only while timer runs
            </span>
          )}

          {!isTrackingLive && !showDangerStartTimer && (
            <Link
              href="/timer"
              className="inline-flex h-7 items-center rounded-full border border-white/15 bg-white/[0.04] px-2.5 text-[11px] font-medium text-white/80 transition hover:border-white/30 hover:text-white"
            >
              Start Timer →
            </Link>
          )}

          {isAndroid && androidPermissionGranted && (
            <span className="inline-flex h-7 items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-300">
              📱 Usage Access granted
            </span>
          )}

          {hasExtensionData ? (
            <span className="inline-flex h-7 items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-300">
              💻 Browser extension connected
            </span>
          ) : (
            <Link
              href="/download#extension"
              className="inline-flex h-7 items-center rounded-full border border-white/15 bg-[#09090b] px-3 text-[11px] font-medium text-white/75 transition hover:border-white/30 hover:text-white"
            >
              💻 Connect Browser Extension →
            </Link>
          )}

          {hasDesktopData ? (
            <span className="inline-flex h-7 items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-300">
              🖥️ PC Guard connected
            </span>
          ) : (
            <Link
              href="/download#pc-app"
              className="inline-flex h-7 items-center rounded-full border border-white/15 bg-[#09090b] px-3 text-[11px] font-medium text-white/75 transition hover:border-white/30 hover:text-white"
            >
              🖥️ Get PC App →
            </Link>
          )}
        </div>

        {isAndroid && !androidPermissionGranted && (
          <div className="mt-3 rounded-xl border border-amber-400/35 bg-amber-400/10 p-3.5 text-xs text-amber-100">
            <p className="font-semibold text-amber-200">
              Android Usage Access Required
            </p>
            <p className="mt-1 leading-relaxed text-amber-100/80">
              Grant Usage Access so StudyTracker can detect distracting apps on
              your phone. On Android 13+, if StudyTracker is greyed out, tap{" "}
              <strong>Open App Info</strong> &rarr;{" "}
              <strong>&#8942; (top right)</strong> &rarr;{" "}
              <strong>Allow restricted settings</strong> first.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={openAndroidUsageSettings}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl bg-amber-300 px-3 text-xs font-semibold text-black transition hover:bg-amber-200"
              >
                📱 Enable Android App Usage Access
              </button>
              <button
                type="button"
                onClick={openAndroidAppInfoSettings}
                className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-amber-300/35 bg-[#09090b] px-3 text-xs font-semibold text-amber-200 transition hover:border-amber-200"
              >
                ⚙️ Open App Info (Android 13+)
              </button>
            </div>
          </div>
        )}

        {isAndroid && androidPermissionGranted && androidApps.length === 0 && (
          <div className="mt-3 rounded-xl border border-white/10 bg-[#09090b] px-3.5 py-2.5 text-xs text-white/60">
            {androidTrackingMode === "during_study"
              ? "No app usage logged during today's focus timer windows yet. Start a timer or switch to All Day mode above."
              : "No phone app usage recorded yet today — switch to another app and return or tap Refresh to update."}
          </div>
        )}

        {setupRequired && (
          <div className="mt-3 rounded-xl border border-orange-500/30 bg-orange-500/10 p-3 text-xs text-orange-200">
            Run <code>supabase-screen-time-setup.sql</code> in your{" "}
            <strong>Supabase Dashboard → SQL Editor</strong> to sync screen time
            between the browser extension, Android app, and web dashboard.
          </div>
        )}

        {hasAccountMismatch && (
          <div className="mt-3 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200">
            Signed into Dashboard as <strong>{userEmail}</strong>, while the
            extension is signed in as <strong>{extAccountEmail}</strong>. Sign
            into both with the same email for cloud sync.
          </div>
        )}

        {(extSyncError || loadError) && (
          <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
            {extSyncError || loadError}
          </div>
        )}

        {/* Apps & Websites Breakdown */}
        {hasAnyData && (
          <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-white/80">
                Top Apps &amp; Sites During Study{" "}
                <span className="font-normal text-white/45">
                  · tap pill to reclassify
                </span>
              </p>

              <div className="inline-flex h-7 items-center rounded-lg border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "android", label: "📱 Phone" },
                    { key: "desktop", label: "🖥️ PC App" },
                    { key: "extension", label: "💻 Browser" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSourceFilter(tab.key)}
                    className={`rounded-md px-2 py-0.5 font-medium transition ${
                      sourceFilter === tab.key
                        ? "bg-white text-black"
                        : "text-white/60 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-2.5 divide-y divide-white/[0.06] overflow-hidden rounded-xl border border-white/[0.08] bg-[#09090b]">
              {combined.filteredApps.slice(0, 8).map((app) => {
                const catStyle = CATEGORY_BADGE[app.category];
                return (
                  <div
                    key={`${app.source}-${app.id}`}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span aria-hidden="true">
                        {app.source === "android"
                          ? "📱"
                          : app.source === "desktop"
                            ? "🖥️"
                            : "💻"}
                      </span>
                      <span className="truncate font-medium text-white">
                        {app.name}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span className="font-mono font-semibold text-white/85 tabular-nums">
                        {formatScreenDuration(app.seconds)}
                      </span>

                      <button
                        type="button"
                        onClick={() => handleToggleCategory(app)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition hover:opacity-85 ${catStyle.className}`}
                      >
                        {catStyle.label}
                      </button>
                    </div>
                  </div>
                );
              })}

              {combined.filteredApps.length === 0 && (
                <p className="px-3.5 py-4 text-center text-xs text-white/45">
                  No usage recorded from this source yet today.
                </p>
              )}
            </div>
          </div>
        )}
        </div>
      </ProChartGate>
    </section>
  );
});

export default ScreenTimeCard;
