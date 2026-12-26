"use client";

import { emitLiveProfilePatch } from "@/lib/live-profile-bus";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { BreakAlarmState } from "@/components/break-alarm-overlay";

const BreakAlarmOverlay = dynamic(
  () =>
    import("@/components/break-alarm-overlay").then(
      (m) => m.BreakAlarmOverlay
    ),
  { ssr: false }
);
const BreakCountdownPill = dynamic(
  () =>
    import("@/components/break-alarm-overlay").then(
      (m) => m.BreakCountdownPill
    ),
  { ssr: false }
);
const FloatingMiniTimer = dynamic(
  () => import("@/components/floating-mini-timer"),
  { ssr: false }
);
const WhatsNewModal = dynamic(
  () => import("@/components/whats-new-modal"),
  { ssr: false }
);
const AppGuideTour = dynamic(() => import("@/components/app-guide-tour"), {
  ssr: false,
});
const KeyboardShortcutsModal = dynamic(
  () => import("@/components/keyboard-shortcuts-modal"),
  { ssr: false }
);
const EffectUnlockModal = dynamic(
  () => import("@/components/effect-unlock-modal"),
  { ssr: false }
);
import {
  OPEN_SHORTCUTS_MODAL_EVENT,
  STUDY_TIMER_UPDATED_EVENT,
} from "@/lib/ui-events";
import {
  evaluateAchievements,
  type Achievement,
} from "@/lib/achievements";
import {
  canShowEffectUnlockModal,
  getEffectsTabHref,
  getPendingEffectUnlocksStorageKey,
  isFocusTimerRunningFromRaw,
  mergePendingEffectUnlocks,
  parsePendingEffectUnlocks,
  type PendingEffectUnlockItem,
} from "@/lib/effect-unlock-queue";
import {
  getNameplateEffectById,
  getNameplateEffectForAchievement,
} from "@/lib/nameplate-effects";
import {
  getProfileEffectById,
  getProfileEffectsForAchievement,
  loadUnlockedChallengeEffects,
  type ProfileEffectId,
} from "@/lib/profile-effects";
import {
  consumeAndroidWidgetRoute,
  isAndroidNative,
} from "@/lib/android-screen-time";
import {
  addAndroidNowPlayingListener,
  getAndroidNowPlaying,
  loadLocalShareListening,
  NOW_PLAYING_UPDATED_EVENT,
  syncNowPlayingToSupabase,
  type NowPlayingData,
} from "@/lib/now-playing";
import {
  attachGlobalAudioUnlock,
  playSubtleCue,
  triggerHaptic,
} from "@/lib/haptics-audio";
import { markSessionsCacheDirty } from "@/lib/local-study-cache";
import { flushOfflineSessionQueue } from "@/lib/offline-session-queue";
import {
  analyzeExamFocusCheck,
  formatFocusCheckDuration,
  type FocusCheckSession,
} from "@/lib/exam-focus-check";
import {
  CURRENT_APP_VERSION,
  IS_PLAY_STORE_BUILD,
  fetchLatestAppVersion,
  isNewerAppVersion,
  markUpdateReminded,
  shouldRemindForUpdate,
  type AppVersionManifest,
} from "@/lib/app-version";
import {
  OPEN_WHATS_NEW_EVENT,
  markWhatsNewSeen,
  shouldShowWhatsNew,
} from "@/lib/changelog";
import {
  START_APP_GUIDE_TOUR_EVENT,
  getActiveGuideTourStep,
  markGuideTourCompleted,
  setActiveGuideTourStep,
} from "@/lib/app-guide";
import {
  primeCalmAlarmAudio,
  startCalmAlarmMusic,
  stopCalmAlarmMusic,
} from "@/lib/calm-alarm-audio";
import {
  STUDY_STARTED_TODAY_EVENT,
  buildDailyExamCountdownMessage,
  cancelAllSystemNotifications,
  cancelBreakAlarmNotification,
  ensureStudyRemindersChannel,
  formatBreakDurationLabel,
  getLocalDateKey,
  hasStartedStudyingTodayLocally,
  loadNotificationPrefs,
  markStudyStartedToday,
  requestNotificationPermissions,
  saveNotificationPrefs,
  scheduleBreakAlarmNotification,
  sendAppUpdateSystemNotification,
  sendInstantSystemNotification,
  syncDailyAndStreakSchedules,
  syncExamReminderSchedules,
  type NotificationPrefs,
} from "@/lib/notifications";
import {
  formatPhilosopherQuote,
  getPhilosopherQuoteForSlot,
} from "@/lib/philosopher-quotes";
import { parseDailyChampionQuote } from "@/lib/champion-quote";
import {
  getStudyDayDate,
  getStudyDayStartDate,
  getStudyWeekStartDate,
  toCalendarDateKey,
  toStudyDayKey,
} from "@/lib/study-day";
import {
  REFERRAL_UPDATED_EVENT,
  clearPendingReferralCode,
  dispatchReferralUpdated,
  readPendingReferralCode,
  redeemReferralCode,
} from "@/lib/referrals";
import { BILLING_UPDATED_EVENT, loadUserBillingProfile } from "@/lib/billing";
import {
  applyOledModeToDocument,
  applyProThemeToDocument,
  loadOledMode,
  loadSavedProTheme,
  saveAndApplyProTheme,
} from "@/lib/pro-theme";
import { hydrateCloudPreferences, scheduleCloudPreferencesPush } from "@/lib/cloud-prefs-sync";
import { migrateOwnBase64MediaToStorage } from "@/lib/media-storage";
import { syncUserCountryFromIp } from "@/lib/country-sync";
import { LOCAL_PREF_CHANGED_EVENT } from "@/lib/pref-sync-signal";
import { getUpcomingBlockWithinMinutes } from "@/lib/time-blocks";
import {
  LIVE_BREAK_STATUS_TOKEN,
  isLiveBreakStatus,
  loadActiveBreak,
  recordBreakSeconds,
  saveActiveBreak,
} from "@/lib/break-tracker";
import {
  computeNotificationUnreadCount,
  FRIENDSHIPS_UPDATED_EVENT,
  type FriendshipsUpdatedDetail,
  notifyFriendshipsUpdated,
  type PendingFriendRequest,
  removePendingFriendRequest,
  stripLegacyFriendRequestNotifications,
  upsertPendingFriendRequest,
} from "@/lib/friend-requests";
import { getFastSessionUser, supabase } from "@/lib/supabase";

export type { PendingFriendRequest };

type CompletedReferralNotificationRow = {
  id: string;
  referrer_id: string;
  referee_id: string;
  status: string;
  invitee_reward_granted: boolean;
  referrer_reward_granted: boolean;
  completed_at: string | null;
};

const REFERRAL_SILENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type AppNotification = {
  id: string;
  icon: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  read: boolean;
};

type ToastVariant =
  | "success"
  | "error"
  | "info"
  | "achievement"
  | "friend_live"
  | "friend_request"
  | "update";

type ToastItem = {
  id: string;
  variant: ToastVariant;
  title: string;
  body?: string;
  href?: string;
  friendRequest?: PendingFriendRequest;
};

type NotificationContextValue = {
  notifications: AppNotification[];
  unreadCount: number;
  pendingFriendRequests: PendingFriendRequest[];
  processingFriendRequestIds: number[];
  acceptFriendRequest: (friendshipId: number) => Promise<boolean>;
  rejectFriendRequest: (friendshipId: number) => Promise<boolean>;
  refreshPendingFriendRequests: (options?: { force?: boolean }) => Promise<void>;
  allNotificationsMuted: boolean;
  setAllNotificationsMuted: (muted: boolean) => void;
  toggleAllNotificationsMuted: () => void;
  markAsRead: (id: string) => void;
  markAllAsRead: () => void;
  clearNotifications: () => void;
  toast: {
    success: (title: string, body?: string) => void;
    error: (title: string, body?: string) => void;
    info: (title: string, body?: string, href?: string) => void;
    achievement: (title: string, body?: string) => void;
  };
  checkNewAchievements: () => Promise<void>;
  setDeferEffectUnlockModal: (deferred: boolean) => void;
  refreshSchedules: () => Promise<void>;
  availableUpdate: AppVersionManifest | null;
  checkForAppUpdate: (options?: {
    manual?: boolean;
  }) => Promise<AppVersionManifest | null>;
  breakAlarm: BreakAlarmState | null;
  startBreakAlarm: (options: {
    durationMinutes: number;
    subject: string;
    subjectColor: string;
  }) => void;
  cancelBreakAlarm: (options?: { skipBreakCleanup?: boolean }) => void;
  snoozeBreakAlarm: (minutes?: number) => void;
};

const NotificationContext = createContext<NotificationContextValue | null>(
  null
);

const MAX_STORED_NOTIFICATIONS = 25;
const BREAK_ALARM_STORAGE_KEY = "studytracker_break_alarm_v1";
const MAX_STALE_ALARM_MS = 2 * 60 * 60 * 1000;

function collectEffectsFromBadges(
  badges: Achievement[]
): PendingEffectUnlockItem[] {
  const nowIso = new Date().toISOString();
  const collected: PendingEffectUnlockItem[] = [];
  for (const badge of badges) {
    const profileEffects = getProfileEffectsForAchievement(badge.id);
    for (const fx of profileEffects) {
      collected.push({
        kind: "profile",
        effectId: fx.id,
        achievementId: badge.id,
        unlockedByLabel: badge.title,
        unlockedAtIso: nowIso,
      });
    }
    const nameplateFx = getNameplateEffectForAchievement(badge.id);
    if (nameplateFx) {
      collected.push({
        kind: "nameplate",
        effectId: nameplateFx.id,
        achievementId: badge.id,
        unlockedByLabel: badge.title,
        unlockedAtIso: nowIso,
      });
    }
  }
  return collected;
}

async function fetchRequesterProfileMap(
  requesterIds: string[]
): Promise<Record<string, { username: string; avatarUrl: string | null }>> {
  const uniqueIds = Array.from(new Set(requesterIds.filter(Boolean)));
  if (uniqueIds.length === 0) return {};

  const fullRes = await supabase
    .from("profiles")
    .select("user_id, username, avatar_url")
    .in("user_id", uniqueIds);

  let rows: Array<{
    user_id: string;
    username?: string | null;
    avatar_url?: string | null;
  }> | null = fullRes.data as Array<{
    user_id: string;
    username?: string | null;
    avatar_url?: string | null;
  }> | null;

  if (fullRes.error && fullRes.error.message.includes("avatar_url")) {
    const fallbackRes = await supabase
      .from("profiles")
      .select("user_id, username")
      .in("user_id", uniqueIds);
    rows = fallbackRes.data as Array<{
      user_id: string;
      username?: string | null;
    }> | null;
  }

  const profileMap: Record<
    string,
    { username: string; avatarUrl: string | null }
  > = {};
  (rows ?? []).forEach((p) => {
    profileMap[p.user_id] = {
      username: p.username || "student",
      avatarUrl: p.avatar_url ?? null,
    };
  });
  return profileMap;
}

function readStoredBreakAlarm(): BreakAlarmState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(BREAK_ALARM_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BreakAlarmState>;
    if (
      typeof parsed.id !== "string" ||
      typeof parsed.endTimestampMs !== "number" ||
      typeof parsed.durationMinutes !== "number"
    ) {
      return null;
    }
    return {
      id: parsed.id,
      subject: typeof parsed.subject === "string" ? parsed.subject : "",
      subjectColor:
        typeof parsed.subjectColor === "string"
          ? parsed.subjectColor
          : "#2dd4bf",
      durationMinutes: parsed.durationMinutes,
      startedAtMs:
        typeof parsed.startedAtMs === "number" ? parsed.startedAtMs : Date.now(),
      endTimestampMs: parsed.endTimestampMs,
      status: parsed.status === "ringing" ? "ringing" : "counting",
    };
  } catch {
    return null;
  }
}

function writeStoredBreakAlarm(alarm: BreakAlarmState | null) {
  if (typeof window === "undefined") return;
  try {
    if (!alarm) {
      localStorage.removeItem(BREAK_ALARM_STORAGE_KEY);
    } else {
      localStorage.setItem(BREAK_ALARM_STORAGE_KEY, JSON.stringify(alarm));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function toLocalDateKey(date: Date) {
  return toStudyDayKey(date);
}

const MAX_LIVE_ALERT_AGE_MS = 6 * 60 * 60 * 1000;

function formatStudySummaryDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe < 60) return `${safe}s`;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

function getWeekAndTodayBoundaries() {
  const now = new Date();
  return {
    todayStart: getStudyDayStartDate(now),
    weekStart: getStudyWeekStartDate(now),
  };
}

function buildFriendStudyingBody(
  todaySeconds: number,
  weekSeconds: number
): string {
  if (todaySeconds > 0 && weekSeconds > todaySeconds) {
    return `Studied today: ${formatStudySummaryDuration(todaySeconds)} · This week: ${formatStudySummaryDuration(weekSeconds)}`;
  }
  if (todaySeconds > 0) {
    return `Studied today: ${formatStudySummaryDuration(todaySeconds)} · Jump in to study together`;
  }
  if (weekSeconds > 0) {
    return `First session today · ${formatStudySummaryDuration(weekSeconds)} this week`;
  }
  return "Just started their first session today · Tap to join";
}

async function fetchFriendStudyTotals(friendUserId: string): Promise<{
  todaySeconds: number;
  weekSeconds: number;
}> {
  try {
    const { todayStart, weekStart } = getWeekAndTodayBoundaries();
    const { data, error } = await supabase
      .from("study_sessions")
      .select("duration, created_at")
      .eq("user_id", friendUserId)
      .gte("created_at", weekStart.toISOString());

    if (error || !Array.isArray(data)) {
      return { todaySeconds: 0, weekSeconds: 0 };
    }

    let todaySeconds = 0;
    let weekSeconds = 0;
    for (const row of data) {
      const dur = Math.max(0, Number(row.duration) || 0);
      weekSeconds += dur;
      if (new Date(row.created_at) >= todayStart) {
        todaySeconds += dur;
      }
    }
    return { todaySeconds, weekSeconds };
  } catch {
    return { todaySeconds: 0, weekSeconds: 0 };
  }
}

function readFriendLiveSeenMap(uid: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = sessionStorage.getItem(`studytracker_live_seen_${uid}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeFriendLiveSeenMap(uid: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(`studytracker_live_seen_${uid}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function readStringMap(key: string): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "string") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeStringMap(key: string, map: Record<string, string>) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(key, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function readFriendChampionSeenMap(uid: string): Record<string, string> {
  return readStringMap(`studyFriendChampionSeen_${uid}`);
}

function writeFriendChampionSeenMap(uid: string, map: Record<string, string>) {
  writeStringMap(`studyFriendChampionSeen_${uid}`, map);
}

function readFriendAheadMap(
  uid: string,
  scope: "today" | "week",
  periodKey: string
): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(
      `studyFriendAhead_${scope}_${uid}_${periodKey}`
    );
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "boolean") clean[k] = v;
    }
    return clean;
  } catch {
    return {};
  }
}

function writeFriendAheadMap(
  uid: string,
  scope: "today" | "week",
  periodKey: string,
  map: Record<string, boolean>
) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(
      `studyFriendAhead_${scope}_${uid}_${periodKey}`,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota errors
  }
}

function computeChampionQuoteFingerprint(
  todayKey: string,
  text: string,
  imageUrl: string | null
): string {
  return `${todayKey}:${text}:${imageUrl ? imageUrl.length : 0}`;
}

function computeTotalsFromSessions(
  sessions: Array<{ duration?: number | null; created_at: string }>
): { todaySeconds: number; weekSeconds: number } {
  const { todayStart, weekStart } = getWeekAndTodayBoundaries();
  const todayStartMs = todayStart.getTime();
  const weekStartMs = weekStart.getTime();
  let todaySeconds = 0;
  let weekSeconds = 0;

  for (const row of sessions) {
    const t = new Date(row.created_at).getTime();
    if (Number.isNaN(t)) continue;
    const dur = Math.max(0, Number(row.duration) || 0);
    if (t >= weekStartMs) {
      weekSeconds += dur;
    }
    if (t >= todayStartMs) {
      todaySeconds += dur;
    }
  }
  return { todaySeconds, weekSeconds };
}

function computeStreakAndStudiedToday(sessionIsos: string[]) {
  const studiedKeys = new Set(
    sessionIsos.map((iso) => toStudyDayKey(new Date(iso)))
  );
  const checkDate = getStudyDayDate(new Date());
  const todayKey = toCalendarDateKey(checkDate);
  const studiedToday = studiedKeys.has(todayKey);

  if (!studiedToday) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  let streak = 0;
  while (studiedKeys.has(toCalendarDateKey(checkDate))) {
    streak += 1;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  return { currentStreak: streak, studiedToday };
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error(
      "useNotifications must be used within NotificationProvider"
    );
  }
  return ctx;
}

export default function NotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingFriendRequests, setPendingFriendRequests] = useState<
    PendingFriendRequest[]
  >([]);
  const [processingFriendRequestIds, setProcessingFriendRequestIds] = useState<
    number[]
  >([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [allNotificationsMuted, setAllNotificationsMutedState] =
    useState(false);
  const [breakAlarm, setBreakAlarm] = useState<BreakAlarmState | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [availableUpdate, setAvailableUpdate] =
    useState<AppVersionManifest | null>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [guideTourStep, setGuideTourStep] = useState<number | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pendingEffectUnlocks, setPendingEffectUnlocks] = useState<
    PendingEffectUnlockItem[]
  >([]);
  const [isFocusTimerRunning, setIsFocusTimerRunning] = useState(false);
  const [deferEffectUnlockModal, setDeferEffectUnlockModal] = useState(false);
  const [myProfilePreview, setMyProfilePreview] = useState<{
    username: string;
    avatarUrl: string | null;
  }>({ username: "student", avatarUrl: null });

  const handleCloseWhatsNew = useCallback(() => {
    markWhatsNewSeen(CURRENT_APP_VERSION);
    setWhatsNewOpen(false);
  }, []);

  const userIdRef = useRef<string | null>(null);
  const knownChallengeEffectsRef = useRef<Set<string>>(new Set());
  const pendingFriendRequestsRef = useRef<PendingFriendRequest[]>([]);
  const processingFriendIdsRef = useRef<Set<number>>(new Set());
  const subscribeRealtimeRef = useRef<(() => Promise<void>) | null>(null);
  const lastPendingRefreshAtRef = useRef<number>(0);
  const prefsRef = useRef<NotificationPrefs>(loadNotificationPrefs());
  const acceptedFriendIdsRef = useRef<Set<string>>(new Set());
  const friendLiveSeenRef = useRef<Record<string, string>>({});
  const friendUsernamesRef = useRef<Record<string, string>>({});
  const friendChampionSeenRef = useRef<Record<string, string>>({});
  const friendSeenSessionIdsRef = useRef<Set<number>>(new Set());
  const myTotalsRef = useRef<{ todaySeconds: number; weekSeconds: number }>({
    todaySeconds: 0,
    weekSeconds: 0,
  });
  const friendTotalsRef = useRef<
    Record<string, { todaySeconds: number; weekSeconds: number }>
  >({});
  const breakAlarmRef = useRef<BreakAlarmState | null>(null);
  const triggeredAlarmIdRef = useRef<string | null>(null);
  const lastUpdateCheckAtRef = useRef<number>(0);
  const lastNativeScheduleSyncRef = useRef<{ ts: number; dateKey: string }>({
    ts: 0,
    dateKey: "",
  });
  const studiedTodayRef = useRef<boolean>(false);
  const upcomingExamsRef = useRef<
    Array<{ id?: number; title: string; subject: string | null; exam_date: string }>
  >([]);
  const userSessionsCacheRef = useRef<{
    userId: string;
    ts: number;
    rows: Array<{ duration: number; created_at: string }>;
  } | null>(null);
  const userSessionsInflightRef = useRef<
    Promise<Array<{ duration: number; created_at: string }> | null> | null
  >(null);

  const fetchUserSessionsCached = useCallback(
    async (
      uid: string,
      force = false
    ): Promise<Array<{ duration: number; created_at: string }> | null> => {
      const now = Date.now();
      const cached = userSessionsCacheRef.current;
      if (!force && cached && cached.userId === uid && now - cached.ts < 25_000) {
        return cached.rows;
      }
      if (!force && userSessionsInflightRef.current) {
        return userSessionsInflightRef.current;
      }

      const promise = (async () => {
        const { data } = await supabase
          .from("study_sessions")
          .select("duration, created_at")
          .eq("user_id", uid);
        if (!data) return null;
        userSessionsCacheRef.current = {
          userId: uid,
          ts: Date.now(),
          rows: data,
        };
        return data;
      })().finally(() => {
        userSessionsInflightRef.current = null;
      });

      userSessionsInflightRef.current = promise;
      return promise;
    },
    []
  );

  useEffect(() => {
    userIdRef.current = userId;
  }, [userId]);

  useEffect(() => {
    pendingFriendRequestsRef.current = pendingFriendRequests;
  }, [pendingFriendRequests]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncTimerRunning = () => {
      try {
        setIsFocusTimerRunning(
          isFocusTimerRunningFromRaw(window.localStorage.getItem("studyTimer"))
        );
      } catch {
        setIsFocusTimerRunning(false);
      }
    };
    const initTimer = window.setTimeout(syncTimerRunning, 0);
    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "studyTimer") {
        syncTimerRunning();
      }
    };
    window.addEventListener(STUDY_TIMER_UPDATED_EVENT, syncTimerRunning);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("focus", syncTimerRunning);
    document.addEventListener("visibilitychange", syncTimerRunning);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener(STUDY_TIMER_UPDATED_EVENT, syncTimerRunning);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("focus", syncTimerRunning);
      document.removeEventListener("visibilitychange", syncTimerRunning);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOpen = () => setWhatsNewOpen(true);
    window.addEventListener(OPEN_WHATS_NEW_EVENT, handleOpen);
    return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, handleOpen);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const syncTour = async () => {
      await Promise.resolve();
      if (!active) return;
      const savedStep = getActiveGuideTourStep();
      if (savedStep !== null) {
        setGuideTourStep(savedStep);
      }
    };
    void syncTour();

    const handleStartTour = (event: Event) => {
      const detail = (event as CustomEvent<{ step?: number }>).detail;
      const nextStep = typeof detail?.step === "number" ? detail.step : 0;
      setGuideTourStep(nextStep);
    };
    window.addEventListener(START_APP_GUIDE_TOUR_EVENT, handleStartTour);
    return () => {
      active = false;
      window.removeEventListener(START_APP_GUIDE_TOUR_EVENT, handleStartTour);
    };
  }, []);

  // Global keyboard shortcuts (?, and Vim-style G + key navigation)
  useEffect(() => {
    if (typeof window === "undefined") return;
    let gPending = false;
    let gTimer: ReturnType<typeof setTimeout> | null = null;

    const handleOpenShortcuts = () => setShortcutsOpen(true);
    window.addEventListener(OPEN_SHORTCUTS_MODAL_EVENT, handleOpenShortcuts);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      const lower = e.key.toLowerCase();
      if (gPending) {
        gPending = false;
        if (gTimer) {
          clearTimeout(gTimer);
          gTimer = null;
        }
        const routeMap: Record<string, string> = {
          d: "/dashboard",
          t: "/timer",
          f: "/friends",
          h: "/history",
          p: "/profile",
          s: "/settings",
        };
        const dest = routeMap[lower];
        if (dest) {
          e.preventDefault();
          router.push(dest);
        }
        return;
      }

      if (lower === "g") {
        gPending = true;
        if (gTimer) clearTimeout(gTimer);
        gTimer = setTimeout(() => {
          gPending = false;
        }, 900);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      if (gTimer) clearTimeout(gTimer);
      window.removeEventListener(OPEN_SHORTCUTS_MODAL_EVENT, handleOpenShortcuts);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [router]);

  useEffect(() => {
    if (!userId) return;
    if (!shouldShowWhatsNew(CURRENT_APP_VERSION)) return;
    const timer = setTimeout(() => {
      if (
        typeof document !== "undefined" &&
        document.querySelector('[aria-label="Welcome to StudyTracker setup"]')
      ) {
        return;
      }
      if (getActiveGuideTourStep() !== null) return;
      setWhatsNewOpen(true);
    }, 1200);
    return () => clearTimeout(timer);
  }, [userId]);

  const commitBreakAlarm = useCallback((next: BreakAlarmState | null) => {
    breakAlarmRef.current = next;
    writeStoredBreakAlarm(next);
    setBreakAlarm(next);
  }, []);

  const pushToast = useCallback(
    (
      variant: ToastVariant,
      title: string,
      body?: string,
      href?: string,
      options?: { bypassMute?: boolean; friendRequest?: PendingFriendRequest }
    ) => {
      if (
        prefsRef.current.allNotificationsMuted &&
        !options?.bypassMute &&
        variant !== "error"
      ) {
        return;
      }
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          variant,
          title,
          body,
          href,
          friendRequest: options?.friendRequest,
        },
      ]);

      const durationMs =
        variant === "friend_request"
          ? 8500
          : variant === "update"
            ? 8000
            : variant === "friend_live"
              ? 6500
              : 4500;
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistNotifications = useCallback(
    (uid: string | null, items: AppNotification[]) => {
      if (!uid || typeof window === "undefined") return;
      localStorage.setItem(
        `studyAppNotifications_${uid}`,
        JSON.stringify(items.slice(0, MAX_STORED_NOTIFICATIONS))
      );
    },
    []
  );

  const upsertNotification = useCallback(
    (uid: string | null, incoming: Omit<AppNotification, "read" | "createdAt"> & { createdAt?: string }) => {
      if (prefsRef.current.allNotificationsMuted) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) {
          return prev;
        }
        const next: AppNotification[] = [
          {
            id: incoming.id,
            icon: incoming.icon,
            title: incoming.title,
            body: incoming.body,
            href: incoming.href,
            createdAt: incoming.createdAt ?? new Date().toISOString(),
            read: false,
          },
          ...prev,
        ].slice(0, MAX_STORED_NOTIFICATIONS);
        persistNotifications(uid, next);
        return next;
      });
    },
    [persistNotifications]
  );

  const announceCompletedReferralRewards = useCallback(
    async (
      uid: string,
      rows: CompletedReferralNotificationRow[],
      options?: { suppressOldInitial?: boolean }
    ) => {
      if (typeof window === "undefined" || !uid || rows.length === 0) return;
      if (prefsRef.current.allNotificationsMuted) return;

      const seenKey = `studytracker_seen_referral_rewards_${uid}`;
      const hadSeenBefore = Boolean(localStorage.getItem(seenKey));
      let seenSet = new Set<string>();
      try {
        const raw = localStorage.getItem(seenKey);
        if (raw) {
          seenSet = new Set(JSON.parse(raw) as string[]);
        }
      } catch {
        seenSet = new Set<string>();
      }

      const pendingAlerts: Array<{
        key: string;
        notifId: string;
        title: string;
        body: string;
        isOldOnInitialLoad: boolean;
      }> = [];

      const referrerLookupIds = new Set<string>();
      for (const row of rows) {
        if (row.status !== "completed") continue;
        if (row.referrer_id === uid && row.referrer_reward_granted) {
          const key = `referrer_${row.id}`;
          if (!seenSet.has(key)) {
            referrerLookupIds.add(row.referee_id);
          }
        }
      }

      const usernameMap: Record<string, string> = {};
      if (referrerLookupIds.size > 0) {
        const { data: profs } = await supabase
          .from("profiles")
          .select("user_id, username")
          .in("user_id", Array.from(referrerLookupIds));
        if (profs) {
          for (const p of profs) {
            if (p.username) usernameMap[p.user_id] = p.username;
          }
        }
      }

      const nowMs = Date.now();
      for (const row of rows) {
        if (row.status !== "completed") continue;

        const completedMs = row.completed_at
          ? new Date(row.completed_at).getTime()
          : nowMs;
        const isOld =
          Boolean(options?.suppressOldInitial) &&
          !hadSeenBefore &&
          Number.isFinite(completedMs) &&
          nowMs - completedMs > REFERRAL_SILENT_AGE_MS;

        if (row.referee_id === uid && row.invitee_reward_granted) {
          const key = `invitee_${row.id}`;
          if (!seenSet.has(key)) {
            seenSet.add(key);
            pendingAlerts.push({
              key,
              notifId: `ref_invitee_${row.id}`,
              title: "+1 Month Free Pro Unlocked!",
              body: "You completed 5 study days & 10 hours! 30 days of StudyTracker Pro were added to your account.",
              isOldOnInitialLoad: isOld,
            });
          }
        }

        if (row.referrer_id === uid && row.referrer_reward_granted) {
          const key = `referrer_${row.id}`;
          if (!seenSet.has(key)) {
            seenSet.add(key);
            const friendName = usernameMap[row.referee_id];
            pendingAlerts.push({
              key,
              notifId: `ref_referrer_${row.id}`,
              title: "+1 Month Free Pro Unlocked!",
              body: friendName
                ? `Your invited friend (@${friendName}) hit 5 study days & 10 hours! 30 days of StudyTracker Pro were added to your account.`
                : "Your invited friend hit 5 study days & 10 hours! 30 days of StudyTracker Pro were added to your account.",
              isOldOnInitialLoad: isOld,
            });
          }
        }
      }

      if (pendingAlerts.length === 0) return;

      try {
        localStorage.setItem(seenKey, JSON.stringify(Array.from(seenSet)));
      } catch {
        // Ignore storage quota errors
      }

      let announcedAny = false;
      for (const alert of pendingAlerts) {
        if (alert.isOldOnInitialLoad) continue;
        announcedAny = true;
        pushToast(
          "achievement",
          `🎁 ${alert.title}`,
          alert.body,
          "/settings#referrals"
        );
        upsertNotification(uid, {
          id: alert.notifId,
          icon: "🎁",
          title: alert.title,
          body: alert.body,
          href: "/settings#referrals",
        });
        if (
          Capacitor.isNativePlatform() ||
          (typeof document !== "undefined" && document.hidden)
        ) {
          void sendInstantSystemNotification({
            title: `🎁 ${alert.title}`,
            body: alert.body,
          });
        }
      }

      if (announcedAny) {
        dispatchReferralUpdated();
      }
    },
    [pushToast, upsertNotification]
  );

  const triggerBreakAlarm = useCallback(
    (alarm: BreakAlarmState) => {
      if (triggeredAlarmIdRef.current === alarm.id) {
        if (breakAlarmRef.current?.status !== "ringing") {
          commitBreakAlarm({ ...alarm, status: "ringing" });
        }
        return;
      }

      triggeredAlarmIdRef.current = alarm.id;
      const ringingState: BreakAlarmState = { ...alarm, status: "ringing" };
      commitBreakAlarm(ringingState);
      setAudioBlocked(false);

      triggerHaptic("warning");
      playSubtleCue("break_end");
      startCalmAlarmMusic({
        onBlocked: () => setAudioBlocked(true),
      });

      const durationLabel = formatBreakDurationLabel(alarm.durationMinutes);
      const body = alarm.subject
        ? `Your ${durationLabel} break is over. Next up: ${alarm.subject}`
        : `Your ${durationLabel} break is over. Ready to focus again!`;

      upsertNotification(userIdRef.current, {
        id: `break-alarm-${alarm.id}`,
        icon: "🔔",
        title: "Break Complete — Time to Study",
        body,
        href: "/timer",
      });

      if (
        !Capacitor.isNativePlatform() &&
        typeof document !== "undefined" &&
        document.hidden
      ) {
        void sendInstantSystemNotification({
          title: "Break Complete — Time to Study",
          body,
        });
      }
    },
    [commitBreakAlarm, upsertNotification]
  );

  const broadcastBreakPresence = useCallback(
    async (explicitUserId: string | null, breakStartedAtMs: number | null) => {
      try {
        const resolvedUid =
          explicitUserId ||
          userIdRef.current ||
          (await getFastSessionUser())?.id ||
          null;
        if (!resolvedUid) return;

        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.removeItem(
              `studytracker_friends_cache_v1_${resolvedUid}`
            );
          } catch {
            // Ignore storage quota errors
          }
        }

        if (breakStartedAtMs !== null) {
          await supabase
            .from("profiles")
            .update({
              studying_subject: LIVE_BREAK_STATUS_TOKEN,
              studying_started_at: new Date(breakStartedAtMs).toISOString(),
            })
            .eq("user_id", resolvedUid);
        } else {
          await supabase
            .from("profiles")
            .update({
              studying_subject: null,
              studying_started_at: null,
            })
            .eq("user_id", resolvedUid)
            .like("studying_subject", `${LIVE_BREAK_STATUS_TOKEN}%`);
        }
      } catch {
        // Optional live status columns may not exist yet
      }
    },
    []
  );

  const startBreakAlarm = useCallback(
    (options: {
      durationMinutes: number;
      subject: string;
      subjectColor: string;
    }) => {
      const clampedMinutes = Math.max(
        1,
        Math.min(1440, Math.round(options.durationMinutes) || 10)
      );
      const now = Date.now();
      const endTimestampMs = now + clampedMinutes * 60 * 1000;
      const nextAlarm: BreakAlarmState = {
        id: `${now}_${Math.random().toString(36).slice(2, 7)}`,
        subject: options.subject,
        subjectColor: options.subjectColor || "#60a5fa",
        durationMinutes: clampedMinutes,
        startedAtMs: now,
        endTimestampMs,
        status: "counting",
      };

      primeCalmAlarmAudio();
      stopCalmAlarmMusic();
      triggeredAlarmIdRef.current = null;
      setAudioBlocked(false);
      commitBreakAlarm(nextAlarm);

      const resolvedUid = userIdRef.current;
      const existingBreak = loadActiveBreak(resolvedUid);
      const breakStartMs = existingBreak?.startedAtMs ?? now;
      if (!existingBreak) {
        saveActiveBreak(resolvedUid, {
          startedAtMs: breakStartMs,
          autoResumeStudy: false,
        });
      }
      void broadcastBreakPresence(resolvedUid, breakStartMs);

      void scheduleBreakAlarmNotification({
        endTimestampMs,
        durationMinutes: clampedMinutes,
        subject: options.subject,
      });

      pushToast(
        "success",
        `Break alarm set for ${formatBreakDurationLabel(clampedMinutes)}`,
        "A calm alarm will remind you when it's time to return to focus."
      );
    },
    [broadcastBreakPresence, commitBreakAlarm, pushToast]
  );

  const cancelBreakAlarm = useCallback(
    (options?: { skipBreakCleanup?: boolean }) => {
      const currentAlarm = breakAlarmRef.current;
      stopCalmAlarmMusic();
      triggeredAlarmIdRef.current = null;
      setAudioBlocked(false);
      commitBreakAlarm(null);
      void cancelBreakAlarmNotification();

      if (options?.skipBreakCleanup) return;

      const resolvedUid = userIdRef.current;
      const activeBreak = loadActiveBreak(resolvedUid);
      const breakStartedMs =
        activeBreak?.startedAtMs ?? currentAlarm?.startedAtMs ?? null;
      saveActiveBreak(resolvedUid, null);
      if (breakStartedMs !== null) {
        const elapsedSecs = Math.max(
          0,
          Math.floor((Date.now() - breakStartedMs) / 1000)
        );
        if (elapsedSecs >= 5) {
          recordBreakSeconds(resolvedUid, elapsedSecs);
        }
      }
      void broadcastBreakPresence(resolvedUid, null);
    },
    [broadcastBreakPresence, commitBreakAlarm]
  );

  const snoozeBreakAlarm = useCallback(
    (minutes = 5) => {
      const current = breakAlarmRef.current;
      startBreakAlarm({
        durationMinutes: minutes,
        subject: current?.subject ?? "",
        subjectColor: current?.subjectColor ?? "#2dd4bf",
      });
    },
    [startBreakAlarm]
  );

  const handleBackToTimerFromAlarm = useCallback(() => {
    cancelBreakAlarm();
    router.push("/timer");
  }, [cancelBreakAlarm, router]);

  const handleUnlockCalmAudio = useCallback(() => {
    primeCalmAlarmAudio();
    setAudioBlocked(false);
    startCalmAlarmMusic({
      onBlocked: () => setAudioBlocked(true),
    });
  }, []);

  useEffect(() => {
    return attachGlobalAudioUnlock();
  }, []);

  useEffect(() => {
    let active = true;
    const hydrateBreakAlarm = async () => {
      await Promise.resolve();
      if (!active) return;
      const stored = readStoredBreakAlarm();
      if (!stored) return;

      const now = Date.now();
      if (now - stored.endTimestampMs > MAX_STALE_ALARM_MS) {
        writeStoredBreakAlarm(null);
        return;
      }

      if (stored.status === "ringing" || now >= stored.endTimestampMs) {
        triggerBreakAlarm(stored);
      } else {
        commitBreakAlarm(stored);
        const existingBreak = loadActiveBreak(userIdRef.current);
        void broadcastBreakPresence(
          userIdRef.current,
          existingBreak?.startedAtMs ?? stored.startedAtMs
        );
      }
    };

    void hydrateBreakAlarm();
    return () => {
      active = false;
      stopCalmAlarmMusic();
    };
  }, [broadcastBreakPresence, commitBreakAlarm, triggerBreakAlarm]);

  useEffect(() => {
    if (!breakAlarm || breakAlarm.status !== "counting") return;

    const checkAlarm = () => {
      const current = breakAlarmRef.current;
      if (!current || current.status !== "counting") return;
      if (Date.now() >= current.endTimestampMs) {
        triggerBreakAlarm(current);
      }
    };

    const delayMs = Math.min(
      2_147_483_647,
      Math.max(0, breakAlarm.endTimestampMs - Date.now())
    );
    const timeoutId = window.setTimeout(checkAlarm, delayMs);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkAlarm();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", checkAlarm);

    return () => {
      window.clearTimeout(timeoutId);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", checkAlarm);
    };
  }, [breakAlarm, triggerBreakAlarm]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let cancelled = false;
    const listenerPromise = LocalNotifications.addListener(
      "localNotificationActionPerformed",
      (event) => {
        if (cancelled) return;
        const extra = event.notification.extra as
          | { type?: string; route?: string }
          | undefined;
        if (extra?.type === "break_alarm") {
          const current = breakAlarmRef.current ?? readStoredBreakAlarm();
          if (current) {
            triggerBreakAlarm(current);
          } else {
            router.push("/timer");
          }
        } else if (extra?.type === "app_update") {
          router.push("/download");
        } else if (
          typeof extra?.route === "string" &&
          extra.route.startsWith("/")
        ) {
          router.push(extra.route);
        }
      }
    );

    return () => {
      cancelled = true;
      void listenerPromise.then((handle) => handle.remove()).catch(() => {});
    };
  }, [router, triggerBreakAlarm]);

  const checkForAppUpdate = useCallback(
    async (options?: { manual?: boolean }): Promise<AppVersionManifest | null> => {
      if (typeof window === "undefined") return null;

      if (IS_PLAY_STORE_BUILD && Capacitor.isNativePlatform()) {
        setAvailableUpdate(null);
        if (options?.manual) {
          pushToast(
            "info",
            "Managed by Google Play",
            "StudyTracker updates are delivered automatically through Google Play.",
            undefined,
            { bypassMute: true }
          );
        }
        return null;
      }

      const now = Date.now();
      if (!options?.manual && now - lastUpdateCheckAtRef.current < 15 * 60 * 1000) {
        return null;
      }
      lastUpdateCheckAtRef.current = now;

      const remote = await fetchLatestAppVersion();
      if (!remote) {
        if (options?.manual) {
          pushToast(
            "info",
            "Could not check for updates",
            "Check your internet connection and try again.",
            undefined,
            { bypassMute: true }
          );
        }
        return null;
      }

      if (!isNewerAppVersion(remote)) {
        setAvailableUpdate(null);
        if (options?.manual) {
          pushToast(
            "success",
            "You're up to date!",
            `StudyTracker v${CURRENT_APP_VERSION} is the latest version.`,
            undefined,
            { bypassMute: true }
          );
        }
        return null;
      }

      setAvailableUpdate(remote);
      if (!options?.manual && prefsRef.current.allNotificationsMuted) {
        return remote;
      }
      const isNative = Capacitor.isNativePlatform();

      if (userIdRef.current) {
        upsertNotification(userIdRef.current, {
          id: `app_update_v${remote.buildCode}`,
          icon: "⬆️",
          title: `Update Available (v${remote.version})`,
          body: isNative
            ? remote.notes
              ? `Tap to download the new Android APK. ${remote.notes}`
              : "A new StudyTracker APK is ready. Tap to download & install."
            : "A newer version of StudyTracker is live. Refresh to get the latest features.",
          href: "/download",
        });
      }

      if (
        options?.manual ||
        (prefsRef.current.appUpdateAlertsEnabled &&
          shouldRemindForUpdate(remote.buildCode))
      ) {
        markUpdateReminded(remote.buildCode);
        pushToast(
          "update",
          `Update Available (v${remote.version})`,
          isNative
            ? "Tap to download and install the latest StudyTracker APK."
            : "Tap to refresh StudyTracker to the newest version.",
          isNative ? "/download" : undefined,
          options?.manual ? { bypassMute: true } : undefined
        );

        if (isNative || (typeof document !== "undefined" && document.hidden)) {
          void sendAppUpdateSystemNotification({
            version: remote.version,
            notes: remote.notes,
            apkUrl: remote.apkUrl,
          });
        }
      }

      return remote;
    },
    [pushToast, upsertNotification]
  );

  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void checkForAppUpdate();
    }, 2500);

    const handleVisibleCheck = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible"
      ) {
        void checkForAppUpdate();
      }
    };

    const handleFocusCheck = () => {
      void checkForAppUpdate();
    };

    document.addEventListener("visibilitychange", handleVisibleCheck);
    window.addEventListener("focus", handleFocusCheck);

    const interval = window.setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      void checkForAppUpdate();
    }, 30 * 60 * 1000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibleCheck);
      window.removeEventListener("focus", handleFocusCheck);
    };
  }, [checkForAppUpdate]);

  const markAsRead = useCallback(
    (id: string) => {
      setNotifications((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        persistNotifications(userId, next);
        return next;
      });
    },
    [persistNotifications, userId]
  );

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      persistNotifications(userId, next);
      return next;
    });
  }, [persistNotifications, userId]);

  const clearNotifications = useCallback(() => {
    setNotifications([]);
    if (userId && typeof window !== "undefined") {
      localStorage.removeItem(`studyAppNotifications_${userId}`);
    }
  }, [userId]);

  const persistAndQueueEffectUnlocks = useCallback(
    (uid: string, incoming: PendingEffectUnlockItem[]) => {
      if (!uid || incoming.length === 0) return;

      setPendingEffectUnlocks((prev) => {
        const next = mergePendingEffectUnlocks(prev, incoming);
        if (typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              getPendingEffectUnlocksStorageKey(uid),
              JSON.stringify(next)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
        return next;
      });

      if (!prefsRef.current.allNotificationsMuted) {
        for (const item of incoming) {
          const def =
            item.kind === "profile"
              ? getProfileEffectById(item.effectId)
              : getNameplateEffectById(item.effectId);
          if (!def) continue;
          upsertNotification(uid, {
            id: `fx_${item.kind}_${item.effectId}`,
            icon: def.icon,
            title: `Effect Unlocked: ${def.name}`,
            body: "Tap to preview and equip in your Effects tab.",
            href: getEffectsTabHref(item.kind),
          });
        }
      }
    },
    [upsertNotification]
  );

  const handleDismissEffectUnlockModal = useCallback(() => {
    const uid = userIdRef.current;
    setPendingEffectUnlocks([]);
    if (uid && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(getPendingEffectUnlocksStorageKey(uid));
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const handleOpenEffectsFromModal = useCallback(
    (href: string) => {
      handleDismissEffectUnlockModal();
      router.push(href);
    },
    [handleDismissEffectUnlockModal, router]
  );

  const removeLegacyFriendRequestNotification = useCallback(
    (uid: string | null, friendshipId: number) => {
      const legacyId = `freq_${friendshipId}`;
      setNotifications((prev) => {
        if (!prev.some((n) => n.id === legacyId)) return prev;
        const next = prev.filter((n) => n.id !== legacyId);
        persistNotifications(uid, next);
        return next;
      });
    },
    [persistNotifications]
  );

  const dismissFriendRequestToasts = useCallback((friendshipId: number) => {
    setToasts((prev) => prev.filter((t) => t.friendRequest?.id !== friendshipId));
  }, []);

  const refreshPendingFriendRequests = useCallback(
    async (options?: { force?: boolean }) => {
      const uid = userIdRef.current;
      if (!uid) return;
      if (!options?.force && Date.now() - lastPendingRefreshAtRef.current < 10_000) {
        return;
      }

      const { data: rows, error } = await supabase
        .from("friendships")
        .select("id, requester_id, created_at")
        .eq("addressee_id", uid)
        .eq("status", "pending");

      if (error || userIdRef.current !== uid) return;

      lastPendingRefreshAtRef.current = Date.now();
      if (!rows || rows.length === 0) {
        setPendingFriendRequests([]);
        return;
      }

      const profileMap = await fetchRequesterProfileMap(
        rows.map((r) => r.requester_id)
      );
      if (userIdRef.current !== uid) return;

      let next: PendingFriendRequest[] = [];
      for (const row of rows) {
        const prof = profileMap[row.requester_id];
        next = upsertPendingFriendRequest(next, {
          id: row.id,
          requesterId: row.requester_id,
          username: prof?.username || "student",
          avatarUrl: prof?.avatarUrl ?? null,
          createdAt: row.created_at || new Date().toISOString(),
        });
      }
      setPendingFriendRequests(next);
    },
    []
  );

  const acceptFriendRequest = useCallback(
    async (friendshipId: number): Promise<boolean> => {
      const uid = userIdRef.current;
      if (!uid || processingFriendIdsRef.current.has(friendshipId)) {
        return false;
      }

      processingFriendIdsRef.current.add(friendshipId);
      setProcessingFriendRequestIds(Array.from(processingFriendIdsRef.current));
      const existing = pendingFriendRequestsRef.current.find(
        (r) => r.id === friendshipId
      );

      try {
        const { data, error } = await supabase
          .from("friendships")
          .update({ status: "accepted" })
          .eq("id", friendshipId)
          .eq("addressee_id", uid)
          .select("id");

        if (error) {
          pushToast("error", "Could not accept friend request", error.message);
          return false;
        }

        setPendingFriendRequests((prev) =>
          removePendingFriendRequest(prev, friendshipId)
        );
        dismissFriendRequestToasts(friendshipId);
        removeLegacyFriendRequestNotification(uid, friendshipId);

        if (!data || data.length === 0) {
          pushToast(
            "info",
            "Friend request is no longer pending",
            undefined,
            undefined,
            { bypassMute: true }
          );
          void refreshPendingFriendRequests({ force: true });
          return false;
        }

        if (existing?.requesterId) {
          acceptedFriendIdsRef.current.add(existing.requesterId);
          friendUsernamesRef.current[existing.requesterId] = existing.username;
          void subscribeRealtimeRef.current?.();
        }

        pushToast(
          "success",
          existing
            ? `Accepted @${existing.username}! 🎉`
            : "Friend added! 🎉",
          "You can now compare study times on Friends.",
          "/friends",
          { bypassMute: true }
        );
        notifyFriendshipsUpdated({
          source: "notification",
          action: "accepted",
          friendshipId,
          requesterId: existing?.requesterId,
        });
        return true;
      } finally {
        processingFriendIdsRef.current.delete(friendshipId);
        setProcessingFriendRequestIds(Array.from(processingFriendIdsRef.current));
      }
    },
    [
      dismissFriendRequestToasts,
      pushToast,
      refreshPendingFriendRequests,
      removeLegacyFriendRequestNotification,
    ]
  );

  const rejectFriendRequest = useCallback(
    async (friendshipId: number): Promise<boolean> => {
      const uid = userIdRef.current;
      if (!uid || processingFriendIdsRef.current.has(friendshipId)) {
        return false;
      }

      processingFriendIdsRef.current.add(friendshipId);
      setProcessingFriendRequestIds(Array.from(processingFriendIdsRef.current));
      const existing = pendingFriendRequestsRef.current.find(
        (r) => r.id === friendshipId
      );

      try {
        const { data, error } = await supabase
          .from("friendships")
          .delete()
          .eq("id", friendshipId)
          .eq("addressee_id", uid)
          .select("id");

        if (error) {
          pushToast("error", "Could not reject friend request", error.message);
          return false;
        }

        setPendingFriendRequests((prev) =>
          removePendingFriendRequest(prev, friendshipId)
        );
        dismissFriendRequestToasts(friendshipId);
        removeLegacyFriendRequestNotification(uid, friendshipId);

        if (!data || data.length === 0) {
          pushToast(
            "info",
            "Friend request is no longer pending",
            undefined,
            undefined,
            { bypassMute: true }
          );
          return false;
        }

        pushToast(
          "info",
          existing
            ? `Rejected request from @${existing.username}`
            : "Friend request rejected",
          undefined,
          undefined,
          { bypassMute: true }
        );
        notifyFriendshipsUpdated({
          source: "notification",
          action: "rejected",
          friendshipId,
          requesterId: existing?.requesterId,
        });
        return true;
      } finally {
        processingFriendIdsRef.current.delete(friendshipId);
        setProcessingFriendRequestIds(Array.from(processingFriendIdsRef.current));
      }
    },
    [dismissFriendRequestToasts, pushToast, removeLegacyFriendRequestNotification]
  );

  const checkNewAchievements = useCallback(async () => {
    const user = await getFastSessionUser();
    if (!user) return;

    const sessions = await fetchUserSessionsCached(user.id, true);

    if (!sessions) return;

    const badges = evaluateAchievements(sessions);
    const unlockedIds = badges.filter((b) => b.unlocked).map((b) => b.id);
    const storageKey = `studyUnlockedBadges_${user.id}`;
    const rawPrev = localStorage.getItem(storageKey);

    if (!rawPrev) {
      localStorage.setItem(storageKey, JSON.stringify(unlockedIds));
    } else {
      try {
        const prevSet = new Set(JSON.parse(rawPrev) as string[]);
        const newlyUnlocked = badges.filter(
          (b) => b.unlocked && !prevSet.has(b.id)
        );

        localStorage.setItem(storageKey, JSON.stringify(unlockedIds));

        if (newlyUnlocked.length > 0) {
          const unlockedEffects = collectEffectsFromBadges(newlyUnlocked);
          persistAndQueueEffectUnlocks(user.id, unlockedEffects);
        }

        if (!prefsRef.current.allNotificationsMuted) {
          newlyUnlocked.forEach((badge) => {
            const title = `Achievement Unlocked: ${badge.title}`;
            pushToast("achievement", `${badge.icon} ${title}`, badge.description);
            upsertNotification(user.id, {
              id: `ach_${badge.id}`,
              icon: badge.icon,
              title,
              body: badge.description,
              href: "/dashboard",
            });
            if (typeof document !== "undefined" && document.hidden) {
              sendInstantSystemNotification({
                title: `${badge.icon} ${title}`,
                body: badge.description,
              });
            }
          });
        }
      } catch {
        localStorage.setItem(storageKey, JSON.stringify(unlockedIds));
      }
    }

    // Also refresh streak-saver & hourly start schedules after logging a session
    const nextMyTotals = computeTotalsFromSessions(sessions);
    myTotalsRef.current = nextMyTotals;
    const { todayStart, weekStart } = getWeekAndTodayBoundaries();
    const todayKey = toLocalDateKey(todayStart);
    const weekKey = toLocalDateKey(weekStart);
    const aheadToday = readFriendAheadMap(user.id, "today", todayKey);
    const aheadWeek = readFriendAheadMap(user.id, "week", weekKey);
    let aheadTodayChanged = false;
    let aheadWeekChanged = false;
    for (const [fid, ft] of Object.entries(friendTotalsRef.current)) {
      if (aheadToday[fid] && nextMyTotals.todaySeconds >= ft.todaySeconds) {
        aheadToday[fid] = false;
        aheadTodayChanged = true;
      }
      if (aheadWeek[fid] && nextMyTotals.weekSeconds >= ft.weekSeconds) {
        aheadWeek[fid] = false;
        aheadWeekChanged = true;
      }
    }
    if (aheadTodayChanged) {
      writeFriendAheadMap(user.id, "today", todayKey, aheadToday);
    }
    if (aheadWeekChanged) {
      writeFriendAheadMap(user.id, "week", weekKey, aheadWeek);
    }

    const { currentStreak, studiedToday } = computeStreakAndStudiedToday(
      sessions.map((s) => s.created_at)
    );
    if (studiedToday) {
      markStudyStartedToday(user.id);
    }
    const effectiveStudiedToday =
      studiedToday || hasStartedStudyingTodayLocally(user.id);
    studiedTodayRef.current = effectiveStudiedToday;
    await syncDailyAndStreakSchedules({
      prefs: prefsRef.current,
      currentStreak,
      studiedToday: effectiveStudiedToday,
    });

    // Check if this session completed a pending referral milestone for the current user
    try {
      const { data: completedReferrals } = await supabase
        .from("referrals")
        .select(
          "id, referrer_id, referee_id, status, invitee_reward_granted, referrer_reward_granted, completed_at"
        )
        .eq("referee_id", user.id)
        .eq("status", "completed");

      if (completedReferrals && completedReferrals.length > 0) {
        await announceCompletedReferralRewards(
          user.id,
          completedReferrals as CompletedReferralNotificationRow[]
        );
      }
      dispatchReferralUpdated();
    } catch {
      // Ignore if referral schema is not yet applied
    }
  }, [
    announceCompletedReferralRewards,
    fetchUserSessionsCached,
    persistAndQueueEffectUnlocks,
    pushToast,
    upsertNotification,
  ]);

  const maybeTriggerWebDailyExamCountdown = useCallback(
    (
      uid: string,
      exams: Array<{ title: string; subject: string | null; exam_date: string }>,
      prefs: NotificationPrefs,
      now: Date
    ) => {
      if (Capacitor.isNativePlatform()) return;
      if (prefs.allNotificationsMuted) return;
      if (!prefs.examRemindersEnabled || exams.length === 0) return;

      const [mh, mm] = (prefs.hourlyStartMorningTime || "08:00")
        .split(":")
        .map(Number);
      const morningStartMinutes =
        (Number.isFinite(mh) ? mh : 8) * 60 + (Number.isFinite(mm) ? mm : 0);
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      if (nowMinutes < morningStartMinutes) return;

      const todayKey = toLocalDateKey(now);
      const storageKey = `studyDailyExamNotif_${uid}_${todayKey}`;
      try {
        if (localStorage.getItem(storageKey)) return;
      } catch {
        return;
      }

      const msg = buildDailyExamCountdownMessage(exams, now);
      if (!msg) return;

      try {
        localStorage.setItem(storageKey, "1");
      } catch {
        // Ignore storage quota errors
      }

      upsertNotification(uid, {
        id: `exam_countdown_${todayKey}`,
        icon: "📅",
        title: msg.title,
        body: msg.body,
        href: "/dashboard",
      });
      pushToast("info", msg.title, msg.body, "/dashboard");
      void sendInstantSystemNotification({
        title: msg.title,
        body: msg.body,
      });
    },
    [pushToast, upsertNotification]
  );

  const maybeTriggerWebDailyQuote = useCallback(
    (uid: string, prefs: NotificationPrefs, now: Date) => {
      if (Capacitor.isNativePlatform()) return;
      if (prefs.allNotificationsMuted) return;
      if (!prefs.motivationQuotesEnabled || now.getHours() < 13) return;

      const todayKey = toLocalDateKey(now);
      const storageKey = `studyDailyQuoteNotif_${uid}_${todayKey}`;
      try {
        if (localStorage.getItem(storageKey)) return;
        localStorage.setItem(storageKey, "1");
      } catch {
        return;
      }

      const quote = getPhilosopherQuoteForSlot(`daily-quote-${todayKey}`, 0);
      const title = `Daily Philosophy · ${quote.author} ✨`;
      const body = `"${quote.text}"`;
      upsertNotification(uid, {
        id: `daily_quote_${todayKey}`,
        icon: "✨",
        title,
        body,
        href: "/timer",
      });
      pushToast("info", title, body, "/timer");
      void sendInstantSystemNotification({ title, body });
    },
    [pushToast, upsertNotification]
  );

  const refreshSchedules = useCallback(async () => {
    const prefs = loadNotificationPrefs();
    prefsRef.current = prefs;

    const user = await getFastSessionUser();
    if (!user) return;

    const [sessions, examsRes] = await Promise.all([
      fetchUserSessionsCached(user.id),
      supabase
        .from("exams")
        .select("id, title, subject, exam_date")
        .eq("user_id", user.id),
    ]);

    const { currentStreak, studiedToday } = computeStreakAndStudiedToday(
      (sessions || []).map((s) => s.created_at)
    );
    const effectiveStudiedToday =
      studiedToday || hasStartedStudyingTodayLocally(user.id);
    studiedTodayRef.current = effectiveStudiedToday;

    await syncDailyAndStreakSchedules({
      prefs,
      currentStreak,
      studiedToday: effectiveStudiedToday,
    });

    if (!examsRes.error && examsRes.data) {
      upcomingExamsRef.current = examsRes.data;
      await syncExamReminderSchedules(
        examsRes.data,
        prefs.examRemindersEnabled,
        prefs.hourlyStartMorningTime
      );
    }
  }, [fetchUserSessionsCached]);

  // Refresh schedules immediately when a study session starts today
  useEffect(() => {
    const handleStudyStarted = () => {
      studiedTodayRef.current = true;
      userSessionsCacheRef.current = null;
      void refreshSchedules();
    };
    window.addEventListener(STUDY_STARTED_TODAY_EVENT, handleStudyStarted);
    return () =>
      window.removeEventListener(
        STUDY_STARTED_TODAY_EVENT,
        handleStudyStarted
      );
  }, [refreshSchedules]);

  // Resync mobile local notification schedules on foreground resume or date rollover
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const handleResumeSync = () => {
      const todayKey = getLocalDateKey();
      const last = lastNativeScheduleSyncRef.current;
      const nowEpoch = Date.now();
      if (last.dateKey !== todayKey || nowEpoch - last.ts >= 15 * 60 * 1000) {
        lastNativeScheduleSyncRef.current = { ts: nowEpoch, dateKey: todayKey };
        void refreshSchedules();
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        handleResumeSync();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleResumeSync);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleResumeSync);
    };
  }, [refreshSchedules]);

  const setAllNotificationsMuted = useCallback((muted: boolean) => {
    const next: NotificationPrefs = {
      ...loadNotificationPrefs(),
      allNotificationsMuted: muted,
    };
    prefsRef.current = next;
    setAllNotificationsMutedState(muted);
    if (muted) {
      setToasts([]);
      void cancelAllSystemNotifications();
    }
    saveNotificationPrefs(next);
  }, []);

  const toggleAllNotificationsMuted = useCallback(() => {
    setAllNotificationsMuted(!prefsRef.current.allNotificationsMuted);
  }, [setAllNotificationsMuted]);

  // Hydrate master mute state after mount and keep tabs in sync
  useEffect(() => {
    const syncFromStorage = () => {
      const next = loadNotificationPrefs();
      prefsRef.current = next;
      setAllNotificationsMutedState(next.allNotificationsMuted);
      if (next.allNotificationsMuted) {
        setToasts([]);
        void cancelAllSystemNotifications();
      }
    };

    const rafId = window.requestAnimationFrame(syncFromStorage);
    const handleStorage = (event: StorageEvent) => {
      if (event.key === "studyNotificationPrefs") {
        syncFromStorage();
      }
    };

    window.addEventListener("storage", handleStorage);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  // Listen to preference updates from /settings or Navbar
  useEffect(() => {
    const handlePrefsChanged = () => {
      const next = loadNotificationPrefs();
      prefsRef.current = next;
      setAllNotificationsMutedState(next.allNotificationsMuted);
      if (next.allNotificationsMuted) {
        setToasts([]);
        void cancelAllSystemNotifications();
      } else {
        void refreshSchedules();
      }
    };

    window.addEventListener(
      "study-notification-prefs-changed",
      handlePrefsChanged
    );
    return () =>
      window.removeEventListener(
        "study-notification-prefs-changed",
        handlePrefsChanged
      );
  }, [refreshSchedules]);

  // Mark the welcome free-trial notification read once activated
  useEffect(() => {
    const handleReferralUpdated = () => {
      const uid = userIdRef.current;
      if (uid) {
        markAsRead(`welcome_free_trial_${uid}`);
      }
    };

    window.addEventListener(REFERRAL_UPDATED_EVENT, handleReferralUpdated);
    return () =>
      window.removeEventListener(REFERRAL_UPDATED_EVENT, handleReferralUpdated);
  }, [markAsRead]);

  // Web-browser fallback reminder checker (every 30s when tab is open on desktop/web)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) return;

    const interval = setInterval(() => {
      const prefs = prefsRef.current;
      if (prefs.allNotificationsMuted) return;
      const now = new Date();
      const hhmm = `${String(now.getHours()).padStart(2, "0")}:${String(
        now.getMinutes()
      ).padStart(2, "0")}`;
      const todayKey = toLocalDateKey(now);

      if (prefs.dailyReminderEnabled && hhmm === prefs.dailyReminderTime) {
        const firedKey = `studyWebDailyFired_${todayKey}_${hhmm}`;
        if (!localStorage.getItem(firedKey)) {
          localStorage.setItem(firedKey, "1");
          pushToast(
            "info",
            "📚 Time to Study!",
            "Start a session to stay on track with your daily goal.",
            "/timer"
          );
          sendInstantSystemNotification({
            title: "Time to Study! 📚",
            body: "Start a study session on StudyTracker to hit your daily goal.",
          });
        }
      }

      const uid = userIdRef.current;
      if (uid) {
        const upcomingBlock = getUpcomingBlockWithinMinutes(uid, 5, now);
        if (upcomingBlock) {
          const tbKey = `studytracker_tb_reminded_v1_${todayKey}_${upcomingBlock.id}`;
          try {
            if (!sessionStorage.getItem(tbKey)) {
              sessionStorage.setItem(tbKey, "1");
              pushToast(
                "info",
                `🗓️ Starting soon: ${upcomingBlock.subject}`,
                `Scheduled for ${upcomingBlock.startTime} (${upcomingBlock.durationMinutes}m)`,
                `/timer?subject=${encodeURIComponent(upcomingBlock.subject)}`
              );
              sendInstantSystemNotification({
                title: `Starting soon: ${upcomingBlock.subject} 🗓️`,
                body: `Your ${upcomingBlock.durationMinutes}m study block begins at ${upcomingBlock.startTime}.`,
              });
            }
          } catch {
            // Ignore storage errors
          }
        }

        if (
          prefs.weeklyRecapEnabled &&
          now.getDay() === 0 &&
          now.getHours() >= 19
        ) {
          const recapKey = `studytracker_weekly_recap_v1_${uid}_${todayKey}`;
          if (!localStorage.getItem(recapKey)) {
            localStorage.setItem(recapKey, "1");
            pushToast(
              "info",
              "📊 Sunday Weekly Study Recap",
              "Review your weekly study hours & upcoming exam pace on Dashboard.",
              "/dashboard"
            );
          }
        }

        maybeTriggerWebDailyExamCountdown(
          uid,
          upcomingExamsRef.current,
          prefs,
          now
        );
        maybeTriggerWebDailyQuote(uid, prefs, now);

        if (
          prefs.hourlyStartReminderEnabled &&
          !studiedTodayRef.current &&
          !hasStartedStudyingTodayLocally(uid)
        ) {
          const [mh, mm] = (prefs.hourlyStartMorningTime || "08:00")
            .split(":")
            .map(Number);
          const startMinutes =
            (Number.isFinite(mh) ? mh : 8) * 60 +
            (Number.isFinite(mm) ? mm : 0);
          const nowMinutes = now.getHours() * 60 + now.getMinutes();

          if (nowMinutes >= startMinutes && now.getHours() <= 22) {
            const lastTsKey = `studyHourlyStartLastTs_${uid}_${todayKey}`;
            const lastTsRaw = localStorage.getItem(lastTsKey);
            const lastTs = lastTsRaw ? Number(lastTsRaw) : 0;
            const nowEpoch = Date.now();

            if (!lastTs || nowEpoch - lastTs >= 60 * 60 * 1000) {
              localStorage.setItem(lastTsKey, String(nowEpoch));
              const quote = getPhilosopherQuoteForSlot(
                todayKey,
                now.getHours()
              );
              const title = "Time to Start Studying 📚";
              const body = `${formatPhilosopherQuote(quote)} — Open the timer to start studying!`;
              upsertNotification(uid, {
                id: `start_study_${todayKey}_${now.getHours()}`,
                icon: "📚",
                title,
                body,
                href: "/timer",
              });
              pushToast("info", title, body, "/timer");
              void sendInstantSystemNotification({ title, body });
            }
          }
        }
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [
    maybeTriggerWebDailyExamCountdown,
    maybeTriggerWebDailyQuote,
    pushToast,
    upsertNotification,
  ]);

  // Apply saved Pro accent theme cleanly after mount
  useEffect(() => {
    const syncTheme = async () => {
      await Promise.resolve();
      applyProThemeToDocument(loadSavedProTheme());
      applyOledModeToDocument(loadOledMode());
      if (userIdRef.current) {
        const billing = await loadUserBillingProfile(userIdRef.current);
        if (!billing.isPro && loadSavedProTheme() !== "emerald") {
          saveAndApplyProTheme("emerald");
        }
      }
    };
    void syncTheme();

    const handleBillingChange = () => {
      void syncTheme();
    };
    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingChange);
    return () =>
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingChange);
  }, []);

  // Auth + Realtime subscriptions for Friend Requests, Accepted Friends, Live Studying, Exams & Achievements
  useEffect(() => {
    let activeUid: string | null = null;
    let isUnmounted = false;
    let setupGeneration = 0;
    let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
    let friendLivePollInterval: number | null = null;

    const setupForUser = async (uid: string) => {
      activeUid = uid;
      const gen = ++setupGeneration;
      setUserId(uid);
      prefsRef.current = loadNotificationPrefs();
      friendLiveSeenRef.current = readFriendLiveSeenMap(uid);
      friendChampionSeenRef.current = readFriendChampionSeenMap(uid);
      friendSeenSessionIdsRef.current = new Set();
      friendTotalsRef.current = {};
      friendUsernamesRef.current = {};

      if (friendLivePollInterval !== null) {
        window.clearInterval(friendLivePollInterval);
        friendLivePollInterval = null;
      }

      // Restore stored notifications (strip legacy passive friend request items)
      const rawStored = localStorage.getItem(`studyAppNotifications_${uid}`);
      if (rawStored) {
        try {
          const parsed = JSON.parse(rawStored) as AppNotification[];
          const cleaned = stripLegacyFriendRequestNotifications(parsed);
          setNotifications(cleaned);
          if (cleaned.length !== parsed.length) {
            persistNotifications(uid, cleaned);
          }
        } catch {
          setNotifications([]);
        }
      } else {
        setNotifications([]);
      }

      // Restore queued effect unlock previews
      try {
        const storedUnlocks = parsePendingEffectUnlocks(
          localStorage.getItem(getPendingEffectUnlocksStorageKey(uid))
        );
        setPendingEffectUnlocks(storedUnlocks);
      } catch {
        setPendingEffectUnlocks([]);
      }
      knownChallengeEffectsRef.current = new Set(
        loadUnlockedChallengeEffects(uid)
      );

      // 0. Auto-claim pending referral code captured from /invite/[code] or ?ref=
      const pendingReferralCode = readPendingReferralCode();
      if (pendingReferralCode) {
        clearPendingReferralCode();
        void redeemReferralCode(pendingReferralCode).then((res) => {
          if (isUnmounted || gen !== setupGeneration) return;
          if (res.ok) {
            pushToast(
              "success",
              "🎁 Referral invite linked!",
              res.referrerUsername
                ? `Linked to @${res.referrerUsername}. Studying 5 days & 10 hrs unlocks their bonus month.`
                : "Studying 5 days & 10 hrs unlocks a bonus month for your friend.",
              "/settings#referrals"
            );
            dispatchReferralUpdated();
          }
        });
      }

      // 1-3c. Load friendships, study sessions, exams, completed referrals & free trial status in parallel
      const [
        { data: friendshipRows },
        { data: mySessions },
        examsRes,
        referralsRes,
        trialStatusRes,
      ] = await Promise.all([
        supabase
          .from("friendships")
          .select("id, requester_id, addressee_id, status, created_at"),
        supabase
          .from("study_sessions")
          .select("subject, duration, created_at")
          .eq("user_id", uid),
        supabase
          .from("exams")
          .select("id, title, subject, exam_date")
          .eq("user_id", uid),
        supabase
          .from("referrals")
          .select(
            "id, referrer_id, referee_id, status, invitee_reward_granted, referrer_reward_granted, completed_at"
          )
          .eq("status", "completed"),
        supabase
          .from("profiles")
          .select("free_trial_claimed, plan, is_comped, username, avatar_url")
          .eq("user_id", uid)
          .maybeSingle(),
      ]);

      if (isUnmounted || gen !== setupGeneration) return;

      if (!trialStatusRes.error && trialStatusRes.data) {
        const selfProfile = trialStatusRes.data as {
          username?: string | null;
          avatar_url?: string | null;
        };
        setMyProfilePreview({
          username: selfProfile.username || "student",
          avatarUrl: selfProfile.avatar_url ?? null,
        });
      }

      if (!referralsRes.error && referralsRes.data) {
        await announceCompletedReferralRewards(
          uid,
          referralsRes.data as CompletedReferralNotificationRow[],
          { suppressOldInitial: true }
        );
      }

      if (mySessions) {
        myTotalsRef.current = computeTotalsFromSessions(mySessions);
      }

      const deliverFriendNotification = (options: {
        id: string;
        icon: string;
        toastVariant: ToastVariant;
        title: string;
        body: string;
      }) => {
        pushToast(
          options.toastVariant,
          options.title,
          options.body,
          "/friends"
        );
        upsertNotification(uid, {
          id: options.id,
          icon: options.icon,
          title: options.title,
          body: options.body,
          href: "/friends",
        });
        if (
          Capacitor.isNativePlatform() ||
          (typeof document !== "undefined" && document.hidden)
        ) {
          void sendInstantSystemNotification({
            title: options.title,
            body: options.body,
            extra: { route: "/friends" },
          });
        }
      };

      const resolveFriendName = async (
        friendId: string,
        hintUsername?: string | null
      ): Promise<string> => {
        const cleanHint = hintUsername?.trim();
        if (cleanHint) {
          friendUsernamesRef.current[friendId] = cleanHint;
          return cleanHint;
        }
        if (friendUsernamesRef.current[friendId]) {
          return friendUsernamesRef.current[friendId];
        }
        const { data } = await supabase
          .from("profiles")
          .select("username")
          .eq("user_id", friendId)
          .maybeSingle();
        const fetched = data?.username?.trim();
        if (fetched) {
          friendUsernamesRef.current[friendId] = fetched;
          return fetched;
        }
        return "A friend";
      };

      const notifyFriendChampionQuote = async (row: {
        user_id: string;
        username?: string | null;
        champion_quote?: string | null;
      }) => {
        if (isUnmounted || gen !== setupGeneration) return;
        if (!row.user_id || row.user_id === uid) return;
        if (!acceptedFriendIdsRef.current.has(row.user_id)) return;
        if (
          prefsRef.current.allNotificationsMuted ||
          !prefsRef.current.friendLiveAlertsEnabled
        ) {
          return;
        }

        const parsed = parseDailyChampionQuote(row.champion_quote, true);
        if (!parsed.text) return;

        const todayKey = toLocalDateKey(new Date());
        const fp = computeChampionQuoteFingerprint(
          todayKey,
          parsed.text,
          parsed.imageUrl
        );
        if (friendChampionSeenRef.current[row.user_id] === fp) {
          return;
        }

        friendChampionSeenRef.current[row.user_id] = fp;
        writeFriendChampionSeenMap(uid, friendChampionSeenRef.current);

        const uname = await resolveFriendName(row.user_id, row.username);
        if (isUnmounted || gen !== setupGeneration) return;

        const title = parsed.imageUrl
          ? `👑 @${uname} claimed #1 & posted a quote + pic!`
          : `👑 @${uname} claimed #1 & posted a quote!`;
        const body = `"${parsed.text}"`;

        deliverFriendNotification({
          id: `fchamp_${row.user_id}_${todayKey}_${fp.length}`,
          icon: "👑",
          toastVariant: "achievement",
          title,
          body,
        });
      };

      const checkSurpassedByFriend = (
        friendId: string,
        uname: string,
        nextTodaySec: number,
        nextWeekSec: number
      ) => {
        if (isUnmounted || gen !== setupGeneration) return;
        if (
          prefsRef.current.allNotificationsMuted ||
          !prefsRef.current.friendLiveAlertsEnabled
        ) {
          return;
        }
        if (!acceptedFriendIdsRef.current.has(friendId)) return;

        const { todayStart, weekStart } = getWeekAndTodayBoundaries();
        const todayKey = toLocalDateKey(todayStart);
        const weekKey = toLocalDateKey(weekStart);

        const aheadToday = readFriendAheadMap(uid, "today", todayKey);
        const aheadWeek = readFriendAheadMap(uid, "week", weekKey);

        const myToday = myTotalsRef.current.todaySeconds;
        const myWeek = myTotalsRef.current.weekSeconds;

        const passedToday =
          myToday > 0 && !aheadToday[friendId] && nextTodaySec > myToday;
        const passedWeek =
          myWeek > 0 && !aheadWeek[friendId] && nextWeekSec > myWeek;

        const nextAheadToday = nextTodaySec > myToday;
        const nextAheadWeek = nextWeekSec > myWeek;
        if (Boolean(aheadToday[friendId]) !== nextAheadToday) {
          aheadToday[friendId] = nextAheadToday;
          writeFriendAheadMap(uid, "today", todayKey, aheadToday);
        }
        if (Boolean(aheadWeek[friendId]) !== nextAheadWeek) {
          aheadWeek[friendId] = nextAheadWeek;
          writeFriendAheadMap(uid, "week", weekKey, aheadWeek);
        }

        if (passedToday) {
          const title = `🔥 @${uname} just surpassed you today!`;
          const body = `${formatStudySummaryDuration(nextTodaySec)} today (${formatStudySummaryDuration(nextTodaySec - myToday)} ahead) — time to reclaim your spot!`;
          deliverFriendNotification({
            id: `fsurp_day_${friendId}_${todayKey}_${nextTodaySec}`,
            icon: "🔥",
            toastVariant: "achievement",
            title,
            body,
          });
        } else if (passedWeek) {
          const title = `🔥 @${uname} just surpassed you this week!`;
          const body = `${formatStudySummaryDuration(nextWeekSec)} this week (${formatStudySummaryDuration(nextWeekSec - myWeek)} ahead) — jump back in!`;
          deliverFriendNotification({
            id: `fsurp_wk_${friendId}_${weekKey}_${nextWeekSec}`,
            icon: "🔥",
            toastVariant: "achievement",
            title,
            body,
          });
        }
      };

      const processFriendSessionsSnapshot = (
        rows: Array<{
          id: number;
          user_id: string;
          subject?: string | null;
          duration?: number | null;
          created_at: string;
        }>,
        targetFriendIds: string[]
      ) => {
        if (isUnmounted || gen !== setupGeneration) return;

        const { todayStart, weekStart } = getWeekAndTodayBoundaries();
        const todayStartMs = todayStart.getTime();
        const weekStartMs = weekStart.getTime();

        const totalsByFriend: Record<
          string,
          { todaySeconds: number; weekSeconds: number }
        > = {};
        for (const fid of targetFriendIds) {
          totalsByFriend[fid] = { todaySeconds: 0, weekSeconds: 0 };
        }

        const newlyFinishedRows: typeof rows = [];
        for (const row of rows) {
          if (!row.user_id || !acceptedFriendIdsRef.current.has(row.user_id)) {
            continue;
          }
          if (!totalsByFriend[row.user_id]) {
            totalsByFriend[row.user_id] = { todaySeconds: 0, weekSeconds: 0 };
          }
          const createdMs = new Date(row.created_at).getTime();
          const dur = Math.max(0, Number(row.duration) || 0);
          if (!Number.isNaN(createdMs)) {
            if (createdMs >= weekStartMs) {
              totalsByFriend[row.user_id].weekSeconds += dur;
            }
            if (createdMs >= todayStartMs) {
              totalsByFriend[row.user_id].todaySeconds += dur;
            }
          }

          if (!friendSeenSessionIdsRef.current.has(row.id)) {
            friendSeenSessionIdsRef.current.add(row.id);
            newlyFinishedRows.push(row);
          }
        }

        for (const [fid, totals] of Object.entries(totalsByFriend)) {
          friendTotalsRef.current[fid] = totals;
        }

        for (const row of newlyFinishedRows) {
          if (
            prefsRef.current.allNotificationsMuted ||
            !prefsRef.current.friendLiveAlertsEnabled
          ) {
            continue;
          }
          const createdMs = new Date(row.created_at).getTime();
          if (
            Number.isNaN(createdMs) ||
            Date.now() - createdMs > MAX_LIVE_ALERT_AGE_MS
          ) {
            continue;
          }
          const uname = friendUsernamesRef.current[row.user_id] || "A friend";
          const durLabel = formatStudySummaryDuration(row.duration || 0);
          const friendTodaySec =
            friendTotalsRef.current[row.user_id]?.todaySeconds ?? 0;
          const subjectLabel = row.subject?.trim() || "study";
          const title = `✅ @${uname} finished a ${durLabel} ${subjectLabel} session`;
          const body = `Today: ${formatStudySummaryDuration(friendTodaySec)} · Tap to view Friends`;
          deliverFriendNotification({
            id: `fsess_${row.id}`,
            icon: "✅",
            toastVariant: "friend_live",
            title,
            body,
          });
        }

        for (const fid of targetFriendIds) {
          const totals = friendTotalsRef.current[fid] ?? {
            todaySeconds: 0,
            weekSeconds: 0,
          };
          const uname = friendUsernamesRef.current[fid] || "A friend";
          checkSurpassedByFriend(
            fid,
            uname,
            totals.todaySeconds,
            totals.weekSeconds
          );
        }
      };

      const pollFriendsSessionsAndRank = async (friendIds: string[]) => {
        if (
          friendIds.length === 0 ||
          isUnmounted ||
          gen !== setupGeneration
        ) {
          return;
        }
        const { weekStart } = getWeekAndTodayBoundaries();
        const { data, error } = await supabase
          .from("study_sessions")
          .select("id, user_id, subject, duration, created_at")
          .in("user_id", friendIds)
          .gte("created_at", weekStart.toISOString());

        if (
          error ||
          !Array.isArray(data) ||
          isUnmounted ||
          gen !== setupGeneration
        ) {
          return;
        }

        processFriendSessionsSnapshot(
          data as Array<{
            id: number;
            user_id: string;
            subject?: string | null;
            duration?: number | null;
            created_at: string;
          }>,
          friendIds
        );
      };

      if (
        !prefsRef.current.allNotificationsMuted &&
        !trialStatusRes.error &&
        trialStatusRes.data &&
        !trialStatusRes.data.free_trial_claimed &&
        !trialStatusRes.data.is_comped &&
        trialStatusRes.data.plan !== "pro"
      ) {
        upsertNotification(uid, {
          id: `welcome_free_trial_${uid}`,
          icon: "🎁",
          title: "1-Month Free Pro Trial Ready!",
          body: "Activate 30 days of StudyTracker Pro free in your Dashboard — no card required.",
          href: "/dashboard#free-trial",
        });

        try {
          const shownKey = `studytracker_trial_toast_shown_${uid}`;
          if (!sessionStorage.getItem(shownKey)) {
            sessionStorage.setItem(shownKey, "1");
            pushToast(
              "achievement",
              "🎁 1-Month Free Pro Trial Ready!",
              "Tap to activate 30 days of Pro free — no card needed.",
              "/dashboard#free-trial"
            );
          }
        } catch {
          // Ignore sessionStorage errors
        }
      }

      if (friendshipRows) {
        const acceptedSet = new Set<string>();
        const pendingRequesterIds: string[] = [];

        friendshipRows.forEach((f) => {
          if (f.status === "accepted") {
            acceptedSet.add(
              f.requester_id === uid ? f.addressee_id : f.requester_id
            );
          } else if (f.status === "pending" && f.addressee_id === uid) {
            pendingRequesterIds.push(f.requester_id);
          }
        });

        acceptedFriendIdsRef.current = acceptedSet;

        const acceptedFriendList = Array.from(acceptedSet);
        const { todayStart, weekStart } = getWeekAndTodayBoundaries();

        const fetchFriendProfilesWithQuote = async () => {
          if (acceptedFriendList.length === 0) {
            return { data: null };
          }
          const fullRes = await supabase
            .from("profiles")
            .select(
              "user_id, username, studying_started_at, champion_quote"
            )
            .in("user_id", acceptedFriendList);
          if (
            fullRes.error &&
            fullRes.error.message.includes("champion_quote")
          ) {
            return await supabase
              .from("profiles")
              .select("user_id, username, studying_started_at")
              .in("user_id", acceptedFriendList);
          }
          return fullRes;
        };

        const [reqProfileMap, friendProfilesRes, friendWeekSessionsRes] =
          await Promise.all([
            fetchRequesterProfileMap(pendingRequesterIds),
            fetchFriendProfilesWithQuote(),
            acceptedFriendList.length > 0
              ? supabase
                  .from("study_sessions")
                  .select("id, user_id, duration, created_at")
                  .in("user_id", acceptedFriendList)
                  .gte("created_at", weekStart.toISOString())
              : Promise.resolve({ data: null, error: null }),
          ]);

        let nextPendingRequests: PendingFriendRequest[] = [];
        friendshipRows
          .filter((f) => f.status === "pending" && f.addressee_id === uid)
          .forEach((f) => {
            const prof = reqProfileMap[f.requester_id];
            nextPendingRequests = upsertPendingFriendRequest(
              nextPendingRequests,
              {
                id: f.id,
                requesterId: f.requester_id,
                username: prof?.username || "student",
                avatarUrl: prof?.avatarUrl ?? null,
                createdAt: f.created_at || new Date().toISOString(),
              }
            );
          });
        lastPendingRefreshAtRef.current = Date.now();
        setPendingFriendRequests(nextPendingRequests);

        // Seed currently active friend sessions, usernames & champion quotes
        if (friendProfilesRes.data) {
          const typedProfiles = friendProfilesRes.data as Array<{
            user_id: string;
            username?: string | null;
            studying_started_at?: string | null;
            champion_quote?: string | null;
          }>;
          typedProfiles.forEach((fp) => {
            if (fp.username) {
              friendUsernamesRef.current[fp.user_id] = fp.username;
            }
            if (fp.studying_started_at) {
              friendLiveSeenRef.current[fp.user_id] = fp.studying_started_at;
            }
          });
          writeFriendLiveSeenMap(uid, friendLiveSeenRef.current);
          typedProfiles.forEach((fp) => {
            void notifyFriendChampionQuote(fp);
          });
        }

        // Seed friend session IDs and initial leaderboard baseline so reload doesn't spam
        if (!friendWeekSessionsRes.error && Array.isArray(friendWeekSessionsRes.data)) {
          const todayStartMs = todayStart.getTime();
          const weekStartMs = weekStart.getTime();
          const seedTotals: Record<
            string,
            { todaySeconds: number; weekSeconds: number }
          > = {};
          for (const fid of acceptedFriendList) {
            seedTotals[fid] = { todaySeconds: 0, weekSeconds: 0 };
          }
          for (const row of friendWeekSessionsRes.data as Array<{
            id: number;
            user_id: string;
            duration?: number | null;
            created_at: string;
          }>) {
            friendSeenSessionIdsRef.current.add(row.id);
            if (!seedTotals[row.user_id]) {
              seedTotals[row.user_id] = { todaySeconds: 0, weekSeconds: 0 };
            }
            const t = new Date(row.created_at).getTime();
            const dur = Math.max(0, Number(row.duration) || 0);
            if (!Number.isNaN(t)) {
              if (t >= weekStartMs) {
                seedTotals[row.user_id].weekSeconds += dur;
              }
              if (t >= todayStartMs) {
                seedTotals[row.user_id].todaySeconds += dur;
              }
            }
          }
          friendTotalsRef.current = seedTotals;

          const todayKey = toLocalDateKey(todayStart);
          const weekKey = toLocalDateKey(weekStart);
          const aheadToday = readFriendAheadMap(uid, "today", todayKey);
          const aheadWeek = readFriendAheadMap(uid, "week", weekKey);
          let changedToday = false;
          let changedWeek = false;
          for (const [fid, ft] of Object.entries(seedTotals)) {
            if (
              ft.todaySeconds > myTotalsRef.current.todaySeconds &&
              !aheadToday[fid]
            ) {
              aheadToday[fid] = true;
              changedToday = true;
            }
            if (
              ft.weekSeconds > myTotalsRef.current.weekSeconds &&
              !aheadWeek[fid]
            ) {
              aheadWeek[fid] = true;
              changedWeek = true;
            }
          }
          if (changedToday) {
            writeFriendAheadMap(uid, "today", todayKey, aheadToday);
          }
          if (changedWeek) {
            writeFriendAheadMap(uid, "week", weekKey, aheadWeek);
          }
        }
      }

      if (Capacitor.isNativePlatform()) {
        await ensureStudyRemindersChannel();
        const promptedKey = "studytracker_native_notif_prompted_v3";
        try {
          if (
            !prefsRef.current.allNotificationsMuted &&
            !localStorage.getItem(promptedKey)
          ) {
            const perm = await LocalNotifications.checkPermissions().catch(
              () => null
            );
            if (perm?.display === "prompt") {
              await requestNotificationPermissions();
            }
            localStorage.setItem(promptedKey, "1");
          }
        } catch {
          // Ignore storage or permission check errors
        }
        lastNativeScheduleSyncRef.current = {
          ts: Date.now(),
          dateKey: getLocalDateKey(),
        };
      }

      if (mySessions) {
        const badges = evaluateAchievements(mySessions);
        const unlockedIds = badges.filter((b) => b.unlocked).map((b) => b.id);
        const badgeKey = `studyUnlockedBadges_${uid}`;
        const rawPrevBadges = localStorage.getItem(badgeKey);
        if (!rawPrevBadges) {
          localStorage.setItem(badgeKey, JSON.stringify(unlockedIds));
        } else {
          try {
            const prevSet = new Set(JSON.parse(rawPrevBadges) as string[]);
            const newlyUnlocked = badges.filter(
              (b) => b.unlocked && !prevSet.has(b.id)
            );
            localStorage.setItem(badgeKey, JSON.stringify(unlockedIds));
            if (newlyUnlocked.length > 0) {
              const unlockedEffects = collectEffectsFromBadges(newlyUnlocked);
              persistAndQueueEffectUnlocks(uid, unlockedEffects);
            }
          } catch {
            localStorage.setItem(badgeKey, JSON.stringify(unlockedIds));
          }
        }

        const { currentStreak, studiedToday } = computeStreakAndStudiedToday(
          mySessions.map((s) => s.created_at)
        );
        if (studiedToday) {
          markStudyStartedToday(uid);
        }
        const effectiveStudiedToday =
          studiedToday || hasStartedStudyingTodayLocally(uid);
        studiedTodayRef.current = effectiveStudiedToday;

        await syncDailyAndStreakSchedules({
          prefs: prefsRef.current,
          currentStreak,
          studiedToday: effectiveStudiedToday,
        });
      }

      maybeTriggerWebDailyQuote(uid, prefsRef.current, new Date());

      if (!examsRes.error && examsRes.data) {
        upcomingExamsRef.current = examsRes.data;
        await syncExamReminderSchedules(
          examsRes.data,
          prefsRef.current.examRemindersEnabled,
          prefsRef.current.hourlyStartMorningTime
        );

        const now = new Date();
        maybeTriggerWebDailyExamCountdown(
          uid,
          examsRes.data,
          prefsRef.current,
          now
        );

        if (
          !prefsRef.current.allNotificationsMuted &&
          prefsRef.current.examRemindersEnabled
        ) {
          const todayKey = toLocalDateKey(now);

          const focusCheck = analyzeExamFocusCheck({
            exams: examsRes.data,
            sessions: (mySessions || []) as FocusCheckSession[],
          });

          if (focusCheck.examAlerts.length > 0) {
            const top = focusCheck.examAlerts[0];
            const studiedLabel = formatFocusCheckDuration(top.thisWeekSeconds);
            const extraCount = focusCheck.examAlerts.length - 1;
            const timerHref = `/timer?subject=${encodeURIComponent(top.subject)}`;
            const body = `Subject ${top.subject} has ${studiedLabel} this week (exam ${top.examDate})${
              extraCount > 0 ? ` · +${extraCount} more` : ""
            }.`;

            upsertNotification(uid, {
              id: `exam_focus_${top.examId}_${todayKey}`,
              icon: "⚠️",
              title: `Needs attention: ${top.title}`,
              body,
              href: timerHref,
            });

            try {
              const dailyFocusKey = `studytracker_exam_focus_alert_${uid}_${todayKey}`;
              if (!localStorage.getItem(dailyFocusKey)) {
                localStorage.setItem(dailyFocusKey, String(top.examId));
                pushToast(
                  "info",
                  `⚠️ Needs attention: ${top.title}`,
                  body,
                  timerHref
                );
                void sendInstantSystemNotification({
                  title: `⚠️ Exam Focus Check: ${top.title}`,
                  body,
                });
              }
            } catch {
              // Ignore storage quota errors
            }
          }
        }
      }

      // 4. Subscribe to live friend requests, accepts, and friends starting study sessions
      const notifyFriendStartedStudying = async (row: {
        user_id: string;
        username?: string | null;
        studying_subject?: string | null;
        studying_started_at?: string | null;
      }) => {
        if (isUnmounted || gen !== setupGeneration) return;
        if (!row.user_id || row.user_id === uid) return;
        if (!acceptedFriendIdsRef.current.has(row.user_id)) return;
        if (row.username) {
          friendUsernamesRef.current[row.user_id] = row.username;
        }
        if (
          prefsRef.current.allNotificationsMuted ||
          !prefsRef.current.friendLiveAlertsEnabled
        ) {
          return;
        }

        if (isLiveBreakStatus(row.studying_subject)) return;
        if (!row.studying_subject || !row.studying_started_at) {
          if (friendLiveSeenRef.current[row.user_id]) {
            delete friendLiveSeenRef.current[row.user_id];
            writeFriendLiveSeenMap(uid, friendLiveSeenRef.current);
            window.setTimeout(() => {
              if (!isUnmounted && gen === setupGeneration) {
                void pollFriendsSessionsAndRank([row.user_id]);
              }
            }, 1500);
          }
          return;
        }

        if (friendLiveSeenRef.current[row.user_id] === row.studying_started_at) {
          return;
        }

        const startMs = new Date(row.studying_started_at).getTime();
        if (
          Number.isNaN(startMs) ||
          Date.now() - startMs > MAX_LIVE_ALERT_AGE_MS
        ) {
          friendLiveSeenRef.current[row.user_id] = row.studying_started_at;
          writeFriendLiveSeenMap(uid, friendLiveSeenRef.current);
          return;
        }

        // Mark seen immediately before async lookup so Realtime + fallback never duplicate
        friendLiveSeenRef.current[row.user_id] = row.studying_started_at;
        writeFriendLiveSeenMap(uid, friendLiveSeenRef.current);

        const [totals, profileNameRes] = await Promise.all([
          fetchFriendStudyTotals(row.user_id),
          row.username
            ? Promise.resolve(null)
            : supabase
                .from("profiles")
                .select("username")
                .eq("user_id", row.user_id)
                .maybeSingle(),
        ]);

        if (isUnmounted || gen !== setupGeneration) return;

        const uname =
          row.username || profileNameRes?.data?.username || "A friend";
        const statsBody = buildFriendStudyingBody(
          totals.todaySeconds,
          totals.weekSeconds
        );
        const toastTitle = `@${uname} is studying ${row.studying_subject}`;
        const bellTitle = `@${uname} started studying ${row.studying_subject}`;

        pushToast("friend_live", toastTitle, statsBody, "/friends");
        upsertNotification(uid, {
          id: `live_${row.user_id}_${row.studying_started_at}`,
          icon: "🟢",
          title: bellTitle,
          body: statsBody,
          href: "/friends",
        });

        if (
          Capacitor.isNativePlatform() ||
          (typeof document !== "undefined" && document.hidden)
        ) {
          sendInstantSystemNotification({
            title: `🟢 ${toastTitle}`,
            body: statsBody,
          });
        }
      };

      const subscribeRealtimeChannel = async () => {
        if (isUnmounted || gen !== setupGeneration) return;

        if (realtimeChannel) {
          const oldChannel = realtimeChannel;
          realtimeChannel = null;
          await supabase.removeChannel(oldChannel);
        }

        if (isUnmounted || gen !== setupGeneration) return;

        const acceptedFriendIds = Array.from(acceptedFriendIdsRef.current);
        const baseChannel = supabase
          .channel(
            `studytracker-notifs-${uid}-${gen}-${Math.random().toString(36).slice(2, 7)}`
          )
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "friendships",
              filter: `addressee_id=eq.${uid}`,
            },
            async (payload) => {
              const row = payload.new as {
                id: number;
                requester_id: string;
                status: string;
                created_at?: string;
              };
              if (row.status !== "pending") return;

              const profileMap = await fetchRequesterProfileMap([
                row.requester_id,
              ]);
              const sender = profileMap[row.requester_id];
              const uname = sender?.username || "student";
              const pendingItem: PendingFriendRequest = {
                id: row.id,
                requesterId: row.requester_id,
                username: uname,
                avatarUrl: sender?.avatarUrl ?? null,
                createdAt: row.created_at || new Date().toISOString(),
              };

              setPendingFriendRequests((prev) =>
                upsertPendingFriendRequest(prev, pendingItem)
              );

              if (!prefsRef.current.allNotificationsMuted) {
                pushToast(
                  "friend_request",
                  `👋 Friend request from @${uname}`,
                  "Accept or reject right here.",
                  undefined,
                  { friendRequest: pendingItem }
                );
                sendInstantSystemNotification({
                  title: `New friend request from @${uname}`,
                  body: "Open StudyTracker to accept or reject.",
                });
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "friendships",
              filter: `addressee_id=eq.${uid}`,
            },
            (payload) => {
              const row = payload.new as {
                id: number;
                requester_id: string;
                status: string;
              };
              if (row.status !== "pending") {
                setPendingFriendRequests((prev) =>
                  removePendingFriendRequest(prev, row.id)
                );
                dismissFriendRequestToasts(row.id);
              }
              if (
                row.status === "accepted" &&
                !acceptedFriendIdsRef.current.has(row.requester_id)
              ) {
                acceptedFriendIdsRef.current.add(row.requester_id);
                void subscribeRealtimeChannel();
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "DELETE",
              schema: "public",
              table: "friendships",
            },
            (payload) => {
              const oldRow = payload.old as { id?: unknown } | null;
              if (typeof oldRow?.id === "number") {
                const deletedId = oldRow.id;
                setPendingFriendRequests((prev) =>
                  removePendingFriendRequest(prev, deletedId)
                );
                dismissFriendRequestToasts(deletedId);
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "friendships",
              filter: `requester_id=eq.${uid}`,
            },
            async (payload) => {
              const row = payload.new as {
                id: number;
                addressee_id: string;
                status: string;
              };
              if (row.status !== "accepted") return;

              const wasAlreadyFriend = acceptedFriendIdsRef.current.has(
                row.addressee_id
              );
              acceptedFriendIdsRef.current.add(row.addressee_id);

              if (!prefsRef.current.allNotificationsMuted) {
                const { data: friendProfile } = await supabase
                  .from("profiles")
                  .select("username")
                  .eq("user_id", row.addressee_id)
                  .maybeSingle();

                const uname = friendProfile?.username || "Your friend";
                const title = `@${uname} accepted your friend request!`;
                pushToast(
                  "success",
                  `🎉 ${title}`,
                  "Compare study times on Friends!"
                );
                upsertNotification(uid, {
                  id: `facc_${row.id}`,
                  icon: "🎉",
                  title,
                  body: "You can now see each other on the leaderboard.",
                  href: "/friends",
                });
                sendInstantSystemNotification({
                  title,
                  body: "Check the Friends leaderboard on StudyTracker!",
                });
              }

              if (!wasAlreadyFriend) {
                void subscribeRealtimeChannel();
              }
            }
          );

        // Only stream profile & session updates if the user actually has friends, filtered when <= 50
        if (acceptedFriendIds.length > 0) {
          const profileSubConfig: {
            event: "UPDATE";
            schema: "public";
            table: "profiles";
            filter?: string;
          } = {
            event: "UPDATE",
            schema: "public",
            table: "profiles",
          };
          if (acceptedFriendIds.length <= 50) {
            profileSubConfig.filter = `user_id=in.(${acceptedFriendIds.join(",")})`;
          }

          baseChannel.on("postgres_changes", profileSubConfig, (payload) => {
            const row = payload.new as {
              user_id: string;
              username?: string | null;
              studying_subject?: string | null;
              studying_started_at?: string | null;
              champion_quote?: string | null;
              profile_effect?: string | null;
              now_playing?: unknown;
              share_listening?: boolean | null;
            };
            emitLiveProfilePatch(row);
            void notifyFriendStartedStudying(row);
            void notifyFriendChampionQuote(row);
          });

          const sessionSubConfig: {
            event: "INSERT";
            schema: "public";
            table: "study_sessions";
            filter?: string;
          } = {
            event: "INSERT",
            schema: "public",
            table: "study_sessions",
          };
          if (acceptedFriendIds.length <= 50) {
            sessionSubConfig.filter = `user_id=in.(${acceptedFriendIds.join(",")})`;
          }

          baseChannel.on("postgres_changes", sessionSubConfig, (payload) => {
            const row = payload.new as { user_id?: string };
            if (
              row.user_id &&
              acceptedFriendIdsRef.current.has(row.user_id)
            ) {
              void pollFriendsSessionsAndRank([row.user_id]);
            }
          });
        }

        // Realtime updates for referral progress & milestone completion rewards
        baseChannel
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "referrals",
              filter: `referrer_id=eq.${uid}`,
            },
            (payload) => {
              const row = payload.new as CompletedReferralNotificationRow;
              dispatchReferralUpdated();
              if (row.status === "completed") {
                void announceCompletedReferralRewards(uid, [row]);
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "referrals",
              filter: `referee_id=eq.${uid}`,
            },
            (payload) => {
              const row = payload.new as CompletedReferralNotificationRow;
              dispatchReferralUpdated();
              if (row.status === "completed") {
                void announceCompletedReferralRewards(uid, [row]);
              }
            }
          )
          .on(
            "postgres_changes",
            {
              event: "INSERT",
              schema: "public",
              table: "friend_cheers",
              filter: `recipient_id=eq.${uid}`,
            },
            async (payload) => {
              if (
                isUnmounted ||
                gen !== setupGeneration ||
                prefsRef.current.allNotificationsMuted
              ) {
                return;
              }
              const row = payload.new as {
                id: number;
                sender_id: string;
                emoji?: string;
                message?: string;
                subject?: string | null;
              };
              let senderName = friendUsernamesRef.current[row.sender_id];
              if (!senderName) {
                const { data: senderProfile } = await supabase
                  .from("profiles")
                  .select("username")
                  .eq("user_id", row.sender_id)
                  .maybeSingle();
                senderName = senderProfile?.username || "A friend";
                friendUsernamesRef.current[row.sender_id] = senderName;
              }
              if (isUnmounted || gen !== setupGeneration) return;
              const emoji = row.emoji || "🔥";
              const msg = row.message || "Cheered your study session!";
              const title = `${emoji} @${senderName} cheered you!`;
              const body = row.subject ? `${msg} (${row.subject})` : msg;

              triggerHaptic("success");
              playSubtleCue("cheer");
              pushToast("friend_live", title, body, "/friends");
              upsertNotification(uid, {
                id: `cheer_${row.id}`,
                icon: emoji,
                title,
                body,
                href: "/friends",
              });
              sendInstantSystemNotification({ title, body });
            }
          );

        realtimeChannel = baseChannel.subscribe();
      };

      subscribeRealtimeRef.current = subscribeRealtimeChannel;
      await subscribeRealtimeChannel();

      void flushOfflineSessionQueue(uid).then((res) => {
        if (res.syncedCount > 0 && !isUnmounted && gen === setupGeneration) {
          markSessionsCacheDirty(uid);
          pushToast(
            "success",
            `Synced ${res.syncedCount} offline ${res.syncedCount === 1 ? "session" : "sessions"}!`,
            "Your study progress is now saved to your account."
          );
        }
      });

      void hydrateCloudPreferences(uid);
      void migrateOwnBase64MediaToStorage(uid);
      void syncUserCountryFromIp(uid);

      // Lightweight fallback check every 10m while app is open in foreground (Realtime handles instant events)
      friendLivePollInterval = window.setInterval(() => {
        if (
          isUnmounted ||
          gen !== setupGeneration ||
          typeof document === "undefined" ||
          document.visibilityState === "hidden" ||
          acceptedFriendIdsRef.current.size === 0 ||
          prefsRef.current.allNotificationsMuted ||
          !prefsRef.current.friendLiveAlertsEnabled
        ) {
          return;
        }

        const friendIds = Array.from(acceptedFriendIdsRef.current);

        const pollProfiles = async () => {
          const resolvedRes = await supabase
            .from("profiles")
            .select(
              "user_id, username, studying_subject, studying_started_at"
            )
            .in("user_id", friendIds);

          if (!resolvedRes.data || isUnmounted || gen !== setupGeneration) {
            return;
          }

          for (const row of resolvedRes.data as Array<{
            user_id: string;
            username?: string | null;
            studying_subject?: string | null;
            studying_started_at?: string | null;
          }>) {
            void notifyFriendStartedStudying(row);
          }
        };

        void pollProfiles();
        void pollFriendsSessionsAndRank(friendIds);
      }, 600000);
    };

    const init = async () => {
      const user = await getFastSessionUser();
      if (user && !isUnmounted && user.id !== activeUid) {
        await setupForUser(user.id);
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (isUnmounted) return;
      const nextUid = session?.user?.id ?? null;
      if (nextUid && nextUid !== activeUid) {
        setupForUser(nextUid);
      } else if (!nextUid) {
        activeUid = null;
        setupGeneration += 1;
        setUserId(null);
        setNotifications([]);
        setPendingFriendRequests([]);
        setPendingEffectUnlocks([]);
        knownChallengeEffectsRef.current = new Set();
        setMyProfilePreview({ username: "student", avatarUrl: null });
        subscribeRealtimeRef.current = null;
        if (realtimeChannel) {
          supabase.removeChannel(realtimeChannel);
          realtimeChannel = null;
        }
      }
    });

    const handleChallengeEffectsUpdated = (ev: Event) => {
      const custom = ev as CustomEvent<{
        userId?: string | null;
        effects?: ProfileEffectId[];
      }>;
      const targetUid = userIdRef.current || activeUid;
      if (!targetUid) return;
      if (custom.detail?.userId && custom.detail.userId !== targetUid) return;
      const incoming = Array.isArray(custom.detail?.effects)
        ? custom.detail.effects
        : [];
      const brandNew = incoming.filter(
        (id) => !knownChallengeEffectsRef.current.has(id)
      );
      if (brandNew.length === 0) return;
      const nowIso = new Date().toISOString();
      const queuedItems: PendingEffectUnlockItem[] = [];
      for (const id of brandNew) {
        knownChallengeEffectsRef.current.add(id);
        queuedItems.push({
          kind: "profile",
          effectId: id,
          achievementId: null,
          unlockedByLabel: "Study Challenge Victory",
          unlockedAtIso: nowIso,
        });
      }
      persistAndQueueEffectUnlocks(targetUid, queuedItems);
    };

    const handleLocalPrefChanged = (ev: Event) => {
      const custom = ev as CustomEvent<{ userId?: string | null }>;
      const targetUid = custom.detail?.userId || userIdRef.current || activeUid;
      if (targetUid) {
        scheduleCloudPreferencesPush(targetUid);
      }
    };
    const handleFriendshipsUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<FriendshipsUpdatedDetail>).detail;
      if (
        detail?.source === "friends_page" &&
        typeof detail.friendshipId === "number"
      ) {
        setPendingFriendRequests((prev) =>
          removePendingFriendRequest(prev, detail.friendshipId)
        );
        dismissFriendRequestToasts(detail.friendshipId);
        removeLegacyFriendRequestNotification(
          userIdRef.current || activeUid,
          detail.friendshipId
        );
        if (
          detail.action === "accepted" &&
          detail.requesterId &&
          !acceptedFriendIdsRef.current.has(detail.requesterId)
        ) {
          acceptedFriendIdsRef.current.add(detail.requesterId);
          void subscribeRealtimeRef.current?.();
        }
      }
    };
    window.addEventListener(LOCAL_PREF_CHANGED_EVENT, handleLocalPrefChanged);
    window.addEventListener(FRIENDSHIPS_UPDATED_EVENT, handleFriendshipsUpdated);
    window.addEventListener(
      "challenge-effects-updated",
      handleChallengeEffectsUpdated
    );

    return () => {
      isUnmounted = true;
      setupGeneration += 1;
      subscribeRealtimeRef.current = null;
      subscription.unsubscribe();
      window.removeEventListener(LOCAL_PREF_CHANGED_EVENT, handleLocalPrefChanged);
      window.removeEventListener(
        FRIENDSHIPS_UPDATED_EVENT,
        handleFriendshipsUpdated
      );
      window.removeEventListener(
        "challenge-effects-updated",
        handleChallengeEffectsUpdated
      );
      if (friendLivePollInterval !== null) {
        window.clearInterval(friendLivePollInterval);
        friendLivePollInterval = null;
      }
      if (realtimeChannel) {
        supabase.removeChannel(realtimeChannel);
        realtimeChannel = null;
      }
    };
  }, [
    announceCompletedReferralRewards,
    dismissFriendRequestToasts,
    maybeTriggerWebDailyExamCountdown,
    maybeTriggerWebDailyQuote,
    persistAndQueueEffectUnlocks,
    persistNotifications,
    pushToast,
    removeLegacyFriendRequestNotification,
    upsertNotification,
  ]);

  // Register offline-first Service Worker on Web only (never in Capacitor WebView)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (Capacitor.isNativePlatform()) return;
    if (!("serviceWorker" in navigator)) return;
    const isSecureOrigin =
      window.location.protocol === "https:" ||
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (!isSecureOrigin) return;

    let active = true;
    let swReg: ServiceWorkerRegistration | null = null;
    let lastSwUpdateCheck = Date.now();

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (!active) return;
        swReg = reg;
      })
      .catch(() => {
        // Ignore registration errors in restricted browsers
      });

    const handleSwVisibility = () => {
      if (document.visibilityState !== "visible" || !swReg) return;
      const now = Date.now();
      if (now - lastSwUpdateCheck < 15 * 60 * 1000) return;
      lastSwUpdateCheck = now;
      void swReg.update().catch(() => {});
    };

    document.addEventListener("visibilitychange", handleSwVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleSwVisibility);
    };
  }, []);

  // Offline session queue auto-sync on reconnect / resume
  useEffect(() => {
    const tryFlushOfflineQueue = async () => {
      const uid = userIdRef.current;
      if (!uid) return;
      const res = await flushOfflineSessionQueue(uid);
      if (res.syncedCount > 0) {
        markSessionsCacheDirty(uid);
        pushToast(
          "success",
          `Synced ${res.syncedCount} offline ${res.syncedCount === 1 ? "session" : "sessions"}!`,
          "Your study history is up to date."
        );
        await checkNewAchievements();
      }
    };

    const handleOnline = () => {
      void tryFlushOfflineQueue();
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void tryFlushOfflineQueue();
      }
    };

    window.addEventListener("online", handleOnline);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("online", handleOnline);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pushToast, checkNewAchievements]);

  // Android Home-Screen Widget deep-link route consumer
  useEffect(() => {
    if (!isAndroidNative()) return;
    let active = true;

    const checkPendingWidgetRoute = async () => {
      const route = await consumeAndroidWidgetRoute();
      if (active && route) {
        router.push(route);
      }
    };

    void checkPendingWidgetRoute();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkPendingWidgetRoute();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [router]);

  // Android native "Listening to" (Spotify / YouTube Music / SoundCloud) sync
  useEffect(() => {
    if (!isAndroidNative() || !userId) return;
    let active = true;
    let lastSig = "";
    let latestTrack: NowPlayingData | null = null;

    const pushTrack = async (track: NowPlayingData | null, force = false) => {
      if (!active) return;
      const enabled = loadLocalShareListening(userId);
      const effectiveTrack = enabled ? track : null;
      const sig = effectiveTrack
        ? `${effectiveTrack.source}|${effectiveTrack.title}|${effectiveTrack.artist}`
        : "";
      if (!force && sig === lastSig && effectiveTrack === null) return;
      if (!force && sig === lastSig && lastSig !== "") {
        return;
      }
      lastSig = sig;
      await syncNowPlayingToSupabase(userId, effectiveTrack);
    };

    const refreshFromNative = async (force = false) => {
      const current = await getAndroidNowPlaying();
      latestTrack = current;
      await pushTrack(current, force);
    };

    void refreshFromNative(true);

    const removeListener = addAndroidNowPlayingListener((nextTrack) => {
      latestTrack = nextTrack;
      void pushTrack(nextTrack, true);
    });

    const handleSharePrefChanged = () => {
      void pushTrack(latestTrack, true);
    };
    window.addEventListener(NOW_PLAYING_UPDATED_EVENT, handleSharePrefChanged);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshFromNative(false);
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    // Keep updated_at fresh (<5 min) while music continues playing
    const heartbeat = window.setInterval(() => {
      if (!active || !latestTrack || !loadLocalShareListening(userId)) return;
      void getAndroidNowPlaying().then((fresh) => {
        latestTrack = fresh;
        void pushTrack(fresh, true);
      });
    }, 210_000);

    return () => {
      active = false;
      removeListener();
      window.removeEventListener(
        NOW_PLAYING_UPDATED_EVENT,
        handleSharePrefChanged
      );
      document.removeEventListener("visibilitychange", handleVisibility);
      window.clearInterval(heartbeat);
    };
  }, [userId]);

  const unreadCount = useMemo(
    () =>
      computeNotificationUnreadCount(
        notifications,
        pendingFriendRequests.length
      ),
    [notifications, pendingFriendRequests.length]
  );

  const toastApi = useMemo(
    () => ({
      success: (title: string, body?: string) =>
        pushToast("success", title, body),
      error: (title: string, body?: string) => pushToast("error", title, body),
      info: (title: string, body?: string, href?: string) =>
        pushToast("info", title, body, href),
      achievement: (title: string, body?: string) =>
        pushToast("achievement", title, body),
    }),
    [pushToast]
  );

  const shouldShowEffectUnlockModal = canShowEffectUnlockModal({
    pendingCount: pendingEffectUnlocks.length,
    isFocusTimerRunning,
    isDeferredByOtherModal: deferEffectUnlockModal,
    isBreakAlarmRinging: breakAlarm?.status === "ringing",
  });

  const contextValue = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      pendingFriendRequests,
      processingFriendRequestIds,
      acceptFriendRequest,
      rejectFriendRequest,
      refreshPendingFriendRequests,
      allNotificationsMuted,
      setAllNotificationsMuted,
      toggleAllNotificationsMuted,
      markAsRead,
      markAllAsRead,
      clearNotifications,
      toast: toastApi,
      checkNewAchievements,
      setDeferEffectUnlockModal,
      refreshSchedules,
      availableUpdate,
      checkForAppUpdate,
      breakAlarm,
      startBreakAlarm,
      cancelBreakAlarm,
      snoozeBreakAlarm,
    }),
    [
      notifications,
      unreadCount,
      pendingFriendRequests,
      processingFriendRequestIds,
      acceptFriendRequest,
      rejectFriendRequest,
      refreshPendingFriendRequests,
      allNotificationsMuted,
      setAllNotificationsMuted,
      toggleAllNotificationsMuted,
      markAsRead,
      markAllAsRead,
      clearNotifications,
      toastApi,
      checkNewAchievements,
      setDeferEffectUnlockModal,
      refreshSchedules,
      availableUpdate,
      checkForAppUpdate,
      breakAlarm,
      startBreakAlarm,
      cancelBreakAlarm,
      snoozeBreakAlarm,
    ]
  );

  return (
    <NotificationContext.Provider value={contextValue}>
      {children}

      {breakAlarm?.status === "counting" && (
        <BreakCountdownPill
          alarm={breakAlarm}
          onCancel={() => cancelBreakAlarm()}
        />
      )}

      <FloatingMiniTimer />

      {whatsNewOpen && (
        <WhatsNewModal open={whatsNewOpen} onClose={handleCloseWhatsNew} />
      )}

      {guideTourStep !== null && (
        <AppGuideTour
          stepIndex={guideTourStep}
          userId={userId}
          onStepChange={(nextStep) => {
            setActiveGuideTourStep(nextStep);
            setGuideTourStep(nextStep);
          }}
          onClose={() => {
            if (userId) {
              markGuideTourCompleted(userId);
            }
            setActiveGuideTourStep(null);
            setGuideTourStep(null);
          }}
        />
      )}

      {shortcutsOpen && (
        <KeyboardShortcutsModal
          open={shortcutsOpen}
          onClose={() => setShortcutsOpen(false)}
        />
      )}

      {shouldShowEffectUnlockModal && (
        <EffectUnlockModal
          items={pendingEffectUnlocks}
          username={myProfilePreview.username}
          avatarUrl={myProfilePreview.avatarUrl}
          onClose={handleDismissEffectUnlockModal}
          onOpenEffects={handleOpenEffectsFromModal}
        />
      )}

      {breakAlarm?.status === "ringing" && (
        <BreakAlarmOverlay
          alarm={breakAlarm}
          audioBlocked={audioBlocked}
          onUnlockAudio={handleUnlockCalmAudio}
          onBackToTimer={handleBackToTimerFromAlarm}
          onSnooze={snoozeBreakAlarm}
          onDismiss={() => cancelBreakAlarm()}
        />
      )}

      {/* Sleek Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-x-4 top-[calc(env(safe-area-inset-top)+3.75rem)] z-[60] flex flex-col items-end gap-2 md:inset-x-auto md:bottom-6 md:right-6 md:top-auto md:w-96"
        >
          {toasts.map((item) => {
            let borderClass = "border-white/12 bg-[#111113]/95 text-white";
            if (item.variant === "success") {
              borderClass =
                "border-emerald-500/35 bg-[#0d1f18]/95 text-emerald-100";
            } else if (
              item.variant === "friend_live" ||
              item.variant === "friend_request"
            ) {
              borderClass =
                "border-emerald-400/45 bg-[#0b1b16]/95 text-emerald-50 shadow-[0_14px_40px_-10px_rgba(16,185,129,0.28)]";
            } else if (item.variant === "error") {
              borderClass = "border-rose-500/35 bg-[#221014]/95 text-rose-100";
            } else if (item.variant === "achievement") {
              borderClass =
                "border-amber-500/45 bg-[#221a0c]/95 text-amber-100";
            } else if (item.variant === "update") {
              borderClass =
                "border-sky-400/45 bg-[#0b1724]/95 text-sky-50 shadow-[0_14px_40px_-10px_rgba(56,189,248,0.28)]";
            }

            const friendReq = item.friendRequest;
            const friendReqBusy = friendReq
              ? processingFriendRequestIds.includes(friendReq.id)
              : false;

            const inner = (
              <div
                className={`pointer-events-auto flex w-full items-start justify-between gap-3 rounded-xl border px-3.5 py-3 shadow-2xl backdrop-blur-md transition ${borderClass}`}
              >
                <div className="min-w-0 flex-1">
                  {item.variant === "friend_live" && (
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                      </span>
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                        Friend Studying Live
                      </span>
                    </div>
                  )}
                  {item.variant === "update" && (
                    <div className="mb-1 flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                        ⬆️ App Update Ready
                      </span>
                    </div>
                  )}
                  <p className="text-sm font-semibold">{item.title}</p>
                  {item.body && (
                    <p className="mt-0.5 text-xs text-white/75">{item.body}</p>
                  )}
                  {friendReq && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={friendReqBusy}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void acceptFriendRequest(friendReq.id);
                        }}
                        className="flex-1 rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        {friendReqBusy ? "Accepting..." : "Accept"}
                      </button>
                      <button
                        type="button"
                        disabled={friendReqBusy}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          void rejectFriendRequest(friendReq.id);
                        }}
                        className="flex-1 rounded-lg border border-rose-400/30 bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-50"
                      >
                        {friendReqBusy ? "..." : "Reject"}
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    dismissToast(item.id);
                  }}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-lg px-1.5 py-0.5 text-xs text-white/50 hover:text-white"
                >
                  ✕
                </button>
              </div>
            );

            return item.href ? (
              <Link
                key={item.id}
                href={item.href}
                onClick={() => dismissToast(item.id)}
                className="w-full"
              >
                {inner}
              </Link>
            ) : item.variant === "update" ? (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  dismissToast(item.id);
                  if (typeof window !== "undefined") {
                    window.location.reload();
                  }
                }}
                className="w-full text-left"
              >
                {inner}
              </button>
            ) : (
              <div key={item.id} className="w-full">
                {inner}
              </div>
            );
          })}
        </div>
      )}
    </NotificationContext.Provider>
  );
}
