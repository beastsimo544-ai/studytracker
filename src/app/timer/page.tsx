"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { STUDY_TIMER_UPDATED_EVENT } from "@/lib/ui-events";
import AmbientBackground from "@/components/ambient-background";
import { useNotifications } from "@/components/notification-provider";

const LiveStudyingFriendsCard = dynamic(
  () => import("@/components/live-studying-friends-card"),
  { ssr: false }
);

const FocusSoundscapeBar = dynamic(
  () => import("@/components/focus-soundscape-bar"),
  { ssr: false }
);
const ChampionQuotePromptModal = dynamic(
  () => import("@/components/champion-quote-prompt-modal"),
  { ssr: false }
);
import type { ChampionQuotePromptData } from "@/components/champion-quote-prompt-modal";
const SessionReportModal = dynamic(
  () => import("@/components/session-report-modal"),
  { ssr: false }
);
const TimerFocusStrip = dynamic(
  () => import("@/components/timer-focus-strip"),
  { ssr: false }
);
const StudyRewardsCard = dynamic(
  () => import("@/components/study-rewards-card"),
  { ssr: false }
);
import {
  computeDailyWeightedFocusSummary,
  computeSessionFocusScore,
  evaluateBreakSwitch,
} from "@/lib/focus-score";
import { evaluateAchievements } from "@/lib/achievements";
import { findNextNameplateUnlock } from "@/lib/nameplate-effects";
import {
  evaluateChampionQuoteEligibility,
  parseDailyChampionQuote,
} from "@/lib/champion-quote";
import {
  BILLING_UPDATED_EVENT,
  loadUserBillingProfile,
} from "@/lib/billing";
import {
  computeExamDailyPlan,
  createEmptyTodayFocusOverrides,
  DAILY_GOAL_MODE_UPDATED_EVENT,
  DEFAULT_EXAM_PLANNER_PREFS,
  loadDailyGoalMode,
  loadExamPlannerPrefs,
  loadTodayFocusOverrides,
  toggleTodayPinnedSubject,
  type DailyGoalMode,
  type ExamPlanInput,
  type ExamPlannerPrefs,
  type TodayFocusOverrides,
} from "@/lib/exam-planner";
import {
  loadManualSubjectGoals,
  MANUAL_SUBJECT_GOALS_UPDATED_EVENT,
  type ManualSubjectGoalsMap,
} from "@/lib/manual-subject-goals";
import { lookupSubjectSeconds } from "@/lib/subject-matching";
import {
  isAndroidNative,
  startAndroidFocusBlocker,
  stopAndroidFocusBlocker,
  syncAndroidUsageToSupabase,
  syncAndroidWidgetData,
} from "@/lib/android-screen-time";
import {
  loadFlipToFocusEnabled,
  saveFlipToFocusEnabled,
  startFlipToFocusWatcher,
} from "@/lib/flip-to-focus";
import {
  playCompletionChime,
  playPomodoroAlarmChime,
  playSubtleCue,
  primeAudioEngine,
  triggerHaptic,
} from "@/lib/haptics-audio";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import { useScreenWakeLock } from "@/lib/wake-lock";
import {
  BREAK_LOGS_UPDATED_EVENT,
  getBreakSummary,
  isLiveBreakStatus,
  LIVE_BREAK_STATUS_TOKEN,
  loadActiveBreak,
  loadDailyBreakMap,
  recordBreakSeconds,
  saveActiveBreak,
  type DailyBreakMap,
} from "@/lib/break-tracker";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import {
  CLOUD_TIMER_SYNCED_EVENT,
  pullCloudTimerState,
  pushCloudTimerState,
  type PushTimerStateInput,
} from "@/lib/timer-sync";
import type { SyncedTimerState } from "@/lib/timer-sync-math";
import {
  loadPrivacyPrefs,
  PRIVACY_PREFS_UPDATED_EVENT,
  shouldBroadcastLiveStudyStatus,
} from "@/lib/privacy-prefs";
import { setLiveTabFavicon } from "@/lib/live-tab-indicator";
import {
  EXAM_SYLLABUS_UPDATED_EVENT,
  loadAllExamSyllabi,
  toggleExamChapter,
  type ExamChapterItem,
} from "@/lib/exam-syllabus";
import {
  REVIEW_QUEUE_UPDATED_EVENT,
  completeReviewItem,
  getDueReviewItems,
  type ScheduledReviewItem,
} from "@/lib/review-queue";
import {
  cancelPomodoroFinishNotification,
  clearOngoingTimerNotification,
  markStudyStartedToday,
  requestNotificationPermissions,
  schedulePomodoroFinishNotification,
  sendInstantSystemNotification,
  showOngoingTimerNotification,
} from "@/lib/notifications";
import {
  markSessionsCacheDirty,
  readCachedDashboardMeta,
  readCachedSessions,
  readCachedSubjects,
  syncUserSessionsDelta,
  upsertCachedSession,
  writeCachedSubjects,
} from "@/lib/local-study-cache";
import {
  enqueueOfflineSession,
  isLikelyNetworkError,
} from "@/lib/offline-session-queue";
import type { TrackedAppEntry } from "@/lib/screen-time";
import {
  computeTodayActiveSeconds,
  sanitizeStudySegments,
  splitSessionByLocalDay,
  toLocalDayKey,
  trimStudySegmentsTail,
  type DaySessionSlice,
  type StudyTimeSegment,
} from "@/lib/session-day-split";
import {
  buildSessionReport,
  captureScreenTimeSnapshot,
  clearSessionBaseline,
  formatReportDuration,
  loadSessionBaseline,
  saveSessionBaseline,
  type ScreenTimeBaseline,
  type SessionReportData,
} from "@/lib/session-report";
import { detectSessionPersonalRecords } from "@/lib/study-insights";
import { loadStudyRewardsState } from "@/lib/study-rewards";
import {
  DEFAULT_STUDY_PRESETS,
  deleteCustomStudyPreset,
  loadStudyPresets,
  saveCustomStudyPreset,
  type StudyPreset,
} from "@/lib/study-presets";
import { getStudyDayStartDate } from "@/lib/session-report";
import { computeSessionTimeRange } from "@/lib/session-time-range";
import { resolveSubjectColor } from "@/lib/subject-colors";
import {
  clampTrackedBreakSeconds,
  computeTrimmedSessionState,
  evaluateUnattendedTimer,
  LONG_SESSION_CONFIRM_SECONDS,
  MAX_SINGLE_SESSION_SECONDS,
  MAX_TRACKED_BREAK_SECONDS,
} from "@/lib/forgotten-timer";
import { sanitizeMultilineText, sanitizeText } from "@/lib/sanitize";
import {
  computePauseAverageStats,
  encodeSessionNoteWithTags,
} from "@/lib/session-tags";
import { getFastSessionUser, supabase } from "@/lib/supabase";
import {
  broadcastTimerStatusToExtension,
  closeTimerWindow,
  openTimerWindow,
} from "@/lib/timer-windows";

interface DocumentPictureInPictureApi {
  requestWindow: (options?: {
    width?: number;
    height?: number;
  }) => Promise<Window>;
  window?: Window | null;
}

type TimerMode = "stopwatch" | "pomodoro" | "target";
type PomodoroPhase = "focus" | "break";
type TimerDirection = "count_up" | "count_down";

const TIMER_DIRECTION_STORAGE_KEY = "studytracker_timer_direction_v1";
const LAST_SELECTED_SUBJECT_KEY = "studytracker_last_subject_v1";
const DAILY_GOAL_CACHE_PREFIX = "studytracker_daily_goal_cache_v1_";
const DAILY_GOAL_CELEBRATED_KEY = "studytracker_daily_goal_celebrated_v1";
const SUBJECT_GOAL_CELEBRATED_KEY = "studytracker_subject_goal_celebrated_v1";

function readLastSelectedSubject(userId: string | null): string {
  if (typeof window === "undefined") return "";
  try {
    const scopedKey = userId
      ? `${LAST_SELECTED_SUBJECT_KEY}_${userId}`
      : LAST_SELECTED_SUBJECT_KEY;
    return (
      window.localStorage.getItem(scopedKey) ||
      window.localStorage.getItem(LAST_SELECTED_SUBJECT_KEY) ||
      ""
    ).trim();
  } catch {
    return "";
  }
}

function writeLastSelectedSubject(userId: string | null, subject: string): void {
  if (typeof window === "undefined") return;
  const clean = subject.trim();
  try {
    if (!clean) {
      window.localStorage.removeItem(LAST_SELECTED_SUBJECT_KEY);
      if (userId) {
        window.localStorage.removeItem(`${LAST_SELECTED_SUBJECT_KEY}_${userId}`);
      }
      return;
    }
    window.localStorage.setItem(LAST_SELECTED_SUBJECT_KEY, clean);
    if (userId) {
      window.localStorage.setItem(`${LAST_SELECTED_SUBJECT_KEY}_${userId}`, clean);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function getNowMs(): number {
  return Date.now();
}

function readStoredString(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStoredString(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota errors
  }
}

function getExamDaysRemaining(examDateStr: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDateStr);
  if (!match) return 999;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const examDate = new Date(year, month, day);
  examDate.setHours(0, 0, 0, 0);
  return Math.round(
    (examDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)
  );
}

function readLocalExamTargets(userId: string): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(`studyExamTargets_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === "number" && Number.isFinite(val) && val > 0) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

type StudyTask = {
  id: string;
  text: string;
  done: boolean;
};
type StoredTaskState = {
  tasks: StudyTask[];
  activeTaskId: string | null;
  updatedAt: number;
};

const MAX_SYNCED_TASKS = 80;

function sanitizeTasks(raw: unknown): StudyTask[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (item): item is StudyTask =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as StudyTask).id === "string" &&
        typeof (item as StudyTask).text === "string" &&
        typeof (item as StudyTask).done === "boolean"
    )
    .map((item) => ({
      id: item.id,
      text: item.text.slice(0, 140),
      done: item.done,
    }))
    .slice(0, MAX_SYNCED_TASKS);
}

function getTasksStorageKey(userId: string | null) {
  return userId ? `studyTimerTasks_${userId}` : "studyTimerTasks";
}

function readLocalTasks(userId: string | null): {
  state: StoredTaskState;
  hasStoredData: boolean;
} {
  if (typeof window === "undefined") {
    return {
      state: { tasks: [], activeTaskId: null, updatedAt: 0 },
      hasStoredData: false,
    };
  }

  const primaryKey = getTasksStorageKey(userId);
  let raw = localStorage.getItem(primaryKey);
  if (!raw && userId) {
    raw = localStorage.getItem("studyTimerTasks");
  }
  if (!raw) {
    return {
      state: { tasks: [], activeTaskId: null, updatedAt: 0 },
      hasStoredData: false,
    };
  }

  try {
    const parsed = JSON.parse(raw) as {
      tasks?: unknown;
      activeTaskId?: unknown;
      updatedAt?: unknown;
    };
    const tasks = sanitizeTasks(parsed?.tasks);
    const activeTaskId =
      typeof parsed?.activeTaskId === "string" ? parsed.activeTaskId : null;
    const updatedAt =
      typeof parsed?.updatedAt === "number" ? parsed.updatedAt : 0;

    return {
      state: { tasks, activeTaskId, updatedAt },
      hasStoredData: Array.isArray(parsed?.tasks),
    };
  } catch {
    localStorage.removeItem(primaryKey);
    return {
      state: { tasks: [], activeTaskId: null, updatedAt: 0 },
      hasStoredData: false,
    };
  }
}

function writeLocalTasks(userId: string | null, state: StoredTaskState) {
  if (typeof window === "undefined") return;
  localStorage.setItem(getTasksStorageKey(userId), JSON.stringify(state));
}

async function insertSessionWithOptionalNote(payload: {
  user_id: string;
  subject: string;
  duration: number;
  note: string | null;
  created_at?: string;
  focus_score?: number | null;
  longest_block_minutes?: number | null;
  early_switches?: number | null;
}): Promise<{ id: number | null; error: { message: string } | null }> {
  const hasFocusMetrics =
    typeof payload.focus_score === "number" ||
    typeof payload.longest_block_minutes === "number" ||
    typeof payload.early_switches === "number";

  if (payload.note || hasFocusMetrics) {
    const withAll = await supabase
      .from("study_sessions")
      .insert(payload)
      .select("id")
      .single();
    if (!withAll.error) {
      return {
        id: typeof withAll.data?.id === "number" ? withAll.data.id : null,
        error: null,
      };
    }
    const missingOptionalCol =
      withAll.error.message.includes("note") ||
      withAll.error.message.includes("focus_score") ||
      withAll.error.message.includes("longest_block_minutes") ||
      withAll.error.message.includes("early_switches");
    if (!missingOptionalCol) {
      return { id: null, error: withAll.error };
    }
  }

  // Fallback without new focus columns (keeps note if supported)
  if (payload.note) {
    const noteOnlyPayload: {
      user_id: string;
      subject: string;
      duration: number;
      note: string;
      created_at?: string;
    } = {
      user_id: payload.user_id,
      subject: payload.subject,
      duration: payload.duration,
      note: payload.note,
    };
    if (payload.created_at) noteOnlyPayload.created_at = payload.created_at;
    const withNote = await supabase
      .from("study_sessions")
      .insert(noteOnlyPayload)
      .select("id")
      .single();
    if (!withNote.error) {
      return {
        id: typeof withNote.data?.id === "number" ? withNote.data.id : null,
        error: null,
      };
    }
    if (!withNote.error.message.includes("note")) {
      return { id: null, error: withNote.error };
    }
  }

  const fallbackPayload: {
    user_id: string;
    subject: string;
    duration: number;
    created_at?: string;
  } = {
    user_id: payload.user_id,
    subject: payload.subject,
    duration: payload.duration,
  };
  if (payload.created_at) {
    fallbackPayload.created_at = payload.created_at;
  }

  const withoutNote = await supabase
    .from("study_sessions")
    .insert(fallbackPayload)
    .select("id")
    .single();

  return {
    id:
      !withoutNote.error && typeof withoutNote.data?.id === "number"
        ? withoutNote.data.id
        : null,
    error: withoutNote.error,
  };
}

async function persistSplitSessionSlices(params: {
  userId: string;
  subject: string;
  note: string | null;
  slices: DaySessionSlice[];
  focusScore?: number;
  longestBlockMinutes?: number;
  earlySwitches?: number;
}): Promise<{
  primarySessionId: number | null;
  savedOffline: boolean;
  error: { message: string } | null;
  todaySliceSeconds: number;
  reportCreatedAtIso: string;
}> {
  let primarySessionId: number | null = null;
  let savedOffline = false;
  const isOfflineNow =
    typeof navigator !== "undefined" && navigator.onLine === false;

  if (isOfflineNow) {
    savedOffline = true;
    for (const offlineSlice of params.slices) {
      enqueueOfflineSession({
        user_id: params.userId,
        subject: params.subject,
        duration: offlineSlice.durationSeconds,
        note: params.note,
        created_at: offlineSlice.createdAtIso,
      });
    }
  } else {
    for (let i = 0; i < params.slices.length; i += 1) {
      const slice = params.slices[i];
      let id: number | null = null;
      let error: { message: string } | null = null;
      try {
        const res = await insertSessionWithOptionalNote({
          user_id: params.userId,
          subject: params.subject,
          duration: slice.durationSeconds,
          note: params.note,
          created_at: slice.createdAtIso,
          ...(typeof params.focusScore === "number"
            ? { focus_score: params.focusScore }
            : {}),
          ...(typeof params.longestBlockMinutes === "number"
            ? { longest_block_minutes: params.longestBlockMinutes }
            : {}),
          ...(typeof params.earlySwitches === "number"
            ? { early_switches: params.earlySwitches }
            : {}),
        });
        id = res.id;
        error = res.error;
      } catch (err) {
        error = {
          message:
            err instanceof Error ? err.message : "Network request failed",
        };
      }

      if (error && isLikelyNetworkError(error)) {
        savedOffline = true;
        for (let j = i; j < params.slices.length; j += 1) {
          const offlineSlice = params.slices[j];
          enqueueOfflineSession({
            user_id: params.userId,
            subject: params.subject,
            duration: offlineSlice.durationSeconds,
            note: params.note,
            created_at: offlineSlice.createdAtIso,
          });
        }
        break;
      }

      if (error) {
        return {
          primarySessionId,
          savedOffline,
          error,
          todaySliceSeconds: 0,
          reportCreatedAtIso:
            params.slices[params.slices.length - 1]?.createdAtIso ??
            new Date().toISOString(),
        };
      }

      if (slice.isFinishDay || primarySessionId === null) {
        primarySessionId = id;
      }

      if (id !== null) {
        upsertCachedSession(params.userId, {
          id,
          subject: params.subject,
          duration: slice.durationSeconds,
          note: params.note,
          created_at: slice.createdAtIso,
        });
      }
    }
  }

  if (savedOffline) {
    markSessionsCacheDirty(params.userId);
  }

  const todaySliceSeconds = params.slices
    .filter((slice) => slice.isFinishDay)
    .reduce((sum, slice) => sum + slice.durationSeconds, 0);
  const reportSlice =
    params.slices.find((slice) => slice.isFinishDay) ??
    params.slices[params.slices.length - 1];

  return {
    primarySessionId,
    savedOffline,
    error: null,
    todaySliceSeconds,
    reportCreatedAtIso: reportSlice?.createdAtIso ?? new Date().toISOString(),
  };
}

const DEEP_FOCUS_STORAGE_KEY = "studytracker_deep_focus_v1";

const MICRO_BREAK_TIPS = [
  "Look at something 20ft away for 20 seconds (20-20-20 rule) to relax eye strain.",
  "Stand up, roll your shoulders back, and take 3 slow deep breaths.",
  "Drink a glass of water before starting your next focus block.",
  "Keep your phone face-down — real rest happens away from feeds.",
];

export default function TimerPage() {
  const router = useRouter();
  const {
    toast,
    allNotificationsMuted,
    toggleAllNotificationsMuted,
    checkNewAchievements,
    setDeferEffectUnlockModal,
    breakAlarm,
    startBreakAlarm,
    cancelBreakAlarm,
  } = useNotifications();

  const [timerMode, setTimerMode] = useState<TimerMode>("stopwatch");
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>("focus");
  const [stopwatchDirection, setStopwatchDirection] =
    useState<TimerDirection>("count_up");
  const [pomodoroDirection, setPomodoroDirection] =
    useState<TimerDirection>("count_down");
  const [targetDirection, setTargetDirection] =
    useState<TimerDirection>("count_down");
  const [targetMinutes, setTargetMinutes] = useState(60);
  const [sessionIntention, setSessionIntention] = useState("");
  const [pauseCount, setPauseCount] = useState(0);
  const pauseCountRef = useRef(0);
  const [completedFocusBlocksSec, setCompletedFocusBlocksSec] = useState<
    number[]
  >([]);
  const completedFocusBlocksSecRef = useRef<number[]>([]);
  const [currentBlockAccumulatedMs, setCurrentBlockAccumulatedMs] = useState(0);
  const currentBlockAccumulatedMsRef = useRef(0);
  const [currentBlockStartedAtMs, setCurrentBlockStartedAtMs] = useState<
    number | null
  >(null);
  const currentBlockStartedAtMsRef = useRef<number | null>(null);
  const [earlySwitchesCount, setEarlySwitchesCount] = useState(0);
  const earlySwitchesCountRef = useRef(0);
  const [plannedBreaksCount, setPlannedBreaksCount] = useState(0);
  const plannedBreaksCountRef = useRef(0);
  const [deepFocusEnabled, setDeepFocusEnabled] = useState(false);
  const [flipToFocusEnabled, setFlipToFocusEnabled] = useState(false);
  const [canUseFlipToFocus, setCanUseFlipToFocus] = useState(false);
  const widgetActionHandledRef = useRef(false);
  const flipActionsRef = useRef<{
    isRunning: boolean;
    startTimer: () => void;
    pauseTimer: () => void;
  }>({ isRunning: false, startTimer: () => {}, pauseTimer: () => {} });
  const extTimerActionsRef = useRef<{
    seconds: number;
    finishSession: () => Promise<void>;
    confirmResetTimer: () => void;
  }>({
    seconds: 0,
    finishSession: async () => {},
    confirmResetTimer: () => {},
  });
  const lastSeenExtDistractionSwitchesRef = useRef<number | null>(null);
  const [showMobileIntention, setShowMobileIntention] = useState(false);
  const targetGoalCelebratedRef = useRef(false);
  const celebratedRewardKeysRef = useRef<Set<string>>(new Set());
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(120);
  const [hasLoadedGoalData, setHasLoadedGoalData] = useState(false);
  const [todayPriorSeconds, setTodayPriorSeconds] = useState(0);
  const [exams, setExams] = useState<ExamPlanInput[]>([]);
  const [examPlannerPrefs, setExamPlannerPrefs] = useState<ExamPlannerPrefs>(
    DEFAULT_EXAM_PLANNER_PREFS
  );
  const [dailyGoalMode, setDailyGoalMode] = useState<DailyGoalMode>("manual");
  const [manualSubjectGoals, setManualSubjectGoals] =
    useState<ManualSubjectGoalsMap>({});
  const [todayFocusOverrides, setTodayFocusOverrides] =
    useState<TodayFocusOverrides>(() => createEmptyTodayFocusOverrides());
  const [isEditingTodayFocus, setIsEditingTodayFocus] = useState(false);
  const [subjectTotals, setSubjectTotals] = useState<Record<string, number>>({});
  const [todaySubjectTotals, setTodaySubjectTotals] = useState<
    Record<string, number>
  >({});
  const [focusMinutes, setFocusMinutes] = useState(25);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [preset, setPreset] = useState<"25-5" | "50-10" | "custom">("25-5");
  const [completedPomodoros, setCompletedPomodoros] = useState(0);
  const [statusBanner, setStatusBanner] = useState("");
  const [tasks, setTasks] = useState<StudyTask[]>([]);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [isTodoOpen, setIsTodoOpen] = useState(false);
  const [newTaskText, setNewTaskText] = useState("");
  const [taskSyncStatus, setTaskSyncStatus] = useState<
    "idle" | "syncing" | "synced" | "error"
  >("idle");
  const [isMinimalFocus, setIsMinimalFocus] = useState(false);
  const [deskClockMode, setDeskClockMode] = useState(false);
  const [breakMap, setBreakMap] = useState<DailyBreakMap>({});
  const [activeBreakStartedAtMs, setActiveBreakStartedAtMs] = useState<
    number | null
  >(null);
  const [activeBreakAutoResume, setActiveBreakAutoResume] = useState(false);
  const [activeBreakElapsedSeconds, setActiveBreakElapsedSeconds] = useState(0);
  const [syncedFromOtherDevice, setSyncedFromOtherDevice] = useState(false);

  const [accumulatedMs, setAccumulatedMs] = useState(0);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [studySegments, setStudySegments] = useState<StudyTimeSegment[]>([]);
  const [todayDayKey, setTodayDayKey] = useState<string>(() =>
    toLocalDayKey(new Date())
  );
  const [seconds, setSeconds] = useState(0);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [colorBySubject, setColorBySubject] = useState<
    Record<string, string | null>
  >({});
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);
  const [sessionReport, setSessionReport] = useState<SessionReportData | null>(
    null
  );
  const [championQuotePrompt, setChampionQuotePrompt] =
    useState<ChampionQuotePromptData | null>(null);

  useEffect(() => {
    setDeferEffectUnlockModal(Boolean(sessionReport || championQuotePrompt));
  }, [championQuotePrompt, sessionReport, setDeferEffectUnlockModal]);

  useEffect(() => {
    return () => {
      setDeferEffectUnlockModal(false);
    };
  }, [setDeferEffectUnlockModal]);
  const [isPro, setIsPro] = useState(false);
  const [studyPresets, setStudyPresets] = useState<StudyPreset[]>(
    DEFAULT_STUDY_PRESETS
  );
  const [pipSupported, setPipSupported] = useState(false);
  const [isPipOpen, setIsPipOpen] = useState(false);
  const [examSyllabi, setExamSyllabi] = useState<
    Record<string, ExamChapterItem[]>
  >({});
  const [dueReviews, setDueReviews] = useState<ScheduledReviewItem[]>([]);
  const [idlePrompt, setIdlePrompt] = useState<{ idleSeconds: number } | null>(
    null
  );
  const [lastCheckInAt, setLastCheckInAt] = useState<number | null>(null);
  const [checkInSecondsLeft, setCheckInSecondsLeft] = useState<number | null>(
    null
  );
  const [sessionGuardModal, setSessionGuardModal] = useState<{
    reason: "auto_paused" | "long_session";
    rawTotalSeconds: number;
    unattendedSeconds: number;
  } | null>(null);
  const [guardKeepHours, setGuardKeepHours] = useState(1);
  const [guardKeepMinutes, setGuardKeepMinutes] = useState(0);

  const isSavingRef = useRef(false);
  const lastActivityAtRef = useRef<number>(0);
  const lastCheckInAtRef = useRef<number | null>(null);
  const checkInCueShownRef = useRef(false);
  const pipWindowRef = useRef<Window | null>(null);
  const longestPriorSessionSecondsRef = useRef(0);
  const autoCompletingRef = useRef(false);
  const pomodoroTargetChimedRef = useRef(false);
  const syncLiveNotificationRef = useRef<(() => void) | null>(null);
  const newTaskInputRef = useRef<HTMLInputElement | null>(null);
  const currentUserIdRef = useRef<string | null>(null);
  const tasksRef = useRef<StudyTask[]>([]);
  const activeTaskIdRef = useRef<string | null>(null);
  const tasksUpdatedAtRef = useRef<number>(0);
  const isSyncingCloudRef = useRef(false);
  const pendingCloudPayloadRef = useRef<StoredTaskState | null>(null);
  const lastPullAtRef = useRef<number>(0);
  const wasFocusRunningRef = useRef(false);
  const dailyGoalCelebratedRef = useRef(false);
  const subjectGoalCelebratedRef = useRef<string | null>(null);
  const isProRef = useRef(false);
  const subjectTotalsRef = useRef<Record<string, number>>({});
  const liveExtAppsRef = useRef<TrackedAppEntry[]>([]);
  const sessionStartedAtRef = useRef<number | null>(null);
  const startedAtRef = useRef<number | null>(null);
  const studySegmentsRef = useRef<StudyTimeSegment[]>([]);
  const prevTodayDayKeyRef = useRef<string>(todayDayKey);
  const sessionBaselineRef = useRef<ScreenTimeBaseline | null>(null);
  const userPickedSubjectRef = useRef(false);
  const isApplyingRemoteTimerRef = useRef(false);

  const selectSubjectAndRemember = useCallback(
    (nextSubject: string, markUserPick = true) => {
      if (markUserPick) {
        userPickedSubjectRef.current = true;
      }
      setSelectedSubject(nextSubject);
      if (nextSubject) {
        writeLastSelectedSubject(currentUserIdRef.current, nextSubject);
      }
    },
    []
  );

  useEffect(() => {
    isProRef.current = isPro;
  }, [isPro]);

  useEffect(() => {
    subjectTotalsRef.current = subjectTotals;
  }, [subjectTotals]);

  useEffect(() => {
    sessionBaselineRef.current = loadSessionBaseline();
    if (typeof window === "undefined") return;

    const handleExtensionState = (event: MessageEvent) => {
      if (event.source !== window) return;
      const msg = event.data as {
        type?: string;
        payload?: {
          ok?: boolean;
          enabled?: boolean;
          deepFocusEnabled?: boolean;
          distractionSwitchCount?: number;
          summary?: { apps?: TrackedAppEntry[] };
        };
      };
      if (!msg) return;

      if (msg.type === "STUDYTRACKER_EXT_DEEP_FOCUS" && msg.payload) {
        const nextDf = Boolean(msg.payload.enabled);
        setDeepFocusEnabled(nextDf);
        writeStoredString(DEEP_FOCUS_STORAGE_KEY, nextDf ? "1" : "0");
        return;
      }

      if (msg.type !== "STUDYTRACKER_EXT_STATE" || !msg.payload?.ok) {
        return;
      }
      const apps = msg.payload.summary?.apps;
      if (Array.isArray(apps)) {
        liveExtAppsRef.current = apps.map((item) => ({
          ...item,
          source: "extension" as const,
        }));
      }
      if (typeof msg.payload.deepFocusEnabled === "boolean") {
        const nextDf = msg.payload.deepFocusEnabled;
        setDeepFocusEnabled(nextDf);
        writeStoredString(DEEP_FOCUS_STORAGE_KEY, nextDf ? "1" : "0");
      }
      if (typeof msg.payload.distractionSwitchCount === "number") {
        const incomingSwitches = msg.payload.distractionSwitchCount;
        const prevSwitches = lastSeenExtDistractionSwitchesRef.current;
        lastSeenExtDistractionSwitchesRef.current = incomingSwitches;
        if (
          prevSwitches !== null &&
          incomingSwitches > prevSwitches &&
          startedAtRef.current !== null
        ) {
          const nowMs = Date.now();
          const blockStart = currentBlockStartedAtMsRef.current ?? startedAtRef.current;
          const blockSec = Math.floor(
            (currentBlockAccumulatedMsRef.current +
              Math.max(0, nowMs - blockStart)) /
              1000
          );
          if (blockSec > 0) {
            const nextBlocks = [...completedFocusBlocksSecRef.current, blockSec];
            completedFocusBlocksSecRef.current = nextBlocks;
            setCompletedFocusBlocksSec(nextBlocks);
          }
          const switchEval = evaluateBreakSwitch(blockSec);
          if (switchEval.isEarlySwitch) {
            earlySwitchesCountRef.current += 1;
            setEarlySwitchesCount(earlySwitchesCountRef.current);
          } else if (switchEval.isPlannedBreak) {
            plannedBreaksCountRef.current += 1;
            setPlannedBreaksCount(plannedBreaksCountRef.current);
          }
          currentBlockAccumulatedMsRef.current = 0;
          setCurrentBlockAccumulatedMs(0);
          currentBlockStartedAtMsRef.current = nowMs;
          setCurrentBlockStartedAtMs(nowMs);
        }
      }
    };

    const initDfTimer = window.setTimeout(() => {
      const savedDf = readStoredString(DEEP_FOCUS_STORAGE_KEY);
      if (savedDf === "1") {
        setDeepFocusEnabled(true);
      }
    }, 0);

    window.addEventListener("message", handleExtensionState);
    window.postMessage(
      { type: "STUDYTRACKER_EXT_PING" },
      window.location.origin
    );

    return () => {
      window.clearTimeout(initDfTimer);
      window.removeEventListener("message", handleExtensionState);
    };
  }, []);

  useEffect(() => {
    const handleBillingUpdated = () => {
      if (currentUserIdRef.current) {
        void loadUserBillingProfile(currentUserIdRef.current).then((billing) => {
          isProRef.current = billing.isPro;
          setIsPro(billing.isPro);
        });
      }
    };
    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    return () =>
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
  }, []);

  const activeTask =
    tasks.find((task) => task.id === activeTaskId && !task.done) ??
    tasks.find((task) => !task.done) ??
    null;
  const remainingTasksCount = tasks.filter((task) => !task.done).length;
  const completedTasksCount = tasks.length - remainingTasksCount;

  const isRunning = startedAt !== null;
  const hasSessionProgress = seconds > 0 || accumulatedMs > 0 || isRunning;

  const targetPomodoroSeconds =
    (pomodoroPhase === "focus" ? focusMinutes : breakMinutes) * 60;

  useEffect(() => {
    sessionStartedAtRef.current = sessionStartedAt;
  }, [sessionStartedAt]);

  useEffect(() => {
    startedAtRef.current = startedAt;
  }, [startedAt]);

  useEffect(() => {
    studySegmentsRef.current = studySegments;
  }, [studySegments]);

  useEffect(() => {
    if (prevTodayDayKeyRef.current === todayDayKey) return;
    prevTodayDayKeyRef.current = todayDayKey;
    const timer = window.setTimeout(() => {
      setTodayPriorSeconds(0);
      setTodaySubjectTotals({});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [todayDayKey]);

  const activeDirection: TimerDirection =
    timerMode === "pomodoro"
      ? pomodoroDirection
      : timerMode === "target"
        ? targetDirection
        : stopwatchDirection;

  const hasPastDayStart = Boolean(
    hasSessionProgress &&
      sessionStartedAt !== null &&
      toLocalDayKey(new Date(sessionStartedAt)) !== todayDayKey
  );
  const startDayLabel =
    hasPastDayStart && sessionStartedAt !== null
      ? new Date(sessionStartedAt).toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        })
      : "";

  const liveNowMs =
    startedAt !== null
      ? startedAt + Math.max(0, seconds * 1000 - accumulatedMs)
      : studySegments[studySegments.length - 1]?.endMs ??
        sessionStartedAt ??
        0;

  const isFocusCounting = !(
    timerMode === "pomodoro" && pomodoroPhase === "break"
  );
  const activeStudySeconds = isFocusCounting
    ? computeTodayActiveSeconds({
        segments: studySegments,
        activeStartMs: startedAt,
        nowMs: liveNowMs,
        totalSeconds: seconds,
        fallbackStartMs: sessionStartedAt,
        todayDayKey,
      })
    : 0;
  const isSplittingAcrossDays = hasPastDayStart && activeStudySeconds > 0;

  const manualSubjectTotalMinutes = useMemo(
    () =>
      Object.values(manualSubjectGoals).reduce(
        (sum, val) =>
          sum + (Number.isFinite(val) && val > 0 ? Math.round(val) : 0),
        0
      ),
    [manualSubjectGoals]
  );

  const effectiveDailyGoalMinutes =
    dailyGoalMode === "manual" && manualSubjectTotalMinutes > 0
      ? manualSubjectTotalMinutes
      : dailyGoalMinutes;

  const dailyGoalSeconds = Math.max(60, effectiveDailyGoalMinutes * 60);
  useScreenWakeLock(isRunning);

  const extendPomodoroFlow = (extraMinutes: number) => {
    setFocusMinutes((prev) => Math.min(180, prev + extraMinutes));
    triggerHaptic("light");
    toast.success(
      `+${extraMinutes}m Flow added`,
      "Pomodoro block extended seamlessly."
    );
  };

  const remainingDailyGoalBeforeSession = Math.max(
    0,
    dailyGoalSeconds - todayPriorSeconds
  );
  const dailyGoalCountdownSeconds = Math.max(
    0,
    remainingDailyGoalBeforeSession - activeStudySeconds
  );
  const dailyGoalOverSeconds = Math.max(
    0,
    todayPriorSeconds + activeStudySeconds - dailyGoalSeconds
  );
  const isDailyGoalReached =
    todayPriorSeconds + activeStudySeconds >= dailyGoalSeconds;
  const dailyGoalProgressPercent =
    dailyGoalSeconds > 0
      ? Math.min(
          100,
          ((todayPriorSeconds + activeStudySeconds) / dailyGoalSeconds) * 100
        )
      : 0;

  const examDailyPlan = useMemo(
    () =>
      computeExamDailyPlan({
        exams,
        subjectTotals,
        todaySubjectTotals,
        isPro,
        prefs: examPlannerPrefs,
        getDaysRemaining: getExamDaysRemaining,
        forcedExamIds: todayFocusOverrides.forcedExamIds,
        skippedExamIds: todayFocusOverrides.skippedExamIds,
      }),
    [
      exams,
      subjectTotals,
      todaySubjectTotals,
      isPro,
      examPlannerPrefs,
      todayFocusOverrides,
    ]
  );

  const isExamRotationActive = Boolean(
    dailyGoalMode === "exam_plan" &&
      examPlannerPrefs.maxSubjectsPerDay &&
      examPlannerPrefs.maxSubjectsPerDay !== "all" &&
      examDailyPlan.todayItems.length > 0
  );

  const todayFocusSubjects = useMemo(() => {
    if (isExamRotationActive) {
      return Array.from(
        new Set(
          examDailyPlan.todayItems
            .map((item) => item.exam.subject)
            .filter(
              (s): s is string => typeof s === "string" && subjects.includes(s)
            )
        )
      );
    }
    return todayFocusOverrides.pinnedSubjects.filter((s) =>
      subjects.includes(s)
    );
  }, [isExamRotationActive, examDailyPlan.todayItems, subjects, todayFocusOverrides.pinnedSubjects]);

  const todayFocusSet = useMemo(
    () => new Set(todayFocusSubjects),
    [todayFocusSubjects]
  );

  const matchingSubjectPlanItems = useMemo(
    () =>
      dailyGoalMode === "exam_plan" && selectedSubject
        ? examDailyPlan.todayItems.filter(
            (item) =>
              item.exam.subject === selectedSubject &&
              item.todayTargetMinutes > 0
          )
        : [],
    [dailyGoalMode, examDailyPlan, selectedSubject]
  );

  const activeSubjectPlanItem = matchingSubjectPlanItems[0] ?? null;
  const subjectTargetMinutes =
    dailyGoalMode === "manual"
      ? selectedSubject
        ? Math.max(0, Math.round(manualSubjectGoals[selectedSubject] || 0))
        : 0
      : matchingSubjectPlanItems.reduce(
          (sum, item) => sum + item.todayTargetMinutes,
          0
        );
  const hasSubjectGoal = subjectTargetMinutes > 0;
  const subjectGoalSeconds = hasSubjectGoal ? subjectTargetMinutes * 60 : 0;
  const subjectPriorSeconds = selectedSubject
    ? lookupSubjectSeconds(todaySubjectTotals, selectedSubject)
    : 0;
  const remainingSubjectGoalBeforeSession = hasSubjectGoal
    ? Math.max(0, subjectGoalSeconds - subjectPriorSeconds)
    : 0;
  const subjectCountdownSeconds = hasSubjectGoal
    ? Math.max(0, remainingSubjectGoalBeforeSession - activeStudySeconds)
    : 0;
  const subjectOverGoalSeconds = hasSubjectGoal
    ? Math.max(
        0,
        subjectPriorSeconds + activeStudySeconds - subjectGoalSeconds
      )
    : 0;
  const isSubjectGoalReached =
    hasSubjectGoal &&
    subjectPriorSeconds + activeStudySeconds >= subjectGoalSeconds;
  const subjectGoalProgressPercent =
    hasSubjectGoal && subjectGoalSeconds > 0
      ? Math.min(
          100,
          ((subjectPriorSeconds + activeStudySeconds) / subjectGoalSeconds) *
            100
        )
      : 0;

  const targetGoalSeconds = Math.max(300, targetMinutes * 60);
  const targetRemainingSeconds = Math.max(0, targetGoalSeconds - seconds);
  const targetOverGoalSeconds = Math.max(0, seconds - targetGoalSeconds);
  const targetProgressPercent =
    timerMode === "target" && targetGoalSeconds > 0
      ? Math.min(100, (seconds / targetGoalSeconds) * 100)
      : 0;
  const targetFinishEtaLabel = useMemo(() => {
    if (
      timerMode !== "target" ||
      targetRemainingSeconds <= 0 ||
      liveNowMs <= 0
    ) {
      return null;
    }
    return new Date(
      liveNowMs + targetRemainingSeconds * 1000
    ).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  }, [liveNowMs, targetRemainingSeconds, timerMode]);

  const isSubjectCountdownPriority =
    timerMode === "stopwatch" &&
    activeDirection === "count_down" &&
    hasSubjectGoal;

  const isPomodoroFocusDone =
    timerMode === "pomodoro" &&
    pomodoroPhase !== "break" &&
    seconds >= targetPomodoroSeconds;
  const pomodoroOvertimeSeconds = isPomodoroFocusDone
    ? Math.max(0, seconds - targetPomodoroSeconds)
    : 0;

  const displaySeconds =
    timerMode === "pomodoro"
      ? pomodoroPhase === "break"
        ? activeDirection === "count_up"
          ? Math.min(targetPomodoroSeconds, seconds)
          : Math.max(0, targetPomodoroSeconds - seconds)
        : activeDirection === "count_up"
          ? seconds
          : isPomodoroFocusDone
            ? pomodoroOvertimeSeconds
            : Math.max(0, targetPomodoroSeconds - seconds)
      : timerMode === "target"
        ? activeDirection === "count_up"
          ? seconds
          : targetRemainingSeconds
        : activeDirection === "count_down"
          ? hasSubjectGoal
            ? subjectCountdownSeconds
            : dailyGoalCountdownSeconds
          : seconds;

  const activeOverGoalSeconds =
    timerMode === "pomodoro" && pomodoroPhase !== "break"
      ? pomodoroOvertimeSeconds
      : timerMode === "target"
        ? targetOverGoalSeconds
        : timerMode === "stopwatch" && activeDirection === "count_down"
          ? hasSubjectGoal
            ? subjectOverGoalSeconds
            : dailyGoalOverSeconds
          : 0;

  const pomodoroProgressPercent =
    timerMode === "pomodoro" && targetPomodoroSeconds > 0
      ? Math.min(100, (seconds / targetPomodoroSeconds) * 100)
      : 0;

  const handleChangeTimerDirection = (next: TimerDirection) => {
    const nextStopwatch =
      timerMode === "stopwatch" ? next : stopwatchDirection;
    const nextPomodoro =
      timerMode === "pomodoro" ? next : pomodoroDirection;
    const nextTarget = timerMode === "target" ? next : targetDirection;

    if (timerMode === "pomodoro") {
      setPomodoroDirection(next);
    } else if (timerMode === "target") {
      setTargetDirection(next);
    } else {
      setStopwatchDirection(next);
    }

    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(
          TIMER_DIRECTION_STORAGE_KEY,
          JSON.stringify({
            stopwatch: nextStopwatch,
            pomodoro: nextPomodoro,
            target: nextTarget,
          })
        );
      } catch {
        // Ignore storage quota errors
      }
    }
  };

  const selectedColor = selectedSubject
    ? resolveSubjectColor(selectedSubject, colorBySubject)
    : "#ffffff";

  const broadcastLiveStatus = useCallback(
    async (activeSubject: string | null, sessionStartMs?: number) => {
      try {
        const user = await getFastSessionUser();

        if (!user) return;

        const effectiveSubject = shouldBroadcastLiveStudyStatus(
          loadPrivacyPrefs(user.id)
        )
          ? activeSubject
          : null;

        if (effectiveSubject && !isLiveBreakStatus(effectiveSubject)) {
          markStudyStartedToday(user.id);
        }

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          return;
        }

        await supabase
          .from("profiles")
          .update({
            studying_subject: effectiveSubject,
            studying_started_at:
              effectiveSubject && sessionStartMs
                ? new Date(sessionStartMs).toISOString()
                : null,
          })
          .eq("user_id", user.id);

        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.removeItem(
              `studytracker_friends_cache_v1_${user.id}`
            );
          } catch {
            // Ignore storage quota errors
          }
        }
      } catch {
        // Optional columns may not exist yet
      }
    },
    []
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleGhostModeSync = () => {
      void getFastSessionUser().then((user) => {
        if (!user) return;
        if (!shouldBroadcastLiveStudyStatus(loadPrivacyPrefs(user.id))) {
          void broadcastLiveStatus(null);
        }
      });
    };
    window.addEventListener(PRIVACY_PREFS_UPDATED_EVENT, handleGhostModeSync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleGhostModeSync);
    return () => {
      window.removeEventListener(
        PRIVACY_PREFS_UPDATED_EVENT,
        handleGhostModeSync
      );
      window.removeEventListener(
        CLOUD_PREFS_HYDRATED_EVENT,
        handleGhostModeSync
      );
    };
  }, [broadcastLiveStatus]);

  // Keep screen awake while running
  useEffect(() => {
    if (!isRunning) return;
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let wakeLockSentinel: WakeLockSentinel | null = null;
    let cancelled = false;

    const requestWakeLock = async () => {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
        } else {
          wakeLockSentinel = sentinel;
        }
      } catch {
        // Ignore if rejected
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        requestWakeLock();
      }
    };

    requestWakeLock();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (wakeLockSentinel) {
        wakeLockSentinel.release().catch(() => {});
      }
    };
  }, [isRunning]);

  const flushCloudTaskSync = useCallback(async () => {
    if (
      isSyncingCloudRef.current ||
      !pendingCloudPayloadRef.current ||
      !currentUserIdRef.current
    ) {
      return;
    }

    isSyncingCloudRef.current = true;
    setTaskSyncStatus("syncing");

    try {
      while (pendingCloudPayloadRef.current && currentUserIdRef.current) {
        const payload = pendingCloudPayloadRef.current;
        pendingCloudPayloadRef.current = null;

        const { error } = await supabase.auth.updateUser({
          data: {
            timer_tasks: payload.tasks,
            timer_active_task_id: payload.activeTaskId,
            timer_tasks_updated_at: payload.updatedAt,
          },
        });

        if (error) {
          console.error("Could not sync timer tasks:", error);
          setTaskSyncStatus("error");
          break;
        }

        if (!pendingCloudPayloadRef.current) {
          setTaskSyncStatus("synced");
        }
      }
    } finally {
      isSyncingCloudRef.current = false;
    }
  }, []);

  const queueCloudTaskSync = useCallback(
    (state: StoredTaskState) => {
      if (!currentUserIdRef.current) return;
      pendingCloudPayloadRef.current = state;
      void flushCloudTaskSync();
    },
    [flushCloudTaskSync]
  );

  const applyTaskState = useCallback(
    (
      nextTasks: StudyTask[],
      nextActiveTaskId: string | null,
      opts?: { updatedAt?: number; syncToCloud?: boolean }
    ) => {
      const updatedAt = opts?.updatedAt ?? Date.now();
      tasksRef.current = nextTasks;
      activeTaskIdRef.current = nextActiveTaskId;
      tasksUpdatedAtRef.current = updatedAt;
      setTasks(nextTasks);
      setActiveTaskId(nextActiveTaskId);
      writeLocalTasks(currentUserIdRef.current, {
        tasks: nextTasks,
        activeTaskId: nextActiveTaskId,
        updatedAt,
      });

      if (opts?.syncToCloud !== false) {
        queueCloudTaskSync({
          tasks: nextTasks,
          activeTaskId: nextActiveTaskId,
          updatedAt,
        });
      }
    },
    [queueCloudTaskSync]
  );

  const reconcileTasksWithUser = useCallback(
    (user: { id: string; user_metadata?: Record<string, unknown> }) => {
      if (isSyncingCloudRef.current || pendingCloudPayloadRef.current) {
        return;
      }

      const { state: localState, hasStoredData } = readLocalTasks(user.id);
      const meta = user.user_metadata ?? {};
      const hasCloudTasks = Array.isArray(meta.timer_tasks);
      const cloudTasks = hasCloudTasks ? sanitizeTasks(meta.timer_tasks) : [];
      const cloudActiveTaskId =
        typeof meta.timer_active_task_id === "string"
          ? meta.timer_active_task_id
          : null;
      const cloudUpdatedAt =
        typeof meta.timer_tasks_updated_at === "number"
          ? meta.timer_tasks_updated_at
          : 0;

      if (
        hasCloudTasks &&
        (!hasStoredData || cloudUpdatedAt >= localState.updatedAt)
      ) {
        applyTaskState(cloudTasks, cloudActiveTaskId, {
          updatedAt: cloudUpdatedAt || Date.now(),
          syncToCloud: false,
        });
        setTaskSyncStatus("synced");
      } else if (
        hasStoredData &&
        (localState.tasks.length > 0 || localState.updatedAt > cloudUpdatedAt)
      ) {
        const migratedAt = localState.updatedAt || Date.now();
        applyTaskState(localState.tasks, localState.activeTaskId, {
          updatedAt: migratedAt,
          syncToCloud: true,
        });
      } else {
        applyTaskState([], null, { updatedAt: 0, syncToCloud: false });
        setTaskSyncStatus("synced");
      }
    },
    [applyTaskState]
  );

  const openSessionGuardModal = useCallback(
    (params: {
      reason: "auto_paused" | "long_session";
      rawTotalSeconds: number;
      unattendedSeconds: number;
      suggestedKeepSeconds: number;
    }) => {
      const clampedKeep = Math.min(
        MAX_SINGLE_SESSION_SECONDS,
        Math.max(60, Math.round(params.suggestedKeepSeconds))
      );
      setGuardKeepHours(Math.floor(clampedKeep / 3600));
      setGuardKeepMinutes(Math.floor((clampedKeep % 3600) / 60));
      setSessionGuardModal({
        reason: params.reason,
        rawTotalSeconds: params.rawTotalSeconds,
        unattendedSeconds: params.unattendedSeconds,
      });
    },
    []
  );

  // Restore unfinished timer and load subjects on mount
  useEffect(() => {
    const initTimerAndSubjects = async () => {
      await Promise.resolve();

      try {
        const rawDir = localStorage.getItem(TIMER_DIRECTION_STORAGE_KEY);
        if (rawDir) {
          const parsedDir = JSON.parse(rawDir) as {
            stopwatch?: string;
            pomodoro?: string;
            target?: string;
          };
          if (
            parsedDir.stopwatch === "count_up" ||
            parsedDir.stopwatch === "count_down"
          ) {
            setStopwatchDirection(parsedDir.stopwatch);
          }
          if (
            parsedDir.pomodoro === "count_up" ||
            parsedDir.pomodoro === "count_down"
          ) {
            setPomodoroDirection(parsedDir.pomodoro);
          }
          if (
            parsedDir.target === "count_up" ||
            parsedDir.target === "count_down"
          ) {
            setTargetDirection(parsedDir.target);
          }
        }
      } catch {
        // Ignore malformed direction preferences
      }

      let savedSubject = "";
      let hasSavedProgress = false;
      let restoredIsRunning = false;
      let restoredElapsedMs = 0;
      let restoredRunningStart: number | null = null;

      const savedTimer = localStorage.getItem("studyTimer");

      if (savedTimer) {
        try {
          const parsedTimer = JSON.parse(savedTimer);
          savedSubject = parsedTimer.selectedSubject ?? "";

          let restoredMode: TimerMode = "stopwatch";
          let restoredPhase: PomodoroPhase = "focus";

          if (
            parsedTimer.timerMode === "pomodoro" ||
            parsedTimer.timerMode === "stopwatch" ||
            parsedTimer.timerMode === "target"
          ) {
            restoredMode = parsedTimer.timerMode;
            setTimerMode(parsedTimer.timerMode);
          }
          if (
            typeof parsedTimer.targetMinutes === "number" &&
            Number.isFinite(parsedTimer.targetMinutes)
          ) {
            setTargetMinutes(
              Math.min(360, Math.max(5, Math.round(parsedTimer.targetMinutes)))
            );
          }
          if (typeof parsedTimer.sessionIntention === "string") {
            setSessionIntention(parsedTimer.sessionIntention.slice(0, 120));
          }
          if (
            parsedTimer.pomodoroPhase === "focus" ||
            parsedTimer.pomodoroPhase === "break"
          ) {
            restoredPhase = parsedTimer.pomodoroPhase;
            setPomodoroPhase(parsedTimer.pomodoroPhase);
          }
          if (typeof parsedTimer.focusMinutes === "number") {
            setFocusMinutes(parsedTimer.focusMinutes);
          }
          if (typeof parsedTimer.breakMinutes === "number") {
            setBreakMinutes(parsedTimer.breakMinutes);
          }
          if (
            parsedTimer.preset === "25-5" ||
            parsedTimer.preset === "50-10" ||
            parsedTimer.preset === "custom"
          ) {
            setPreset(parsedTimer.preset);
          }
          if (typeof parsedTimer.completedPomodoros === "number") {
            setCompletedPomodoros(parsedTimer.completedPomodoros);
          }
          const restoredPauses =
            typeof parsedTimer.pauseCount === "number" &&
            Number.isFinite(parsedTimer.pauseCount) &&
            parsedTimer.pauseCount >= 0
              ? Math.min(999, Math.floor(parsedTimer.pauseCount))
              : 0;
          pauseCountRef.current = restoredPauses;
          setPauseCount(restoredPauses);

          if (typeof parsedTimer.accumulatedMs === "number") {
            const nowRestore = Date.now();
            const restoredAccBeforeOpen = Math.max(0, parsedTimer.accumulatedMs);
            let restoredAcc = restoredAccBeforeOpen;
            let restoredStart =
              parsedTimer.isRunning &&
              typeof parsedTimer.startedAt === "number"
                ? parsedTimer.startedAt
                : null;
            const totalMs =
              restoredAcc +
              (restoredStart ? Math.max(0, nowRestore - restoredStart) : 0);

            hasSavedProgress = Boolean(restoredStart) || restoredAcc > 0;
            const restoredSessionStart =
              typeof parsedTimer.sessionStartedAt === "number"
                ? parsedTimer.sessionStartedAt
                : hasSavedProgress
                  ? (restoredStart ?? nowRestore) - restoredAcc
                  : null;
            const parsedSegments = sanitizeStudySegments(
              parsedTimer.studySegments
            );
            const restoredSegments =
              parsedSegments.length > 0
                ? parsedSegments
                : restoredAcc > 0 && restoredSessionStart !== null
                  ? [
                      {
                        startMs: restoredSessionStart,
                        endMs: restoredSessionStart + restoredAcc,
                      },
                    ]
                  : [];

            if (restoredStart !== null) {
              const restoredCheckIn =
                typeof parsedTimer.lastCheckInAt === "number"
                  ? parsedTimer.lastCheckInAt
                  : restoredStart;
              const evalOnLoad = evaluateUnattendedTimer({
                timerMode: restoredMode,
                pomodoroPhase: restoredPhase,
                startedAt: restoredStart,
                lastCheckInAt: restoredCheckIn,
                nowMs: nowRestore,
              });

              if (evalOnLoad.status === "auto_pause") {
                if (nowRestore > restoredStart) {
                  restoredSegments.push({
                    startMs: restoredStart,
                    endMs: nowRestore,
                  });
                }
                restoredAcc = totalMs;
                restoredStart = null;
                restoredIsRunning = false;
                lastCheckInAtRef.current = null;
                setLastCheckInAt(null);
                const rawSecs = Math.floor(totalMs / 1000);
                const suggestedSecs =
                  restoredAccBeforeOpen >= 60_000
                    ? Math.floor(restoredAccBeforeOpen / 1000)
                    : Math.min(rawSecs, 3600);
                openSessionGuardModal({
                  reason: "auto_paused",
                  rawTotalSeconds: rawSecs,
                  unattendedSeconds: evalOnLoad.unattendedSeconds,
                  suggestedKeepSeconds: suggestedSecs,
                });
                void clearOngoingTimerNotification();
                void broadcastLiveStatus(null);
              } else {
                restoredIsRunning = true;
                restoredElapsedMs = totalMs;
                restoredRunningStart = restoredStart;
                lastCheckInAtRef.current = restoredCheckIn;
                setLastCheckInAt(restoredCheckIn);
                if (evalOnLoad.status === "check_in") {
                  setCheckInSecondsLeft(evalOnLoad.secondsUntilAutoPause);
                  checkInCueShownRef.current = true;
                }
              }
            }

            sessionStartedAtRef.current = restoredSessionStart;
            setSessionStartedAt(restoredSessionStart);
            studySegmentsRef.current = restoredSegments;
            setStudySegments(restoredSegments);
            setAccumulatedMs(restoredAcc);
            setStartedAt(restoredStart);
            const restoredSecs = Math.floor(totalMs / 1000);
            setSeconds(restoredSecs);
            const restoredFocusSecs = Math.max(
              60,
              (typeof parsedTimer.focusMinutes === "number"
                ? parsedTimer.focusMinutes
                : 25) * 60
            );
            pomodoroTargetChimedRef.current =
              restoredMode === "pomodoro" &&
              restoredPhase === "focus" &&
              restoredSecs >= restoredFocusSecs;
          } else {
            const legacyMs = Math.max(0, (parsedTimer.seconds ?? 0) * 1000);
            const restoredStart = parsedTimer.isRunning ? Date.now() : null;

            hasSavedProgress = Boolean(restoredStart) || legacyMs > 0;
            if (restoredStart) {
              restoredIsRunning = true;
              restoredElapsedMs = legacyMs;
              restoredRunningStart = restoredStart;
            }
            const restoredSessionStart = hasSavedProgress
              ? Date.now() - legacyMs
              : null;
            const restoredSegments =
              legacyMs > 0 && restoredSessionStart !== null
                ? [
                    {
                      startMs: restoredSessionStart,
                      endMs: restoredSessionStart + legacyMs,
                    },
                  ]
                : [];
            sessionStartedAtRef.current = restoredSessionStart;
            setSessionStartedAt(restoredSessionStart);
            studySegmentsRef.current = restoredSegments;
            setStudySegments(restoredSegments);
            setAccumulatedMs(legacyMs);
            setStartedAt(restoredStart);
            const legacySecs = Math.floor(legacyMs / 1000);
            setSeconds(legacySecs);
            const restoredFocusSecs = Math.max(
              60,
              (typeof parsedTimer.focusMinutes === "number"
                ? parsedTimer.focusMinutes
                : 25) * 60
            );
            pomodoroTargetChimedRef.current =
              restoredMode === "pomodoro" &&
              restoredPhase === "focus" &&
              legacySecs >= restoredFocusSecs;
          }

          if (savedSubject) {
            setSelectedSubject(savedSubject);
          }
        } catch (error) {
          console.error("Could not restore timer:", error);
          localStorage.removeItem("studyTimer");
        }
      }

      // Restore initial local timer to-do list before cloud check
      const initialLocal = readLocalTasks(null);
      if (initialLocal.hasStoredData) {
        applyTaskState(
          initialLocal.state.tasks,
          initialLocal.state.activeTaskId,
          {
            updatedAt: initialLocal.state.updatedAt,
            syncToCloud: false,
          }
        );
      }

      setHasHydrated(true);

      const user = await getFastSessionUser();

      currentUserIdRef.current = user?.id ?? null;
      setCurrentUserId(user?.id ?? null);
      setIsLoggedIn(Boolean(user));

      if (user) {
        reconcileTasksWithUser(user);
        void pullCloudTimerState(user.id);
        void loadUserBillingProfile(user.id).then((billing) => {
          isProRef.current = billing.isPro;
          setIsPro(billing.isPro);
        });
      }

      setStudyPresets(loadStudyPresets(user?.id ?? null));
      setExamSyllabi(loadAllExamSyllabi(user?.id ?? null));
      setDueReviews(getDueReviewItems(user?.id ?? null));
      setBreakMap(loadDailyBreakMap(user?.id ?? null));

      const searchParams =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search)
          : null;
      const querySubject = searchParams?.get("subject")?.trim() || "";
      if (searchParams?.get("focus") === "1") {
        setIsMinimalFocus(true);
      }

      const savedBreak = loadActiveBreak(user?.id ?? null);
      if (savedBreak) {
        const savedBreakElapsed = Math.max(
          0,
          Math.floor((Date.now() - savedBreak.startedAtMs) / 1000)
        );
        if (savedBreakElapsed >= MAX_TRACKED_BREAK_SECONDS) {
          setBreakMap(
            recordBreakSeconds(user?.id ?? null, MAX_TRACKED_BREAK_SECONDS)
          );
          saveActiveBreak(user?.id ?? null, null);
          if (user) {
            void broadcastLiveStatus(null);
          }
          toast.info(
            "☕ Forgotten break capped at 2h",
            "Overnight breaks are automatically closed at 2h so stats stay accurate."
          );
        } else {
          setActiveBreakStartedAtMs(savedBreak.startedAtMs);
          setActiveBreakAutoResume(savedBreak.autoResumeStudy);
          setActiveBreakElapsedSeconds(savedBreakElapsed);
          if (user) {
            void broadcastLiveStatus(
              LIVE_BREAK_STATUS_TOKEN,
              savedBreak.startedAtMs
            );
          }
        }
      } else if (searchParams?.get("break") === "1") {
        const nowBreak = Date.now();
        if (restoredIsRunning) {
          if (restoredRunningStart !== null && nowBreak > restoredRunningStart) {
            const nextSegs = [
              ...studySegmentsRef.current,
              { startMs: restoredRunningStart, endMs: nowBreak },
            ];
            studySegmentsRef.current = nextSegs;
            setStudySegments(nextSegs);
          }
          setAccumulatedMs(restoredElapsedMs);
          setStartedAt(null);
        }
        setActiveBreakStartedAtMs(nowBreak);
        setActiveBreakAutoResume(restoredIsRunning);
        setActiveBreakElapsedSeconds(0);
        saveActiveBreak(user?.id ?? null, {
          startedAtMs: nowBreak,
          autoResumeStudy: restoredIsRunning,
        });
        if (user) {
          void broadcastLiveStatus(LIVE_BREAK_STATUS_TOKEN, nowBreak);
        }
      }

      const publicSubjects = ["Study", "Deep Work", "Reading", "Other"];

      if (!user) {
        setSubjects(publicSubjects);
        const rememberedGuestSubject = readLastSelectedSubject(null);

        if (userPickedSubjectRef.current) {
          setSelectedSubject((prev) =>
            prev && publicSubjects.includes(prev) ? prev : publicSubjects[0]
          );
        } else if (
          !hasSavedProgress &&
          querySubject &&
          publicSubjects.includes(querySubject)
        ) {
          selectSubjectAndRemember(querySubject, false);
        } else if (savedSubject && publicSubjects.includes(savedSubject)) {
          setSelectedSubject(savedSubject);
        } else if (
          rememberedGuestSubject &&
          publicSubjects.includes(rememberedGuestSubject)
        ) {
          setSelectedSubject(rememberedGuestSubject);
        } else {
          setSelectedSubject(publicSubjects[0]);
        }

        setHasLoadedGoalData(true);
        return;
      }

      const rawCachedGoal = readStoredString(
        `${DAILY_GOAL_CACHE_PREFIX}${user.id}`
      );
      const cachedMeta = readCachedDashboardMeta(user.id);
      const cachedGoalMinutes = rawCachedGoal
        ? Number(rawCachedGoal)
        : cachedMeta?.dailyGoalMinutes ?? NaN;
      const hasValidCachedGoal =
        Number.isFinite(cachedGoalMinutes) && cachedGoalMinutes > 0;
      if (hasValidCachedGoal) {
        setDailyGoalMinutes(cachedGoalMinutes);
        setHasLoadedGoalData(true);
      }

      setDailyGoalMode(loadDailyGoalMode(user.id));
      setManualSubjectGoals(loadManualSubjectGoals(user.id));
      setExamPlannerPrefs(loadExamPlannerPrefs(user.id));
      setTodayFocusOverrides(loadTodayFocusOverrides(user.id));

      const startOfToday = getStudyDayStartDate(new Date());
      const startOfTodayMs = startOfToday.getTime();

      const applySessionSummaryRows = (
        rows: ReadonlyArray<{
          subject?: unknown;
          duration?: unknown;
          created_at?: unknown;
        }>
      ) => {
        let summedToday = 0;
        let maxPriorDuration = 0;
        const totals: Record<string, number> = {};
        const todayTotals: Record<string, number> = {};

        for (const row of rows) {
          const dur = Math.max(0, Number(row.duration) || 0);
          if (dur > maxPriorDuration) maxPriorDuration = dur;
          const subj = typeof row.subject === "string" ? row.subject : "";
          if (subj) {
            totals[subj] = (totals[subj] || 0) + dur;
          }
          const createdMs =
            typeof row.created_at === "string" && row.created_at
              ? new Date(row.created_at).getTime()
              : 0;
          if (createdMs >= startOfTodayMs) {
            summedToday += dur;
            if (subj) {
              todayTotals[subj] = (todayTotals[subj] || 0) + dur;
            }
          }
        }

        longestPriorSessionSecondsRef.current = maxPriorDuration;
        setTodayPriorSeconds(summedToday);
        setSubjectTotals(totals);
        setTodaySubjectTotals(todayTotals);
      };

      const applySubjectRows = (
        rows: Array<{ name: string; color?: string | null }>
      ) => {
        const colors: Record<string, string | null> = {};
        rows.forEach((row) => {
          colors[row.name] = row.color ?? null;
        });
        setColorBySubject(colors);

        const subjectNames = rows.map((subject) => subject.name);
        if (
          hasSavedProgress &&
          savedSubject &&
          !subjectNames.includes(savedSubject)
        ) {
          setSubjects([savedSubject, ...subjectNames]);
          setSelectedSubject(savedSubject);
          return;
        }

        setSubjects(subjectNames);
        const rememberedSubject = readLastSelectedSubject(user.id);

        if (userPickedSubjectRef.current) {
          setSelectedSubject((prev) => {
            if (prev && subjectNames.includes(prev)) return prev;
            if (rememberedSubject && subjectNames.includes(rememberedSubject)) {
              return rememberedSubject;
            }
            return subjectNames[0] ?? "";
          });
        } else if (
          !hasSavedProgress &&
          querySubject &&
          subjectNames.includes(querySubject)
        ) {
          setSelectedSubject(querySubject);
          writeLastSelectedSubject(user.id, querySubject);
        } else if (savedSubject && subjectNames.includes(savedSubject)) {
          setSelectedSubject(savedSubject);
        } else if (
          rememberedSubject &&
          subjectNames.includes(rememberedSubject)
        ) {
          setSelectedSubject(rememberedSubject);
        } else if (subjectNames.length > 0) {
          setSelectedSubject(subjectNames[0]);
        } else {
          setSelectedSubject("");
        }
      };

      // Hydrate immediately from persistent offline cache before hitting network
      const cachedSessionsStore = readCachedSessions(user.id);
      if (cachedSessionsStore && cachedSessionsStore.sessions.length > 0) {
        applySessionSummaryRows(cachedSessionsStore.sessions);
      }
      const cachedSubjects = readCachedSubjects(user.id);
      if (cachedSubjects && cachedSubjects.length > 0) {
        applySubjectRows(cachedSubjects);
      }
      if (Array.isArray(cachedMeta?.exams)) {
        const cachedTargets = readLocalExamTargets(user.id);
        setExams(
          cachedMeta.exams.map((row) => ({
            id: Number(row.id),
            title: String(row.title || ""),
            subject: String(row.subject || ""),
            exam_date: String(row.exam_date || ""),
            target_hours:
              typeof row.target_hours === "number"
                ? row.target_hours
                : cachedTargets[String(row.id)] ?? null,
          }))
        );
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }

      const [fullRes, profileGoalRes, allSessRes, examsRes] = await Promise.all([
        supabase
          .from("subjects")
          .select("name, color")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
        supabase
          .from("profiles")
          .select("daily_goal_minutes")
          .eq("user_id", user.id)
          .maybeSingle(),
        syncUserSessionsDelta(user.id, {
          includeNote: false,
          maxRows: 5000,
        }),
        supabase
          .from("exams")
          .select("id, title, subject, exam_date, target_hours")
          .eq("user_id", user.id)
          .order("exam_date", { ascending: true }),
      ]);

      if (
        !profileGoalRes.error &&
        typeof profileGoalRes.data?.daily_goal_minutes === "number" &&
        profileGoalRes.data.daily_goal_minutes > 0
      ) {
        setDailyGoalMinutes(profileGoalRes.data.daily_goal_minutes);
        writeStoredString(
          `${DAILY_GOAL_CACHE_PREFIX}${user.id}`,
          String(profileGoalRes.data.daily_goal_minutes)
        );
      }

      if (!allSessRes.error || allSessRes.sessions.length > 0) {
        applySessionSummaryRows(allSessRes.sessions);
      }

      const localTargets = readLocalExamTargets(user.id);
      if (!examsRes.error && Array.isArray(examsRes.data)) {
        setExams(
          examsRes.data.map((row) => ({
            id: Number(row.id),
            title: String(row.title || ""),
            subject: String(row.subject || ""),
            exam_date: String(row.exam_date || ""),
            target_hours:
              typeof row.target_hours === "number"
                ? row.target_hours
                : localTargets[String(row.id)] ?? null,
          }))
        );
      } else if (
        examsRes.error &&
        examsRes.error.message.includes("target_hours")
      ) {
        const fallbackExamsRes = await supabase
          .from("exams")
          .select("id, title, subject, exam_date")
          .eq("user_id", user.id)
          .order("exam_date", { ascending: true });

        if (!fallbackExamsRes.error && Array.isArray(fallbackExamsRes.data)) {
          setExams(
            fallbackExamsRes.data.map((row) => ({
              id: Number(row.id),
              title: String(row.title || ""),
              subject: String(row.subject || ""),
              exam_date: String(row.exam_date || ""),
              target_hours: localTargets[String(row.id)] ?? null,
            }))
          );
        }
      } else if (typeof window !== "undefined") {
        try {
          const rawLocalExams = localStorage.getItem(`studyExams_${user.id}`);
          if (rawLocalExams) {
            const parsed = JSON.parse(rawLocalExams);
            if (Array.isArray(parsed)) {
              setExams(
                parsed.map((row) => ({
                  id: Number(row.id),
                  title: String(row.title || ""),
                  subject: String(row.subject || ""),
                  exam_date: String(row.exam_date || ""),
                  target_hours:
                    typeof row.target_hours === "number"
                      ? row.target_hours
                      : localTargets[String(row.id)] ?? null,
                }))
              );
            }
          }
        } catch {
          // Ignore malformed local exam cache
        }
      }

      if (!profileGoalRes.error || hasValidCachedGoal) {
        setHasLoadedGoalData(true);
      }

      let subjectRows: { name: string; color?: string | null }[] = [];

      if (fullRes.error && fullRes.error.message.includes("color")) {
        const fallbackRes = await supabase
          .from("subjects")
          .select("name")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (fallbackRes.error) {
          console.error(fallbackRes.error);
          return;
        }
        subjectRows = fallbackRes.data || [];
      } else if (fullRes.error) {
        console.error(fullRes.error);
        return;
      } else {
        subjectRows = fullRes.data || [];
      }

      writeCachedSubjects(user.id, subjectRows);
      applySubjectRows(subjectRows);
    };

    initTimerAndSubjects();
  }, [
    applyTaskState,
    broadcastLiveStatus,
    openSessionGuardModal,
    reconcileTasksWithUser,
    selectSubjectAndRemember,
    toast,
  ]);

  // Pull fresh tasks when returning to tab or resuming mobile app
  useEffect(() => {
    const pullLatestTasks = async () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }

      const now = Date.now();
      if (now - lastPullAtRef.current < 3000) return;
      lastPullAtRef.current = now;

      const fastUser = await getFastSessionUser();
      const isOfflineNow =
        typeof navigator !== "undefined" && navigator.onLine === false;
      const resolvedId =
        fastUser?.id ?? (isOfflineNow ? currentUserIdRef.current : null);

      currentUserIdRef.current = resolvedId;
      setCurrentUserId(resolvedId);
      setIsLoggedIn(Boolean(resolvedId));

      if (fastUser && !isOfflineNow) {
        reconcileTasksWithUser(fastUser);
        if (isProRef.current && wasFocusRunningRef.current && isAndroidNative()) {
          void syncAndroidUsageToSupabase(fastUser.id);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void pullLatestTasks();
      }
    };

    const handleWindowFocus = () => {
      void pullLatestTasks();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleWindowFocus);
    };
  }, [reconcileTasksWithUser]);

  // Save active/paused timer state
  useEffect(() => {
    if (!hasHydrated) return;

    if (
      accumulatedMs === 0 &&
      startedAt === null &&
      timerMode === "stopwatch" &&
      !sessionIntention.trim()
    ) {
      localStorage.removeItem("studyTimer");
      window.dispatchEvent(new CustomEvent(STUDY_TIMER_UPDATED_EVENT));
      return;
    }

    const currentMs =
      accumulatedMs +
      (startedAt !== null ? Math.max(0, Date.now() - startedAt) : 0);

    localStorage.setItem(
      "studyTimer",
      JSON.stringify({
        timerMode,
        pomodoroPhase,
        focusMinutes,
        breakMinutes,
        targetMinutes,
        sessionIntention,
        preset,
        completedPomodoros,
        accumulatedMs,
        startedAt,
        lastCheckInAt,
        sessionStartedAt,
        studySegments,
        pauseCount,
        isRunning: startedAt !== null,
        seconds: Math.floor(currentMs / 1000),
        selectedSubject,
      })
    );
    window.dispatchEvent(new CustomEvent(STUDY_TIMER_UPDATED_EVENT));
  }, [
    timerMode,
    pomodoroPhase,
    focusMinutes,
    breakMinutes,
    targetMinutes,
    sessionIntention,
    preset,
    completedPomodoros,
    accumulatedMs,
    startedAt,
    lastCheckInAt,
    sessionStartedAt,
    studySegments,
    pauseCount,
    selectedSubject,
    hasHydrated,
  ]);

  // Keep remembered subject persisted even when idle timer storage clears
  useEffect(() => {
    if (!hasHydrated || !selectedSubject) return;
    writeLastSelectedSubject(currentUserIdRef.current, selectedSubject);
  }, [hasHydrated, selectedSubject]);

  // Track active focus-timer windows for screen time gating (PC extension + Android)
  useEffect(() => {
    if (!hasHydrated) return;

    const isFocusRunning =
      startedAt !== null &&
      (timerMode !== "pomodoro" || pomodoroPhase === "focus");
    const now = Date.now();
    const endsAt =
      isFocusRunning && timerMode === "pomodoro"
        ? startedAt + Math.max(0, focusMinutes * 60 * 1000 - accumulatedMs)
        : null;

    if (isFocusRunning) {
      openTimerWindow(startedAt, now);
    } else {
      closeTimerWindow(now);
    }

    broadcastTimerStatusToExtension({
      active: isFocusRunning,
      subject: selectedSubject || null,
      timerMode: timerMode === "pomodoro" ? "pomodoro" : "stopwatch",
      startedAt: isFocusRunning ? startedAt : null,
      endsAt,
      updatedAt: now,
    });

    if (isAndroidNative()) {
      const strictPref =
        typeof window !== "undefined" &&
        window.localStorage.getItem("studytracker_strict_focus_v1") === "1";
      if (isFocusRunning && isPro && strictPref) {
        void startAndroidFocusBlocker(selectedSubject);
      } else {
        void stopAndroidFocusBlocker();
      }
    }

    if (
      wasFocusRunningRef.current &&
      !isFocusRunning &&
      isPro &&
      isAndroidNative() &&
      currentUserIdRef.current
    ) {
      void syncAndroidUsageToSupabase(currentUserIdRef.current);
    }

    wasFocusRunningRef.current = isFocusRunning;
  }, [
    hasHydrated,
    startedAt,
    accumulatedMs,
    timerMode,
    pomodoroPhase,
    focusMinutes,
    selectedSubject,
    isPro,
  ]);

  const completePomodoroBreak = useCallback(async () => {
    if (autoCompletingRef.current) return;
    autoCompletingRef.current = true;

    try {
      sessionStartedAtRef.current = null;
      setSessionStartedAt(null);
      studySegmentsRef.current = [];
      setStudySegments([]);
      startedAtRef.current = null;
      setStartedAt(null);
      setAccumulatedMs(0);
      setSeconds(0);
      pomodoroTargetChimedRef.current = false;

      triggerHaptic("success");
      playPomodoroAlarmChime("break");
      await clearOngoingTimerNotification();
      await cancelPomodoroFinishNotification();
      await broadcastLiveStatus(null);

      setPomodoroPhase("focus");
      if (breakMinutes > 0) {
        setBreakMap(
          recordBreakSeconds(currentUserIdRef.current, breakMinutes * 60)
        );
      }
      setStatusBanner("Break finished! Ready for your next focus session.");
      toast.info("⏰ Break Finished!", "Ready for your next focus session.");
      if (typeof document !== "undefined" && document.hidden) {
        sendInstantSystemNotification({
          title: "Break Finished! ⏰",
          body: "Ready for your next focus session?",
        });
      }
    } finally {
      autoCompletingRef.current = false;
    }
  }, [breakMinutes, broadcastLiveStatus, toast]);

  useEffect(() => {
    if (startedAt === null) return;
    let lastSec = -1;

    const syncElapsed = () => {
      const nowTick = Date.now();
      const totalMs = accumulatedMs + Math.max(0, nowTick - startedAt);
      const elapsedSecs = Math.floor(totalMs / 1000);

      if (
        timerMode === "pomodoro" &&
        pomodoroPhase === "break" &&
        elapsedSecs >= targetPomodoroSeconds
      ) {
        void completePomodoroBreak();
        return;
      }

      if (
        timerMode === "pomodoro" &&
        pomodoroPhase === "focus" &&
        elapsedSecs >= targetPomodoroSeconds &&
        !pomodoroTargetChimedRef.current
      ) {
        pomodoroTargetChimedRef.current = true;
        playPomodoroAlarmChime("focus");
        triggerHaptic("success");
        toast.success(
          `🍅 ${focusMinutes}m Pomodoro complete!`,
          "Counting extra time — launch your break or tap Finish when done."
        );
        setStatusBanner(
          `🍅 ${focusMinutes}m focus complete! Counting extra time until you launch your break or finish.`
        );
        if (typeof document !== "undefined" && document.hidden) {
          sendInstantSystemNotification({
            title: `Pomodoro Complete (${focusMinutes}m)! 🍅`,
            body: "Counting extra time — open StudyTracker to launch your break or finish.",
          });
        }
        syncLiveNotificationRef.current?.();
      }

      if (timerMode !== "pomodoro") {
        const evalRes = evaluateUnattendedTimer({
          timerMode,
          pomodoroPhase,
          startedAt,
          lastCheckInAt: lastCheckInAtRef.current,
          nowMs: nowTick,
        });
        if (evalRes.status === "auto_pause") {
          setCheckInSecondsLeft(null);
          checkInCueShownRef.current = false;
          const nextSegs = [...studySegmentsRef.current];
          if (nowTick > startedAt) {
            nextSegs.push({ startMs: startedAt, endMs: nowTick });
          }
          studySegmentsRef.current = nextSegs;
          setStudySegments(nextSegs);
          setAccumulatedMs(totalMs);
          startedAtRef.current = null;
          setStartedAt(null);
          lastCheckInAtRef.current = null;
          setLastCheckInAt(null);
          setSeconds(elapsedSecs);
          clearOngoingTimerNotification();
          cancelPomodoroFinishNotification();
          void broadcastLiveStatus(null);
          triggerHaptic("warning");
          playSubtleCue("stop");
          openSessionGuardModal({
            reason: "auto_paused",
            rawTotalSeconds: elapsedSecs,
            unattendedSeconds: evalRes.unattendedSeconds,
            suggestedKeepSeconds:
              accumulatedMs >= 60_000
                ? Math.floor(accumulatedMs / 1000)
                : Math.min(elapsedSecs, 3600),
          });
          return;
        }
        if (evalRes.status === "check_in") {
          setCheckInSecondsLeft(evalRes.secondsUntilAutoPause);
          if (!checkInCueShownRef.current) {
            checkInCueShownRef.current = true;
            triggerHaptic("warning");
            playSubtleCue("break_start");
          }
        } else {
          setCheckInSecondsLeft(null);
          checkInCueShownRef.current = false;
        }
      }

      if (elapsedSecs === lastSec) return;
      lastSec = elapsedSecs;

      const nextDayKey = toLocalDayKey(new Date());
      setTodayDayKey((prev) => (prev === nextDayKey ? prev : nextDayKey));
      setSeconds(elapsedSecs);
    };

    const interval = setInterval(syncElapsed, 500);
    document.addEventListener("visibilitychange", syncElapsed);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", syncElapsed);
    };
  }, [
    startedAt,
    accumulatedMs,
    timerMode,
    pomodoroPhase,
    focusMinutes,
    targetPomodoroSeconds,
    completePomodoroBreak,
    toast,
    broadcastLiveStatus,
    openSessionGuardModal,
  ]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const isFocusProgress =
        hasSessionProgress &&
        (timerMode !== "pomodoro" || pomodoroPhase === "focus");
      if (isFocusProgress) {
        event.preventDefault();
        event.returnValue = "";
      }
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [hasSessionProgress, timerMode, pomodoroPhase]);

  useEffect(() => {
    if (!isResetConfirmOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsResetConfirmOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isResetConfirmOpen]);

  const formatTime = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;

    if (timerMode === "pomodoro" && hours === 0) {
      return [minutes, secs]
        .map((value) => value.toString().padStart(2, "0"))
        .join(":");
    }

    return [hours, minutes, secs]
      .map((value) => value.toString().padStart(2, "0"))
      .join(":");
  };

  const syncLiveLockScreenNotification = (override?: {
    startedAtMs?: number;
    accumulatedMsOverride?: number;
    isBreakOverride?: boolean;
    breakDurationMinutesOverride?: number;
    trackedBreakStartMs?: number;
  }) => {
    if (!isAndroidNative() || allNotificationsMuted) return;

    const nowMs = Date.now();
    const effectiveTrackedBreakStart =
      override?.trackedBreakStartMs ?? activeBreakStartedAtMs;
    if (
      effectiveTrackedBreakStart !== null &&
      override?.startedAtMs === undefined
    ) {
      const studiedTodaySecs = todayPriorSeconds + activeStudySeconds;
      const dailyPct = Math.min(
        100,
        Math.round((studiedTodaySecs / dailyGoalSeconds) * 100)
      );
      void showOngoingTimerNotification({
        subject: selectedSubject || "Break",
        modeLabel: "Break",
        goalLabel: `Daily Goal: ${formatReportDuration(studiedTodaySecs)} / ${formatReportDuration(dailyGoalSeconds)} (${dailyPct}%)`,
        chronometerBaseMs: effectiveTrackedBreakStart,
        isCountDown: false,
        isBreak: true,
        progressPercent: dailyPct,
      });
      return;
    }

    const runStartMs = override?.startedAtMs ?? startedAt;
    if (runStartMs === null) return;

    const accMs =
      typeof override?.accumulatedMsOverride === "number"
        ? override.accumulatedMsOverride
        : accumulatedMs;
    const totalElapsedMs = accMs + Math.max(0, nowMs - runStartMs);
    const totalElapsedSecs = Math.floor(totalElapsedMs / 1000);
    const isBreak =
      typeof override?.isBreakOverride === "boolean"
        ? override.isBreakOverride
        : timerMode === "pomodoro" && pomodoroPhase === "break";
    const effectiveBreakMins =
      override?.breakDurationMinutesOverride ?? breakMinutes;
    const effectiveBreakSecs = Math.max(60, effectiveBreakMins * 60);
    const effectiveTargetPomodoroSecs = isBreak
      ? effectiveBreakSecs
      : Math.max(60, focusMinutes * 60);
    const studiedTodaySecs =
      todayPriorSeconds + (isBreak ? 0 : totalElapsedSecs);
    const dailyPct = Math.min(
      100,
      Math.round((studiedTodaySecs / dailyGoalSeconds) * 100)
    );
    const todayGoalPart = `Today: ${formatReportDuration(studiedTodaySecs)} / ${formatReportDuration(dailyGoalSeconds)} (${dailyPct}%)`;

    if (isBreak) {
      const remainingBreakMs = Math.max(
        0,
        effectiveBreakSecs * 1000 - totalElapsedMs
      );
      const breakPct = Math.min(
        100,
        Math.round((totalElapsedSecs / effectiveBreakSecs) * 100)
      );
      const isUp = activeDirection === "count_up";
      void showOngoingTimerNotification({
        subject: "Break",
        modeLabel: `Break · ${effectiveBreakMins}m`,
        goalLabel: `${effectiveBreakMins}m Break · ${todayGoalPart}`,
        chronometerBaseMs: isUp ? runStartMs - accMs : nowMs + remainingBreakMs,
        isCountDown: !isUp,
        isBreak: true,
        progressPercent: breakPct,
      });
      return;
    }

    if (timerMode === "pomodoro") {
      const isOvertime = totalElapsedSecs >= effectiveTargetPomodoroSecs;
      if (isOvertime) {
        const overtimeMs = Math.max(
          0,
          totalElapsedMs - effectiveTargetPomodoroSecs * 1000
        );
        void showOngoingTimerNotification({
          subject: selectedSubject || "Study",
          modeLabel: `Pomodoro ${focusMinutes}m`,
          goalLabel: `🍅 ${focusMinutes}m goal done · Extra time · ${todayGoalPart}`,
          chronometerBaseMs: nowMs - overtimeMs,
          isCountDown: false,
          isBreak: false,
          isOvertime: true,
          progressPercent: 100,
        });
      } else {
        const remainingMs = Math.max(
          0,
          effectiveTargetPomodoroSecs * 1000 - totalElapsedMs
        );
        const pomPct = Math.min(
          100,
          Math.round((totalElapsedSecs / effectiveTargetPomodoroSecs) * 100)
        );
        const isUp = activeDirection === "count_up";
        void showOngoingTimerNotification({
          subject: selectedSubject || "Study",
          modeLabel: `Pomodoro · ${focusMinutes}m`,
          goalLabel: `Goal: ${focusMinutes}m · ${todayGoalPart}`,
          chronometerBaseMs: isUp ? runStartMs - accMs : nowMs + remainingMs,
          isCountDown: !isUp,
          isBreak: false,
          progressPercent: pomPct,
        });
      }
      return;
    }

    if (timerMode === "target") {
      const goalMs = targetGoalSeconds * 1000;
      const reached = totalElapsedSecs >= targetGoalSeconds;
      const isDown = activeDirection === "count_down" && !reached;
      const targetPct = Math.min(
        100,
        Math.round((totalElapsedSecs / targetGoalSeconds) * 100)
      );
      void showOngoingTimerNotification({
        subject: selectedSubject || "Study",
        modeLabel: `Goal · ${targetMinutes}m`,
        goalLabel: reached
          ? `🎯 ${targetMinutes}m goal reached · ${todayGoalPart}`
          : `Goal: ${targetMinutes}m (${targetPct}%) · ${todayGoalPart}`,
        chronometerBaseMs: isDown
          ? nowMs + Math.max(0, goalMs - totalElapsedMs)
          : runStartMs - accMs,
        isCountDown: isDown,
        isBreak: false,
        progressPercent: targetPct,
      });
      return;
    }

    if (hasSubjectGoal && activeDirection === "count_down") {
      const subjDoneSecs = subjectPriorSeconds + totalElapsedSecs;
      const subjRemSecs = Math.max(0, subjectGoalSeconds - subjDoneSecs);
      const subjPct = Math.min(
        100,
        Math.round((subjDoneSecs / subjectGoalSeconds) * 100)
      );
      const subjReached = subjDoneSecs >= subjectGoalSeconds;
      void showOngoingTimerNotification({
        subject: selectedSubject || "Study",
        modeLabel: "Subject Goal",
        goalLabel: `${selectedSubject}: ${formatReportDuration(subjDoneSecs)} / ${formatReportDuration(subjectGoalSeconds)} (${subjPct}%) · ${todayGoalPart}`,
        chronometerBaseMs: subjReached
          ? runStartMs - accMs
          : nowMs + subjRemSecs * 1000,
        isCountDown: !subjReached,
        isBreak: false,
        progressPercent: subjPct,
      });
      return;
    }

    const dayRemSecs = Math.max(0, dailyGoalSeconds - studiedTodaySecs);
    const isDayDown = activeDirection === "count_down" && dayRemSecs > 0;
    void showOngoingTimerNotification({
      subject: selectedSubject || "Study",
      modeLabel: isMinimalFocus ? "Focus Mode" : "Study Timer",
      goalLabel: `Daily Goal: ${formatReportDuration(studiedTodaySecs)} / ${formatReportDuration(dailyGoalSeconds)} (${dailyPct}%)`,
      chronometerBaseMs: isDayDown
        ? nowMs + dayRemSecs * 1000
        : runStartMs - accMs,
      isCountDown: isDayDown,
      isBreak: false,
      progressPercent: dailyPct,
    });
  };

  useEffect(() => {
    syncLiveNotificationRef.current = () => syncLiveLockScreenNotification();
  });

  useEffect(() => {
    if (!hasHydrated) return;
    const enabled = loadFlipToFocusEnabled();
    const supported =
      isAndroidNative() ||
      (typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches);
    const timer = window.setTimeout(() => {
      setCanUseFlipToFocus(supported);
      setFlipToFocusEnabled(supported && enabled);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hasHydrated]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleExtPauseWebTimer = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) {
        return;
      }
      const data = event.data as { type?: string } | undefined;
      if (data?.type === "STUDYTRACKER_EXT_PAUSE_WEB_TIMER") {
        if (flipActionsRef.current.isRunning) {
          flipActionsRef.current.pauseTimer();
        }
      } else if (data?.type === "STUDYTRACKER_EXT_RESUME_WEB_TIMER") {
        if (!flipActionsRef.current.isRunning) {
          flipActionsRef.current.startTimer();
        }
      } else if (data?.type === "STUDYTRACKER_EXT_FINISH_WEB_TIMER") {
        if (extTimerActionsRef.current.seconds > 0) {
          void extTimerActionsRef.current.finishSession();
        }
      } else if (data?.type === "STUDYTRACKER_EXT_RESET_WEB_TIMER") {
        extTimerActionsRef.current.confirmResetTimer();
      }
    };
    window.addEventListener("message", handleExtPauseWebTimer);
    return () => window.removeEventListener("message", handleExtPauseWebTimer);
  }, []);

  useEffect(() => {
    if (!hasHydrated || !flipToFocusEnabled) return;
    const stop = startFlipToFocusWatcher((faceDown) => {
      const { isRunning: runningNow, startTimer: start, pauseTimer: pause } =
        flipActionsRef.current;
      if (faceDown && !runningNow) {
        triggerHaptic("success");
        start();
        toast.info("📱 Flip-to-Focus started", "Phone face-down — timer running.");
      } else if (!faceDown && runningNow) {
        pause();
        toast.info("📱 Flip-to-Focus paused", "Put your phone face-down to resume.");
      }
    });
    return stop;
  }, [hasHydrated, flipToFocusEnabled, toast]);

  useEffect(() => {
    if (!hasHydrated || typeof window === "undefined") return;
    if (widgetActionHandledRef.current) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("widgetAction") !== "toggle") return;
    widgetActionHandledRef.current = true;
    const cleanUrl = `${window.location.pathname}${window.location.hash}`;
    window.history.replaceState({}, "", cleanUrl);
    const t = window.setTimeout(() => {
      const { isRunning: runningNow, startTimer: start, pauseTimer: pause } =
        flipActionsRef.current;
      if (runningNow) {
        pause();
      } else {
        start();
      }
    }, 150);
    return () => window.clearTimeout(t);
  }, [hasHydrated]);

  useEffect(() => {
    if (!hasHydrated || !isAndroidNative()) return;
    const onBreak = activeBreakStartedAtMs !== null || pomodoroPhase === "break";
    const runningNow = isRunning && !onBreak;
    void syncAndroidWidgetData({
      todaySeconds: todayPriorSeconds + (onBreak ? 0 : seconds),
      goalSeconds: Math.max(60, dailyGoalMinutes * 60),
      timerRunning: runningNow,
      timerSubject: selectedSubject || "Study",
      timerBaseMs: runningNow ? Date.now() - Math.max(0, seconds) * 1000 : 0,
    });
  }, [hasHydrated, isRunning, activeBreakStartedAtMs, pomodoroPhase, selectedSubject]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!hasHydrated) return;
    if (startedAt === null && activeBreakStartedAtMs === null) return;
    syncLiveNotificationRef.current?.();
    const refreshInterval = window.setInterval(() => {
      syncLiveNotificationRef.current?.();
    }, 60_000);
    return () => window.clearInterval(refreshInterval);
  }, [hasHydrated, startedAt, activeBreakStartedAtMs]);

  const pushTimerTransition = (overrides: Partial<PushTimerStateInput>) => {
    const uid = currentUserIdRef.current;
    if (!uid || isApplyingRemoteTimerRef.current) return;
    setSyncedFromOtherDevice(false);

    const effectiveStatus =
      overrides.status ??
      (startedAtRef.current !== null
        ? "running"
        : accumulatedMs > 0
          ? "paused"
          : "idle");

    void pushCloudTimerState(uid, {
      status: effectiveStatus,
      timerMode,
      pomodoroPhase,
      focusMinutes,
      breakMinutes,
      targetMinutes,
      preset,
      completedPomodoros,
      selectedSubject,
      sessionIntention,
      accumulatedMs,
      startedAt: effectiveStatus === "running" ? startedAtRef.current : null,
      sessionStartedAt: sessionStartedAtRef.current,
      studySegments: studySegmentsRef.current,
      pauseCount: pauseCountRef.current,
      activeBreakStartedAtMs,
      activeBreakAutoResume,
      idleReason: null,
      lastFinishedAtMs: null,
      ...overrides,
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleCloudTimerSynced = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        state?: SyncedTimerState;
      }>;
      const state = custom.detail?.state;
      const uid = currentUserIdRef.current;
      if (!state || !uid || custom.detail?.userId !== uid) return;

      isApplyingRemoteTimerRef.current = true;
      window.setTimeout(() => {
        isApplyingRemoteTimerRef.current = false;
      }, 0);

      setTimerMode(state.timerMode);
      setPomodoroPhase(state.pomodoroPhase);
      setFocusMinutes(state.focusMinutes);
      setBreakMinutes(state.breakMinutes);
      setTargetMinutes(state.targetMinutes);
      setPreset(state.preset);
      setCompletedPomodoros(state.completedPomodoros);
      if (state.selectedSubject) {
        setSelectedSubject(state.selectedSubject);
      }
      setSessionIntention(state.sessionIntention);

      pauseCountRef.current = state.pauseCount;
      setPauseCount(state.pauseCount);
      studySegmentsRef.current = state.studySegments;
      setStudySegments(state.studySegments);
      sessionStartedAtRef.current = state.sessionStartedAt;
      setSessionStartedAt(state.sessionStartedAt);

      const isRunningRemote =
        state.status === "running" && state.startedAt !== null;
      const nowMs = Date.now();
      const elapsedMs =
        state.accumulatedMs +
        (isRunningRemote && state.startedAt !== null
          ? Math.max(0, nowMs - state.startedAt)
          : 0);

      setAccumulatedMs(state.accumulatedMs);
      startedAtRef.current = isRunningRemote ? state.startedAt : null;
      setStartedAt(isRunningRemote ? state.startedAt : null);
      lastCheckInAtRef.current = isRunningRemote ? state.startedAt : null;
      setLastCheckInAt(isRunningRemote ? state.startedAt : null);
      setSeconds(Math.max(0, Math.floor(elapsedMs / 1000)));
      setCheckInSecondsLeft(null);
      checkInCueShownRef.current = false;
      setSessionGuardModal(null);

      setActiveBreakStartedAtMs(state.activeBreakStartedAtMs);
      setActiveBreakAutoResume(Boolean(state.activeBreakAutoResume));
      setActiveBreakElapsedSeconds(
        state.activeBreakStartedAtMs !== null
          ? Math.max(0, Math.floor((nowMs - state.activeBreakStartedAtMs) / 1000))
          : 0
      );

      setSyncedFromOtherDevice(
        state.status !== "idle" || state.activeBreakStartedAtMs !== null
      );

      if (isRunningRemote && state.startedAt !== null) {
        setStatusBanner("");
        if (!allNotificationsMuted) {
          syncLiveNotificationRef.current?.();
          if (state.timerMode === "pomodoro") {
            const targetSecs =
              (state.pomodoroPhase === "break"
                ? state.breakMinutes
                : state.focusMinutes) * 60;
            const remainingMs = Math.max(
              0,
              targetSecs * 1000 - state.accumulatedMs
            );
            void schedulePomodoroFinishNotification({
              endTimestampMs: state.startedAt + remainingMs,
              isBreak: state.pomodoroPhase === "break",
              subject: state.selectedSubject || "Study",
              durationMinutes:
                state.pomodoroPhase === "break"
                  ? state.breakMinutes
                  : state.focusMinutes,
            });
          }
        }
      } else {
        void clearOngoingTimerNotification();
        void cancelPomodoroFinishNotification();
        if (state.activeBreakStartedAtMs !== null) {
          setStatusBanner("☕ On Break — synced from another device.");
        } else if (state.status === "idle" && state.idleReason === "finished") {
          setStatusBanner("Study session finished on another device.");
          toast.info("Timer synced", "Session finished on another device.");
          void syncUserSessionsDelta(uid, {
            includeNote: false,
            forceFull: true,
          }).then((res) => {
            if (!Array.isArray(res.sessions)) return;
            const startOfTodayMs = getStudyDayStartDate(new Date()).getTime();
            let summedToday = 0;
            const totals: Record<string, number> = {};
            const todayTotals: Record<string, number> = {};
            for (const row of res.sessions) {
              const dur = Number(row.duration) || 0;
              if (dur <= 0) continue;
              const subj = String(row.subject || "").trim();
              if (subj) {
                totals[subj] = (totals[subj] || 0) + dur;
              }
              if (new Date(row.created_at).getTime() >= startOfTodayMs) {
                summedToday += dur;
                if (subj) {
                  todayTotals[subj] = (todayTotals[subj] || 0) + dur;
                }
              }
            }
            setTodayPriorSeconds(summedToday);
            setSubjectTotals(totals);
            setTodaySubjectTotals(todayTotals);
          });
        } else if (state.status === "idle" && state.idleReason === "reset") {
          setStatusBanner("");
        }
      }
    };

    window.addEventListener(CLOUD_TIMER_SYNCED_EVENT, handleCloudTimerSynced);
    return () => {
      window.removeEventListener(
        CLOUD_TIMER_SYNCED_EVENT,
        handleCloudTimerSynced
      );
    };
  }, [allNotificationsMuted, toast]);

  const checkChampionQuoteEligibilityAfterSave = useCallback(
    async (uid: string, knownTodaySeconds: number) => {
      try {
        const [{ data: myProfile }, { data: friendshipRows }] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("user_id, username, avatar_url, champion_quote")
              .eq("user_id", uid)
              .maybeSingle(),
            supabase
              .from("friendships")
              .select("requester_id, addressee_id")
              .eq("status", "accepted")
              .or(`requester_id.eq.${uid},addressee_id.eq.${uid}`),
          ]);

        if (!myProfile) return;
        if (parseDailyChampionQuote(myProfile.champion_quote, true).text) {
          return;
        }

        const friendIds = Array.from(
          new Set(
            (friendshipRows ?? [])
              .map((row) =>
                row.requester_id === uid ? row.addressee_id : row.requester_id
              )
              .filter((id): id is string => Boolean(id) && id !== uid)
          )
        );

        let visibleFriendIds = friendIds;
        if (friendIds.length > 0) {
          const ghostRes = await supabase
            .from("profiles")
            .select("user_id, ghost_mode")
            .in("user_id", friendIds);

          if (!ghostRes.error && ghostRes.data) {
            const ghostSet = new Set(
              ghostRes.data
                .filter((p) => Boolean(p.ghost_mode))
                .map((p) => p.user_id)
            );
            visibleFriendIds = friendIds.filter((id) => !ghostSet.has(id));
          }
        }

        const participantIds = [uid, ...visibleFriendIds];
        const todayStartIso = getStudyDayStartDate(new Date()).toISOString();
        const { data: todayRows, error: sessionsError } = await supabase
          .from("study_sessions")
          .select("user_id, duration")
          .in("user_id", participantIds)
          .gte("created_at", todayStartIso);

        if (sessionsError) return;

        const totalsByUserId: Record<string, number> = {};
        for (const row of todayRows ?? []) {
          const ownerId = row.user_id;
          const dur = Math.max(0, Math.floor(Number(row.duration) || 0));
          if (!ownerId || dur <= 0) continue;
          totalsByUserId[ownerId] = (totalsByUserId[ownerId] || 0) + dur;
        }
        totalsByUserId[uid] = Math.max(
          totalsByUserId[uid] || 0,
          Math.max(0, Math.floor(knownTodaySeconds))
        );

        const eligibility = evaluateChampionQuoteEligibility({
          userId: uid,
          rawChampionQuote: myProfile.champion_quote,
          totalsByUserId,
        });

        if (eligibility.eligible) {
          setChampionQuotePrompt({
            username: myProfile.username || "student",
            avatarUrl: myProfile.avatar_url ?? null,
            todaySeconds: eligibility.myTodaySeconds,
            leadSeconds: eligibility.leadSeconds,
            hasFriends: visibleFriendIds.length > 0,
          });
        }
      } catch {
        // Non-critical celebration prompt; ignore transient errors
      }
    },
    []
  );

  const handleCloseChampionQuotePrompt = useCallback(() => {
    setChampionQuotePrompt(null);
  }, []);

  const handleChampionQuoteSaved = useCallback(() => {
    setChampionQuotePrompt(null);
    router.push("/friends?spotlight=quote#champion-quote");
  }, [router]);

  const startTimer = () => {
    if (
      pomodoroPhase === "focus" &&
      !selectedSubject &&
      timerMode === "pomodoro"
    )
      return;
    if (timerMode !== "pomodoro" && !selectedSubject) return;

    primeAudioEngine();
    triggerHaptic("light");
    playSubtleCue("start");
    setStatusBanner("");
    const now = getNowMs();
    const isFreshFocusStart =
      accumulatedMs === 0 &&
      (timerMode !== "pomodoro" || pomodoroPhase === "focus");
    if (isFreshFocusStart || sessionStartedAtRef.current === null) {
      const startTimestamp =
        pomodoroPhase === "focus" || timerMode !== "pomodoro"
          ? isFreshFocusStart
            ? now
            : sessionStartedAtRef.current ?? now - accumulatedMs
          : null;
      if (startTimestamp !== null) {
        sessionStartedAtRef.current = startTimestamp;
        setSessionStartedAt(startTimestamp);
      }
    }
    setTodayDayKey(toLocalDayKey(new Date(now)));
    lastCheckInAtRef.current = now;
    setLastCheckInAt(now);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    if (isFreshFocusStart) {
      pomodoroTargetChimedRef.current = false;
      setChampionQuotePrompt(null);
    }
    setSessionGuardModal(null);
    setStartedAt(now);
    if (timerMode !== "pomodoro" || pomodoroPhase === "focus") {
      currentBlockStartedAtMsRef.current = now;
      setCurrentBlockStartedAtMs(now);
    }

    if (isFreshFocusStart) {
      if (typeof window !== "undefined") {
        window.postMessage(
          { type: "STUDYTRACKER_EXT_PING" },
          window.location.origin
        );
      }
      if (isProRef.current) {
        const baselineUserId = currentUserIdRef.current;
        void captureScreenTimeSnapshot(baselineUserId, liveExtAppsRef.current)
          .then((snapshot) => {
            sessionBaselineRef.current = snapshot;
            saveSessionBaseline(snapshot);
          })
          .catch(() => {});
      } else {
        sessionBaselineRef.current = null;
        clearSessionBaseline();
      }
    }

    if (!allNotificationsMuted) {
      requestNotificationPermissions({ userInitiated: isAndroidNative() }).then(
        () => {
          syncLiveLockScreenNotification({ startedAtMs: now });
          if (timerMode === "pomodoro") {
            const remainingMs = Math.max(
              0,
              targetPomodoroSeconds * 1000 - accumulatedMs
            );
            schedulePomodoroFinishNotification({
              endTimestampMs: now + remainingMs,
              isBreak: pomodoroPhase === "break",
              subject: selectedSubject || "Study",
              durationMinutes:
                pomodoroPhase === "break" ? breakMinutes : focusMinutes,
            });
          }
        }
      );
    }

    const isStudyingFocus =
      timerMode !== "pomodoro" || pomodoroPhase === "focus";
    if (isStudyingFocus && selectedSubject) {
      broadcastLiveStatus(selectedSubject, now - accumulatedMs);
    } else if (timerMode === "pomodoro" && pomodoroPhase === "break") {
      broadcastLiveStatus(LIVE_BREAK_STATUS_TOKEN, now - accumulatedMs);
    }

    pushTimerTransition({
      status: "running",
      startedAt: now,
      accumulatedMs,
      sessionStartedAt: sessionStartedAtRef.current,
      activeBreakStartedAtMs: null,
      activeBreakAutoResume: false,
      idleReason: null,
    });
  };

  const pauseTimerInternal = (
    keepLiveStatus: boolean,
    silentCue = false,
    skipCloudPush = false
  ) => {
    if (startedAt === null) return;
    if (!silentCue) {
      triggerHaptic("light");
      playSubtleCue("pause");
    }
    const now = getNowMs();
    if (timerMode !== "pomodoro" || pomodoroPhase === "focus") {
      pauseCountRef.current += 1;
      setPauseCount(pauseCountRef.current);
      if (now > startedAt) {
        const nextSegs = [
          ...studySegmentsRef.current,
          { startMs: startedAt, endMs: now },
        ];
        studySegmentsRef.current = nextSegs;
        setStudySegments(nextSegs);
      }
    }
    const totalMs = accumulatedMs + Math.max(0, now - startedAt);
    if (
      (timerMode !== "pomodoro" || pomodoroPhase === "focus") &&
      currentBlockStartedAtMsRef.current !== null &&
      now > currentBlockStartedAtMsRef.current
    ) {
      const nextBlockAcc =
        currentBlockAccumulatedMsRef.current +
        Math.max(0, now - currentBlockStartedAtMsRef.current);
      currentBlockAccumulatedMsRef.current = nextBlockAcc;
      setCurrentBlockAccumulatedMs(nextBlockAcc);
    }
    currentBlockStartedAtMsRef.current = null;
    setCurrentBlockStartedAtMs(null);
    setAccumulatedMs(totalMs);
    startedAtRef.current = null;
    setStartedAt(null);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    setSeconds(Math.floor(totalMs / 1000));
    clearOngoingTimerNotification();
    cancelPomodoroFinishNotification();
    if (!keepLiveStatus) {
      broadcastLiveStatus(null);
    }
    if (!skipCloudPush) {
      pushTimerTransition({
        status: "paused",
        startedAt: null,
        accumulatedMs: totalMs,
        studySegments: studySegmentsRef.current,
        pauseCount: pauseCountRef.current,
        idleReason: null,
      });
    }
  };

  const pauseTimer = () => {
    pauseTimerInternal(false);
  };

  useEffect(() => {
    flipActionsRef.current = { isRunning, startTimer, pauseTimer };
  });

  const resetTimer = () => {
    sessionStartedAtRef.current = null;
    setSessionStartedAt(null);
    studySegmentsRef.current = [];
    setStudySegments([]);
    startedAtRef.current = null;
    setStartedAt(null);
    setAccumulatedMs(0);
    setSeconds(0);
    pauseCountRef.current = 0;
    setPauseCount(0);
    completedFocusBlocksSecRef.current = [];
    setCompletedFocusBlocksSec([]);
    currentBlockAccumulatedMsRef.current = 0;
    setCurrentBlockAccumulatedMs(0);
    currentBlockStartedAtMsRef.current = null;
    setCurrentBlockStartedAtMs(null);
    earlySwitchesCountRef.current = 0;
    setEarlySwitchesCount(0);
    plannedBreaksCountRef.current = 0;
    setPlannedBreaksCount(0);
    lastCheckInAtRef.current = null;
    setLastCheckInAt(null);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    pomodoroTargetChimedRef.current = false;
    setSessionGuardModal(null);
    setStatusBanner("");
    setIsResetConfirmOpen(false);
    targetGoalCelebratedRef.current = false;
    sessionBaselineRef.current = null;
    clearSessionBaseline();
    if (timerMode === "stopwatch" && !sessionIntention.trim()) {
      localStorage.removeItem("studyTimer");
      window.dispatchEvent(new CustomEvent(STUDY_TIMER_UPDATED_EVENT));
    }
    clearOngoingTimerNotification();
    cancelPomodoroFinishNotification();
    broadcastLiveStatus(null);
    pushTimerTransition({
      status: "idle",
      startedAt: null,
      accumulatedMs: 0,
      sessionStartedAt: null,
      studySegments: [],
      pauseCount: 0,
      activeBreakStartedAtMs: null,
      activeBreakAutoResume: false,
      idleReason: "reset",
    });
  };

  const requestResetTimer = () => {
    if (!hasSessionProgress) {
      resetTimer();
      return;
    }
    setIsResetConfirmOpen(true);
  };

  const confirmResetTimer = () => {
    triggerHaptic("light");
    playSubtleCue("stop");
    resetTimer();
  };

  const skipBreak = () => {
    triggerHaptic("light");
    playSubtleCue("break_end");
    if (seconds >= 10) {
      setBreakMap(recordBreakSeconds(currentUserIdRef.current, seconds));
    }
    sessionStartedAtRef.current = null;
    setSessionStartedAt(null);
    studySegmentsRef.current = [];
    setStudySegments([]);
    startedAtRef.current = null;
    setStartedAt(null);
    setAccumulatedMs(0);
    setSeconds(0);
    pauseCountRef.current = 0;
    setPauseCount(0);
    completedFocusBlocksSecRef.current = [];
    setCompletedFocusBlocksSec([]);
    currentBlockAccumulatedMsRef.current = 0;
    setCurrentBlockAccumulatedMs(0);
    currentBlockStartedAtMsRef.current = null;
    setCurrentBlockStartedAtMs(null);
    earlySwitchesCountRef.current = 0;
    setEarlySwitchesCount(0);
    plannedBreaksCountRef.current = 0;
    setPlannedBreaksCount(0);
    pomodoroTargetChimedRef.current = false;
    setPomodoroPhase("focus");
    setStatusBanner("");
    clearOngoingTimerNotification();
    cancelPomodoroFinishNotification();
    void broadcastLiveStatus(null);
    pushTimerTransition({
      status: "idle",
      pomodoroPhase: "focus",
      startedAt: null,
      accumulatedMs: 0,
      sessionStartedAt: null,
      studySegments: [],
      pauseCount: 0,
      idleReason: "reset",
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncBreaks = () => {
      const uid = currentUserIdRef.current;
      setBreakMap(loadDailyBreakMap(uid));
      if (uid) {
        setDailyGoalMode(loadDailyGoalMode(uid));
        setManualSubjectGoals(loadManualSubjectGoals(uid));
        setExamPlannerPrefs(loadExamPlannerPrefs(uid));
        setTodayFocusOverrides(loadTodayFocusOverrides(uid));
        const rawGoal = readStoredString(`${DAILY_GOAL_CACHE_PREFIX}${uid}`);
        const parsedGoal = rawGoal ? Number(rawGoal) : NaN;
        if (Number.isFinite(parsedGoal) && parsedGoal > 0) {
          setDailyGoalMinutes(parsedGoal);
        }
      }
      const latestActiveBreak = loadActiveBreak(uid);
      if (!latestActiveBreak) {
        setActiveBreakStartedAtMs(null);
        setActiveBreakElapsedSeconds(0);
        setActiveBreakAutoResume(false);
      }
    };
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        syncBreaks();
      }
    };
    window.addEventListener(BREAK_LOGS_UPDATED_EVENT, syncBreaks);
    window.addEventListener(DAILY_GOAL_MODE_UPDATED_EVENT, syncBreaks);
    window.addEventListener(MANUAL_SUBJECT_GOALS_UPDATED_EVENT, syncBreaks);
    window.addEventListener("studytracker-daily-goal-updated", syncBreaks);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, syncBreaks);
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      window.removeEventListener(BREAK_LOGS_UPDATED_EVENT, syncBreaks);
      window.removeEventListener(DAILY_GOAL_MODE_UPDATED_EVENT, syncBreaks);
      window.removeEventListener(MANUAL_SUBJECT_GOALS_UPDATED_EVENT, syncBreaks);
      window.removeEventListener("studytracker-daily-goal-updated", syncBreaks);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, syncBreaks);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    if (activeBreakStartedAtMs === null) return;
    const syncBreakClock = () => {
      setActiveBreakElapsedSeconds(
        Math.max(0, Math.floor((Date.now() - activeBreakStartedAtMs) / 1000))
      );
    };
    const intervalId = window.setInterval(syncBreakClock, 1000);
    const handleVis = () => {
      if (document.visibilityState === "visible") {
        syncBreakClock();
      }
    };
    document.addEventListener("visibilitychange", handleVis);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVis);
    };
  }, [activeBreakStartedAtMs]);

  const toggleDeepFocus = () => {
    const nextEnabled = !deepFocusEnabled;
    triggerHaptic(nextEnabled ? "success" : "light");
    setDeepFocusEnabled(nextEnabled);
    writeStoredString(DEEP_FOCUS_STORAGE_KEY, nextEnabled ? "1" : "0");
    if (typeof window !== "undefined") {
      window.postMessage(
        {
          type: "STUDYTRACKER_EXT_SET_DEEP_FOCUS",
          enabled: nextEnabled,
        },
        window.location.origin
      );
    }
    const uid = currentUserIdRef.current;
    if (uid) {
      void supabase
        .from("profiles")
        .update({
          deep_focus_enabled: nextEnabled,
          deep_focus_updated_at: new Date().toISOString(),
        })
        .eq("user_id", uid)
        .then(({ error }) => {
          if (error) {
            // Safe no-op if migration isn't applied yet
          }
        });
    }
    if (nextEnabled) {
      toast.success(
        "🔒 Deep Focus Mode ON",
        "Extension now blocks both Distracting & Neutral tabs (Study sites stay open)."
      );
    } else {
      toast.info("Deep Focus Mode turned off");
    }
  };

  const startTrackedBreak = () => {
    if (activeBreakStartedAtMs !== null) return;
    primeAudioEngine();
    const wasRunningStudy =
      startedAt !== null && !(timerMode === "pomodoro" && pomodoroPhase === "break");
    const now = getNowMs();
    const nextAccMs =
      startedAt !== null
        ? accumulatedMs + Math.max(0, now - startedAt)
        : accumulatedMs;
    const activeBlockMs =
      currentBlockAccumulatedMsRef.current +
      (currentBlockStartedAtMsRef.current !== null
        ? Math.max(0, now - currentBlockStartedAtMsRef.current)
        : 0);
    const activeBlockSeconds = Math.floor(activeBlockMs / 1000);
    let breakBanner = "☕ On Break — your break time is being tracked.";

    if (activeBlockSeconds > 0) {
      const nextBlocks = [
        ...completedFocusBlocksSecRef.current,
        activeBlockSeconds,
      ];
      completedFocusBlocksSecRef.current = nextBlocks;
      setCompletedFocusBlocksSec(nextBlocks);
      const switchEval = evaluateBreakSwitch(activeBlockSeconds);
      if (switchEval.isEarlySwitch) {
        earlySwitchesCountRef.current += 1;
        setEarlySwitchesCount(earlySwitchesCountRef.current);
        breakBanner =
          "☕ Early break (<60m block) — -5% switch penalty applied. Block timer reset.";
      } else if (switchEval.isPlannedBreak) {
        plannedBreaksCountRef.current += 1;
        setPlannedBreaksCount(plannedBreaksCountRef.current);
        breakBanner =
          "☕ Planned Recovery Break (60m+ block) — 0 switch penalty!";
      }
      currentBlockAccumulatedMsRef.current = 0;
      setCurrentBlockAccumulatedMs(0);
      currentBlockStartedAtMsRef.current = null;
      setCurrentBlockStartedAtMs(null);
    }

    if (startedAt !== null) {
      pauseTimerInternal(true, true, true);
    }
    triggerHaptic("light");
    playSubtleCue("break_start");
    setActiveBreakStartedAtMs(now);
    setActiveBreakAutoResume(wasRunningStudy);
    setActiveBreakElapsedSeconds(0);
    saveActiveBreak(currentUserIdRef.current, {
      startedAtMs: now,
      autoResumeStudy: wasRunningStudy,
    });
    setStatusBanner(breakBanner);
    void broadcastLiveStatus(LIVE_BREAK_STATUS_TOKEN, now);
    syncLiveLockScreenNotification({ trackedBreakStartMs: now });
    pushTimerTransition({
      status: nextAccMs > 0 ? "paused" : "idle",
      startedAt: null,
      accumulatedMs: nextAccMs,
      studySegments: studySegmentsRef.current,
      pauseCount: pauseCountRef.current,
      activeBreakStartedAtMs: now,
      activeBreakAutoResume: wasRunningStudy,
      idleReason: null,
    });
  };

  const endTrackedBreak = (resumeStudy: boolean) => {
    if (activeBreakStartedAtMs === null) return;
    primeAudioEngine();
    const elapsedSecs = Math.max(
      0,
      Math.floor((getNowMs() - activeBreakStartedAtMs) / 1000)
    );
    setActiveBreakStartedAtMs(null);
    setActiveBreakElapsedSeconds(0);
    setActiveBreakAutoResume(false);
    saveActiveBreak(currentUserIdRef.current, null);
    if (breakAlarm) {
      cancelBreakAlarm({ skipBreakCleanup: true });
    }
    setStatusBanner("");

    if (elapsedSecs >= 5) {
      const { clampedSeconds, wasCapped } = clampTrackedBreakSeconds(elapsedSecs);
      const nextMap = recordBreakSeconds(currentUserIdRef.current, clampedSeconds);
      setBreakMap(nextMap);
      if (wasCapped) {
        toast.info(
          "☕ Break capped at 2h",
          "Forgotten breaks are automatically capped at 2h to keep your stats accurate."
        );
      } else {
        toast.success(
          "☕ Break logged!",
          `${formatReportDuration(clampedSeconds)} added to today's break time.`
        );
      }
    }

    if (resumeStudy && selectedSubject) {
      startTimer();
    } else {
      void clearOngoingTimerNotification();
      void broadcastLiveStatus(null);
      triggerHaptic("light");
      playSubtleCue("break_end");
      pushTimerTransition({
        activeBreakStartedAtMs: null,
        activeBreakAutoResume: false,
      });
    }
  };

  const applyPreset = (nextPreset: "25-5" | "50-10" | "custom") => {
    if (hasSessionProgress) return;
    pomodoroTargetChimedRef.current = false;
    pauseCountRef.current = 0;
    setPauseCount(0);
    completedFocusBlocksSecRef.current = [];
    setCompletedFocusBlocksSec([]);
    currentBlockAccumulatedMsRef.current = 0;
    setCurrentBlockAccumulatedMs(0);
    currentBlockStartedAtMsRef.current = null;
    setCurrentBlockStartedAtMs(null);
    earlySwitchesCountRef.current = 0;
    setEarlySwitchesCount(0);
    plannedBreaksCountRef.current = 0;
    setPlannedBreaksCount(0);
    setPreset(nextPreset);
    if (nextPreset === "25-5") {
      setFocusMinutes(25);
      setBreakMinutes(5);
    } else if (nextPreset === "50-10") {
      setFocusMinutes(50);
      setBreakMinutes(10);
    }
  };

  const launchPomodoroBreak = async () => {
    if (
      timerMode !== "pomodoro" ||
      pomodoroPhase !== "focus" ||
      !selectedSubject ||
      isSavingRef.current
    ) {
      return;
    }

    const launchNowMs = getNowMs();
    const totalMs =
      accumulatedMs +
      (startedAt !== null ? Math.max(0, launchNowMs - startedAt) : 0);
    const finalSeconds = Math.min(
      Math.floor(totalMs / 1000),
      MAX_SINGLE_SESSION_SECONDS
    );
    if (finalSeconds <= 0) return;

    isSavingRef.current = true;
    setIsSaving(true);

    try {
      const fastUser = await getFastSessionUser();
      const resolvedUserId = fastUser?.id ?? currentUserIdRef.current;
      const finishedSubject = sanitizeText(selectedSubject, 80);
      const rawCombinedNote = [
        sessionIntention.trim(),
        activeTask?.text?.trim() || "",
      ]
        .filter(Boolean)
        .join(" — ");
      const cleanedNote =
        sanitizeMultilineText(rawCombinedNote, 500) || null;
      const sessionPauseCount = pauseCountRef.current;
      const encodedNote = encodeSessionNoteWithTags(
        cleanedNote,
        [],
        sessionPauseCount
      );

      if (resolvedUserId && finishedSubject) {
        const combinedSegments = [...studySegmentsRef.current];
        if (startedAt !== null && launchNowMs > startedAt) {
          combinedSegments.push({ startMs: startedAt, endMs: launchNowMs });
        }
        const effectiveStartMs =
          sessionStartedAtRef.current ?? launchNowMs - totalMs;
        const daySlices = splitSessionByLocalDay({
          segments: combinedSegments,
          totalSeconds: finalSeconds,
          fallbackStartMs: effectiveStartMs,
          finishMs: launchNowMs,
        });

        const { savedOffline, error, todaySliceSeconds } =
          await persistSplitSessionSlices({
            userId: resolvedUserId,
            subject: finishedSubject,
            note: encodedNote,
            slices: daySlices,
          });

        if (error) {
          triggerHaptic("warning");
          toast.error(
            "Could not save focus block",
            "Your elapsed time is kept — please try again."
          );
          return;
        }

        if (finalSeconds > longestPriorSessionSecondsRef.current) {
          longestPriorSessionSecondsRef.current = finalSeconds;
        }
        setSubjectTotals((prev) => ({
          ...prev,
          [finishedSubject]: (prev[finishedSubject] || 0) + finalSeconds,
        }));
        if (todaySliceSeconds > 0) {
          setTodaySubjectTotals((prev) => ({
            ...prev,
            [finishedSubject]:
              (prev[finishedSubject] || 0) + todaySliceSeconds,
          }));
          setTodayPriorSeconds((prev) => prev + todaySliceSeconds);
        }
        trackFunnelEvent(resolvedUserId, "session_saved", {
          mode: "pomodoro",
          duration: finalSeconds,
        });
        if (!savedOffline) {
          void checkNewAchievements();
        }
      }

      closeTimerWindow(launchNowMs);
      sessionBaselineRef.current = null;
      clearSessionBaseline();
      sessionStartedAtRef.current = null;
      setSessionStartedAt(null);
      studySegmentsRef.current = [];
      setStudySegments([]);
      targetGoalCelebratedRef.current = false;
      pomodoroTargetChimedRef.current = false;
      pauseCountRef.current = 0;
      setPauseCount(0);
      setCompletedPomodoros((prev) => prev + 1);
      setSessionIntention("");

      const breakStartMs = getNowMs();
      const breakTotalSeconds = Math.max(60, breakMinutes * 60);
      setPomodoroPhase("break");
      setAccumulatedMs(0);
      setSeconds(0);
      startedAtRef.current = breakStartMs;
      setStartedAt(breakStartMs);

      primeAudioEngine();
      triggerHaptic("light");
      playSubtleCue("break_start");
      setStatusBanner(
        `🍅 ${formatReportDuration(finalSeconds)} saved · ☕ ${breakMinutes}m break running!`
      );
      toast.success(
        `🍅 ${formatReportDuration(finalSeconds)} saved!`,
        `☕ ${breakMinutes}m Pomodoro break started.`
      );

      void broadcastLiveStatus(LIVE_BREAK_STATUS_TOKEN, breakStartMs);
      pushTimerTransition({
        status: "running",
        timerMode: "pomodoro",
        pomodoroPhase: "break",
        completedPomodoros: completedPomodoros + 1,
        sessionIntention: "",
        accumulatedMs: 0,
        startedAt: breakStartMs,
        sessionStartedAt: null,
        studySegments: [],
        pauseCount: 0,
        activeBreakStartedAtMs: null,
        activeBreakAutoResume: false,
        idleReason: null,
      });
      if (!allNotificationsMuted) {
        void requestNotificationPermissions({
          userInitiated: isAndroidNative(),
        }).then(() => {
          syncLiveLockScreenNotification({
            startedAtMs: breakStartMs,
            accumulatedMsOverride: 0,
            isBreakOverride: true,
            breakDurationMinutesOverride: breakMinutes,
          });
          void schedulePomodoroFinishNotification({
            endTimestampMs: breakStartMs + breakTotalSeconds * 1000,
            isBreak: true,
            subject: finishedSubject || "Study",
            durationMinutes: breakMinutes,
          });
        });
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  const finishSession = async (options?: {
    skipLongConfirm?: boolean;
    overrideSeconds?: number;
    overrideSegments?: StudyTimeSegment[];
  }) => {
    const finishNowSnapshot = getNowMs();
    const totalMs =
      accumulatedMs +
      (startedAt !== null ? Math.max(0, finishNowSnapshot - startedAt) : 0);
    const rawFinalSeconds =
      typeof options?.overrideSeconds === "number"
        ? options.overrideSeconds
        : Math.floor(totalMs / 1000);
    const finalSeconds = Math.min(rawFinalSeconds, MAX_SINGLE_SESSION_SECONDS);

    if (finalSeconds === 0 || !selectedSubject) return;
    if (timerMode === "pomodoro" && pomodoroPhase === "break") {
      skipBreak();
      return;
    }

    if (!options?.skipLongConfirm && finalSeconds >= LONG_SESSION_CONFIRM_SECONDS) {
      if (startedAt !== null) {
        pauseTimerInternal(false);
      }
      openSessionGuardModal({
        reason: "long_session",
        rawTotalSeconds: finalSeconds,
        unattendedSeconds: 0,
        suggestedKeepSeconds: finalSeconds,
      });
      return;
    }

    if (isSavingRef.current) return;
    isSavingRef.current = true;
    setIsSaving(true);

    const finishedSubject = selectedSubject;
    const finishedColor = resolveSubjectColor(finishedSubject, colorBySubject);
    const finishedMode: "stopwatch" | "pomodoro" | "focus" = isMinimalFocus
      ? "focus"
      : timerMode === "target"
        ? "stopwatch"
        : timerMode;
    const finishedPomodoroMinutes =
      timerMode === "pomodoro" ? focusMinutes : undefined;

    const combinedSegments =
      options?.overrideSegments ??
      (() => {
        const segs = [...studySegmentsRef.current];
        if (startedAt !== null && finishNowSnapshot > startedAt) {
          segs.push({ startMs: startedAt, endMs: finishNowSnapshot });
        }
        return segs;
      })();

    const finalBlockMs =
      currentBlockAccumulatedMsRef.current +
      (currentBlockStartedAtMsRef.current !== null
        ? Math.max(0, finishNowSnapshot - currentBlockStartedAtMsRef.current)
        : 0);
    const finalBlockSeconds = Math.floor(finalBlockMs / 1000);
    const sessionBlocksSeconds = [
      ...completedFocusBlocksSecRef.current,
      ...(finalBlockSeconds > 0 ? [finalBlockSeconds] : []),
    ];
    const effectiveSessionBlocks =
      sessionBlocksSeconds.length > 0 ? sessionBlocksSeconds : [finalSeconds];
    const sessionEarlySwitches = earlySwitchesCountRef.current;
    const sessionPlannedBreaks = plannedBreaksCountRef.current;
    const sessionWeightedScore = computeSessionFocusScore({
      durationSeconds: finalSeconds,
      blockDurationsSeconds: effectiveSessionBlocks,
      earlySwitches: sessionEarlySwitches,
      plannedBreaks: sessionPlannedBreaks,
    });

    completedFocusBlocksSecRef.current = [];
    setCompletedFocusBlocksSec([]);
    currentBlockAccumulatedMsRef.current = 0;
    setCurrentBlockAccumulatedMs(0);
    currentBlockStartedAtMsRef.current = null;
    setCurrentBlockStartedAtMs(null);
    earlySwitchesCountRef.current = 0;
    setEarlySwitchesCount(0);
    plannedBreaksCountRef.current = 0;
    setPlannedBreaksCount(0);

    setAccumulatedMs(finalSeconds * 1000);
    startedAtRef.current = null;
    setStartedAt(null);
    lastCheckInAtRef.current = null;
    setLastCheckInAt(null);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    setSeconds(finalSeconds);
    studySegmentsRef.current = combinedSegments;
    setStudySegments(combinedSegments);
    await clearOngoingTimerNotification();
    await cancelPomodoroFinishNotification();
    await broadcastLiveStatus(null);

    try {
      const fastUser = await getFastSessionUser();
      const resolvedUserId = fastUser?.id ?? currentUserIdRef.current;

      if (!resolvedUserId) {
        toast.info(
          "Session paused!",
          "Sign in or create an account to save your study progress."
        );

        router.push("/login");
        return;
      }

      const effectiveStartMs =
        sessionStartedAtRef.current ?? finishNowSnapshot - totalMs;
      const daySlices = splitSessionByLocalDay({
        segments: combinedSegments,
        totalSeconds: finalSeconds,
        fallbackStartMs: effectiveStartMs,
        finishMs: finishNowSnapshot,
      });

      const cleanedSubject = sanitizeText(finishedSubject, 80);
      const rawCombinedNote = [
        sessionIntention.trim(),
        activeTask?.text?.trim() || "",
      ]
        .filter(Boolean)
        .join(" — ");
      const cleanedNote =
        sanitizeMultilineText(rawCombinedNote, 500) || null;
      const sessionPauseCount = pauseCountRef.current;
      const encodedNote = encodeSessionNoteWithTags(
        cleanedNote,
        [],
        sessionPauseCount
      );
      const priorLongest = longestPriorSessionSecondsRef.current;
      const priorSubSecs = lookupSubjectSeconds(subjectTotals, finishedSubject);
      const goalSecs = Math.max(60, effectiveDailyGoalMinutes * 60);
      const goalPctBefore = Math.min(
        100,
        Math.round((todayPriorSeconds / goalSecs) * 100)
      );

      const {
        primarySessionId: insertedSessionId,
        savedOffline,
        error,
        todaySliceSeconds,
        reportCreatedAtIso,
      } = await persistSplitSessionSlices({
        userId: resolvedUserId,
        subject: cleanedSubject,
        note: encodedNote,
        slices: daySlices,
        focusScore: sessionWeightedScore.score,
        longestBlockMinutes: sessionWeightedScore.longestBlockMinutes,
        earlySwitches: sessionEarlySwitches,
      });

      const goalPctAfter = Math.min(
        100,
        Math.round(((todayPriorSeconds + todaySliceSeconds) / goalSecs) * 100)
      );

      if (error) {
        console.error(error);
        triggerHaptic("warning");
        toast.error(
          "Could not save session",
          "Your elapsed time is kept — please try again."
        );
        return;
      }

      triggerHaptic("success");
      playSubtleCue(goalPctBefore < 100 && goalPctAfter >= 100 ? "goal" : "complete");

      if (finalSeconds > longestPriorSessionSecondsRef.current) {
        longestPriorSessionSecondsRef.current = finalSeconds;
      }

      const finishedAt = Date.now();
      closeTimerWindow(finishedAt);
      if (typeof window !== "undefined") {
        window.postMessage(
          { type: "STUDYTRACKER_EXT_PING" },
          window.location.origin
        );
      }

      const reportCreatedAtMs = Date.parse(reportCreatedAtIso);
      const safeReportCreatedMs = Number.isFinite(reportCreatedAtMs)
        ? reportCreatedAtMs
        : finishedAt;
      const sessionStartSnapshotMs =
        sessionStartedAtRef.current ??
        studySegmentsRef.current[0]?.startMs ??
        null;
      const sessionStartedAtIso =
        sessionStartSnapshotMs !== null &&
        Number.isFinite(sessionStartSnapshotMs) &&
        sessionStartSnapshotMs <= safeReportCreatedMs
          ? new Date(sessionStartSnapshotMs).toISOString()
          : new Date(safeReportCreatedMs - finalSeconds * 1000).toISOString();

      const isPomodoroCompletedFocus =
        timerMode === "pomodoro" &&
        pomodoroPhase === "focus" &&
        finalSeconds >= targetPomodoroSeconds;

      sessionStartedAtRef.current = null;
      setSessionStartedAt(null);
      studySegmentsRef.current = [];
      setStudySegments([]);
      startedAtRef.current = null;
      setStartedAt(null);
      setAccumulatedMs(0);
      setSeconds(0);
      targetGoalCelebratedRef.current = false;
      pomodoroTargetChimedRef.current = false;
      pauseCountRef.current = 0;
      setPauseCount(0);
      setSessionIntention("");
      if (timerMode === "pomodoro" && pomodoroPhase === "focus") {
        if (isPomodoroCompletedFocus) {
          setCompletedPomodoros((prev) => prev + 1);
        }
        setPomodoroPhase("focus");
      }
      if (
        timerMode === "stopwatch" ||
        timerMode === "target" ||
        timerMode === "pomodoro"
      ) {
        localStorage.removeItem("studyTimer");
        window.dispatchEvent(new CustomEvent(STUDY_TIMER_UPDATED_EVENT));
      }
      pushTimerTransition({
        status: "idle",
        pomodoroPhase: "focus",
        completedPomodoros: isPomodoroCompletedFocus
          ? completedPomodoros + 1
          : completedPomodoros,
        sessionIntention: "",
        accumulatedMs: 0,
        startedAt: null,
        sessionStartedAt: null,
        studySegments: [],
        pauseCount: 0,
        activeBreakStartedAtMs: null,
        activeBreakAutoResume: false,
        idleReason: "finished",
        lastFinishedAtMs: Date.now(),
      });

      const splitLabel =
        daySlices.length > 1
          ? daySlices
              .map(
                (s) =>
                  `${formatReportDuration(s.durationSeconds)} → ${
                    s.isFinishDay ? "Today" : s.dayLabel
                  }`
              )
              .join(" · ")
          : null;
      const singlePastLabel =
        daySlices.length === 1 && !daySlices[0].isFinishDay
          ? daySlices[0].dayLabel
          : null;

      setStatusBanner(
        savedOffline
          ? "Saved offline! Will sync automatically when connected."
          : splitLabel
            ? `Session split at 4 AM: ${splitLabel}`
            : singlePastLabel
              ? `Study session saved to ${singlePastLabel}!`
              : "Study session saved!"
      );

      const cachedForPauses = readCachedSessions(resolvedUserId)?.sessions ?? [];
      const statsPoolForPauses =
        !savedOffline &&
        insertedSessionId !== null &&
        cachedForPauses.some((item) => item.id === insertedSessionId)
          ? cachedForPauses
          : [...cachedForPauses, { note: encodedNote }];
      const avgPausesPerSession =
        computePauseAverageStats(statsPoolForPauses)?.avgPausesPerSession ??
        sessionPauseCount;

      let report: SessionReportData | null = null;
      if (!savedOffline) {
        try {
          report = await buildSessionReport({
            userId: resolvedUserId,
            subject: finishedSubject,
            subjectColor: finishedColor,
            durationSeconds: finalSeconds,
            mode: finishedMode,
            pomodoroMinutes: finishedPomodoroMinutes,
            note: encodedNote,
            baseline: sessionBaselineRef.current,
            liveExtApps: liveExtAppsRef.current,
            isPomodoroBreakNext: isPomodoroCompletedFocus,
            breakMinutes,
            trackDistractions: isProRef.current,
            sessionCreatedAtIso: reportCreatedAtIso,
            sessionStartedAtIso,
            todayContributionSeconds: todaySliceSeconds,
            pauseCount: sessionPauseCount,
            avgPausesPerSession,
            blockDurationsSeconds: effectiveSessionBlocks,
            earlySwitches: sessionEarlySwitches,
            plannedBreaks: sessionPlannedBreaks,
          });
        } catch (reportErr) {
          console.warn("Could not build session report:", reportErr);
        }
      }

      sessionBaselineRef.current = null;
      clearSessionBaseline();
      trackFunnelEvent(resolvedUserId, "session_saved", {
        mode: finishedMode,
        duration: finalSeconds,
      });

      if (finishedSubject) {
        setSubjectTotals((prev) => ({
          ...prev,
          [finishedSubject]: (prev[finishedSubject] || 0) + finalSeconds,
        }));
        if (todaySliceSeconds > 0) {
          setTodaySubjectTotals((prev) => ({
            ...prev,
            [finishedSubject]: (prev[finishedSubject] || 0) + todaySliceSeconds,
          }));
        }
      }

      const records = detectSessionPersonalRecords({
        durationSeconds: finalSeconds,
        subject: finishedSubject,
        priorLongestSeconds: priorLongest,
        priorSubjectSeconds: priorSubSecs,
        goalPercentBefore: report?.goalPercentBefore ?? goalPctBefore,
        goalPercentAfter: report?.goalPercentAfter ?? goalPctAfter,
      });

      const nextNameplateHint = findNextNameplateUnlock(
        evaluateAchievements([
          ...cachedForPauses,
          { duration: finalSeconds, created_at: reportCreatedAtIso },
        ])
      );

      if (report) {
        const resolvedGoalMinutes = Math.max(
          1,
          Math.round(report.dailyGoalSeconds / 60)
        );
        setTodayPriorSeconds(report.todayStudySeconds);
        setDailyGoalMinutes(resolvedGoalMinutes);
        writeStoredString(
          `${DAILY_GOAL_CACHE_PREFIX}${resolvedUserId}`,
          String(resolvedGoalMinutes)
        );
        setSessionReport({
          ...report,
          blockDurationsSeconds: effectiveSessionBlocks,
          nextNameplateHint,
          sessionId: insertedSessionId,
          personalRecords: records,
        });
        void syncAndroidWidgetData({
          todaySeconds: report.todayStudySeconds,
          goalSeconds: report.dailyGoalSeconds,
        });
      } else {
        if (todaySliceSeconds > 0) {
          setTodayPriorSeconds((prev) => prev + todaySliceSeconds);
        }
        toast.success(
          savedOffline
            ? "Saved offline — auto-sync pending"
            : splitLabel
              ? "🌙 Session split at midnight!"
              : singlePastLabel
                ? `Study session saved to ${singlePastLabel}!`
                : "Study session saved!",
          splitLabel || `${finishedSubject} · ${formatTime(finalSeconds)}`
        );
        if (savedOffline) {
          const studyDayStartMs = getStudyDayStartDate(new Date()).getTime();
          const offlineTodayEntries = [
            ...cachedForPauses.filter(
              (item) => Date.parse(item.created_at) >= studyDayStartMs
            ),
            {
              created_at: reportCreatedAtIso,
              duration: finalSeconds,
              started_at: sessionStartedAtIso,
            },
          ];
          const offlineDayRange = computeSessionTimeRange(offlineTodayEntries);

          setSessionReport({
            subject: finishedSubject,
            subjectColor: finishedColor,
            durationSeconds: finalSeconds,
            mode: finishedMode,
            pomodoroMinutes: finishedPomodoroMinutes,
            note: encodedNote,
            startedAtIso: sessionStartedAtIso,
            completedAtIso: reportCreatedAtIso,
            dayFirstStartIso: offlineDayRange?.startIso ?? sessionStartedAtIso,
            dayLastFinishIso: offlineDayRange?.endIso ?? reportCreatedAtIso,
            blockDurationsSeconds: effectiveSessionBlocks,
            nextNameplateHint,
            sessionsTodayCount: 1,
            todayStudySeconds: todayPriorSeconds + todaySliceSeconds,
            beforeSessionStudySeconds: todayPriorSeconds,
            dailyGoalSeconds: goalSecs,
            goalPercentBefore: goalPctBefore,
            goalPercentAfter: goalPctAfter,
            goalDeltaPercent: Math.max(0, goalPctAfter - goalPctBefore),
            remainingGoalSeconds: Math.max(
              0,
              goalSecs - (todayPriorSeconds + todaySliceSeconds)
            ),
            overGoalSeconds: Math.max(
              0,
              todayPriorSeconds + todaySliceSeconds - goalSecs
            ),
            distractionTracked: false,
            sessionDistractingSeconds: 0,
            todayDistractingSeconds: 0,
            pureFocusSeconds: finalSeconds,
            focusPurityPercent: 100,
            topDistractions: [],
            grade: {
              code: "A",
              label: "Saved Offline",
              accentColor: "#f59e0b",
              badgeClass: "border-amber-500/35 bg-amber-500/15 text-amber-200",
              ringColor: "#f59e0b",
              summaryLine:
                "Session safely stored locally and will sync as soon as you're back online.",
            },
            isPomodoroBreakNext: isPomodoroCompletedFocus,
            breakMinutes,
            focusScore: sessionWeightedScore.score,
            longestBlockMinutes: sessionWeightedScore.longestBlockMinutes,
            earlySwitches: sessionEarlySwitches,
            plannedBreaks: sessionPlannedBreaks,
            weightedMinutes: sessionWeightedScore.weightedMinutes,
            pauseCount: sessionPauseCount,
            avgPausesPerSession,
            queuedOffline: true,
            personalRecords: records,
          });
        }
      }

      if (!savedOffline) {
        if (todaySliceSeconds > 0) {
          const resolvedTodaySeconds =
            report?.todayStudySeconds ?? todayPriorSeconds + todaySliceSeconds;
          void checkChampionQuoteEligibilityAfterSave(
            resolvedUserId,
            resolvedTodaySeconds
          );
        }
        await checkNewAchievements();
      }
    } finally {
      isSavingRef.current = false;
      setIsSaving(false);
    }
  };

  useEffect(() => {
    if (!hasHydrated || !hasLoadedGoalData) return;
    if (!isDailyGoalReached) {
      dailyGoalCelebratedRef.current = false;
      return;
    }

    const celebrationKey = `${todayDayKey}:${dailyGoalSeconds}`;
    if (
      timerMode === "stopwatch" &&
      isRunning &&
      remainingDailyGoalBeforeSession > 0 &&
      !dailyGoalCelebratedRef.current &&
      readStoredString(DAILY_GOAL_CELEBRATED_KEY) !== celebrationKey
    ) {
      dailyGoalCelebratedRef.current = true;
      writeStoredString(DAILY_GOAL_CELEBRATED_KEY, celebrationKey);
      playCompletionChime();
      toast.success(
        "🎯 Daily study goal reached!",
        "Keep going or tap Finish to save your session."
      );
    }
  }, [
    hasHydrated,
    hasLoadedGoalData,
    todayDayKey,
    dailyGoalSeconds,
    timerMode,
    isRunning,
    isDailyGoalReached,
    remainingDailyGoalBeforeSession,
    toast,
  ]);

  useEffect(() => {
    if (!hasHydrated || !hasLoadedGoalData) return;
    if (!hasSubjectGoal || !isSubjectGoalReached) {
      if (!isSubjectGoalReached) {
        subjectGoalCelebratedRef.current = null;
      }
      return;
    }

    const subjectCelebrationKey = `${todayDayKey}:${selectedSubject}:${subjectGoalSeconds}`;
    if (
      timerMode === "stopwatch" &&
      isRunning &&
      remainingSubjectGoalBeforeSession > 0 &&
      subjectGoalCelebratedRef.current !== selectedSubject &&
      readStoredString(SUBJECT_GOAL_CELEBRATED_KEY) !== subjectCelebrationKey
    ) {
      subjectGoalCelebratedRef.current = selectedSubject;
      writeStoredString(SUBJECT_GOAL_CELEBRATED_KEY, subjectCelebrationKey);
      playCompletionChime();
      toast.success(
        `🎯 ${selectedSubject} goal reached!`,
        "Subject daily target complete — keep going or tap Finish."
      );
    }
  }, [
    hasHydrated,
    hasLoadedGoalData,
    todayDayKey,
    subjectGoalSeconds,
    timerMode,
    isRunning,
    hasSubjectGoal,
    isSubjectGoalReached,
    remainingSubjectGoalBeforeSession,
    selectedSubject,
    toast,
  ]);

  useEffect(() => {
    extTimerActionsRef.current = {
      seconds,
      finishSession,
      confirmResetTimer,
    };
  });

  useEffect(() => {
    if (
      timerMode === "target" &&
      isRunning &&
      seconds >= targetGoalSeconds &&
      !targetGoalCelebratedRef.current
    ) {
      targetGoalCelebratedRef.current = true;
      playSubtleCue("goal");
      triggerHaptic("success");
      toast.success(
        "Session target reached! 🎯",
        "Great work — keep going or tap Finish to save."
      );
    }
  }, [timerMode, isRunning, seconds, targetGoalSeconds, toast]);

  useEffect(() => {
    const isBreak = timerMode === "pomodoro" && pomodoroPhase === "break";
    const label = isBreak ? "Break" : selectedSubject || "Study";
    const formattedClock = isPomodoroFocusDone
      ? activeDirection === "count_down"
        ? `+${formatTime(pomodoroOvertimeSeconds)}`
        : `${formatTime(seconds)} (+${formatTime(pomodoroOvertimeSeconds)})`
      : formatTime(displaySeconds);

    if (isRunning) {
      document.title = `${formattedClock} - ${label}`;
      setLiveTabFavicon(isBreak ? "break" : "studying");
    } else if (seconds > 0) {
      document.title = `${formattedClock} - Paused`;
      setLiveTabFavicon("paused");
    } else {
      document.title = "StudyTracker";
      setLiveTabFavicon("idle");
    }

    return () => {
      document.title = "StudyTracker";
      setLiveTabFavicon("idle");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displaySeconds,
    seconds,
    isPomodoroFocusDone,
    pomodoroOvertimeSeconds,
    activeDirection,
    isRunning,
    selectedSubject,
    timerMode,
    pomodoroPhase,
  ]);

  useEffect(() => {
    if (!isMinimalFocus) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMinimalFocus(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isMinimalFocus]);

  useEffect(() => {
    let active = true;
    const detectPip = async () => {
      await Promise.resolve();
      if (!active || typeof window === "undefined") return;
      if (!isAndroidNative() && "documentPictureInPicture" in window) {
        setPipSupported(true);
      }
    };
    void detectPip();
    return () => {
      active = false;
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        pipWindowRef.current.close();
      }
    };
  }, []);

  const timerShortcutsRef = useRef({
    isRunning: false,
    isOnTrackedBreak: false,
    hasSubject: false,
    start: () => {},
    pause: () => {},
    endBreakAndResume: () => {},
    toggleFocus: () => {},
    togglePip: () => {},
    finish: () => {},
    canFinish: false,
  });

  const syncPipDom = useCallback(
    (
      pipWin: Window,
      clockText: string,
      running: boolean,
      subj: string,
      dotColor: string,
      canSave: boolean
    ) => {
      const doc = pipWin.document;
      const clockEl = doc.getElementById("st-pip-clock");
      const subjEl = doc.getElementById("st-pip-subject");
      const dotEl = doc.getElementById("st-pip-dot");
      const toggleBtn = doc.getElementById(
        "st-pip-toggle"
      ) as HTMLButtonElement | null;
      const finishBtn = doc.getElementById(
        "st-pip-finish"
      ) as HTMLButtonElement | null;

      if (clockEl) clockEl.textContent = clockText;
      if (subjEl) subjEl.textContent = subj;
      if (dotEl) dotEl.style.backgroundColor = dotColor;
      if (toggleBtn) toggleBtn.textContent = running ? "Pause" : "Start";
      if (finishBtn) finishBtn.disabled = !canSave;
    },
    []
  );

  const togglePipWindow = useCallback(async () => {
    if (typeof window === "undefined") return;
    const pipApi = (
      window as unknown as {
        documentPictureInPicture?: DocumentPictureInPictureApi;
      }
    ).documentPictureInPicture;
    if (!pipApi) return;

    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.close();
      pipWindowRef.current = null;
      setIsPipOpen(false);
      return;
    }

    try {
      const pipWin = await pipApi.requestWindow({ width: 296, height: 156 });
      pipWindowRef.current = pipWin;
      setIsPipOpen(true);

      const doc = pipWin.document;
      doc.title = "StudyTracker Mini Timer";
      doc.body.style.margin = "0";
      doc.body.style.padding = "14px";
      doc.body.style.background = "#09090b";
      doc.body.style.color = "#f4f4f5";
      doc.body.style.fontFamily =
        "system-ui, -apple-system, BlinkMacSystemFont, sans-serif";
      doc.body.style.display = "flex";
      doc.body.style.flexDirection = "column";
      doc.body.style.justifyContent = "space-between";
      doc.body.style.height = "100vh";
      doc.body.style.boxSizing = "border-box";

      doc.body.innerHTML = `
        <div style="display:flex;align-items:center;gap:8px;min-width:0;">
          <span id="st-pip-dot" style="width:9px;height:9px;border-radius:999px;flex-shrink:0;background:#10b981;"></span>
          <span id="st-pip-subject" style="font-size:12px;font-weight:600;color:#e4e4e7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Study</span>
        </div>
        <div id="st-pip-clock" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:34px;font-weight:700;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;color:#ffffff;">00:00</div>
        <div style="display:flex;gap:8px;">
          <button id="st-pip-toggle" style="flex:1;height:32px;border-radius:10px;border:none;background:#ffffff;color:#09090b;font-size:12px;font-weight:700;cursor:pointer;">Start</button>
          <button id="st-pip-finish" style="height:32px;padding:0 12px;border-radius:10px;border:1px solid rgba(255,255,255,0.2);background:transparent;color:#f4f4f5;font-size:12px;font-weight:600;cursor:pointer;">Finish</button>
        </div>
      `;

      doc.getElementById("st-pip-toggle")?.addEventListener("click", () => {
        if (timerShortcutsRef.current.isOnTrackedBreak) {
          timerShortcutsRef.current.endBreakAndResume();
        } else if (timerShortcutsRef.current.isRunning) {
          timerShortcutsRef.current.pause();
        } else {
          timerShortcutsRef.current.start();
        }
      });
      doc.getElementById("st-pip-finish")?.addEventListener("click", () => {
        timerShortcutsRef.current.finish();
      });
      pipWin.addEventListener("pagehide", () => {
        pipWindowRef.current = null;
        setIsPipOpen(false);
      });

      syncPipDom(
        pipWin,
        formatTime(displaySeconds),
        isRunning,
        timerMode === "pomodoro" && pomodoroPhase === "break"
          ? "Break"
          : selectedSubject || "Study",
        selectedColor,
        seconds > 0 && Boolean(selectedSubject) && !isSaving
      );
    } catch {
      setIsPipOpen(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    timerShortcutsRef.current = {
      isRunning,
      isOnTrackedBreak: activeBreakStartedAtMs !== null,
      hasSubject: Boolean(selectedSubject) || (timerMode === "pomodoro" && pomodoroPhase === "break"),
      start: startTimer,
      pause: pauseTimer,
      endBreakAndResume: () => endTrackedBreak(true),
      toggleFocus: () => setIsMinimalFocus((prev) => !prev),
      togglePip: () => {
        void togglePipWindow();
      },
      finish: () => {
        void finishSession();
      },
      canFinish:
        seconds > 0 &&
        Boolean(selectedSubject) &&
        !isSaving &&
        !(timerMode === "pomodoro" && pomodoroPhase === "break"),
    };

    const pipWin = pipWindowRef.current;
    if (pipWin && !pipWin.closed) {
      syncPipDom(
        pipWin,
        formatTime(displaySeconds),
        isRunning,
        timerMode === "pomodoro" && pomodoroPhase === "break"
          ? "Break"
          : selectedSubject || "Study",
        selectedColor,
        seconds > 0 && Boolean(selectedSubject) && !isSaving
      );
    }
  });

  useEffect(() => {
    const handleGlobalShortcuts = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === "Space") {
        event.preventDefault();
        if (timerShortcutsRef.current.isOnTrackedBreak) {
          timerShortcutsRef.current.endBreakAndResume();
        } else if (timerShortcutsRef.current.isRunning) {
          timerShortcutsRef.current.pause();
        } else if (timerShortcutsRef.current.hasSubject) {
          timerShortcutsRef.current.start();
        }
      } else if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        timerShortcutsRef.current.toggleFocus();
      } else if (event.key.toLowerCase() === "p" && pipSupported) {
        event.preventDefault();
        timerShortcutsRef.current.togglePip();
      }
    };

    window.addEventListener("keydown", handleGlobalShortcuts);
    return () => window.removeEventListener("keydown", handleGlobalShortcuts);
  }, [pipSupported]);

  useEffect(() => {
    const syncLocalQueues = () => {
      setExamSyllabi(loadAllExamSyllabi(currentUserId));
      setDueReviews(getDueReviewItems(currentUserId));
    };
    window.addEventListener(EXAM_SYLLABUS_UPDATED_EVENT, syncLocalQueues);
    window.addEventListener(REVIEW_QUEUE_UPDATED_EVENT, syncLocalQueues);
    return () => {
      window.removeEventListener(EXAM_SYLLABUS_UPDATED_EVENT, syncLocalQueues);
      window.removeEventListener(REVIEW_QUEUE_UPDATED_EVENT, syncLocalQueues);
    };
  }, [currentUserId]);

  // Desktop AFK / Idle Detection for Stopwatch (prompts to keep or trim >=15m idle)
  useEffect(() => {
    if (
      timerMode !== "stopwatch" ||
      startedAt === null ||
      isAndroidNative() ||
      idlePrompt !== null
    ) {
      return;
    }

    lastActivityAtRef.current = Date.now();
    let lastTouchWrite = 0;

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastTouchWrite >= 10000) {
        lastTouchWrite = now;
        lastActivityAtRef.current = now;
      }
    };

    const events = [
      "mousemove",
      "keydown",
      "pointerdown",
      "scroll",
      "wheel",
    ] as const;
    events.forEach((evt) =>
      window.addEventListener(evt, recordActivity, { passive: true })
    );

    const idleInterval = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      const idleMs = Date.now() - lastActivityAtRef.current;
      if (idleMs >= 15 * 60 * 1000) {
        triggerHaptic("warning");
        setIdlePrompt({ idleSeconds: Math.floor(idleMs / 1000) });
      }
    }, 30000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      window.clearInterval(idleInterval);
    };
  }, [timerMode, startedAt, idlePrompt]);

  const handleTrimIdleTime = () => {
    if (!idlePrompt) return;
    const now = Date.now();
    const currentTotalMs =
      accumulatedMs + (startedAt !== null ? Math.max(0, now - startedAt) : 0);
    const trimMs = Math.min(
      idlePrompt.idleSeconds * 1000,
      Math.max(0, currentTotalMs - 60000)
    );
    const trimmedTotal = Math.max(0, currentTotalMs - trimMs);
    const workingSegs = [...studySegmentsRef.current];
    if (startedAt !== null && now > startedAt) {
      workingSegs.push({ startMs: startedAt, endMs: now });
    }
    const nextSegs = trimStudySegmentsTail(workingSegs, trimMs);
    studySegmentsRef.current = nextSegs;
    setStudySegments(nextSegs);
    setAccumulatedMs(trimmedTotal);
    setStartedAt(startedAt !== null ? now : null);
    setSeconds(Math.floor(trimmedTotal / 1000));
    lastActivityAtRef.current = now;
    lastCheckInAtRef.current = now;
    setLastCheckInAt(now);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    setIdlePrompt(null);
    triggerHaptic("success");
    toast.success(
      "Idle time trimmed",
      `Removed ${Math.round(trimMs / 60000)}m of inactive time.`
    );
  };

  const nextExamChapterMatch = (() => {
    if (!selectedSubject || exams.length === 0) return null;
    for (const ex of exams) {
      if (ex.subject && ex.subject !== selectedSubject) continue;
      if (getExamDaysRemaining(ex.exam_date) < 0) continue;
      const list = examSyllabi[String(ex.id)];
      if (!list || list.length === 0) continue;
      const next = list.find((item) => !item.done);
      if (next) {
        return {
          exam: ex,
          chapter: next,
          doneCount: list.filter((i) => i.done).length,
          totalCount: list.length,
        };
      }
    }
    return null;
  })();

  const handleApplyStudyPreset = (item: StudyPreset) => {
    if (hasSessionProgress) return;
    triggerHaptic("light");
    setPomodoroPhase("focus");
    setTimerMode(item.timerMode);
    if (item.timerMode === "pomodoro") {
      setFocusMinutes(item.focusMinutes);
      setBreakMinutes(item.breakMinutes);
      if (item.focusMinutes === 25 && item.breakMinutes === 5) {
        setPreset("25-5");
      } else if (item.focusMinutes === 50 && item.breakMinutes === 10) {
        setPreset("50-10");
      } else {
        setPreset("custom");
      }
    }
    if (item.subject && subjects.includes(item.subject)) {
      selectSubjectAndRemember(item.subject);
    }
    setStatusBanner(`Preset "${item.name}" applied`);
  };

  const handleSaveCurrentPreset = () => {
    if (hasSessionProgress) return;
    const presetMode: "stopwatch" | "pomodoro" =
      timerMode === "pomodoro" ? "pomodoro" : "stopwatch";
    const defaultLabel =
      presetMode === "pomodoro"
        ? `${selectedSubject ? `${selectedSubject} ` : ""}${focusMinutes}/${breakMinutes}`
        : `${selectedSubject || "Flow"} Stopwatch`;
    const nextList = saveCustomStudyPreset(currentUserId, {
      name: defaultLabel.slice(0, 28),
      emoji: presetMode === "pomodoro" ? "🍅" : "⚡",
      timerMode: presetMode,
      focusMinutes,
      breakMinutes,
      subject: selectedSubject || null,
    });
    setStudyPresets(nextList);
    triggerHaptic("success");
    toast.success("Study preset pinned!", defaultLabel);
  };

  const handleDeleteStudyPreset = (id: string) => {
    const nextList = deleteCustomStudyPreset(currentUserId, id);
    setStudyPresets(nextList);
  };

  const toggleTodoDrawer = () => {
    setIsTodoOpen((prev) => {
      const next = !prev;
      if (next && tasks.length === 0) {
        setTimeout(() => {
          newTaskInputRef.current?.focus();
        }, 0);
      }
      return next;
    });
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    const text = newTaskText.trim().slice(0, 140);
    if (!text) return;

    const newTask: StudyTask = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      text,
      done: false,
    };

    const prevTasks = tasksRef.current;
    const nextTasks = [...prevTasks, newTask].slice(-MAX_SYNCED_TASKS);
    const currentActive =
      prevTasks.find((t) => t.id === activeTaskIdRef.current && !t.done) ??
      prevTasks.find((t) => !t.done) ??
      null;
    const nextActiveId = currentActive ? currentActive.id : newTask.id;

    applyTaskState(nextTasks, nextActiveId);
    setNewTaskText("");
    newTaskInputRef.current?.focus();
  };

  const toggleTaskDone = (taskId: string) => {
    const prevTasks = tasksRef.current;
    const target = prevTasks.find((t) => t.id === taskId);
    if (!target) return;

    const currentActive =
      prevTasks.find((t) => t.id === activeTaskIdRef.current && !t.done) ??
      prevTasks.find((t) => !t.done) ??
      null;
    const willMarkDone = !target.done;
    const nextTasks = prevTasks.map((task) =>
      task.id === taskId ? { ...task, done: !task.done } : task
    );

    applyTaskState(nextTasks, activeTaskIdRef.current);

    if (willMarkDone && currentActive?.id === taskId) {
      toast.success("Task completed!", target.text);
    }
  };

  const selectActiveTask = (taskId: string) => {
    const nextTasks = tasksRef.current.map((task) =>
      task.id === taskId && task.done ? { ...task, done: false } : task
    );
    applyTaskState(nextTasks, taskId);
    setIsTodoOpen(false);
  };

  const deleteTask = (taskId: string) => {
    const nextTasks = tasksRef.current.filter((task) => task.id !== taskId);
    const nextActiveId =
      activeTaskIdRef.current === taskId ? null : activeTaskIdRef.current;
    applyTaskState(nextTasks, nextActiveId);
  };

  const clearCompletedTasks = () => {
    const nextTasks = tasksRef.current.filter((task) => !task.done);
    applyTaskState(nextTasks, activeTaskIdRef.current);
  };

  const enterMinimalFocus = () => {
    setStatusBanner("");
    setIsMinimalFocus(true);
  };

  const handleStillStudyingCheckIn = () => {
    const now = getNowMs();
    lastCheckInAtRef.current = now;
    lastActivityAtRef.current = now;
    setLastCheckInAt(now);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    triggerHaptic("success");
    toast.success(
      "Check-in confirmed!",
      "Timer stays active for another 3 hours."
    );
  };

  const applySessionGuardChoice = (saveImmediately: boolean) => {
    if (!sessionGuardModal) return;
    const now = getNowMs();
    const keepSeconds = Math.min(
      sessionGuardModal.rawTotalSeconds,
      Math.max(
        60,
        Math.min(12, Math.max(0, Math.floor(guardKeepHours))) * 3600 +
          Math.min(59, Math.max(0, Math.floor(guardKeepMinutes))) * 60
      )
    );
    const { nextAccumulatedMs, nextSeconds, nextSegments } =
      computeTrimmedSessionState({
        accumulatedMs,
        startedAt,
        segments: studySegmentsRef.current,
        keepSeconds,
        nowMs: now,
      });

    studySegmentsRef.current = nextSegments;
    setStudySegments(nextSegments);
    setAccumulatedMs(nextAccumulatedMs);
    startedAtRef.current = null;
    setStartedAt(null);
    setSeconds(nextSeconds);
    lastCheckInAtRef.current = null;
    setLastCheckInAt(null);
    setCheckInSecondsLeft(null);
    checkInCueShownRef.current = false;
    pomodoroTargetChimedRef.current =
      timerMode === "pomodoro" &&
      pomodoroPhase === "focus" &&
      nextSeconds >= targetPomodoroSeconds;
    setSessionGuardModal(null);

    if (saveImmediately) {
      void finishSession({
        skipLongConfirm: true,
        overrideSeconds: nextSeconds,
        overrideSegments: nextSegments,
      });
    } else {
      triggerHaptic("light");
      toast.info(
        "Session adjusted",
        `Updated elapsed time to ${formatReportDuration(nextSeconds)}.`
      );
    }
  };

  const sessionGuardPresets = sessionGuardModal
    ? [
        { label: "30m", secs: 30 * 60 },
        { label: "1h", secs: 60 * 60 },
        { label: "1.5h", secs: 90 * 60 },
        { label: "2h", secs: 2 * 3600 },
        { label: "3h", secs: 3 * 3600 },
        ...(sessionGuardModal.rawTotalSeconds >= 4 * 3600
          ? [{ label: "4h", secs: 4 * 3600 }]
          : []),
      ].filter((opt) => opt.secs <= sessionGuardModal.rawTotalSeconds)
    : [];

  const sessionGuardModalMarkup = sessionGuardModal ? (
    <div
      onClick={() => setSessionGuardModal(null)}
      className="fixed inset-0 z-[76] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-amber-400/25 bg-[#111114] p-5 shadow-2xl"
      >
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          {sessionGuardModal.reason === "auto_paused"
            ? "Forgotten Timer Guard"
            : "Confirm Long Session"}
        </p>
        <h3 className="mt-1 text-base font-bold text-white">
          {sessionGuardModal.reason === "auto_paused"
            ? "Timer auto-paused at 3h unattended"
            : `Save ${formatReportDuration(sessionGuardModal.rawTotalSeconds)} session?`}
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-white/60">
          {sessionGuardModal.reason === "auto_paused"
            ? `Elapsed time reached ${formatReportDuration(sessionGuardModal.rawTotalSeconds)} on ${selectedSubject || "Study"} without check-in. Choose how much actual study time to keep so your stats stay accurate.`
            : `Double-checking that ${formatReportDuration(sessionGuardModal.rawTotalSeconds)} on ${selectedSubject || "Study"} is real focus time before saving.`}
        </p>

        {sessionGuardPresets.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {sessionGuardPresets.map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  setGuardKeepHours(Math.floor(opt.secs / 3600));
                  setGuardKeepMinutes(Math.floor((opt.secs % 3600) / 60));
                }}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  guardKeepHours * 3600 + guardKeepMinutes * 60 === opt.secs
                    ? "border-amber-300/60 bg-amber-400/20 text-amber-200"
                    : "border-white/12 bg-[#09090b] text-white/70 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-medium uppercase text-white/45">
              Keep Hours
            </label>
            <input
              type="number"
              min={0}
              max={12}
              value={guardKeepHours}
              onChange={(e) =>
                setGuardKeepHours(
                  Math.min(12, Math.max(0, Number(e.target.value) || 0))
                )
              }
              className="h-9 w-full rounded-xl border border-white/12 bg-[#09090b] px-3 text-sm tabular-nums text-white outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-medium uppercase text-white/45">
              Keep Minutes
            </label>
            <input
              type="number"
              min={0}
              max={59}
              value={guardKeepMinutes}
              onChange={(e) =>
                setGuardKeepMinutes(
                  Math.min(59, Math.max(0, Number(e.target.value) || 0))
                )
              }
              className="h-9 w-full rounded-xl border border-white/12 bg-[#09090b] px-3 text-sm tabular-nums text-white outline-none"
            />
          </div>
        </div>

        <div className="mt-4 space-y-2">
          <button
            type="button"
            onClick={() => applySessionGuardChoice(true)}
            disabled={guardKeepHours === 0 && guardKeepMinutes === 0}
            className="h-10 w-full rounded-xl bg-white text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-40"
          >
            Save{" "}
            {formatReportDuration(
              Math.min(
                sessionGuardModal.rawTotalSeconds,
                Math.max(60, guardKeepHours * 3600 + guardKeepMinutes * 60)
              )
            )}
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => applySessionGuardChoice(false)}
              disabled={guardKeepHours === 0 && guardKeepMinutes === 0}
              className="h-9 rounded-xl border border-white/12 text-xs font-medium text-white/80 hover:bg-white/5 disabled:opacity-40"
            >
              Adjust Only
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("light");
                resetTimer();
                toast.info("Session discarded", "Elapsed time was cleared.");
              }}
              className="h-9 rounded-xl border border-rose-500/25 bg-rose-500/10 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
            >
              Discard All
            </button>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  const checkInBannerMarkup =
    checkInSecondsLeft !== null && startedAt !== null && timerMode !== "pomodoro" ? (
      <div className="mx-auto mb-3 flex max-w-lg items-center justify-between gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.08] px-3 py-2 text-xs">
        <span className="min-w-0 truncate text-[11px] font-medium text-amber-200">
          ⏳ Still studying? Auto-pauses in{" "}
          <strong className="font-mono">
            {Math.max(1, Math.ceil(checkInSecondsLeft / 60))}m
          </strong>
        </span>
        <button
          type="button"
          onClick={handleStillStudyingCheckIn}
          className="h-7 shrink-0 rounded-full bg-amber-300 px-3 text-[11px] font-semibold text-black transition hover:bg-amber-200"
        >
          ✓ Still Here
        </button>
      </div>
    ) : null;

  const isBreakPhase = timerMode === "pomodoro" && pomodoroPhase === "break";
  const isOnTrackedBreak = activeBreakStartedAtMs !== null;
  const breakSummary = getBreakSummary(breakMap);
  const todayBreakSeconds =
    breakSummary.todaySeconds +
    (isOnTrackedBreak ? activeBreakElapsedSeconds : 0);
  const todayStudyTotalSeconds = todayPriorSeconds + activeStudySeconds;

  useEffect(() => {
    if (!hasHydrated || !isRunning || todayStudyTotalSeconds <= 0) return;
    const rewards = loadStudyRewardsState(currentUserIdRef.current).rewards;
    for (const reward of rewards) {
      const targetSecs = Math.max(60, reward.targetMinutes * 60);
      const celebKey = `${todayDayKey}:${reward.id}`;
      if (
        todayStudyTotalSeconds >= targetSecs &&
        !celebratedRewardKeysRef.current.has(celebKey)
      ) {
        celebratedRewardKeysRef.current.add(celebKey);
        playSubtleCue("goal");
        triggerHaptic("success");
        toast.success(
          `${reward.emoji} Reward unlocked: ${reward.title}`,
          `You hit ${formatReportDuration(targetSecs)} studied today!`
        );
      }
    }
  }, [hasHydrated, isRunning, todayDayKey, todayStudyTotalSeconds, toast]);
  const liveCurrentBlockSeconds = Math.floor(
    (currentBlockAccumulatedMs +
      (currentBlockStartedAtMs !== null
        ? Math.max(0, seconds * 1000 - accumulatedMs)
        : 0)) /
      1000
  );
  const liveFocusSummary = computeDailyWeightedFocusSummary({
    priorSessionBlocksSeconds:
      todayPriorSeconds > 0 ? [todayPriorSeconds] : [],
    completedSessionBlocksSeconds: completedFocusBlocksSec,
    currentBlockSeconds:
      liveCurrentBlockSeconds > 0
        ? liveCurrentBlockSeconds
        : !isBreakPhase
          ? seconds
          : 0,
    earlySwitches: earlySwitchesCount,
    plannedBreaks: plannedBreaksCount,
  });
  const isDeepFlowActive =
    isRunning && !isBreakPhase && liveFocusSummary.currentZone === "deep_flow";

  const resetConfirmModal = isResetConfirmOpen ? (
    <div
      onClick={() => setIsResetConfirmOpen(false)}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-timer-confirm-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#111113] p-5 text-left shadow-2xl"
      >
        <h2
          id="reset-timer-confirm-title"
          className="text-base font-semibold text-white"
        >
          Reset timer?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-white/65">
          {isBreakPhase ? (
            "This will reset your current break timer back to the start."
          ) : seconds > 0 ? (
            <>
              You&apos;ll lose{" "}
              <span className="font-mono font-semibold text-white tabular-nums">
                {formatTime(seconds)}
              </span>{" "}
              of unsaved progress
              {selectedSubject ? (
                <>
                  {" "}
                  in <span className="font-medium text-white">{selectedSubject}</span>
                </>
              ) : null}
              . This cannot be undone.
            </>
          ) : (
            "This will stop and reset your current study session."
          )}
        </p>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => setIsResetConfirmOpen(false)}
            className="h-9 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-semibold text-white transition hover:bg-white/10 sm:text-sm"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmResetTimer}
            className="h-9 rounded-xl bg-red-500 px-4 text-xs font-semibold text-white transition hover:bg-red-400 sm:text-sm"
          >
            Reset timer
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Distraction-free Minimal Focus Mode
  if (isMinimalFocus) {
    if (deskClockMode) {
      return (
        <main className="st-keep-dark fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#000000] px-5 text-center">
          <button
            type="button"
            onClick={() => setDeskClockMode(false)}
            className="fixed right-5 top-[max(1.25rem,env(safe-area-inset-top))] rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/60 transition hover:border-white/30 hover:text-white"
          >
            Show Controls
          </button>
          <p className="text-xs font-medium uppercase tracking-[0.22em] text-white/40">
            {isOnTrackedBreak ? "☕ On Break" : selectedSubject || "Deep Focus"}
          </p>
          <p
            className={`mt-4 font-mono text-6xl font-bold tracking-tight tabular-nums sm:text-8xl ${
              isOnTrackedBreak ? "text-teal-300" : "text-white"
            }`}
          >
            {formatTime(
              isOnTrackedBreak ? activeBreakElapsedSeconds : displaySeconds
            )}
          </p>
          {!isOnTrackedBreak && (
            <div className="mt-6 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${
                    timerMode === "pomodoro"
                      ? pomodoroProgressPercent
                      : timerMode === "target"
                        ? targetProgressPercent
                        : hasSubjectGoal
                          ? subjectGoalProgressPercent
                          : dailyGoalProgressPercent
                  }%`,
                  backgroundColor: selectedColor,
                }}
              />
            </div>
          )}
          <p className="mt-4 text-[11px] text-white/35">
            {isOnTrackedBreak
              ? "Tracking break time separately · Tap Show Controls to resume"
              : isRunning
                ? "Screen Wake Lock active · Studying"
                : "Paused"}
          </p>
        </main>
      );
    }

    return (
      <main className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#09090b] px-5">
        <AmbientBackground embedded />
        <div className="fixed right-5 top-[max(1.25rem,env(safe-area-inset-top))] z-20 flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={!allNotificationsMuted}
            onClick={() => {
              triggerHaptic("light");
              toggleAllNotificationsMuted();
            }}
            aria-label={
              allNotificationsMuted
                ? "Turn on all notifications"
                : "Turn off all notifications"
            }
            className={`rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
              allNotificationsMuted
                ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                : "border-white/15 text-white/70 hover:border-white/30 hover:text-white"
            }`}
          >
            {allNotificationsMuted ? "🔕 Notifs Off" : "🔔 Notifs On"}
          </button>
          <button
            type="button"
            onClick={() => setDeskClockMode(true)}
            className="rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/70 transition hover:border-white/30 hover:text-white"
          >
            🕰 Zen Clock
          </button>
          <button
            type="button"
            onClick={() => setIsMinimalFocus(false)}
            className="rounded-full border border-white/15 px-3.5 py-1.5 text-xs font-medium text-white/60 transition hover:border-white/30 hover:text-white"
          >
            Exit Focus
          </button>
        </div>

        <div className="relative z-10 w-full max-w-md text-center">
          {hasSessionProgress ? (
            <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#111113] px-3.5 py-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: selectedColor }}
              />
              <span className="text-xs font-medium text-white/80">
                {selectedSubject || "Study"}
              </span>
            </div>
          ) : (
            <div className="relative mx-auto inline-flex h-10 min-w-[200px] max-w-[260px] items-center rounded-full border border-white/12 bg-[#111113] px-4 transition hover:border-white/25">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: selectedColor,
                  boxShadow: selectedSubject
                    ? `0 0 8px ${selectedColor}66`
                    : undefined,
                }}
              />
              <span className="mx-2.5 flex-1 truncate text-left text-sm font-medium text-white/90">
                {selectedSubject || "No subjects yet"}
              </span>
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="h-4 w-4 shrink-0 text-white/45"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
              <select
                value={selectedSubject}
                onChange={(e) => {
                  const nextSubject = e.target.value;
                  setSelectedSubject(nextSubject);
                  if (hasSessionProgress) {
                    pushTimerTransition({ selectedSubject: nextSubject });
                  }
                }}
                disabled={subjects.length === 0}
                aria-label="Subject"
                className="absolute inset-0 h-full w-full cursor-pointer rounded-full bg-[#111113] text-white opacity-0 disabled:cursor-not-allowed"
              >
                {subjects.length === 0 ? (
                  <option value="" className="bg-[#111113] text-white">
                    No subjects yet
                  </option>
                ) : (
                  subjects.map((subject) => (
                    <option
                      key={subject}
                      value={subject}
                      className="bg-[#111113] text-white"
                    >
                      {todayFocusSet.has(subject) ? `${subject} · Today` : subject}
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {activeTask && (
            <div className="mt-4 flex justify-center">
              <div className="inline-flex max-w-xs items-center gap-2 rounded-full border border-white/10 bg-[#111113] px-3.5 py-1.5">
                <button
                  type="button"
                  onClick={() => toggleTaskDone(activeTask.id)}
                  aria-label="Complete current task"
                  className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/40 transition hover:border-emerald-400 hover:bg-emerald-400/20"
                />
                <span className="truncate text-xs font-medium text-white/85">
                  {activeTask.text}
                </span>
              </div>
            </div>
          )}

          {isOnTrackedBreak ? (
            <div className="mt-10 sm:mt-14">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/35 bg-blue-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                ☕ On Break &middot; Tracked
              </span>
              <p className="mt-5 font-mono text-5xl font-bold tracking-tight text-blue-300 tabular-nums sm:text-7xl">
                {formatTime(activeBreakElapsedSeconds)}
              </p>
              <p className="mx-auto mt-4 max-w-sm rounded-xl border border-blue-400/20 bg-blue-500/[0.07] px-3.5 py-2 text-xs text-blue-100/85">
                🌿 {MICRO_BREAK_TIPS[completedPomodoros % MICRO_BREAK_TIPS.length]}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {breakAlarm ? (
                  <button
                    type="button"
                    onClick={() => cancelBreakAlarm({ skipBreakCleanup: true })}
                    className="rounded-full border border-blue-400/35 bg-blue-500/15 px-3 py-1 text-[11px] font-medium text-blue-200 hover:bg-blue-500/25"
                  >
                    🔔 Cancel {breakAlarm.durationMinutes}m Alarm
                  </button>
                ) : (
                  [5, 10, 15].map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() =>
                        startBreakAlarm({
                          durationMinutes: mins,
                          subject: selectedSubject || "Study",
                          subjectColor: selectedColor,
                        })
                      }
                      className="rounded-full border border-white/15 bg-[#111113] px-3 py-1 text-[11px] font-medium text-white/75 transition hover:border-blue-400/40 hover:text-blue-200"
                    >
                      🔔 {mins}m Alarm
                    </button>
                  ))
                )}
              </div>
              <div className="mx-auto mt-8 grid max-w-sm grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => endTrackedBreak(false)}
                  className="h-11 rounded-xl border border-white/15 text-xs font-semibold text-white/85 transition hover:bg-white/5 sm:text-sm"
                >
                  End Break
                </button>
                <button
                  type="button"
                  disabled={!selectedSubject}
                  onClick={() => endTrackedBreak(true)}
                  className="h-11 rounded-xl bg-blue-400 text-xs font-semibold text-black transition hover:bg-blue-300 disabled:opacity-40 sm:text-sm"
                >
                  {activeBreakAutoResume
                    ? "▶ Resume Studying"
                    : "▶ Back to Studying"}
                </button>
              </div>
            </div>
          ) : (
            <>
              {timerMode === "pomodoro" && (
                <p
                  className={`mt-8 text-xs font-semibold uppercase tracking-widest ${
                    isBreakPhase
                      ? "text-blue-400"
                      : isPomodoroFocusDone
                        ? "text-emerald-300"
                        : "text-white/50"
                  }`}
                >
                  {isBreakPhase
                    ? `Pomodoro Break · ${breakMinutes}m`
                    : isPomodoroFocusDone
                      ? `Pomodoro ${focusMinutes}m Done · Extra Time`
                      : `Pomodoro · ${focusMinutes}m${
                          completedPomodoros > 0 ? ` · ${completedPomodoros} 🍅` : ""
                        }`}
                </p>
              )}
              <p
                className={`${
                  timerMode === "pomodoro" ? "mt-3" : "mt-10 sm:mt-14"
                } font-mono text-5xl font-bold tracking-tight tabular-nums sm:text-7xl ${
                  isPomodoroFocusDone ? "text-emerald-300" : ""
                }`}
              >
                {isPomodoroFocusDone && activeDirection === "count_down"
                  ? `+${formatTime(displaySeconds)}`
                  : formatTime(displaySeconds)}
              </p>

          <div className="mb-8 mt-4 flex flex-col items-center gap-2 sm:mb-10">
            <div className="inline-flex rounded-full border border-white/10 bg-[#111113] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => handleChangeTimerDirection("count_up")}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  activeDirection === "count_up"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                0 &rarr; Goal
              </button>
              <button
                type="button"
                onClick={() => handleChangeTimerDirection("count_down")}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  activeDirection === "count_down"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Goal &rarr; 0
              </button>
            </div>

            {activeDirection === "count_down" && activeOverGoalSeconds > 0 && (
              <p className="font-mono text-xs font-medium text-emerald-300 tabular-nums">
                +{formatTime(activeOverGoalSeconds)} over goal 🎉
              </p>
            )}

            {activeDirection === "count_down" && (
              <div className="mx-auto mt-1.5 w-full max-w-sm space-y-2 rounded-2xl border border-white/10 bg-[#111113]/90 px-3.5 py-2.5 text-left">
                {timerMode === "pomodoro" ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="truncate font-medium text-white/80">
                        {isBreakPhase ? "Break Session" : "Session Goal"}
                      </span>
                      <span className="shrink-0 font-mono text-white/55">
                        {formatTime(seconds)} / {formatTime(targetPomodoroSeconds)}
                      </span>
                    </div>
                    {hasSubjectGoal && !isBreakPhase && (
                      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                        <span className="truncate text-white/55">
                          {selectedSubject}
                        </span>
                        <span className="shrink-0 font-mono text-white/65">
                          {isSubjectGoalReached
                            ? "Goal met 🎉"
                            : `${formatTime(subjectCountdownSeconds)} left`}
                        </span>
                      </div>
                    )}
                  </>
                ) : hasSubjectGoal ? (
                  <>
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="truncate font-medium text-white/85">
                        {selectedSubject}
                      </span>
                      <span className="shrink-0 font-mono text-white/60">
                        {isSubjectGoalReached
                          ? "Complete 🎉"
                          : `${formatTime(subjectCountdownSeconds)} left`}{" "}
                        · {formatReportDuration(subjectGoalSeconds)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                      <span className="text-white/50">Session elapsed</span>
                      <span className="font-mono text-white/75">
                        {formatTime(seconds)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="font-medium text-white/80">
                      Current Session
                    </span>
                    <span className="font-mono text-white/65">
                      {formatTime(seconds)}
                    </span>
                  </div>
                )}

                <div className="border-t border-white/10 pt-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                    <span className="min-w-0 truncate whitespace-nowrap text-white/55">
                      Day Goal · {formatReportDuration(dailyGoalSeconds)}
                    </span>
                    <span
                      className={`shrink-0 whitespace-nowrap font-mono font-medium ${
                        isDailyGoalReached
                          ? "text-emerald-300"
                          : "text-white/80"
                      }`}
                    >
                      {isDailyGoalReached
                        ? dailyGoalOverSeconds > 0
                          ? `+${formatTime(dailyGoalOverSeconds)}`
                          : "Goal met"
                        : `${formatTime(dailyGoalCountdownSeconds)} left`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${dailyGoalProgressPercent}%`,
                        backgroundColor: isDailyGoalReached
                          ? "#34d399"
                          : selectedColor,
                      }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {checkInBannerMarkup}

          {isPomodoroFocusDone && (
            <div className="mx-auto mb-3 flex max-w-sm items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] px-3.5 py-2.5 text-left">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-emerald-200">
                  🍅 {focusMinutes}m target done
                </p>
                <p className="truncate text-[11px] text-emerald-200/70 tabular-nums">
                  Extra time running · Total{" "}
                  <span className="font-mono font-semibold text-white">
                    {formatTime(seconds)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void launchPomodoroBreak()}
                disabled={isSaving}
                className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-blue-400/40 bg-blue-500/20 px-3.5 py-1.5 text-xs font-semibold text-blue-100 transition hover:bg-blue-500/30 disabled:opacity-40"
              >
                ☕ {breakMinutes}m Break
              </button>
            </div>
          )}

          <div className="mx-auto grid max-w-sm grid-cols-[1fr_1.35fr_1fr] gap-2.5">
            <button
              type="button"
              onClick={requestResetTimer}
              className="h-11 rounded-xl border border-white/15 text-xs font-semibold text-white/80 transition hover:bg-white/5 sm:text-sm"
            >
              Reset
            </button>

            {!isRunning ? (
              <button
                onClick={startTimer}
                disabled={!isBreakPhase && !selectedSubject}
                className={`h-11 rounded-xl text-sm font-semibold text-black transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  isBreakPhase
                    ? "bg-blue-400 hover:bg-blue-300"
                    : "bg-white hover:bg-white/90"
                }`}
              >
                {seconds > 0
                  ? "Resume"
                  : isBreakPhase
                    ? "Start Break"
                    : "Start"}
              </button>
            ) : (
              <button
                onClick={pauseTimer}
                className="h-11 rounded-xl bg-white text-sm font-semibold text-black transition hover:bg-white/90"
              >
                Pause
              </button>
            )}

              {isBreakPhase ? (
                <button
                  onClick={skipBreak}
                  className="h-11 rounded-xl border border-white/15 text-xs font-semibold text-white/85 transition hover:bg-white/5 sm:text-sm"
                >
                  Skip
                </button>
              ) : (
                <button
                  onClick={() => void finishSession()}
                  disabled={seconds === 0 || !selectedSubject || isSaving}
                  className={`h-11 rounded-xl border text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 sm:text-sm ${
                    isPomodoroFocusDone
                      ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                      : "border-white/15 text-white/90 hover:bg-white/5"
                  }`}
                >
                  {isSaving ? "..." : "Finish"}
                </button>
              )}
            </div>
            <TimerFocusStrip
              studiedSecondsToday={todayStudyTotalSeconds}
              breakSecondsToday={todayBreakSeconds}
              focusSummary={liveFocusSummary}
              deepFocusEnabled={deepFocusEnabled}
              isBreakPhase={isBreakPhase}
              compact
              onTakeBreak={() => startTrackedBreak()}
              onToggleDeepFocus={toggleDeepFocus}
            />
            {canUseFlipToFocus && (
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  aria-pressed={flipToFocusEnabled}
                  onClick={() => {
                    const next = !flipToFocusEnabled;
                    saveFlipToFocusEnabled(next);
                    setFlipToFocusEnabled(next);
                    toast.info(
                      next ? "📱 Flip-to-Focus enabled" : "Flip-to-Focus disabled",
                      next
                        ? "Place your phone face-down to auto-start studying."
                        : "Sensor listener stopped."
                    );
                  }}
                  className={`inline-flex h-7 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition ${
                    flipToFocusEnabled
                      ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                      : "border-white/10 bg-white/[0.03] text-white/55 hover:border-white/25 hover:text-white/85"
                  }`}
                >
                  <span aria-hidden="true">📱</span>
                  <span>Flip-to-Focus: {flipToFocusEnabled ? "On" : "Off"}</span>
                </button>
              </div>
            )}
          </>
          )}
        </div>
        <div className="relative z-10 w-full max-w-md">
          <LiveStudyingFriendsCard userId={currentUserId} variant="minimal" />
          <div className="mx-auto mt-3 w-full max-w-md">
            <FocusSoundscapeBar userId={currentUserId} compact />
          </div>
        </div>
        {resetConfirmModal}
        {sessionGuardModalMarkup}
      {idlePrompt && (
        <div
          onClick={() => setIdlePrompt(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-amber-400/25 bg-[#111114] p-5 shadow-2xl"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Inactivity Detected
            </p>
            <h3 className="mt-1 text-base font-bold text-white">
              Away for {Math.round(idlePrompt.idleSeconds / 60)} minutes?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-white/60">
              Your desktop Stopwatch has been running without keyboard or mouse activity. Keep this time or trim it?
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleTrimIdleTime}
                className="h-9 rounded-xl bg-amber-300 text-xs font-semibold text-black hover:bg-amber-200"
              >
                Trim {Math.round(idlePrompt.idleSeconds / 60)}m
              </button>
              <button
                type="button"
                onClick={() => {
                  const nowKeep = Date.now();
                  lastActivityAtRef.current = nowKeep;
                  lastCheckInAtRef.current = nowKeep;
                  setLastCheckInAt(nowKeep);
                  setCheckInSecondsLeft(null);
                  checkInCueShownRef.current = false;
                  setIdlePrompt(null);
                }}
                className="h-9 rounded-xl border border-white/15 text-xs font-medium text-white/80 hover:text-white"
              >
                Keep Time
              </button>
            </div>
          </div>
        </div>
      )}
      {sessionReport && (
        <SessionReportModal
          report={sessionReport}
          isPro={isPro}
          userId={currentUserId}
          onClose={() => setSessionReport(null)}
        />
      )}
      {!sessionReport && championQuotePrompt && (
        <ChampionQuotePromptModal
          prompt={championQuotePrompt}
          userId={currentUserId}
          onClose={handleCloseChampionQuotePrompt}
          onSaved={handleChampionQuoteSaved}
        />
      )}
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-3.5 py-3 sm:px-6 sm:py-10">
      {/* Compact Header Row */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="hidden sm:block">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Study Timer
          </h1>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-white/55 sm:text-sm">
            <span>Open-ended stopwatch or structured Pomodoro focus.</span>
            {syncedFromOtherDevice &&
              (startedAt !== null ||
                accumulatedMs > 0 ||
                activeBreakStartedAtMs !== null) && (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Synced across devices
                </span>
              )}
          </p>
        </div>

        <div
          data-tour="timer-controls"
          className="flex w-full items-center gap-2 sm:w-auto sm:flex-wrap"
        >
          {pipSupported && (
            <button
              type="button"
              onClick={() => void togglePipWindow()}
              title="Pop out always-on-top mini timer (Shortcut: P)"
              className={`hidden h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition md:inline-flex ${
                isPipOpen
                  ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                  : "border-white/12 bg-[#111113] text-white/80 hover:border-white/25 hover:text-white"
              }`}
            >
              <span aria-hidden="true">⧉</span>
              <span>{isPipOpen ? "Close Pop-Out" : "Pop Out"}</span>
            </button>
          )}

          <div className="grid h-8 flex-1 grid-cols-3 items-center rounded-full border border-white/[0.07] bg-[#111114] p-0.5 sm:inline-flex sm:h-9 sm:flex-none sm:rounded-xl sm:border-white/10 sm:bg-[#111113] sm:p-1">
            <button
              type="button"
              disabled={hasSessionProgress}
              onClick={() => {
                setTimerMode("stopwatch");
                pomodoroTargetChimedRef.current = false;
                pauseCountRef.current = 0;
                setPauseCount(0);
                setStatusBanner("");
              }}
              className={`h-7 rounded-full px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-lg sm:px-3 sm:text-xs ${
                timerMode === "stopwatch"
                  ? "bg-white text-black"
                  : "text-white/55 hover:text-white"
              }`}
            >
              Stopwatch
            </button>
            <button
              type="button"
              disabled={hasSessionProgress}
              onClick={() => {
                setTimerMode("target");
                targetGoalCelebratedRef.current = false;
                pomodoroTargetChimedRef.current = false;
                pauseCountRef.current = 0;
                setPauseCount(0);
                setStatusBanner("");
                triggerHaptic("light");
              }}
              className={`h-7 rounded-full px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-lg sm:px-3 sm:text-xs ${
                timerMode === "target"
                  ? "bg-white text-black"
                  : "text-white/55 hover:text-white"
              }`}
            >
              Goal
            </button>
            <button
              type="button"
              disabled={hasSessionProgress}
              onClick={() => {
                setTimerMode("pomodoro");
                setPomodoroPhase("focus");
                pomodoroTargetChimedRef.current = false;
                pauseCountRef.current = 0;
                setPauseCount(0);
                setStatusBanner("");
              }}
              className={`h-7 rounded-full px-2 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 sm:rounded-lg sm:px-3 sm:text-xs ${
                timerMode === "pomodoro"
                  ? "bg-white text-black"
                  : "text-white/55 hover:text-white"
              }`}
            >
              Pomodoro
            </button>
          </div>

          <button
            type="button"
            onClick={enterMinimalFocus}
            className="inline-flex h-8 shrink-0 items-center rounded-full border border-white/[0.08] bg-[#111114] px-3 text-[11px] font-medium text-white/75 transition hover:border-white/25 hover:text-white sm:h-9 sm:rounded-xl sm:border-white/12 sm:bg-[#111113] sm:text-xs"
          >
            Focus<span className="hidden sm:inline">&nbsp;Mode</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {statusBanner}
        </div>
      )}

      {/* Due Spaced-Repetition Reviews Strip */}
      {dueReviews.length > 0 && (
        <div className="mt-4 rounded-2xl border border-violet-500/25 bg-violet-500/10 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-violet-200">
              🔁 {dueReviews.length} {dueReviews.length === 1 ? "topic" : "topics"} due for review today
            </span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {dueReviews.slice(0, 4).map((rev) => (
              <div
                key={rev.id}
                className="inline-flex items-center gap-1 rounded-xl border border-violet-400/25 bg-[#09090b]/85 px-2.5 py-1 text-[11px]"
              >
                <button
                  type="button"
                  disabled={hasSessionProgress}
                  onClick={() => {
                    if (subjects.includes(rev.subject)) {
                      selectSubjectAndRemember(rev.subject);
                    }
                    setStatusBanner(`Reviewing: ${rev.topic}`);
                  }}
                  className="font-medium text-white/85 hover:text-white disabled:opacity-50"
                >
                  {rev.subject}: <span className="text-violet-200">{rev.topic}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic("success");
                    completeReviewItem(currentUserId, rev.id);
                    setDueReviews(getDueReviewItems(currentUserId));
                  }}
                  title="Mark reviewed"
                  className="ml-1 rounded px-1 text-[10px] font-bold text-emerald-300 hover:bg-emerald-500/20"
                >
                  ✓
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* One-Tap Study Presets Strip (shown before session starts) */}
      {!hasSessionProgress && !isOnTrackedBreak && (
      <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:mt-4 sm:flex-wrap sm:overflow-visible sm:pb-0">
        {studyPresets.map((item) => (
          <div key={item.id} className="inline-flex shrink-0 items-center">
            <button
              type="button"
              disabled={hasSessionProgress}
              onClick={() => handleApplyStudyPreset(item)}
              className={`inline-flex h-7 items-center gap-1.5 whitespace-nowrap border border-white/[0.07] bg-white/[0.025] px-2.5 text-[11px] font-medium text-white/65 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 sm:h-8 sm:bg-[#111113] ${
                item.isBuiltIn ? "rounded-full sm:rounded-xl" : "rounded-l-full border-r-0 sm:rounded-l-xl"
              }`}
            >
              <span aria-hidden="true">{item.emoji}</span>
              <span>{item.name}</span>
              {item.timerMode === "pomodoro" && (
                <span className="font-mono text-[10px] text-white/40">
                  {item.focusMinutes}/{item.breakMinutes}
                </span>
              )}
            </button>
            {!item.isBuiltIn && (
              <button
                type="button"
                disabled={hasSessionProgress}
                onClick={() => handleDeleteStudyPreset(item.id)}
                aria-label={`Remove ${item.name} preset`}
                className="inline-flex h-7 items-center rounded-r-full border border-white/[0.07] bg-white/[0.025] px-1.5 text-[11px] text-white/40 transition hover:text-rose-300 disabled:opacity-45 sm:h-8 sm:rounded-r-xl sm:bg-[#111113]"
              >
                &times;
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          disabled={hasSessionProgress}
          onClick={handleSaveCurrentPreset}
          title="Pin current mode & subject as a 1-tap preset"
          className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-white/[0.12] px-2.5 text-[11px] font-medium text-white/50 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40 sm:h-8 sm:rounded-xl"
        >
          <span>+ Save Preset</span>
        </button>
      </div>
      )}

      {/* Main Timer Card (Fits cleanly on 1 mobile screen without scrolling) */}
      <div
        className={`mt-2.5 rounded-2xl border bg-gradient-to-b from-[#131317] to-[#0e0e11] p-3.5 transition-all duration-500 sm:mt-6 sm:rounded-3xl sm:bg-[#111113] sm:bg-none sm:p-8 ${
          isDeepFlowActive
            ? "border-emerald-400/55 ring-1 ring-emerald-400/30 shadow-[0_0_40px_-10px_rgba(16,185,129,0.45)]"
            : "border-white/[0.06] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] sm:border-white/[0.08] sm:shadow-none"
        }`}
      >
        {isDeepFlowActive && (
          <div className="mb-3 flex justify-center">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/45 bg-emerald-500/15 px-3 py-0.5 text-[10px] font-bold tracking-wider text-emerald-200 uppercase shadow-[0_0_16px_rgba(16,185,129,0.3)]">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-300 animate-pulse" />
              ⚡ 1.25× Deep Flow Active
            </span>
          </div>
        )}
        {timerMode === "target" && !isOnTrackedBreak && (
          <div className="mx-auto mb-5 max-w-lg border-b border-white/[0.08] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[11px] font-medium text-white/50">
                  Target:
                </span>
                {[30, 45, 60, 90].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    disabled={hasSessionProgress}
                    onClick={() => {
                      setTargetMinutes(mins);
                      targetGoalCelebratedRef.current = false;
                      triggerHaptic("light");
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition tabular-nums disabled:opacity-45 ${
                      targetMinutes === mins
                        ? "border-white/35 bg-white/12 text-white"
                        : "border-white/10 text-white/60 hover:text-white"
                    }`}
                  >
                    {mins}m
                  </button>
                ))}
                {remainingDailyGoalBeforeSession >= 300 && (
                  <button
                    type="button"
                    disabled={hasSessionProgress}
                    onClick={() => {
                      const remMins = Math.min(
                        360,
                        Math.max(5, Math.round(remainingDailyGoalBeforeSession / 60))
                      );
                      setTargetMinutes(remMins);
                      targetGoalCelebratedRef.current = false;
                      triggerHaptic("light");
                    }}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition tabular-nums disabled:opacity-45 ${
                      targetMinutes ===
                      Math.min(
                        360,
                        Math.max(5, Math.round(remainingDailyGoalBeforeSession / 60))
                      )
                        ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                        : "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-200/85 hover:border-emerald-400/45"
                    }`}
                  >
                    Left Today ({Math.round(remainingDailyGoalBeforeSession / 60)}m)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={5}
                  max={360}
                  disabled={hasSessionProgress}
                  value={targetMinutes}
                  onChange={(e) => {
                    const next = Math.min(
                      360,
                      Math.max(5, Number(e.target.value) || 5)
                    );
                    setTargetMinutes(next);
                    targetGoalCelebratedRef.current = false;
                  }}
                  aria-label="Target minutes"
                  className="h-8 w-16 rounded-lg border border-white/10 bg-[#09090b] px-2 text-center text-xs tabular-nums text-white outline-none disabled:opacity-45"
                />
                <span className="text-[11px] text-white/45">min</span>
              </div>
            </div>
          </div>
        )}

        {timerMode === "pomodoro" && (
          <div className="mx-auto mb-5 max-w-lg space-y-3 border-b border-white/[0.08] pb-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-white/10 bg-[#09090b] p-1">
                <button
                  type="button"
                  disabled={hasSessionProgress}
                  onClick={() => setPomodoroPhase("focus")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                    pomodoroPhase === "focus"
                      ? "bg-white text-black"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Focus ({focusMinutes}m)
                </button>
                <button
                  type="button"
                  disabled={hasSessionProgress}
                  onClick={() => setPomodoroPhase("break")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition disabled:opacity-50 ${
                    pomodoroPhase === "break"
                      ? "bg-blue-400 text-black"
                      : "text-white/60 hover:text-white"
                  }`}
                >
                  Break ({breakMinutes}m)
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                {(["25-5", "50-10", "custom"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    disabled={hasSessionProgress}
                    onClick={() => applyPreset(option)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition disabled:opacity-40 ${
                      preset === option
                        ? "border-white/35 bg-white/12 text-white"
                        : "border-white/10 text-white/55 hover:text-white"
                    }`}
                  >
                    {option === "25-5"
                      ? "25/5"
                      : option === "50-10"
                        ? "50/10"
                        : "Custom"}
                  </button>
                ))}
              </div>
            </div>

            {preset === "custom" && (
              <div className="grid grid-cols-2 gap-3 pt-1 sm:w-64">
                <div>
                  <label className="mb-1 block text-[11px] text-white/50">
                    Focus (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    disabled={hasSessionProgress}
                    value={focusMinutes}
                    onChange={(e) =>
                      setFocusMinutes(
                        Math.min(180, Math.max(1, Number(e.target.value) || 1))
                      )
                    }
                    className="h-9 w-full rounded-xl border border-white/10 bg-[#09090b] px-3 text-sm outline-none disabled:opacity-50"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] text-white/50">
                    Break (min)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    disabled={hasSessionProgress}
                    value={breakMinutes}
                    onChange={(e) =>
                      setBreakMinutes(
                        Math.min(60, Math.max(1, Number(e.target.value) || 1))
                      )
                    }
                    className="h-9 w-full rounded-xl border border-white/10 bg-[#09090b] px-3 text-sm outline-none disabled:opacity-50"
                  />
                </div>
              </div>
            )}

            {completedPomodoros > 0 && (
              <p className="text-[11px] text-white/55">
                Completed focus blocks:{" "}
                <span className="font-semibold text-white">
                  {completedPomodoros} 🍅
                </span>
              </p>
            )}

            {pomodoroPhase === "focus" && seconds > 0 && focusMinutes < 180 && (
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1 text-[11px]">
                <span className="text-white/45">In the zone?</span>
                <button
                  type="button"
                  onClick={() => extendPomodoroFlow(5)}
                  className="rounded-lg border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
                >
                  +5m Flow
                </button>
                <button
                  type="button"
                  onClick={() => extendPomodoroFlow(10)}
                  className="rounded-lg border border-white/15 bg-[#09090b] px-2.5 py-1 font-medium text-white/75 transition hover:text-white"
                >
                  +10m
                </button>
              </div>
            )}

            {pomodoroPhase === "break" && (
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-center text-[11px] text-emerald-200">
                🌿 Micro-Break Reset:{" "}
                {MICRO_BREAK_TIPS[completedPomodoros % MICRO_BREAK_TIPS.length]}
              </div>
            )}
          </div>
        )}

        {/* Unified Subject + Session Note Pod */}
        {!isBreakPhase && (
          <div className="mx-auto max-w-lg overflow-hidden rounded-xl border border-white/[0.06] bg-[#09090b]/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition focus-within:border-white/20 sm:rounded-2xl sm:border-white/10 sm:bg-[#09090b]">
            <div className="grid grid-cols-1 divide-y divide-white/[0.06] sm:grid-cols-[210px_1fr] sm:divide-x sm:divide-y-0">
              {/* Left Segment: Subject Selector */}
              <div
                className={`relative px-3 py-2 transition sm:px-4 sm:py-2.5 ${
                  hasSessionProgress
                    ? "opacity-65"
                    : "hover:bg-white/[0.025] focus-within:bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-white/40">
                    Subject
                  </span>
                  {hasSessionProgress && (
                    <span className="text-[10px] font-medium text-white/35">
                      Locked
                    </span>
                  )}
                </div>

                {isLoggedIn && subjects.length === 0 ? (
                  <div className="mt-1 flex h-6 items-center">
                    <Link
                      href="/subject"
                      className="text-sm font-medium text-emerald-400 hover:underline"
                    >
                      + Add subject →
                    </Link>
                  </div>
                ) : (
                  <div className="mt-1 flex h-6 items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-white/10"
                        style={{
                          backgroundColor: selectedColor,
                          boxShadow: selectedSubject
                            ? `0 0 10px ${selectedColor}66`
                            : undefined,
                        }}
                      />
                      <span className="truncate text-sm font-medium text-white">
                        {selectedSubject || "No subjects yet"}
                      </span>
                    </div>

                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0 text-white/40"
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>

                    <select
                      value={selectedSubject}
                      onChange={(e) => selectSubjectAndRemember(e.target.value)}
                      disabled={hasSessionProgress || subjects.length === 0}
                      aria-label="Subject"
                      className="absolute inset-0 z-10 h-full w-full cursor-pointer bg-[#111113] text-white opacity-0 disabled:cursor-not-allowed"
                    >
                      {subjects.length === 0 ? (
                        <option value="" className="bg-[#111113] text-white">
                          No subjects yet
                        </option>
                      ) : (
                        subjects.map((subject) => (
                          <option
                            key={subject}
                            value={subject}
                            className="bg-[#111113] text-white"
                          >
                            {todayFocusSet.has(subject)
                              ? `${subject} · Today`
                              : subject}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                )}
              </div>

              {/* Right Segment: Current Task & Hidden To-Do Trigger */}
              <div
                role="button"
                tabIndex={0}
                aria-expanded={isTodoOpen}
                onClick={toggleTodoDrawer}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    toggleTodoDrawer();
                  }
                }}
                className="cursor-pointer px-4 py-2.5 transition hover:bg-white/[0.025] focus-visible:bg-white/[0.03] focus-visible:outline-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold tracking-wider uppercase text-white/40">
                    Current Task
                  </span>
                  <div className="flex items-center gap-1.5 text-[10px] tabular-nums text-white/35">
                    <span>
                      {tasks.length === 0
                        ? "To-do"
                        : remainingTasksCount === 0
                          ? "All done"
                          : `${remainingTasksCount} left`}
                    </span>
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className={`h-3 w-3 transition-transform ${
                        isTodoOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </div>
                </div>

                <div className="mt-1 flex h-6 items-center justify-between gap-2">
                  {activeTask ? (
                    <>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTaskDone(activeTask.id);
                        }}
                        aria-label="Complete current task"
                        className="h-4 w-4 shrink-0 rounded-full border border-white/35 transition hover:border-emerald-400 hover:bg-emerald-400/20"
                      />
                      <span className="min-w-0 flex-1 truncate text-left text-sm font-medium text-white">
                        {activeTask.text}
                      </span>
                      {remainingTasksCount > 1 && (
                        <span className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-white/55">
                          +{remainingTasksCount - 1}
                        </span>
                      )}
                    </>
                  ) : tasks.length > 0 ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 text-emerald-400"
                      >
                        <path d="M20 6 9 17l-5-5" />
                      </svg>
                      <span className="truncate text-sm font-medium text-emerald-400">
                        All tasks completed
                      </span>
                    </div>
                  ) : (
                    <div className="flex min-w-0 items-center gap-2 text-white/35">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                        className="h-3.5 w-3.5 shrink-0"
                      >
                        <path d="M9 11l3 3L22 4" />
                        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                      </svg>
                      <span className="truncate text-sm">Add a task...</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Collapsible Hidden To-Do List Drawer */}
            {isTodoOpen && (
              <div className="border-t border-white/[0.08] bg-[#0c0c0e] p-3.5">
                <form
                  onSubmit={handleAddTask}
                  className="flex items-center gap-2"
                >
                  <input
                    ref={newTaskInputRef}
                    type="text"
                    value={newTaskText}
                    onChange={(e) => setNewTaskText(e.target.value)}
                    maxLength={140}
                    placeholder="Add a task to your to-do list..."
                    aria-label="New task"
                    className="h-9 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3 text-xs text-white placeholder:text-white/35 outline-none focus:border-white/25 sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={!newTaskText.trim()}
                    className="h-9 shrink-0 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-40"
                  >
                    Add
                  </button>
                </form>

                <div className="mt-3 max-h-52 space-y-1.5 overflow-y-auto">
                  {tasks.length === 0 ? (
                    <p className="py-2 text-center text-xs text-white/40">
                      Add tasks above — only the one you&apos;re working on will
                      show while the timer runs.
                    </p>
                  ) : (
                    tasks.map((task) => {
                      const isActive = activeTask?.id === task.id;
                      return (
                        <div
                          key={task.id}
                          className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 transition ${
                            isActive
                              ? "border-emerald-500/30 bg-emerald-500/[0.07]"
                              : "border-white/[0.06] bg-[#09090b]/80 hover:border-white/15"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleTaskDone(task.id)}
                            aria-label={
                              task.done
                                ? `Mark "${task.text}" incomplete`
                                : `Mark "${task.text}" complete`
                            }
                            className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition ${
                              task.done
                                ? "border-emerald-400 bg-emerald-400 text-black"
                                : "border-white/35 hover:border-emerald-400"
                            }`}
                          >
                            {task.done && (
                              <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="3"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                                className="h-2.5 w-2.5"
                              >
                                <path d="M20 6 9 17l-5-5" />
                              </svg>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => selectActiveTask(task.id)}
                            className="min-w-0 flex-1 text-left"
                          >
                            <span
                              className={`block truncate text-xs sm:text-sm ${
                                task.done
                                  ? "text-white/35 line-through"
                                  : isActive
                                    ? "font-medium text-white"
                                    : "text-white/80"
                              }`}
                            >
                              {task.text}
                            </span>
                          </button>

                          {isActive ? (
                            <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Working on
                            </span>
                          ) : (
                            !task.done && (
                              <button
                                type="button"
                                onClick={() => selectActiveTask(task.id)}
                                className="shrink-0 text-[10px] font-medium text-white/35 transition hover:text-white/75"
                              >
                                Focus
                              </button>
                            )
                          )}

                          <button
                            type="button"
                            onClick={() => deleteTask(task.id)}
                            aria-label={`Delete task "${task.text}"`}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] text-white/30 transition hover:bg-white/10 hover:text-rose-300"
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums text-white/40">
                      {completedTasksCount}/{tasks.length} done
                    </span>
                    <span
                      className={
                        !isLoggedIn
                          ? "text-white/35"
                          : taskSyncStatus === "syncing"
                            ? "text-white/45"
                            : taskSyncStatus === "error"
                              ? "text-rose-400"
                              : "text-emerald-400/80"
                      }
                    >
                      ·{" "}
                      {!isLoggedIn
                        ? "Local only"
                        : taskSyncStatus === "syncing"
                          ? "Syncing..."
                          : taskSyncStatus === "error"
                            ? "Sync error"
                            : "Synced"}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    {completedTasksCount > 0 && (
                      <button
                        type="button"
                        onClick={clearCompletedTasks}
                        className="text-white/45 transition hover:text-white"
                      >
                        Clear done
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setIsTodoOpen(false)}
                      className="font-medium text-white/65 transition hover:text-white"
                    >
                      Hide list
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Today's Focus (1–3 subjects for today) */}
        {!isBreakPhase &&
          !hasSessionProgress &&
          subjects.length > 1 &&
          (todayFocusSubjects.length > 0 || currentUserId) && (
            <div className="mx-auto mt-2.5 max-w-lg px-0.5">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {todayFocusSubjects.length > 0 ? (
                  <>
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-white/40">
                      Today:
                    </span>
                    {todayFocusSubjects.map((subj) => {
                      const active = selectedSubject === subj;
                      const dot = resolveSubjectColor(subj, colorBySubject);
                      return (
                        <button
                          key={subj}
                          type="button"
                          onClick={() => selectSubjectAndRemember(subj)}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "border-emerald-400/55 bg-emerald-500/15 text-emerald-100"
                              : "border-white/10 bg-[#111113] text-white/70 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          <span
                            className="h-1.5 w-1.5 shrink-0 rounded-full"
                            style={{ backgroundColor: dot }}
                          />
                          <span className="max-w-[120px] truncate">{subj}</span>
                        </button>
                      );
                    })}
                    {!isExamRotationActive && currentUserId && (
                      <button
                        type="button"
                        onClick={() =>
                          setIsEditingTodayFocus((prev) => !prev)
                        }
                        className="rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-medium text-white/45 transition hover:border-white/25 hover:text-white/80"
                      >
                        {isEditingTodayFocus ? "Done" : "Edit"}
                      </button>
                    )}
                  </>
                ) : (
                  !isExamRotationActive &&
                  currentUserId && (
                    <button
                      type="button"
                      onClick={() => setIsEditingTodayFocus((prev) => !prev)}
                      className="rounded-full border border-white/[0.08] bg-[#111113]/80 px-2.5 py-1 text-[11px] text-white/50 transition hover:border-white/20 hover:text-white/80"
                    >
                      {isEditingTodayFocus
                        ? "Done picking today's focus"
                        : "🎯 Pick 1–3 subjects for today"}
                    </button>
                  )
                )}
              </div>

              {isEditingTodayFocus && !isExamRotationActive && currentUserId && (
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/[0.08] bg-[#0c0c0e] p-2.5">
                  <span className="w-full text-center text-[10px] text-white/45">
                    Pin up to 3 subjects for today (resets at 4:00 AM):
                  </span>
                  {subjects.map((subj) => {
                    const pinned =
                      todayFocusOverrides.pinnedSubjects.includes(subj);
                    const dot = resolveSubjectColor(subj, colorBySubject);
                    return (
                      <button
                        key={subj}
                        type="button"
                        onClick={() => {
                          const next = toggleTodayPinnedSubject(
                            currentUserId,
                            subj
                          );
                          setTodayFocusOverrides(next);
                          if (!pinned) {
                            selectSubjectAndRemember(subj);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                          pinned
                            ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                            : "border-white/10 bg-[#141417] text-white/60 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: dot }}
                        />
                        <span>{subj}</span>
                        <span className="text-[10px] opacity-70">
                          {pinned ? "✓" : "+"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        {/* Active Exam Next Chapter Chip */}
        {!isBreakPhase && nextExamChapterMatch && (
          <div className="mx-auto mt-3 flex max-w-lg items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b]/85 px-3 py-2 text-xs">
            <div className="min-w-0 flex-1">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                Next Topic ({nextExamChapterMatch.doneCount}/{nextExamChapterMatch.totalCount})
              </span>
              <p className="truncate font-medium text-white/85">
                {nextExamChapterMatch.exam.title}: {nextExamChapterMatch.chapter.title}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                triggerHaptic("success");
                const nextMap = toggleExamChapter(
                  currentUserId,
                  nextExamChapterMatch.exam.id,
                  nextExamChapterMatch.chapter.id
                );
                setExamSyllabi(nextMap);
                toast.success(
                  "Chapter checked off!",
                  nextExamChapterMatch.chapter.title
                );
              }}
              className="shrink-0 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
            >
              ✓ Done
            </button>
          </div>
        )}

        {/* Proportioned Timer Readout */}
        {isOnTrackedBreak ? (
          <div className="py-5 text-center sm:py-10">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/35 bg-blue-500/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-blue-200">
              ☕ On Break &middot; Tracked
            </span>

            <p className="mt-5 font-mono text-5xl font-bold tracking-tight text-blue-300 tabular-nums sm:text-7xl">
              {formatTime(activeBreakElapsedSeconds)}
            </p>

            <p className="mt-2 text-xs text-white/55 tabular-nums">
              Break time is saved separately from your study total &middot;{" "}
              <span className="font-mono text-blue-200">
                {formatReportDuration(todayBreakSeconds)}
              </span>{" "}
              on break today
            </p>

            <p className="mx-auto mt-4 max-w-md rounded-xl border border-blue-400/20 bg-blue-500/[0.06] px-3.5 py-2.5 text-xs text-blue-100/85">
              🌿 {MICRO_BREAK_TIPS[completedPomodoros % MICRO_BREAK_TIPS.length]}
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {breakAlarm ? (
                <button
                  type="button"
                  onClick={() => cancelBreakAlarm({ skipBreakCleanup: true })}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-blue-400/35 bg-blue-500/15 px-3.5 text-xs font-medium text-blue-200 transition hover:bg-blue-500/25"
                >
                  🔔 Cancel {breakAlarm.durationMinutes}m Break Alarm
                </button>
              ) : (
                [5, 10, 15].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() =>
                      startBreakAlarm({
                        durationMinutes: mins,
                        subject: selectedSubject || "Study",
                        subjectColor: selectedColor,
                      })
                    }
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-white/12 bg-[#09090b] px-3 text-xs font-medium text-white/75 transition hover:border-blue-400/40 hover:text-blue-200"
                  >
                    🔔 {mins}m Alarm
                  </button>
                ))
              )}
            </div>

            <div className="mx-auto mt-6 grid max-w-lg grid-cols-2 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => endTrackedBreak(false)}
                className="h-11 rounded-xl border border-white/15 text-xs font-semibold text-white/85 transition hover:bg-white/5 sm:text-sm"
              >
                End Break
              </button>
              <button
                type="button"
                disabled={!selectedSubject}
                onClick={() => endTrackedBreak(true)}
                className="h-11 rounded-xl bg-blue-400 text-xs font-semibold text-black transition hover:bg-blue-300 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
              >
                {activeBreakAutoResume
                  ? "▶ Resume Studying"
                  : "▶ Back to Studying"}
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="relative py-5 text-center sm:py-9">
          {hasPastDayStart && (
            <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-medium text-sky-200">
              {isSplittingAcrossDays
                ? `🌙 Splitting at 4 AM reset · past time → ${startDayLabel}, new time → Today`
                : `📅 Started on ${startDayLabel} · will save to ${startDayLabel}`}
            </p>
          )}
          {isBreakPhase ? (
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-blue-400">
              Break Time
            </p>
          ) : isSubjectCountdownPriority ? (
            isSubjectGoalReached ? (
              <p className="mb-2 inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                {selectedSubject} Goal Complete 🎉
              </p>
            ) : (
              <p className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 text-[11px] font-medium text-white/75">
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: selectedColor }}
                />
                {selectedSubject} Goal · {formatReportDuration(subjectGoalSeconds)}
                {activeSubjectPlanItem && activeSubjectPlanItem.daysLeft >= 0
                  ? ` (${activeSubjectPlanItem.daysLeft === 0 ? "Exam today" : `${activeSubjectPlanItem.daysLeft}d to exam`})`
                  : ""}
              </p>
            )
          ) : timerMode === "stopwatch" &&
            activeDirection === "count_down" &&
            isDailyGoalReached ? (
            <p className="mb-2 inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              Daily Goal Complete 🎉
            </p>
          ) : null}

          <div className="mb-3 flex justify-center">
            <div className="inline-flex rounded-xl border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => handleChangeTimerDirection("count_up")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  activeDirection === "count_up"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                0 &rarr; Goal
              </button>
              <button
                type="button"
                onClick={() => handleChangeTimerDirection("count_down")}
                className={`rounded-lg px-2.5 py-1 font-medium transition ${
                  activeDirection === "count_down"
                    ? "bg-white text-black"
                    : "text-white/55 hover:text-white"
                }`}
              >
                Goal &rarr; 0
              </button>
            </div>
          </div>

          <div className="relative mx-auto inline-flex items-center justify-center px-6 py-1">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full opacity-18 blur-2xl"
              style={{
                background: `radial-gradient(circle, ${selectedColor} 0%, transparent 70%)`,
              }}
            />
            <p
              className={`relative font-mono text-[2.75rem] font-semibold tracking-tight tabular-nums sm:text-7xl sm:font-bold ${
                isPomodoroFocusDone ? "text-emerald-300" : ""
              }`}
            >
              {isPomodoroFocusDone && activeDirection === "count_down"
                ? `+${formatTime(displaySeconds)}`
                : formatTime(displaySeconds)}
            </p>
          </div>

          {timerMode === "pomodoro" ? (
            <div className="mx-auto mt-5 max-w-xs">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pomodoroProgressPercent}%`,
                    backgroundColor: isBreakPhase
                      ? "#60a5fa"
                      : isPomodoroFocusDone
                        ? "#34d399"
                        : selectedColor,
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-white/45 tabular-nums">
                {isPomodoroFocusDone
                  ? `🍅 ${focusMinutes}m complete · Total ${formatTime(seconds)}`
                  : activeDirection === "count_up"
                    ? `Goal: ${formatTime(targetPomodoroSeconds)} · ${Math.round(pomodoroProgressPercent)}% complete`
                    : `Session Goal: ${formatTime(targetPomodoroSeconds)} · Elapsed: ${formatTime(seconds)}`}
              </p>
            </div>
          ) : timerMode === "target" ? (
            <div className="mx-auto mt-5 max-w-xs">
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${targetProgressPercent}%`,
                    backgroundColor:
                      seconds >= targetGoalSeconds ? "#34d399" : selectedColor,
                  }}
                />
              </div>
              <p className="mt-2 text-[11px] text-white/55 tabular-nums">
                {seconds >= targetGoalSeconds ? (
                  <>
                    Target {targetMinutes}m complete 🎉
                    {targetOverGoalSeconds > 0
                      ? ` · +${formatTime(targetOverGoalSeconds)} overtime`
                      : ""}
                  </>
                ) : (
                  <>
                    Target: {targetMinutes}m ·{" "}
                    {Math.round(targetProgressPercent)}%
                    {targetFinishEtaLabel
                      ? ` · Done at ${targetFinishEtaLabel}`
                      : ""}
                  </>
                )}
              </p>
            </div>
          ) : (
            <div className="mx-auto mt-5 max-w-xs">
              {isSubjectCountdownPriority ? (
                <>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${subjectGoalProgressPercent}%`,
                        backgroundColor: isSubjectGoalReached
                          ? "#34d399"
                          : selectedColor,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-white/55 tabular-nums">
                    Subject Goal: {formatReportDuration(subjectGoalSeconds)}
                    {" · "}
                    {isSubjectGoalReached
                      ? subjectOverGoalSeconds > 0
                        ? `+${formatTime(subjectOverGoalSeconds)} over goal`
                        : "Goal reached!"
                      : `${formatReportDuration(subjectCountdownSeconds)} left`}
                    {seconds > 0 ? ` · Session: ${formatTime(seconds)}` : ""}
                  </p>
                </>
              ) : (
                <>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${dailyGoalProgressPercent}%`,
                        backgroundColor: isDailyGoalReached
                          ? "#34d399"
                          : selectedColor,
                      }}
                    />
                  </div>
                  <p className="mt-2 text-[11px] text-white/50 tabular-nums">
                    Whole Day Goal: {formatReportDuration(dailyGoalSeconds)}
                    {" · "}
                    {isDailyGoalReached
                      ? dailyGoalOverSeconds > 0
                        ? `+${formatTime(dailyGoalOverSeconds)} over goal`
                        : "Goal reached!"
                      : `${formatReportDuration(dailyGoalCountdownSeconds)} left`}
                  </p>
                  {activeDirection === "count_down" && (
                    <div className="mt-2.5 flex items-center justify-between rounded-xl border border-white/10 bg-[#09090b]/80 px-3 py-1.5 text-[11px] tabular-nums">
                      <span className="text-white/55">Current Session</span>
                      <span className="font-mono font-medium text-white/85">
                        {formatTime(seconds)}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeDirection === "count_down" &&
            (timerMode === "pomodoro" || isSubjectCountdownPriority) && (
              <div className="mx-auto mt-3 max-w-sm rounded-xl border border-white/10 bg-[#09090b]/80 px-3 py-2 text-left">
                <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                  <span className="min-w-0 truncate whitespace-nowrap text-white/60">
                    Day Goal · {formatReportDuration(dailyGoalSeconds)}
                  </span>
                  <span
                    className={`shrink-0 whitespace-nowrap font-mono font-medium ${
                      isDailyGoalReached ? "text-emerald-300" : "text-white/85"
                    }`}
                  >
                    {isDailyGoalReached
                      ? dailyGoalOverSeconds > 0
                        ? `+${formatTime(dailyGoalOverSeconds)} over`
                        : "Goal met 🎉"
                      : `${formatTime(dailyGoalCountdownSeconds)} left`}
                  </span>
                </div>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${dailyGoalProgressPercent}%`,
                      backgroundColor: isDailyGoalReached
                        ? "#34d399"
                        : selectedColor,
                    }}
                  />
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-white/45 tabular-nums">
                  <span>
                    {formatReportDuration(
                      todayPriorSeconds + activeStudySeconds
                    )}{" "}
                    / {formatReportDuration(dailyGoalSeconds)} today
                  </span>
                  {timerMode === "pomodoro" &&
                    hasSubjectGoal &&
                    !isBreakPhase && (
                      <span className="truncate">
                        {selectedSubject}:{" "}
                        {isSubjectGoalReached
                          ? "met"
                          : `${formatReportDuration(subjectCountdownSeconds)} left`}
                      </span>
                    )}
                </div>
              </div>
            )}
        </div>

        {checkInBannerMarkup}

        {isPomodoroFocusDone && (
          <div className="mx-auto mb-3 flex max-w-lg items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/[0.08] px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-emerald-200">
                🍅 {focusMinutes}m target done
              </p>
              <p className="truncate text-[11px] text-emerald-200/70 tabular-nums">
                Extra time running · Total{" "}
                <span className="font-mono font-semibold text-white">
                  {formatTime(seconds)}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => void launchPomodoroBreak()}
              disabled={isSaving}
              className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-blue-400/40 bg-blue-500/20 px-3.5 py-1.5 text-xs font-semibold text-blue-100 transition hover:bg-blue-500/30 disabled:opacity-40"
            >
              ☕ {breakMinutes}m Break
            </button>
          </div>
        )}

        {!showMobileIntention && !sessionIntention ? (
          <div className="mb-2.5 flex justify-center sm:hidden">
            <button
              type="button"
              onClick={() => setShowMobileIntention(true)}
              className="text-[11px] font-medium text-white/40 transition hover:text-white/70"
            >
              + Add session note
            </button>
          </div>
        ) : null}

        <div
          className={`mx-auto mb-2.5 max-w-lg sm:mb-3 ${
            showMobileIntention || sessionIntention ? "block" : "hidden sm:block"
          }`}
        >
          <input
            type="text"
            value={sessionIntention}
            onChange={(e) => setSessionIntention(e.target.value)}
            maxLength={120}
            placeholder="Session intention (e.g. Finish Ch. 4 problems)..."
            aria-label="Session intention note"
            className="h-9 w-full rounded-xl border border-white/[0.07] bg-[#09090b]/80 px-3 text-xs text-white placeholder-white/35 outline-none transition focus:border-white/25"
          />
        </div>

        {/* Single-Row Balanced Controls (Aligned with Session Pod) */}
        <div className="mx-auto grid max-w-lg grid-cols-[1fr_1.35fr_1fr] gap-2 sm:gap-3">
          <button
            type="button"
            onClick={requestResetTimer}
            className="h-10 rounded-full border border-white/[0.1] text-xs font-semibold text-white/80 transition hover:bg-white/5 sm:h-11 sm:rounded-xl sm:border-white/15 sm:text-sm"
          >
            Reset
          </button>

          {!isRunning ? (
            <button
              onClick={startTimer}
              disabled={!isBreakPhase && !selectedSubject}
              className={`h-10 rounded-full text-sm font-semibold text-black transition disabled:cursor-not-allowed disabled:opacity-40 sm:h-11 sm:rounded-xl ${
                isBreakPhase
                  ? "bg-blue-400 hover:bg-blue-300"
                  : "bg-white hover:bg-white/90"
              }`}
            >
              {seconds > 0
                ? "Resume"
                : isBreakPhase
                  ? "Start Break"
                  : "Start"}
            </button>
          ) : (
            <button
              onClick={pauseTimer}
              className="h-10 rounded-full bg-white text-sm font-semibold text-black transition hover:bg-white/90 sm:h-11 sm:rounded-xl"
            >
              Pause
            </button>
          )}

          {isBreakPhase ? (
            <button
              onClick={skipBreak}
              className="h-10 rounded-full border border-white/[0.1] text-xs font-semibold text-white/85 transition hover:bg-white/5 sm:h-11 sm:rounded-xl sm:border-white/15 sm:text-sm"
            >
              Skip
            </button>
          ) : (
            <button
              onClick={() => void finishSession()}
              disabled={seconds === 0 || !selectedSubject || isSaving}
              className={`h-10 rounded-full border text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-30 sm:h-11 sm:rounded-xl sm:text-sm ${
                isPomodoroFocusDone
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-white/[0.1] text-white/90 hover:bg-white/5 sm:border-white/15"
              }`}
            >
              {isSaving ? "Saving..." : "Finish"}
            </button>
          )}
        </div>

        {/* Weighted Focus Score + Take a Break + Deep Focus Mode strip */}
        <TimerFocusStrip
          studiedSecondsToday={todayStudyTotalSeconds}
          breakSecondsToday={todayBreakSeconds}
          focusSummary={liveFocusSummary}
          deepFocusEnabled={deepFocusEnabled}
          isBreakPhase={isBreakPhase}
          onTakeBreak={startTrackedBreak}
          onToggleDeepFocus={toggleDeepFocus}
        />

        <StudyRewardsCard
          userId={currentUserId}
          studiedSecondsToday={todayStudyTotalSeconds}
          variant="compact"
        />
          </>
        )}

        <p className="mt-4 hidden text-center text-[11px] text-white/35 md:block">
          Shortcuts: <span className="font-mono text-white/55">Space</span> Start/Pause ·{" "}
          <span className="font-mono text-white/55">F</span> Focus Mode
          {pipSupported && (
            <>
              {" · "}
              <span className="font-mono text-white/55">P</span> Pop Out
            </>
          )}
          {" · "}
          <span className="font-mono text-white/55">⌘K</span> Jump
        </p>
      </div>
      <LiveStudyingFriendsCard userId={currentUserId} />
      <div className="mt-4">
        <FocusSoundscapeBar
          userId={currentUserId}
          isPro={isPro}
          showMixerToggle
        />
      </div>
      {resetConfirmModal}
      {sessionGuardModalMarkup}
      {idlePrompt && (
        <div
          onClick={() => setIdlePrompt(null)}
          className="fixed inset-0 z-[75] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-amber-400/25 bg-[#111114] p-5 shadow-2xl"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
              Inactivity Detected
            </p>
            <h3 className="mt-1 text-base font-bold text-white">
              Away for {Math.round(idlePrompt.idleSeconds / 60)} minutes?
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-white/60">
              Your desktop Stopwatch has been running without keyboard or mouse activity. Keep this time or trim it?
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleTrimIdleTime}
                className="h-9 rounded-xl bg-amber-300 text-xs font-semibold text-black hover:bg-amber-200"
              >
                Trim {Math.round(idlePrompt.idleSeconds / 60)}m
              </button>
              <button
                type="button"
                onClick={() => {
                  const nowKeep = Date.now();
                  lastActivityAtRef.current = nowKeep;
                  lastCheckInAtRef.current = nowKeep;
                  setLastCheckInAt(nowKeep);
                  setCheckInSecondsLeft(null);
                  checkInCueShownRef.current = false;
                  setIdlePrompt(null);
                }}
                className="h-9 rounded-xl border border-white/15 text-xs font-medium text-white/80 hover:text-white"
              >
                Keep Time
              </button>
            </div>
          </div>
        </div>
      )}
      {sessionReport && (
        <SessionReportModal
          report={sessionReport}
          isPro={isPro}
          userId={currentUserId}
          onClose={() => setSessionReport(null)}
        />
      )}
      {!sessionReport && championQuotePrompt && (
        <ChampionQuotePromptModal
          prompt={championQuotePrompt}
          userId={currentUserId}
          onClose={handleCloseChampionQuotePrompt}
          onSaved={handleChampionQuoteSaved}
        />
      )}
    </main>
  );
}
