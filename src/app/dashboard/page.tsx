"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  computeWeeklyChartScale,
  getGoalProgressColor,
  GOAL_COLOR_SCALE_SWATCHES,
} from "@/lib/goal-color";
import { useNotifications } from "@/components/notification-provider";
import { isOnboardingCompleted } from "@/lib/onboarding-state";
import {
  readCachedDashboardMeta,
  readCachedSessions,
  readCachedSubjects,
  syncUserSessionsDelta,
  writeCachedDashboardMeta,
  writeCachedSubjects,
} from "@/lib/local-study-cache";
import { DashboardSkeleton } from "@/components/page-skeletons";

const MonthlyStudyTrendChart = dynamic(
  () => import("@/components/monthly-study-trend-chart"),
  { ssr: false }
);
const ExamCountdownCalendar = dynamic(
  () => import("@/components/exam-countdown-calendar"),
  { ssr: false }
);
const OnboardingWizardModal = dynamic(
  () => import("@/components/onboarding-wizard-modal"),
  { ssr: false }
);
const GettingStartedChecklist = dynamic(
  () => import("@/components/getting-started-checklist"),
  { ssr: false }
);
const DailyScheduleCard = dynamic(
  () => import("@/components/daily-schedule-card"),
  { ssr: false }
);
const DeepWorkInsightsCard = dynamic(
  () => import("@/components/deep-work-insights-card"),
  { ssr: false }
);
const StudyRewardsCard = dynamic(
  () => import("@/components/study-rewards-card"),
  { ssr: false }
);
const ExamInsightsDrawer = dynamic(
  () => import("@/components/exam-insights-drawer"),
  { ssr: false }
);
const MilestoneCelebrationModal = dynamic(
  () => import("@/components/milestone-celebration-modal"),
  { ssr: false }
);
import {
  ProBadge,
  ProChartGate,
  ProFeatureLockCard,
} from "@/components/pro-gate-badge";
const ScreenTimeCard = dynamic(() => import("@/components/screen-time-card"), {
  ssr: false,
});
const StudyHeatmap = dynamic(() => import("@/components/study-heatmap"), {
  ssr: false,
});
const StudyHoursByDayChart = dynamic(
  () => import("@/components/study-hours-by-day-chart"),
  { ssr: false }
);
import { syncAndroidWidgetData } from "@/lib/android-screen-time";
import { startAppGuideTour } from "@/lib/app-guide";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  computeSmartReminderPlan,
  syncLocalSmartReminders,
} from "@/lib/smart-reminders";
import { parseSessionNoteAndTags } from "@/lib/session-tags";
import {
  addExamChapter,
  bulkAddExamChapters,
  deleteExamChapter,
  EXAM_SYLLABUS_UPDATED_EVENT,
  getExamSyllabusStats,
  loadAllExamSyllabi,
  saveExamSubjectIndex,
  toggleExamChapter,
  type ExamChapterItem,
} from "@/lib/exam-syllabus";
import { archiveExamRecord, deleteArchivedExam, loadArchivedExams, type ArchivedExamRecord } from "@/lib/exam-archive";
import {
  BREAK_LOGS_UPDATED_EVENT,
  getBreakSummary,
  loadDailyBreakMap,
  type DailyBreakMap,
} from "@/lib/break-tracker";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import { notifyLocalPrefChanged } from "@/lib/pref-sync-signal";
import { loadAllMockScores, MOCK_SCORES_UPDATED_EVENT, type MockScoreEntry } from "@/lib/mock-scores";
import { computeDeepWorkInsights } from "@/lib/deep-work-insights";
import { computeStudyPriorityAdvice } from "@/lib/priority-advisor";
import {
  checkUnseenMilestone,
  markMilestoneCelebrated,
  type StudyMilestone,
} from "@/lib/milestones";
import {
  DEFAULT_WEEKDAY_GOAL_SCHEDULE,
  loadWeekdayGoalSchedule,
  resolveDailyGoalForDate,
  WEEKDAY_GOALS_UPDATED_EVENT,
  type WeekdayGoalSchedule,
} from "@/lib/weekday-goals";
import {
  completeReviewItem,
  getDueReviewItems,
  REVIEW_QUEUE_UPDATED_EVENT,
  snoozeReviewItem,
  type ScheduledReviewItem,
} from "@/lib/review-queue";
import {
  computeExamReadinessForecast,
  computeExamReadinessScore,
  computePersonalRecords,
} from "@/lib/study-insights";

const ProfileEffectPicker = dynamic(
  () => import("@/components/profile-effect-picker"),
  { ssr: false }
);
const StudyCardModal = dynamic(() => import("@/components/study-card-modal"), {
  ssr: false,
});
const WeeklyReportModal = dynamic(
  () => import("@/components/weekly-report-modal"),
  { ssr: false }
);
import { evaluateAchievements } from "@/lib/achievements";
import {
  BILLING_UPDATED_EVENT,
  DEFAULT_BILLING_PROFILE,
  FREE_MAX_EXAMS,
  loadUserBillingProfile,
  type BillingProfile,
} from "@/lib/billing";
import { buildGoogleCalendarExamUrl } from "@/lib/calendar-export";
import { loadReferralSummary } from "@/lib/referrals";
import { fetchUnlockedChallengeEffectsForUsers } from "@/lib/challenges";
import {
  analyzeExamFocusCheck,
  formatFocusCheckDuration,
} from "@/lib/exam-focus-check";
import {
  computeManualSubjectGoalProgress,
  loadManualSubjectGoals,
  MANUAL_SUBJECT_GOALS_UPDATED_EVENT,
  saveManualSubjectGoals,
  setManualSubjectGoalMinutes,
  type ManualSubjectGoalsMap,
} from "@/lib/manual-subject-goals";
import {
  findOrphanedSessionSubjects,
  lookupSubjectSeconds,
  subjectsMatch,
  suggestRenamedSubjectMatch,
} from "@/lib/subject-matching";
import { cascadeRenameSubjectData } from "@/lib/subject-rename";
import {
  computeExamDailyPlan,
  createEmptyTodayFocusOverrides,
  DEFAULT_EXAM_PLANNER_PREFS,
  FREE_MAX_PLANNED_EXAMS,
  loadDailyGoalMode,
  loadExamPlannerPrefs,
  loadTodayFocusOverrides,
  saveDailyGoalMode,
  saveExamPlannerPrefs,
  toggleTodayExamFocus,
  type DailyGoalMode,
  type ExamPlannerPrefs,
  type MaxSubjectsPerDay,
  type TodayFocusOverrides,
} from "@/lib/exam-planner";
import {
  getStudyDayDate,
  getStudyMonthInfo,
  getStudyWeekStartDate,
  toCalendarDateKey,
  toStudyDayKey,
} from "@/lib/study-day";
import {
  activateStreakFreeze,
  computeStreaksWithFreezes,
  loadStreakFreezes,
  toLocalIsoDateKey,
  type StreakFreezeState,
} from "@/lib/streak-freezes";
import {
  encodeProfileEffectBundle,
  getProfileEffectsForAchievement,
  loadLocalProfileEffectBundle,
  loadLocalProfileQuote,
  loadUnlockedChallengeEffects,
  mergeUnlockKeys,
  parseProfileEffectBundle,
  resolveActiveProfileEffect,
  sanitizeUnlockedChallengeEffects,
  saveResolvedActiveEffectId,
  saveUnlockedChallengeEffects,
  type ProfileEffectId,
  type ProfileEffectPreference,
} from "@/lib/profile-effects";
import {
  getNameplateEffectForAchievement,
  loadLocalNameplatePref,
  loadLocalResolvedNameplate,
  NAMEPLATE_EFFECT_UPDATED_EVENT,
  notifyNameplateEffectUpdated,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
} from "@/lib/nameplate-effects";
import { resolveSubjectColor } from "@/lib/subject-colors";
import {
  computeSessionTimeRange,
  computeSubjectTimeRanges,
  formatTimeRange,
  resolveSessionStartMs,
  type SessionTimeRange,
} from "@/lib/session-time-range";
import { getFastSessionUser, supabase } from "@/lib/supabase";

type StudySession = {
  id: number;
  subject: string;
  duration: number;
  created_at: string;
  note?: string | null;
};

type ExamItem = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

function readLocalExamTargets(userId: string): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(`studyExamTargets_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalExamTarget(
  userId: string,
  examId: number,
  targetHours: number | null
) {
  if (typeof window === "undefined") return;
  try {
    const map = readLocalExamTargets(userId);
    if (targetHours && targetHours > 0) {
      map[String(examId)] = targetHours;
    } else {
      delete map[String(examId)];
    }
    localStorage.setItem(`studyExamTargets_${userId}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

function getExamDaysRemaining(examDateStr: string): number {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const [y, m, d] = examDateStr.split("-").map(Number);
  const target = new Date(y, (m || 1) - 1, d || 1);
  target.setHours(0, 0, 0, 0);

  return Math.round(
    (target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000)
  );
}

export default function Dashboard() {
  const [calendarDate, setCalendarDate] = useState(new Date());
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [colorBySubject, setColorBySubject] = useState<
    Record<string, string | null>
  >({});
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(120);
  const [isLoading, setIsLoading] = useState(true);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [showShareCard, setShowShareCard] = useState(false);
  const [shareReferralCode, setShareReferralCode] = useState<string | null>(
    null
  );
  const [shareCardPeriod, setShareCardPeriod] = useState<
    "week" | "today" | "month"
  >("week");
  const [showWeeklyReport, setShowWeeklyReport] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [showExamCalendar, setShowExamCalendar] = useState<boolean>(() => {
    if (typeof window === "undefined") return true;
    try {
      return window.localStorage.getItem("studytracker_exam_cal_hidden_v1") !== "1";
    } catch {
      return true;
    }
  });
  const [billingProfile, setBillingProfile] = useState<BillingProfile>(
    DEFAULT_BILLING_PROFILE
  );
  const [streakFreezes, setStreakFreezes] = useState<StreakFreezeState>({
    dates: [],
    usedThisMonth: 0,
    remainingThisMonth: 2,
    monthlyLimit: 2,
  });
  const [isApplyingFreeze, setIsApplyingFreeze] = useState(false);
  const [effectPref, setEffectPref] = useState<ProfileEffectPreference>("auto");
  const [customGifUrl, setCustomGifUrl] = useState<string | null>(null);
  const [remoteProfileEffectRaw, setRemoteProfileEffectRaw] = useState<
    string | null
  >(null);
  const [unlockedChallengeEffects, setUnlockedChallengeEffects] = useState<
    ProfileEffectId[]
  >([]);
  const [isEffectPickerOpen, setIsEffectPickerOpen] = useState(false);
  const [effectPickerInitialTab, setEffectPickerInitialTab] = useState<
    "profile" | "nameplates"
  >("profile");
  const lastAutoSyncedNameplateRef = useRef<string | null>(null);

  const [exams, setExams] = useState<ExamItem[]>([]);
  const [examsUseLocalFallback, setExamsUseLocalFallback] = useState(false);
  const [examsTargetColMissing, setExamsTargetColMissing] = useState(false);
  const [showAddExam, setShowAddExam] = useState(false);
  const [examTitle, setExamTitle] = useState("");
  const [examSubject, setExamSubject] = useState("");
  const [examDate, setExamDate] = useState("");
  const [examTargetHours, setExamTargetHours] = useState("");
  const [editingTargetExamId, setEditingTargetExamId] = useState<number | null>(
    null
  );
  const [editingTargetHoursVal, setEditingTargetHoursVal] = useState("");
  const [editingExamDateVal, setEditingExamDateVal] = useState("");
  const [editingExamSubjectVal, setEditingExamSubjectVal] = useState("");
  const [isSavingExam, setIsSavingExam] = useState(false);
  const [dailyGoalMode, setDailyGoalMode] = useState<DailyGoalMode>("manual");
  const [manualSubjectGoals, setManualSubjectGoals] =
    useState<ManualSubjectGoalsMap>({});
  const [isEditingManualSubjectGoals, setIsEditingManualSubjectGoals] =
    useState(false);
  const [examPlannerPrefs, setExamPlannerPrefs] = useState<ExamPlannerPrefs>(
    DEFAULT_EXAM_PLANNER_PREFS
  );
  const [todayFocusOverrides, setTodayFocusOverrides] =
    useState<TodayFocusOverrides>(() => createEmptyTodayFocusOverrides());
  const [showOffDayExams, setShowOffDayExams] = useState(false);
  const [dismissedFocusCheck, setDismissedFocusCheck] = useState(false);
  const [examSyllabi, setExamSyllabi] = useState<
    Record<string, ExamChapterItem[]>
  >({});
  const [expandedSyllabusExamId, setExpandedSyllabusExamId] = useState<
    number | null
  >(null);
  const [whatIfExamId, setWhatIfExamId] = useState<number | null>(null);
  const [whatIfHoursPerDay, setWhatIfHoursPerDay] = useState<number>(2);
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [dueReviews, setDueReviews] = useState<ScheduledReviewItem[]>([]);
  const [insightExam, setInsightExam] = useState<ExamItem | null>(null);
  const [hoveredExamId, setHoveredExamId] = useState<number | null>(null);
  const [pinnedExamId, setPinnedExamId] = useState<number | null>(null);
  const [orphanTargets, setOrphanTargets] = useState<Record<string, string>>(
    {}
  );
  const [linkingOrphan, setLinkingOrphan] = useState<string | null>(null);
  const [mobileDashTab, setMobileDashTab] = useState<
    "overview" | "plan" | "insights"
  >("overview");
  const [archivedExams, setArchivedExams] = useState<ArchivedExamRecord[]>([]);
  const [archivingExamId, setArchivingExamId] = useState<number | null>(null);
  const [archiveGradeDraft, setArchiveGradeDraft] = useState("");
  const [bulkSyllabusExamId, setBulkSyllabusExamId] = useState<number | null>(null);
  const [bulkSyllabusText, setBulkSyllabusText] = useState("");
  const [dashboardDensity, setDashboardDensity] = useState<"full" | "compact">(
    "full"
  );
  const [breakMap, setBreakMap] = useState<DailyBreakMap>({});
  const [mockScoresList, setMockScoresList] = useState<MockScoreEntry[]>([]);
  const [weekdaySchedule, setWeekdaySchedule] = useState<WeekdayGoalSchedule>(
    DEFAULT_WEEKDAY_GOAL_SCHEDULE
  );
  const [activeMilestone, setActiveMilestone] = useState<StudyMilestone | null>(
    null
  );
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSyncedGoalRef = useRef<number | null>(null);
  const lastAutoSyncedManualGoalRef = useRef<number | null>(null);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        headerMenuRef.current &&
        !headerMenuRef.current.contains(event.target as Node)
      ) {
        setHeaderMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [headerMenuOpen]);

  const router = useRouter();
  const { toast, refreshSchedules } = useNotifications();

  useEffect(() => {
    const fetchDashboardData = async () => {
      const user = await getFastSessionUser();

      if (!user) {
        router.push("/login");
        return;
      }

      setCurrentUserId(user.id);

      let hydratedFromLocal = false;
      const persistedSessions = readCachedSessions(user.id);
      if (persistedSessions && persistedSessions.sessions.length > 0) {
        setSessions(persistedSessions.sessions as StudySession[]);
        hydratedFromLocal = true;
        setIsLoading(false);
      }

      const persistedSubjects = readCachedSubjects(user.id);
      if (persistedSubjects && persistedSubjects.length > 0) {
        const persistedColors: Record<string, string | null> = {};
        for (const sub of persistedSubjects) {
          persistedColors[sub.name] = sub.color ?? null;
        }
        setColorBySubject(persistedColors);
        setAvailableSubjects(persistedSubjects.map((s) => s.name));
      }

      const persistedMeta = readCachedDashboardMeta(user.id);
      if (persistedMeta) {
        if (typeof persistedMeta.dailyGoalMinutes === "number") {
          setDailyGoalMinutes(persistedMeta.dailyGoalMinutes);
        }
        if ("username" in persistedMeta) {
          setUsername(persistedMeta.username ?? null);
        }
        if (Array.isArray(persistedMeta.exams)) {
          setExams(persistedMeta.exams as ExamItem[]);
        }
      }

      const dashCacheKey = `studytracker_dash_cache_v1_${user.id}`;
      try {
        const cachedRaw = sessionStorage.getItem(dashCacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            dailyGoalMinutes?: number;
            username?: string | null;
            colorBySubject?: Record<string, string | null>;
            availableSubjects?: string[];
            sessions?: StudySession[];
            exams?: ExamItem[];
          };
          if (!persistedMeta && typeof cached.dailyGoalMinutes === "number") {
            setDailyGoalMinutes(cached.dailyGoalMinutes);
          }
          if (!persistedMeta && "username" in cached) {
            setUsername(cached.username ?? null);
          }
          if (!persistedSubjects && cached.colorBySubject) {
            setColorBySubject(cached.colorBySubject);
          }
          if (!persistedSubjects && Array.isArray(cached.availableSubjects)) {
            setAvailableSubjects(cached.availableSubjects);
          }
          if (!hydratedFromLocal && Array.isArray(cached.sessions)) {
            setSessions(cached.sessions);
            setIsLoading(false);
          }
          if (!persistedMeta && Array.isArray(cached.exams)) {
            setExams(cached.exams);
          }
        }
      } catch {
        // Ignore malformed cache
      }

      type ResolvedDashProfile = {
        daily_goal_minutes?: number | null;
        username?: string | null;
        avatar_url?: string | null;
        profile_effect?: string | null;
        unlocked_effects?: unknown;
      };

      const fetchProfileRow = async (): Promise<ResolvedDashProfile | null> => {
        const attempts = [
          "daily_goal_minutes, username, avatar_url, profile_effect, unlocked_effects",
          "daily_goal_minutes, username, avatar_url, profile_effect",
          "daily_goal_minutes, username, avatar_url",
          "daily_goal_minutes, username",
          "daily_goal_minutes",
        ];

        for (const cols of attempts) {
          const res = await supabase
            .from("profiles")
            .select(cols)
            .eq("user_id", user.id)
            .maybeSingle();

          if (!res.error) {
            return (res.data as ResolvedDashProfile | null) ?? null;
          }
          if (
            res.error.code !== "42703" &&
            !res.error.message.includes("column") &&
            !res.error.message.includes("profile_effect") &&
            !res.error.message.includes("avatar_url") &&
            !res.error.message.includes("username") &&
            !res.error.message.includes("unlocked_effects")
          ) {
            console.error(res.error);
            break;
          }
        }
        return null;
      };

      const fetchSubjects = async () => {
        const fullSubjectRes = await supabase
          .from("subjects")
          .select("name, color")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (
          fullSubjectRes.error &&
          fullSubjectRes.error.message.includes("color")
        ) {
          const fallbackSubjectRes = await supabase
            .from("subjects")
            .select("name")
            .eq("user_id", user.id)
            .order("created_at", { ascending: true });
          return (fallbackSubjectRes.data || []) as {
            name: string;
            color?: string | null;
          }[];
        }
        if (!fullSubjectRes.error) {
          return (fullSubjectRes.data || []) as {
            name: string;
            color?: string | null;
          }[];
        }
        return [];
      };

      const fetchSessions = async () => {
        const res = await syncUserSessionsDelta(user.id, {
          includeNote: true,
          maxRows: 5000,
        });
        return res;
      };

      const fetchExams = async () => {
        const fullExamsRes = await supabase
          .from("exams")
          .select("id, title, subject, exam_date, target_hours")
          .eq("user_id", user.id)
          .order("exam_date", { ascending: true });

        if (
          fullExamsRes.error &&
          (fullExamsRes.error.message.includes("target_hours") ||
            fullExamsRes.error.code === "42703")
        ) {
          setExamsTargetColMissing(true);
          const fallbackExamsRes = await supabase
            .from("exams")
            .select("id, title, subject, exam_date")
            .eq("user_id", user.id)
            .order("exam_date", { ascending: true });
          return fallbackExamsRes;
        }
        return fullExamsRes;
      };

      const [
        resolvedProfile,
        subjectRows,
        initialSessionsRes,
        examsRes,
        resolvedBilling,
        loadedFreezes,
      ] = await Promise.all([
        fetchProfileRow(),
        fetchSubjects(),
        fetchSessions(),
        fetchExams(),
        loadUserBillingProfile(user.id),
        loadStreakFreezes(user.id),
      ]);

      let resolvedSessionsRes = initialSessionsRes;
      if (
        resolvedSessionsRes.usedDelta &&
        subjectRows.length > 0 &&
        findOrphanedSessionSubjects(resolvedSessionsRes.sessions, subjectRows)
          .length > 0
      ) {
        resolvedSessionsRes = await syncUserSessionsDelta(user.id, {
          includeNote: true,
          forceFull: true,
          maxRows: 5000,
        });
      }
      const loadedSessions = resolvedSessionsRes.sessions as StudySession[];

      setBillingProfile(resolvedBilling);
      setStreakFreezes(loadedFreezes);

      const resolvedBundle = resolvedProfile?.profile_effect
        ? parseProfileEffectBundle(resolvedProfile.profile_effect)
        : loadLocalProfileEffectBundle();
      setEffectPref(resolvedBundle.effectPref);
      setCustomGifUrl(resolvedBundle.customGifUrl);

      let dbUnlockedEffects: ProfileEffectId[] = [];
      if (resolvedProfile && "unlocked_effects" in resolvedProfile) {
        dbUnlockedEffects = sanitizeUnlockedChallengeEffects(
          resolvedProfile.unlocked_effects
        );
      } else {
        const dbUnlockedMap = await fetchUnlockedChallengeEffectsForUsers([
          user.id,
        ]);
        dbUnlockedEffects = dbUnlockedMap[user.id] ?? [];
      }

      const mergedChallengeEffects = Array.from(
        new Set([
          ...dbUnlockedEffects,
          ...loadUnlockedChallengeEffects(user.id),
        ])
      );
      setUnlockedChallengeEffects(mergedChallengeEffects);
      if (dbUnlockedEffects.length > 0) {
        saveUnlockedChallengeEffects(user.id, mergedChallengeEffects);
      }

      const isOfflineNow =
        typeof navigator !== "undefined" && navigator.onLine === false;

      let resolvedDailyGoal = persistedMeta?.dailyGoalMinutes ?? 120;
      if (resolvedProfile) {
        if (typeof resolvedProfile.daily_goal_minutes === "number") {
          resolvedDailyGoal = resolvedProfile.daily_goal_minutes;
          setDailyGoalMinutes(resolvedProfile.daily_goal_minutes);
          try {
            window.localStorage.setItem(
              `${DAILY_GOAL_CACHE_PREFIX}${user.id}`,
              String(resolvedProfile.daily_goal_minutes)
            );
          } catch {
            // Ignore storage quota errors
          }
        }
        setUsername(resolvedProfile.username ?? null);
        setAvatarUrl(resolvedProfile.avatar_url ?? null);
        setRemoteProfileEffectRaw(resolvedProfile.profile_effect ?? null);
      } else if (!isOfflineNow) {
        await supabase.from("profiles").upsert(
          {
            user_id: user.id,
            daily_goal_minutes: 120,
          },
          { onConflict: "user_id" }
        );
        setDailyGoalMinutes(120);
      }

      const colors: Record<string, string | null> = {};
      subjectRows.forEach((s) => {
        colors[s.name] = s.color ?? null;
      });
      const subjectNames = subjectRows.map((s) => s.name);
      if (subjectRows.length > 0 || !isOfflineNow || !persistedSubjects) {
        setColorBySubject(colors);
        setAvailableSubjects(subjectNames);
        if (subjectRows.length > 0 || !isOfflineNow) {
          writeCachedSubjects(user.id, subjectRows);
        }
      }

      setSessions(loadedSessions);

      let loadedExams: ExamItem[] = [];
      if (examsRes.error) {
        setExamsUseLocalFallback(true);
        const savedLocal = localStorage.getItem(`studyExams_${user.id}`);
        if (savedLocal) {
          try {
            loadedExams = JSON.parse(savedLocal) as ExamItem[];
            setExams(loadedExams);
          } catch {
            if (!persistedMeta?.exams) setExams([]);
          }
        } else if (Array.isArray(persistedMeta?.exams)) {
          loadedExams = persistedMeta.exams as ExamItem[];
        }
      } else {
        setExamsUseLocalFallback(false);
        const localTargets = readLocalExamTargets(user.id);
        loadedExams = ((examsRes.data || []) as ExamItem[]).map((ex) => ({
          ...ex,
          target_hours: ex.target_hours ?? localTargets[String(ex.id)] ?? null,
        }));
        setExams(loadedExams);
      }

      if (!isOfflineNow && (resolvedProfile || !examsRes.error)) {
        writeCachedDashboardMeta(user.id, {
          dailyGoalMinutes: resolvedDailyGoal,
          username:
            resolvedProfile?.username ?? persistedMeta?.username ?? null,
          exams: loadedExams.slice(0, 40),
        });
      }

      setDailyGoalMode(loadDailyGoalMode(user.id));
      setManualSubjectGoals(loadManualSubjectGoals(user.id));
      setExamPlannerPrefs(loadExamPlannerPrefs(user.id));
      setTodayFocusOverrides(loadTodayFocusOverrides(user.id));
      setExamSyllabi(loadAllExamSyllabi(user.id));
      setDueReviews(getDueReviewItems(user.id));
      setArchivedExams(loadArchivedExams(user.id));
      setWeekdaySchedule(loadWeekdayGoalSchedule(user.id));
      setBreakMap(loadDailyBreakMap(user.id));
      setMockScoresList(loadAllMockScores(user.id));
      try {
        const savedDensity = localStorage.getItem(
          `studytracker_dashboard_density_v1_${user.id}`
        );
        setDashboardDensity(savedDensity === "compact" ? "compact" : "full");
      } catch {
        setDashboardDensity("full");
      }
      if (
        (!resolvedProfile?.username || subjectNames.length === 0) &&
        loadedSessions.length === 0 &&
        !isOnboardingCompleted(user.id)
      ) {
        setShowOnboarding(true);
      }
      try {
        const dismissKey = `studyFocusCheckDismissed_${user.id}_${toStudyDayKey(new Date())}`;
        setDismissedFocusCheck(localStorage.getItem(dismissKey) === "1");
      } catch {
        setDismissedFocusCheck(false);
      }

      try {
        sessionStorage.setItem(
          dashCacheKey,
          JSON.stringify({
            dailyGoalMinutes: resolvedDailyGoal,
            username: resolvedProfile?.username ?? null,
            colorBySubject: colors,
            availableSubjects: subjectNames,
            sessions: loadedSessions.slice(0, 300),
            exams: loadedExams.slice(0, 40),
          })
        );
      } catch {
        // Ignore storage quota errors
      }

      setIsLoading(false);
    };

    fetchDashboardData();

    const handleBillingUpdated = async () => {
      const user = await getFastSessionUser();
      if (!user) return;
      const [nextBilling, nextFreezes] = await Promise.all([
        loadUserBillingProfile(user.id),
        loadStreakFreezes(user.id),
      ]);
      setBillingProfile(nextBilling);
      setStreakFreezes(nextFreezes);
    };

    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);

    return () => {
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    };
  }, [router]);

  useEffect(() => {
    if (!currentUserId || typeof window === "undefined") return;
    const syncLocalDashQueues = () => {
      setExamPlannerPrefs(loadExamPlannerPrefs(currentUserId));
      setTodayFocusOverrides(loadTodayFocusOverrides(currentUserId));
      setExamSyllabi(loadAllExamSyllabi(currentUserId));
      setDueReviews(getDueReviewItems(currentUserId));
      setWeekdaySchedule(loadWeekdayGoalSchedule(currentUserId));
      setArchivedExams(loadArchivedExams(currentUserId));
      setBreakMap(loadDailyBreakMap(currentUserId));
      setMockScoresList(loadAllMockScores(currentUserId));
      setManualSubjectGoals(loadManualSubjectGoals(currentUserId));
      try {
        const savedDensity = localStorage.getItem(
          `studytracker_dashboard_density_v1_${currentUserId}`
        );
        setDashboardDensity(savedDensity === "compact" ? "compact" : "full");
      } catch {
        setDashboardDensity("full");
      }
    };
    window.addEventListener(EXAM_SYLLABUS_UPDATED_EVENT, syncLocalDashQueues);
    window.addEventListener(REVIEW_QUEUE_UPDATED_EVENT, syncLocalDashQueues);
    window.addEventListener(WEEKDAY_GOALS_UPDATED_EVENT, syncLocalDashQueues);
    window.addEventListener(BREAK_LOGS_UPDATED_EVENT, syncLocalDashQueues);
    window.addEventListener(MOCK_SCORES_UPDATED_EVENT, syncLocalDashQueues);
    window.addEventListener(
      MANUAL_SUBJECT_GOALS_UPDATED_EVENT,
      syncLocalDashQueues
    );
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, syncLocalDashQueues);
    return () => {
      window.removeEventListener(
        EXAM_SYLLABUS_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        REVIEW_QUEUE_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        MOCK_SCORES_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        MANUAL_SUBJECT_GOALS_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        WEEKDAY_GOALS_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        BREAK_LOGS_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        MOCK_SCORES_UPDATED_EVENT,
        syncLocalDashQueues
      );
      window.removeEventListener(
        CLOUD_PREFS_HYDRATED_EVENT,
        syncLocalDashQueues
      );
    };
  }, [currentUserId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const syncWrappedParam = async () => {
      await Promise.resolve();
      if (!active) return;
      const wrapped = new URLSearchParams(window.location.search).get("wrapped");
      if (wrapped === "month" || wrapped === "week" || wrapped === "today") {
        setShareCardPeriod(wrapped);
        setShowShareCard(true);
      }
    };
    void syncWrappedParam();
    return () => {
      active = false;
    };
  }, []);

const DAILY_GOAL_CACHE_PREFIX = "studytracker_daily_goal_cache_v1_";
const DAILY_GOAL_UPDATED_EVENT = "studytracker-daily-goal-updated";

const saveDailyGoal = useCallback(
    async (newGoalMinutes: number) => {
      const clamped = Math.max(5, Math.min(1440, Math.round(newGoalMinutes)));
      setDailyGoalMinutes(clamped);

      const syncGoalCache = (uid: string) => {
        if (typeof window === "undefined") return;
        try {
          window.localStorage.setItem(
            `${DAILY_GOAL_CACHE_PREFIX}${uid}`,
            String(clamped)
          );
          window.dispatchEvent(
            new CustomEvent(DAILY_GOAL_UPDATED_EVENT, {
              detail: { userId: uid, dailyGoalMinutes: clamped },
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      };

      if (currentUserId) {
        syncGoalCache(currentUserId);
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) return;
      syncGoalCache(user.id);

      const { error } = await supabase
        .from("profiles")
        .update({
          daily_goal_minutes: clamped,
        })
        .eq("user_id", user.id);

      if (error) {
        toast.error("Could not save goal", error.message);
      }
    },
    [currentUserId, toast]
  );

  const isPro = billingProfile.isPro;
  const isAtFreeExamLimit = !isPro && exams.length >= FREE_MAX_EXAMS;
  const activePlannedExamCount = exams.filter(
    (ex) =>
      getExamDaysRemaining(ex.exam_date) >= 0 &&
      typeof ex.target_hours === "number" &&
      ex.target_hours > 0
  ).length;
  const canAddNewExamTarget =
    isPro || activePlannedExamCount < FREE_MAX_PLANNED_EXAMS;

  const handleUseStreakFreeze = async (targetDateKey: string) => {
    if (!currentUserId || isApplyingFreeze) return;
    if (!isPro) {
      toast.info(
        "Streak Freeze is a StudyTracker Pro feature",
        "Upgrade to Pro or activate your 1-month free trial to get 2 monthly streak freezes.",
        "/pricing"
      );
      return;
    }

    setIsApplyingFreeze(true);
    const res = await activateStreakFreeze(currentUserId, targetDateKey);
    setIsApplyingFreeze(false);

    if (!res.ok) {
      toast.error("Could not activate Streak Freeze", res.error);
      return;
    }

    if (res.state) {
      setStreakFreezes(res.state);
    }
    triggerHaptic("success");
    toast.success(
      "❄️ Streak Freeze Activated!",
      `${targetDateKey} is now protected (${res.state?.remainingThisMonth ?? 0}/${res.state?.monthlyLimit ?? 2} left this month).`
    );
  };

  const handleAddExam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || isSavingExam) return;

    if (isAtFreeExamLimit) {
      toast.info(
        `Free plan limit reached (${FREE_MAX_EXAMS} exams)`,
        "Upgrade to StudyTracker Pro or activate your 1-month free trial for unlimited exam countdowns.",
        "/pricing"
      );
      return;
    }

    const cleanedTitle = examTitle.trim();
    if (!cleanedTitle || !examDate) return;

    const parsedTarget =
      canAddNewExamTarget && examTargetHours.trim()
        ? Math.max(0, Math.min(2000, Number(examTargetHours) || 0))
        : null;
    const validTarget = parsedTarget && parsedTarget > 0 ? parsedTarget : null;

    if (!canAddNewExamTarget && examTargetHours.trim()) {
      toast.info(
        `Free plan syncs ${FREE_MAX_PLANNED_EXAMS} active exam`,
        "Upgrade to StudyTracker Pro to add daily study targets to multiple exams.",
        "/pricing"
      );
    }

    setIsSavingExam(true);

    if (examsUseLocalFallback) {
      const localItem: ExamItem = {
        id: Date.now(),
        title: cleanedTitle,
        subject: examSubject || null,
        exam_date: examDate,
        target_hours: validTarget,
      };
      const updated = [...exams, localItem].sort((a, b) =>
        a.exam_date.localeCompare(b.exam_date)
      );
      setExams(updated);
      localStorage.setItem(
        `studyExams_${currentUserId}`,
        JSON.stringify(updated)
      );
      setExamTitle("");
      setExamDate("");
      setExamTargetHours("");
      setShowAddExam(false);
      setIsSavingExam(false);
      toast.success("Exam countdown added!", cleanedTitle);
      return;
    }

    let insertedExam: ExamItem | null = null;

    if (!examsTargetColMissing) {
      const fullInsert = await supabase
        .from("exams")
        .insert({
          user_id: currentUserId,
          title: cleanedTitle,
          subject: examSubject || null,
          exam_date: examDate,
          target_hours: validTarget,
        })
        .select("id, title, subject, exam_date, target_hours")
        .single();

      if (
        fullInsert.error &&
        (fullInsert.error.message.includes("target_hours") ||
          fullInsert.error.code === "42703")
      ) {
        setExamsTargetColMissing(true);
      } else if (fullInsert.error) {
        setIsSavingExam(false);
        toast.error("Could not add exam", fullInsert.error.message);
        return;
      } else {
        insertedExam = fullInsert.data as ExamItem;
      }
    }

    if (!insertedExam) {
      const fallbackInsert = await supabase
        .from("exams")
        .insert({
          user_id: currentUserId,
          title: cleanedTitle,
          subject: examSubject || null,
          exam_date: examDate,
        })
        .select("id, title, subject, exam_date")
        .single();

      if (fallbackInsert.error) {
        setIsSavingExam(false);
        toast.error("Could not add exam", fallbackInsert.error.message);
        return;
      }
      insertedExam = {
        ...(fallbackInsert.data as ExamItem),
        target_hours: validTarget,
      };
      if (validTarget) {
        writeLocalExamTarget(currentUserId, insertedExam.id, validTarget);
      }
    }

    setIsSavingExam(false);

    const updated = [...exams, insertedExam].sort((a, b) =>
      a.exam_date.localeCompare(b.exam_date)
    );
    setExams(updated);
    setExamTitle("");
    setExamDate("");
    setExamTargetHours("");
    setShowAddExam(false);
    triggerHaptic("success");
    toast.success("Exam countdown added!", cleanedTitle);
    refreshSchedules();
  };

  const openExamEditor = (exam: ExamItem, defaultHours?: string) => {
    setEditingTargetExamId(exam.id);
    setEditingExamDateVal(exam.exam_date);
    setEditingExamSubjectVal(exam.subject ?? "");
    setEditingTargetHoursVal(
      defaultHours ?? (exam.target_hours ? String(exam.target_hours) : "")
    );
  };

  const handleSaveExamTarget = async (examId: number) => {
    if (!currentUserId) return;
    const nextDate = editingExamDateVal.trim();
    const nextSubject = editingExamSubjectVal.trim() || null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(nextDate)) {
      toast.error("Please choose a valid exam date");
      return;
    }

    const targetExam = exams.find((ex) => ex.id === examId);
    const alreadyHasTarget = Boolean(
      targetExam?.target_hours && targetExam.target_hours > 0
    );
    const num = Math.max(0, Math.min(2000, Number(editingTargetHoursVal) || 0));
    const nextVal = num > 0 ? Number(num.toFixed(1)) : null;

    if (nextVal !== null && !isPro && !alreadyHasTarget && !canAddNewExamTarget) {
      toast.info(
        `Free plan includes ${FREE_MAX_PLANNED_EXAMS} exam in Today's Study Plan`,
        "Upgrade to StudyTracker Pro or activate your 1-month free trial to sync all exams automatically.",
        "/pricing"
      );
      return;
    }

    writeLocalExamTarget(currentUserId, examId, nextVal);

    if (examsUseLocalFallback) {
      const updated = exams
        .map((ex) =>
          ex.id === examId
            ? {
                ...ex,
                exam_date: nextDate,
                subject: nextSubject,
                target_hours: nextVal,
              }
            : ex
        )
        .sort((a, b) => a.exam_date.localeCompare(b.exam_date));
      setExams(updated);
      localStorage.setItem(
        `studyExams_${currentUserId}`,
        JSON.stringify(updated)
      );
    } else {
      let updateErr: { message: string; code?: string } | null = null;
      if (!examsTargetColMissing) {
        const res = await supabase
          .from("exams")
          .update({
            exam_date: nextDate,
            subject: nextSubject,
            target_hours: nextVal,
          })
          .eq("id", examId)
          .eq("user_id", currentUserId);
        if (
          res.error &&
          (res.error.message.includes("target_hours") ||
            res.error.code === "42703")
        ) {
          setExamsTargetColMissing(true);
          const fallbackRes = await supabase
            .from("exams")
            .update({ exam_date: nextDate, subject: nextSubject })
            .eq("id", examId)
            .eq("user_id", currentUserId);
          updateErr = fallbackRes.error;
        } else {
          updateErr = res.error;
        }
      } else {
        const fallbackRes = await supabase
          .from("exams")
          .update({ exam_date: nextDate, subject: nextSubject })
          .eq("id", examId)
          .eq("user_id", currentUserId);
        updateErr = fallbackRes.error;
      }

      if (updateErr) {
        toast.error("Could not update exam", updateErr.message);
        return;
      }

      setExams((prev) =>
        prev
          .map((ex) =>
            ex.id === examId
              ? {
                  ...ex,
                  exam_date: nextDate,
                  subject: nextSubject,
                  target_hours: nextVal,
                }
              : ex
          )
          .sort((a, b) => a.exam_date.localeCompare(b.exam_date))
      );
    }

    setEditingTargetExamId(null);
    setEditingTargetHoursVal("");
    setEditingExamDateVal("");
    setEditingExamSubjectVal("");
    triggerHaptic("success");
    toast.success("Exam updated!", nextSubject ? `${nextSubject} · ${nextDate}` : nextDate);
    refreshSchedules();
  };

  useEffect(() => {
    if (!showShareCard || shareReferralCode || !currentUserId) return;
    let active = true;
    void loadReferralSummary()
      .then((res) => {
        if (active && res.data?.referral_code) {
          setShareReferralCode(res.data.referral_code);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [showShareCard, shareReferralCode, currentUserId]);

  const handleDeleteExam = async (examId: number) => {
    if (!currentUserId) return;

    if (examsUseLocalFallback) {
      const updated = exams.filter((ex) => ex.id !== examId);
      setExams(updated);
      localStorage.setItem(
        `studyExams_${currentUserId}`,
        JSON.stringify(updated)
      );
      return;
    }

    const { error } = await supabase
      .from("exams")
      .delete()
      .eq("id", examId)
      .eq("user_id", currentUserId);

    if (error) {
      toast.error("Could not remove exam");
      return;
    }

    setExams((prev) => prev.filter((ex) => ex.id !== examId));
    refreshSchedules();
  };

  const today = new Date();

  const sessionsByDay = useMemo(() => {
    const map = new Map<string, StudySession[]>();
    for (const session of sessions) {
      const key = toStudyDayKey(new Date(session.created_at));
      const existing = map.get(key);
      if (existing) {
        existing.push(session);
      } else {
        map.set(key, [session]);
      }
    }
    return map;
  }, [sessions]);

  const {
    todaySeconds,
    weekSeconds,
    monthSeconds,
    studiedDaysThisWeek,
    dailyAverageSeconds,
    weekData,
    maxDaySeconds,
    totalAllTimeSeconds,
    todayTimeRange,
    todaySubjectTimeRanges,
  } = useMemo(() => {
    const now = new Date();
    const todayDateKey = toStudyDayKey(now);

    const todaySessionsList = sessionsByDay.get(todayDateKey) ?? [];
    const nextTodaySeconds = todaySessionsList.reduce(
      (total, session) => total + session.duration,
      0
    );

    const weekStart = getStudyWeekStartDate(now);
    const weekStartCal = new Date(
      weekStart.getFullYear(),
      weekStart.getMonth(),
      weekStart.getDate()
    );

    const last7Start = getStudyDayDate(now);
    last7Start.setDate(last7Start.getDate() - 6);
    last7Start.setHours(4, 0, 0, 0);

    const { year: targetYear, month: targetMonth } = getStudyMonthInfo(now);

    let nextWeekSeconds = 0;
    let nextMonthSeconds = 0;
    let nextLast7DaysSeconds = 0;
    let nextTotalAllTimeSeconds = 0;
    const weekDayKeys = new Set<string>();

    for (const session of sessions) {
      nextTotalAllTimeSeconds += session.duration;
      const sessionDate = new Date(session.created_at);
      const sessionStudyMonth = getStudyMonthInfo(sessionDate);
      if (
        sessionStudyMonth.year === targetYear &&
        sessionStudyMonth.month === targetMonth
      ) {
        nextMonthSeconds += session.duration;
      }
      if (sessionDate >= weekStart && sessionDate <= now) {
        nextWeekSeconds += session.duration;
        weekDayKeys.add(toStudyDayKey(sessionDate));
      }
      if (sessionDate >= last7Start && sessionDate <= now) {
        nextLast7DaysSeconds += session.duration;
      }
    }

    const nextWeekData = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
      (dayLabel, index) => {
        const date = new Date(weekStartCal);
        date.setDate(weekStartCal.getDate() + index);

        const daySessions = sessionsByDay.get(toCalendarDateKey(date)) ?? [];
        const totalSeconds = daySessions.reduce(
          (total, session) => total + session.duration,
          0
        );

        const perSubject: Record<string, number> = {};
        daySessions.forEach((s) => {
          perSubject[s.subject] = (perSubject[s.subject] || 0) + s.duration;
        });

        const segments = Object.entries(perSubject)
          .map(([subject, secs]) => ({
            subject,
            seconds: secs,
            color: resolveSubjectColor(subject, colorBySubject),
          }))
          .sort((a, b) => b.seconds - a.seconds);

        return {
          day: dayLabel,
          seconds: totalSeconds,
          segments,
        };
      }
    );

    const nextMaxDaySeconds = Math.max(
      ...nextWeekData.map((d) => d.seconds),
      1
    );

    return {
      todaySeconds: nextTodaySeconds,
      weekSeconds: nextWeekSeconds,
      monthSeconds: nextMonthSeconds,
      studiedDaysThisWeek: weekDayKeys.size,
      dailyAverageSeconds: Math.floor(nextLast7DaysSeconds / 7),
      weekData: nextWeekData,
      maxDaySeconds: nextMaxDaySeconds,
      totalAllTimeSeconds: nextTotalAllTimeSeconds,
      todayTimeRange: computeSessionTimeRange(todaySessionsList),
      todaySubjectTimeRanges: computeSubjectTimeRanges(todaySessionsList),
    };
  }, [sessions, sessionsByDay, colorBySubject]);

  const todaySecondsBySubject = useMemo(() => {
    const todayKey = toStudyDayKey(new Date());
    const map: Record<string, number> = {};
    for (const s of sessionsByDay.get(todayKey) ?? []) {
      const name = (s.subject || "").trim();
      if (!name) continue;
      map[name] = (map[name] || 0) + (Number(s.duration) || 0);
    }
    return map;
  }, [sessionsByDay]);

  const manualSubjectPlan = useMemo(
    () =>
      computeManualSubjectGoalProgress(
        manualSubjectGoals,
        todaySecondsBySubject
      ),
    [manualSubjectGoals, todaySecondsBySubject]
  );

  const manualSubjectCandidates = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    const add = (raw: string | null | undefined) => {
      const name = (raw || "").trim();
      if (!name || seen.has(name)) return;
      seen.add(name);
      out.push(name);
    };
    availableSubjects.forEach(add);
    exams.forEach((e) => add(e.subject || e.title));
    Object.keys(manualSubjectGoals).forEach(add);
    sessions.slice(0, 60).forEach((s) => add(s.subject));
    return out;
  }, [availableSubjects, exams, manualSubjectGoals, sessions]);

  const formatDuration = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);

    if (hours > 0) {
      return `${hours}h ${minutes}m`;
    }
    if (minutes > 0) {
      return `${minutes}m`;
    }
    return `${totalSeconds}s`;
  };

  // Compact label for tight chart/calendar cells on mobile
  const formatCompact = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    if (hours > 0 && minutes > 0) return `${hours}h${minutes}m`;
    if (hours > 0) return `${hours}h`;
    if (minutes > 0) return `${minutes}m`;
    return `${totalSeconds}s`;
  };

  const effectiveDailyGoalMinutes =
    dailyGoalMode === "exam_plan"
      ? dailyGoalMinutes
      : manualSubjectPlan.totalTargetMinutes > 0
        ? manualSubjectPlan.totalTargetMinutes
        : resolveDailyGoalForDate(today, dailyGoalMinutes, weekdaySchedule);
  const dailyGoalSeconds = effectiveDailyGoalMinutes * 60;
  const dailyGoalProgress =
    dailyGoalSeconds > 0
      ? Math.min((todaySeconds / dailyGoalSeconds) * 100, 100)
      : 0;

  const {
    bestDay,
    totalDaysStudied,
    avgSessionSeconds,
    goalHitsLast7,
    goalHitRatePct,
    peakFocusHour,
  } = useMemo(() => {
    const dailyTotals: Record<string, number> = {};
    const hourTotals = new Array<number>(24).fill(0);

    for (const s of sessions) {
      if (s.duration <= 0) continue;
      const d = new Date(s.created_at);
      const key = toStudyDayKey(d);
      dailyTotals[key] = (dailyTotals[key] || 0) + s.duration;
      const hour = d.getHours();
      hourTotals[hour] = (hourTotals[hour] || 0) + s.duration;
    }

    const keys = Object.keys(dailyTotals);
    const daysCount = keys.length;

    let bestKey: string | null = null;
    let bestSeconds = 0;
    for (const key of keys) {
      if (dailyTotals[key] > bestSeconds) {
        bestSeconds = dailyTotals[key];
        bestKey = key;
      }
    }

    const now = new Date();
    let resolvedBestDay: { seconds: number; dateLabel: string } | null = null;
    if (bestKey && bestSeconds > 0) {
      const currentTodayKey = toStudyDayKey(now);
      let dateLabel = bestKey;
      if (bestKey === currentTodayKey) {
        dateLabel = "Today";
      } else {
        const [y, m, d] = bestKey.split("-").map(Number);
        const parsed = new Date(y, (m || 1) - 1, d || 1);
        dateLabel = parsed.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: y === now.getFullYear() ? undefined : "numeric",
        });
      }
      resolvedBestDay = { seconds: bestSeconds, dateLabel };
    }

    let hitsLast7 = 0;
    if (dailyGoalSeconds > 0) {
      const studyToday = getStudyDayDate(now);
      for (let i = 0; i < 7; i += 1) {
        const check = new Date(studyToday);
        check.setDate(studyToday.getDate() - i);
        const key = toCalendarDateKey(check);
        if ((dailyTotals[key] || 0) >= dailyGoalSeconds) {
          hitsLast7 += 1;
        }
      }
    }
    const hitRatePct = Math.round((hitsLast7 / 7) * 100);

    let peakHourIdx = -1;
    let peakHourSecs = 0;
    for (let h = 0; h < 24; h += 1) {
      if (hourTotals[h] > peakHourSecs) {
        peakHourSecs = hourTotals[h];
        peakHourIdx = h;
      }
    }

    let resolvedPeakFocus: { hourLabel: string; chronotype: string } | null =
      null;
    if (peakHourIdx >= 0 && peakHourSecs > 0) {
      const hourLabel =
        peakHourIdx === 0
          ? "12 AM"
          : peakHourIdx < 12
            ? `${peakHourIdx} AM`
            : peakHourIdx === 12
              ? "12 PM"
              : `${peakHourIdx - 12} PM`;

      const chronotype =
        peakHourIdx >= 5 && peakHourIdx <= 11
          ? "Early Bird 🌅"
          : peakHourIdx >= 12 && peakHourIdx <= 16
            ? "Afternoon Flow ☀️"
            : peakHourIdx >= 17 && peakHourIdx <= 20
              ? "Evening Focus 🌇"
              : "Night Owl 🦉";

      resolvedPeakFocus = { hourLabel, chronotype };
    }

    const validSessionsCount = sessions.filter((s) => s.duration > 0).length;
    const totalSecs = sessions.reduce((sum, s) => sum + s.duration, 0);
    const avgSecs =
      validSessionsCount > 0 ? Math.round(totalSecs / validSessionsCount) : 0;

    return {
      bestDay: resolvedBestDay,
      totalDaysStudied: daysCount,
      avgSessionSeconds: avgSecs,
      goalHitsLast7: hitsLast7,
      goalHitRatePct: hitRatePct,
      peakFocusHour: resolvedPeakFocus,
    };
  }, [sessions, dailyGoalSeconds]);

  const subjectTotals = useMemo(
    () =>
      sessions.reduce<Record<string, number>>((totals, session) => {
        totals[session.subject] =
          (totals[session.subject] || 0) + session.duration;
        return totals;
      }, {}),
    [sessions]
  );

  const todaySubjectTotals = useMemo(() => {
    const now = new Date();
    return sessions.reduce<Record<string, number>>((totals, session) => {
      const sessionDate = new Date(session.created_at);
      if (
        sessionDate.getFullYear() === now.getFullYear() &&
        sessionDate.getMonth() === now.getMonth() &&
        sessionDate.getDate() === now.getDate()
      ) {
        totals[session.subject] =
          (totals[session.subject] || 0) + session.duration;
      }
      return totals;
    }, {});
  }, [sessions]);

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

  const applyUpdatedManualSubjectGoals = (saved: ManualSubjectGoalsMap) => {
    setManualSubjectGoals(saved);
    const nextTotal = Object.values(saved).reduce(
      (sum, val) => sum + (Number.isFinite(val) && val > 0 ? Math.round(val) : 0),
      0
    );
    if (nextTotal > 0) {
      lastAutoSyncedManualGoalRef.current = nextTotal;
      void saveDailyGoal(nextTotal);
    }
  };

  const handleCopyExamHoursToManual = () => {
    if (!currentUserId || examDailyPlan.todayItems.length === 0) return;
    const next: ManualSubjectGoalsMap = { ...manualSubjectGoals };
    for (const item of examDailyPlan.todayItems) {
      const key = (item.exam.subject || item.exam.title || "").trim();
      if (!key) continue;
      next[key] = Math.max(0, Math.round(item.todayTargetMinutes));
    }
    const saved = saveManualSubjectGoals(currentUserId, next);
    applyUpdatedManualSubjectGoals(saved);
    setIsEditingManualSubjectGoals(true);
    toast.success("Copied today's exam hours into your manual targets");
  };

  const examFocusCheck = useMemo(
    () =>
      analyzeExamFocusCheck({
        exams,
        sessions,
        subjects: availableSubjects,
      }),
    [exams, sessions, availableSubjects]
  );

  const handleDismissFocusCheck = () => {
    setDismissedFocusCheck(true);
    if (!currentUserId) return;
    try {
      const dismissKey = `studyFocusCheckDismissed_${currentUserId}_${toStudyDayKey(new Date())}`;
      localStorage.setItem(dismissKey, "1");
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (
      isLoading ||
      !currentUserId ||
      dailyGoalMode !== "exam_plan" ||
      examDailyPlan.totalTodayTargetMinutes <= 0
    ) {
      return;
    }

    const nextGoal = examDailyPlan.totalTodayTargetMinutes;
    if (
      dailyGoalMinutes === nextGoal ||
      lastAutoSyncedGoalRef.current === nextGoal
    ) {
      return;
    }

    let cancelled = false;
    const syncExamGoal = async () => {
      await Promise.resolve();
      if (cancelled) return;
      lastAutoSyncedGoalRef.current = nextGoal;
      await saveDailyGoal(nextGoal);
    };
    void syncExamGoal();

    return () => {
      cancelled = true;
    };
  }, [
    isLoading,
    currentUserId,
    dailyGoalMode,
    examDailyPlan.totalTodayTargetMinutes,
    dailyGoalMinutes,
    saveDailyGoal,
  ]);

  useEffect(() => {
    if (
      isLoading ||
      !currentUserId ||
      dailyGoalMode !== "manual" ||
      manualSubjectPlan.totalTargetMinutes <= 0
    ) {
      return;
    }

    const nextGoal = manualSubjectPlan.totalTargetMinutes;
    if (
      dailyGoalMinutes === nextGoal ||
      lastAutoSyncedManualGoalRef.current === nextGoal
    ) {
      return;
    }

    let cancelled = false;
    const syncManualGoal = async () => {
      await Promise.resolve();
      if (cancelled) return;
      lastAutoSyncedManualGoalRef.current = nextGoal;
      await saveDailyGoal(nextGoal);
    };
    void syncManualGoal();

    return () => {
      cancelled = true;
    };
  }, [
    isLoading,
    currentUserId,
    dailyGoalMode,
    manualSubjectPlan.totalTargetMinutes,
    dailyGoalMinutes,
    saveDailyGoal,
  ]);

  const handleSwitchGoalMode = (nextMode: DailyGoalMode) => {
    setDailyGoalMode(nextMode);
    if (currentUserId) {
      saveDailyGoalMode(currentUserId, nextMode);
    }
    if (nextMode === "exam_plan" && examDailyPlan.totalTodayTargetMinutes > 0) {
      lastAutoSyncedGoalRef.current = examDailyPlan.totalTodayTargetMinutes;
      void saveDailyGoal(examDailyPlan.totalTodayTargetMinutes);
      toast.success(
        "Daily goal synced to Exam Plan!",
        `Today's target set to ${formatDuration(examDailyPlan.totalTodayTargetMinutes * 60)} across ${examDailyPlan.todayItems.length} ${examDailyPlan.todayItems.length === 1 ? "exam" : "exams"}.`
      );
    } else if (
      nextMode === "manual" &&
      manualSubjectPlan.totalTargetMinutes > 0
    ) {
      lastAutoSyncedManualGoalRef.current =
        manualSubjectPlan.totalTargetMinutes;
      void saveDailyGoal(manualSubjectPlan.totalTargetMinutes);
    }
  };

  const handleUpdatePlannerPrefs = (patch: Partial<ExamPlannerPrefs>) => {
    const needsPro =
      patch.bufferDays !== undefined || patch.studyDaysPerWeek !== undefined;
    if (needsPro && !isPro) {
      toast.info(
        "Buffer & rest-day pacing is a Pro feature",
        "Upgrade to StudyTracker Pro or start your 1-month free trial to reserve pre-exam review buffer days and weekly rest days.",
        "/pricing"
      );
      return;
    }
    const nextPrefs: ExamPlannerPrefs = {
      ...examPlannerPrefs,
      ...patch,
    };
    setExamPlannerPrefs(nextPrefs);
    if (currentUserId) {
      saveExamPlannerPrefs(currentUserId, nextPrefs);
    }
  };

  const subjectData = useMemo(
    () =>
      Object.entries(subjectTotals)
        .map(([subject, seconds]) => ({
          subject,
          seconds,
          color: resolveSubjectColor(subject, colorBySubject),
          sharePercent:
            totalAllTimeSeconds > 0
              ? Math.round((seconds / totalAllTimeSeconds) * 100)
              : 0,
        }))
        .sort((a, b) => b.seconds - a.seconds),
    [subjectTotals, totalAllTimeSeconds, colorBySubject]
  );

  const calendarYear = calendarDate.getFullYear();
  const calendarMonth = calendarDate.getMonth();

  const calendarDays = useMemo(() => {
    const firstDayOfMonth = new Date(calendarYear, calendarMonth, 1);
    const firstDayIndex =
      firstDayOfMonth.getDay() === 0 ? 6 : firstDayOfMonth.getDay() - 1;
    const calendarStart = new Date(firstDayOfMonth);
    calendarStart.setDate(firstDayOfMonth.getDate() - firstDayIndex);

    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(calendarStart);
      date.setDate(calendarStart.getDate() + index);

      const daySessions = sessionsByDay.get(toLocalIsoDateKey(date)) ?? [];
      const seconds = daySessions.reduce((t, s) => t + s.duration, 0);
      const topColor =
        daySessions.length > 0
          ? resolveSubjectColor(daySessions[0].subject, colorBySubject)
          : null;

      return {
        date,
        seconds,
        topColor,
        isCurrentMonth: date.getMonth() === calendarMonth,
      };
    });
  }, [sessionsByDay, calendarYear, calendarMonth, colorBySubject]);

  const previousMonth = () => {
    setCalendarDate(new Date(calendarYear, calendarMonth - 1, 1));
  };

  const nextMonth = () => {
    setCalendarDate(new Date(calendarYear, calendarMonth + 1, 1));
  };

  const calendarTitle = calendarDate.toLocaleString("en-US", {
    month: "short",
    year: "numeric",
  });

  const {
    currentStreak,
    longestStreak,
    canFreezeYesterday,
    canFreezeToday,
    todayKey,
    yesterdayKey,
    isTodayFrozen,
    frozenSet,
  } = useMemo(
    () =>
      computeStreaksWithFreezes(
        sessions.map((s) => s.created_at),
        streakFreezes.dates
      ),
    [sessions, streakFreezes.dates]
  );

  const achievements = useMemo(
    () => evaluateAchievements(sessions),
    [sessions]
  );
  const unlockedCount = useMemo(
    () => achievements.filter((a) => a.unlocked).length,
    [achievements]
  );
  const activeProfileEffect = useMemo(
    () =>
      resolveActiveProfileEffect(
        effectPref,
        mergeUnlockKeys(
          achievements.filter((a) => a.unlocked).map((a) => a.id),
          unlockedChallengeEffects
        )
      ),
    [effectPref, achievements, unlockedChallengeEffects]
  );

  useEffect(() => {
    if (isLoading) return;
    saveResolvedActiveEffectId(activeProfileEffect?.id ?? null);
  }, [isLoading, activeProfileEffect]);

  useEffect(() => {
    if (isLoading || !currentUserId) return;
    const pref = loadLocalNameplatePref();
    if (pref !== "auto") return;
    const unlockedIds = achievements.filter((a) => a.unlocked).map((a) => a.id);
    const highestNp = resolveActiveNameplateEffect("auto", unlockedIds)?.id ?? null;
    if (!highestNp) return;
    const remoteNp = resolveDisplayNameplateFromProfileEffect(
      remoteProfileEffectRaw
    );
    const prevLocal = loadLocalResolvedNameplate();
    const syncKey = `${currentUserId}:${highestNp}:${remoteNp ?? "none"}`;
    if (
      (remoteNp === highestNp && prevLocal === highestNp) ||
      lastAutoSyncedNameplateRef.current === syncKey
    ) {
      return;
    }
    lastAutoSyncedNameplateRef.current = syncKey;
    notifyNameplateEffectUpdated("auto", highestNp);
    const encoded = encodeProfileEffectBundle(
      effectPref,
      customGifUrl,
      loadLocalProfileQuote(),
      { pref: "auto", resolvedId: highestNp }
    );
    setRemoteProfileEffectRaw(encoded);
    void supabase
      .from("profiles")
      .update({ profile_effect: encoded })
      .eq("user_id", currentUserId);
  }, [
    isLoading,
    currentUserId,
    achievements,
    effectPref,
    customGifUrl,
    remoteProfileEffectRaw,
  ]);

  useEffect(() => {
    const handleEffectUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        preference?: ProfileEffectPreference;
        customGifUrl?: string | null;
      }>;
      if (custom.detail?.preference) {
        setEffectPref(custom.detail.preference);
      }
      if (custom.detail && "customGifUrl" in custom.detail) {
        setCustomGifUrl(custom.detail.customGifUrl ?? null);
      }
    };
    const handleNameplateUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        preference?: string;
        resolvedNameplateId?: string | null;
      }>;
      if (!custom.detail) return;
      const pref =
        custom.detail.preference === "auto" ||
        custom.detail.preference === "none" ||
        typeof custom.detail.preference === "string"
          ? (custom.detail.preference as "auto" | "none")
          : loadLocalNameplatePref();
      setRemoteProfileEffectRaw(
        encodeProfileEffectBundle(
          effectPref,
          customGifUrl,
          loadLocalProfileQuote(),
          {
            pref,
            resolvedId:
              (custom.detail.resolvedNameplateId as Parameters<
                typeof encodeProfileEffectBundle
              >[3] extends { resolvedId?: infer R }
                ? R
                : never) ?? null,
          }
        )
      );
    };
    const handleChallengeEffectsUpdate = (event: Event) => {
      const custom = event as CustomEvent<{ effects?: ProfileEffectId[] }>;
      if (Array.isArray(custom.detail?.effects)) {
        setUnlockedChallengeEffects(custom.detail.effects);
      }
    };
    window.addEventListener("profile-effect-updated", handleEffectUpdated);
    window.addEventListener(
      NAMEPLATE_EFFECT_UPDATED_EVENT,
      handleNameplateUpdated
    );
    window.addEventListener(
      "challenge-effects-updated",
      handleChallengeEffectsUpdate
    );
    return () => {
      window.removeEventListener("profile-effect-updated", handleEffectUpdated);
      window.removeEventListener(
        NAMEPLATE_EFFECT_UPDATED_EVENT,
        handleNameplateUpdated
      );
      window.removeEventListener(
        "challenge-effects-updated",
        handleChallengeEffectsUpdate
      );
    };
  }, [customGifUrl, effectPref]);

  const deepWorkInsights = useMemo(
    () => computeDeepWorkInsights(sessions, breakMap),
    [sessions, breakMap]
  );

  const { todaySubjectSummary, weekSubjectSummary, weekCardDays, monthWrapped } =
    useMemo(() => {
    if (!showShareCard) {
      return {
        todaySubjectSummary: [] as Array<{
          subject: string;
          seconds: number;
          color: string;
          timeRangeLabel?: string;
        }>,
        weekSubjectSummary: [] as Array<{
          subject: string;
          seconds: number;
          color: string;
        }>,
        weekCardDays: [] as Array<{
          day: string;
          seconds: number;
          color: string;
        }>,
        monthWrapped: undefined,
      };
    }

    const summarizePeriodSubjects = (list: StudySession[]) => {
      const totals: Record<string, number> = {};
      list.forEach((s) => {
        totals[s.subject] = (totals[s.subject] || 0) + s.duration;
      });
      return Object.entries(totals)
        .map(([subject, seconds]) => ({
          subject,
          seconds,
          color: resolveSubjectColor(subject, colorBySubject),
        }))
        .sort((a, b) => b.seconds - a.seconds);
    };

    const now = new Date();
    const todayDateKey = toStudyDayKey(now);
    const weekStart = getStudyWeekStartDate(now);

    const { year: mYear, month: mIdx } = getStudyMonthInfo(now);
    const monthSessions = sessions.filter((s) => {
      const d = getStudyMonthInfo(new Date(s.created_at));
      return d.year === mYear && d.month === mIdx;
    });
    const activeMonthDays = new Set(
      monthSessions.map((s) => toStudyDayKey(new Date(s.created_at)))
    ).size;
    const daysInMonth = new Date(mYear, mIdx + 1, 0).getDate();

    return {
      todaySubjectSummary: summarizePeriodSubjects(
        sessionsByDay.get(todayDateKey) ?? []
      ).map((item) => {
        const range: SessionTimeRange | undefined =
          todaySubjectTimeRanges[item.subject];
        const rangeLabel = range
          ? formatTimeRange(range.startMs, range.endMs)
          : null;
        return {
          ...item,
          ...(rangeLabel ? { timeRangeLabel: rangeLabel } : {}),
        };
      }),
      weekSubjectSummary: summarizePeriodSubjects(
        sessions.filter((session) => {
          const sessionDate = new Date(session.created_at);
          return sessionDate >= weekStart && sessionDate <= now;
        })
      ),
      weekCardDays: weekData.map((d) => ({
        day: d.day,
        seconds: d.seconds,
        color: d.segments[0]?.color ?? "#10b981",
      })),
      monthWrapped: {
        monthLabel: now.toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        }),
        monthSeconds,
        activeDaysInMonth: activeMonthDays,
        totalDaysInMonth: daysInMonth,
        peakFocusLabel: peakFocusHour?.hourLabel ?? null,
        bestDaySeconds: bestDay?.seconds ?? 0,
        topSubjects: summarizePeriodSubjects(monthSessions),
        studyBreakRatioLabel: deepWorkInsights.studyBreakRatio?.label ?? null,
        avgFocusScore:
          deepWorkInsights.overallAvgFocusScore > 0
            ? deepWorkInsights.overallAvgFocusScore
            : null,
      },
    };
  }, [
    showShareCard,
    sessions,
    sessionsByDay,
    weekData,
    colorBySubject,
    monthSeconds,
    peakFocusHour,
    bestDay,
    deepWorkInsights,
    todaySubjectTimeRanges,
  ]);

  const breakSummary = useMemo(() => getBreakSummary(breakMap), [breakMap]);

  const todayTimeRangeLabel = todayTimeRange
    ? formatTimeRange(todayTimeRange.startMs, todayTimeRange.endMs)
    : null;

  const stats: Array<{
    label: string;
    value: string;
    sub?: string;
    meta?: string;
  }> = [
    {
      label: "Today",
      value: formatDuration(todaySeconds),
      meta: todayTimeRangeLabel ? `🕒 ${todayTimeRangeLabel}` : undefined,
      sub:
        breakSummary.todaySeconds > 0
          ? `☕ ${formatDuration(breakSummary.todaySeconds)} break`
          : undefined,
    },
    {
      label: "This week",
      value: formatDuration(weekSeconds),
      sub:
        breakSummary.weekSeconds > 0
          ? `☕ ${formatDuration(breakSummary.weekSeconds)} break`
          : undefined,
    },
    {
      label: "This month",
      value: formatDuration(monthSeconds),
      sub:
        breakSummary.monthSeconds > 0
          ? `☕ ${formatDuration(breakSummary.monthSeconds)} break`
          : undefined,
    },
    {
      label: "Daily avg",
      value: formatDuration(dailyAverageSeconds),
      sub: "Last 7 days",
    },
  ];

  const personalRecords = useMemo(
    () => computePersonalRecords(sessions),
    [sessions]
  );

  const recent7DaySubjectPaceHours = useMemo(() => {
    const now = new Date();
    const cutoff = getStudyDayDate(now);
    cutoff.setDate(cutoff.getDate() - 6);
    cutoff.setHours(4, 0, 0, 0);
    const bySubject: Record<string, number> = {};
    for (const s of sessions) {
      if (s.duration <= 0 || !s.subject) continue;
      if (new Date(s.created_at) >= cutoff) {
        bySubject[s.subject] = (bySubject[s.subject] || 0) + s.duration;
      }
    }
    const pace: Record<string, number> = {};
    for (const [sub, secs] of Object.entries(bySubject)) {
      pace[sub] = secs / 3600 / 7;
    }
    return pace;
  }, [sessions]);

  useEffect(() => {
    if (isLoading || !currentUserId) return;
    const upcoming = exams
      .filter((ex) => getExamDaysRemaining(ex.exam_date) >= 0)
      .sort((a, b) => a.exam_date.localeCompare(b.exam_date));
    const nearest = upcoming[0];
    const nextExamLabel = nearest
      ? (() => {
          const days = getExamDaysRemaining(nearest.exam_date);
          const dayText =
            days === 0 ? "Today!" : days === 1 ? "Tomorrow" : `${days}d left`;
          return `${nearest.title}: ${dayText}`;
        })()
      : "No upcoming exams";

    void syncAndroidWidgetData({
      todaySeconds,
      goalSeconds: dailyGoalMinutes * 60,
      streakDays: currentStreak,
      nextExamLabel,
    });
    saveExamSubjectIndex(
      currentUserId,
      exams.map((ex) => ({ id: ex.id, subject: ex.subject || "" }))
    );
    const todayPlanByExamId = new Map(
      examDailyPlan.todayItems.map((item) => [item.exam.id, item])
    );
    const plan = computeSmartReminderPlan({
      exams: exams.map((ex) => {
        const daysLeft = getExamDaysRemaining(ex.exam_date);
        const targetHours = ex.target_hours ?? 0;
        const planItem = todayPlanByExamId.get(ex.id);
        const subjectKey = ex.subject || ex.title;
        const studiedHours = subjectTotals[subjectKey]
          ? subjectTotals[subjectKey] / 3600
          : 0;
        const remainingHours = Math.max(0, targetHours - studiedHours);
        const requiredPerDay =
          daysLeft > 0 ? remainingHours / daysLeft : remainingHours;
        const currentPace = recent7DaySubjectPaceHours[subjectKey] ?? 0;
        const remainingMinutesToday = planItem
          ? Math.max(
              0,
              Math.round(
                planItem.todayTargetMinutes - planItem.loggedTodaySeconds / 60
              )
            )
          : undefined;
        const behindPace =
          daysLeft >= 0 &&
          targetHours > 0 &&
          remainingHours > 0.25 &&
          (planItem
            ? (remainingMinutesToday ?? 0) >= 15
            : requiredPerDay > currentPace + 0.15);

        return {
          title: ex.title,
          subject: subjectKey,
          daysLeft,
          behindPace,
          remainingMinutesToday,
        };
      }),
      todayStudySeconds: todaySeconds,
      currentStreak,
    });
    void syncLocalSmartReminders(plan);
  }, [
    isLoading,
    currentUserId,
    todaySeconds,
    dailyGoalMinutes,
    currentStreak,
    exams,
    examDailyPlan,
    subjectTotals,
    recent7DaySubjectPaceHours,
  ]);

  const priorityAdvice = useMemo(() => {
    const scores = currentUserId ? loadAllMockScores(currentUserId) : [];
    return computeStudyPriorityAdvice({
      exams,
      subjectTotals,
      mockScores: scores,
      getDaysRemaining: getExamDaysRemaining,
    });
  }, [currentUserId, exams, subjectTotals]);

  useEffect(() => {
    if (isLoading || !currentUserId || sessions.length === 0) return;
    let cancelled = false;
    const checkMilestone = async () => {
      await Promise.resolve();
      if (cancelled) return;
      const unseen = checkUnseenMilestone(
        currentUserId,
        totalAllTimeSeconds / 3600,
        currentStreak
      );
      if (unseen) {
        setActiveMilestone(unseen);
      }
    };
    void checkMilestone();
    return () => {
      cancelled = true;
    };
  }, [isLoading, currentUserId, sessions.length, totalAllTimeSeconds, currentStreak]);

  const handleArchiveExam = async (exam: ExamItem, loggedHours: number) => {
    if (!currentUserId) return;
    const saved = archiveExamRecord(currentUserId, {
      id: exam.id,
      title: exam.title,
      subject: exam.subject,
      exam_date: exam.exam_date,
      target_hours: exam.target_hours ?? null,
      logged_hours: Number(loggedHours.toFixed(1)),
      final_grade: archiveGradeDraft.trim() || null,
      archived_at: new Date().toISOString(),
    });
    setArchivedExams(saved);
    setArchivingExamId(null);
    setArchiveGradeDraft("");
    await handleDeleteExam(exam.id);
    triggerHaptic("success");
    toast.success("Exam archived!", `${exam.title} moved to Completed Trophy Case.`);
  };

  const orphanedSubjects = useMemo(() => {
    if (availableSubjects.length === 0) return [];
    return findOrphanedSessionSubjects(
      sessions,
      availableSubjects.map((name) => ({ name }))
    );
  }, [sessions, availableSubjects]);

  const activeHighlightedExam = useMemo(() => {
    const activeId = hoveredExamId ?? pinnedExamId;
    if (activeId === null) return null;
    return exams.find((ex) => ex.id === activeId) ?? null;
  }, [exams, hoveredExamId, pinnedExamId]);

  const handleLinkOrphanFromDashboard = async (
    orphanName: string,
    targetName: string
  ) => {
    if (!currentUserId || !targetName || linkingOrphan) return;
    setLinkingOrphan(orphanName);
    const cascade = await cascadeRenameSubjectData(
      currentUserId,
      orphanName,
      targetName
    );
    setLinkingOrphan(null);

    if (cascade.sessionsError) {
      toast.error("Could not merge study data", cascade.sessionsError);
      return;
    }

    setSessions((prev) =>
      prev.map((s) =>
        subjectsMatch(s.subject, orphanName) ? { ...s, subject: targetName } : s
      )
    );
    setExams((prev) =>
      prev.map((ex) =>
        ex.subject && subjectsMatch(ex.subject, orphanName)
          ? { ...ex, subject: targetName }
          : ex
      )
    );
    setOrphanTargets((prev) => {
      const next = { ...prev };
      delete next[orphanName];
      return next;
    });
    triggerHaptic("success");
    toast.success(
      "Study data synced!",
      `Merged "${orphanName}" into "${targetName}".`
    );
  };

  if (isLoading) {
    return <DashboardSkeleton />;
  }

  return (
    <main className="mx-auto w-full max-w-6xl overflow-x-clip px-3.5 py-3.5 sm:px-6 sm:py-10">
      {/* HEADER */}
      <section className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight sm:text-3xl sm:font-bold">
            Dashboard
          </h1>
          <p className="mt-0.5 hidden text-xs text-white/55 sm:block sm:text-sm">
            Your study overview &amp; consistency.
          </p>
        </div>

        <div className="no-print flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWeeklyReport(true)}
            className="hidden h-10 shrink-0 items-center gap-1.5 rounded-xl border border-white/15 bg-[#111113] px-3.5 text-xs font-semibold text-white/90 transition hover:border-white/30 hover:bg-white/[0.06] sm:inline-flex sm:h-11 sm:px-4 sm:text-sm"
          >
            <span aria-hidden="true">📊</span>
            <span>Weekly Report</span>
            {!isPro && <ProBadge size="xs" />}
          </button>

          <div ref={headerMenuRef} className="relative">
            <button
              type="button"
              aria-expanded={headerMenuOpen}
              aria-haspopup="menu"
              onClick={() => setHeaderMenuOpen((prev) => !prev)}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[11px] font-medium transition sm:h-11 sm:rounded-xl sm:px-3.5 sm:text-sm sm:font-semibold ${
                headerMenuOpen
                  ? "border-white/30 bg-white/10 text-white"
                  : "border-white/[0.1] bg-white/[0.04] text-white/80 hover:border-white/30 hover:bg-white/[0.06] sm:border-white/15 sm:bg-[#111113]"
              }`}
            >
              <span>Tools</span>
              <span
                aria-hidden="true"
                className="text-[9px] text-white/50 transition-transform"
              >
                {headerMenuOpen ? "▲" : "▼"}
              </span>
            </button>

            {headerMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-2xl border border-white/12 bg-[#111113] p-1.5 shadow-2xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setShowWeeklyReport(true);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 transition hover:bg-white/[0.07] hover:text-white sm:hidden"
                >
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true">📊</span>
                    <span>Weekly Report</span>
                  </span>
                  {!isPro && <ProBadge size="xs" />}
                </button>

                <Link
                  href="/friends?tab=global"
                  role="menuitem"
                  onClick={() => setHeaderMenuOpen(false)}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <span aria-hidden="true">🌍</span>
                  <span>Global Rank</span>
                </Link>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setShareCardPeriod("week");
                    setShowShareCard(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <span aria-hidden="true">📤</span>
                  <span>Share Weekly Card</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    setShareCardPeriod("month");
                    setShowShareCard(true);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/12"
                >
                  <span aria-hidden="true">✨</span>
                  <span>Monthly Wrapped</span>
                </button>

                <div className="my-1 border-t border-white/[0.08]" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    const next =
                      dashboardDensity === "compact" ? "full" : "compact";
                    setDashboardDensity(next);
                    if (currentUserId && typeof window !== "undefined") {
                      try {
                        localStorage.setItem(
                          `studytracker_dashboard_density_v1_${currentUserId}`,
                          next
                        );
                        notifyLocalPrefChanged(currentUserId);
                      } catch {
                        // Ignore storage quota errors
                      }
                    }
                    setHeaderMenuOpen(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <span className="flex items-center gap-2.5">
                    <span aria-hidden="true">
                      {dashboardDensity === "compact" ? "✨" : "🎛️"}
                    </span>
                    <span>
                      {dashboardDensity === "compact"
                        ? "Switch to Full View"
                        : "Switch to Compact View"}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    if (typeof window !== "undefined") window.print();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-white/85 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <span aria-hidden="true">🖨️</span>
                  <span>Print PDF</span>
                </button>
              </div>
            )}
          </div>

          <Link
            href="/timer"
            className="flex h-8 shrink-0 items-center rounded-full bg-white px-3.5 text-[11px] font-semibold text-black transition hover:bg-white/90 sm:h-11 sm:rounded-xl sm:px-5 sm:text-sm"
          >
            <span>
              Start<span className="hidden sm:inline"> Studying</span>
            </span>
          </Link>
        </div>
      </section>

      {/* Mobile Clean 3-Tab Switcher (Overview / Plan & Exams / Insights) */}
      <div className="no-print mt-3 grid grid-cols-3 rounded-xl border border-white/[0.06] bg-[#111114]/90 p-0.5 md:hidden">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "plan", label: "Plan & Exams" },
            { id: "insights", label: "Insights" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobileDashTab(tab.id)}
            className={`h-7 rounded-[10px] text-[11px] font-medium transition ${
              mobileDashTab === tab.id
                ? "bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                : "text-white/45 hover:text-white/80"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {priorityAdvice && (
        <section
          className={`no-print mt-3.5 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-sky-400/20 bg-gradient-to-r from-sky-500/[0.07] via-[#111114] to-[#111114] px-3.5 py-2.5 sm:mt-4 sm:px-4 sm:py-3 ${
            mobileDashTab === "plan" ? "flex" : "hidden md:flex"
          }`}
        >
          <div className="min-w-0">
            <p className="text-xs font-semibold text-sky-200">
              🎯 Smart Priority Advisor: Study{" "}
              <span className="text-white">{priorityAdvice.subject}</span> next
            </p>
            <p className="mt-0.5 text-[11px] text-white/60">
              {priorityAdvice.examTitle} &middot; {priorityAdvice.reason}
            </p>
          </div>
          <Link
            href={`/timer?subject=${encodeURIComponent(priorityAdvice.subject)}`}
            className="inline-flex h-7 shrink-0 items-center rounded-full border border-sky-400/35 bg-sky-500/15 px-3 text-[11px] font-semibold text-sky-100 transition hover:bg-sky-500/25 sm:h-8 sm:rounded-xl sm:text-xs"
          >
            ▶ Start Focus
          </Link>
        </section>
      )}

      {currentUserId && (
        <div
          className={
            mobileDashTab === "overview" ? "block" : "hidden md:block"
          }
        >
          <GettingStartedChecklist
            userId={currentUserId}
            username={username}
            hasSubjects={availableSubjects.length > 0}
            hasExamOrCustomGoal={
              exams.length > 0 ||
              dailyGoalMinutes !== 120 ||
              dailyGoalMode === "exam_plan"
            }
            hasFirstSession={sessions.length > 0}
            totalSessions={sessions.length}
            onOpenSetup={() => setShowOnboarding(true)}
            onStartTour={() => startAppGuideTour(0)}
          />
        </div>
      )}

      {/* UNIFIED HAIRLINE METRICS (MOBILE) / 4-COL CARDS (DESKTOP) */}
      <div
        className={
          mobileDashTab === "overview" ? "block" : "hidden md:block"
        }
      >
        <section className="st-glass-card mt-3 grid grid-cols-2 divide-x divide-y divide-white/[0.05] overflow-hidden rounded-2xl border sm:hidden">
          {stats.map((stat) => (
            <article key={stat.label} className="p-3">
              <p className="text-[11px] font-medium text-white/45">
                {stat.label}
              </p>
              <p className="mt-1 text-base font-semibold tracking-tight tabular-nums text-white">
                {stat.value}
              </p>
              {stat.meta && (
                <p className="mt-0.5 truncate font-mono text-[10px] font-medium text-emerald-300/85 tabular-nums">
                  {stat.meta}
                </p>
              )}
              {stat.sub && (
                <p className="mt-0.5 truncate text-[10px] text-white/38">
                  {stat.sub}
                </p>
              )}
            </article>
          ))}
        </section>

        <section className="mt-3.5 hidden gap-4 sm:mt-7 sm:grid sm:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat) => (
            <article
              key={stat.label}
              className="rounded-2xl border border-white/[0.08] bg-[#111113] p-5"
            >
              <p className="text-xs font-medium text-white/50">{stat.label}</p>
              <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums">
                {stat.value}
              </p>
              {stat.meta && (
                <p className="mt-1 truncate font-mono text-[11px] font-medium text-emerald-300/85 tabular-nums">
                  {stat.meta}
                </p>
              )}
              {stat.sub && (
                <p className="mt-1 text-[11px] text-white/40">{stat.sub}</p>
              )}
            </article>
          ))}
        </section>

        {/* TRACKED BREAK TIME OVERVIEW STRIP */}
        <section className="st-glass-card mt-2.5 rounded-2xl border px-3 py-2.5 sm:mt-4 sm:px-5 sm:py-3.5">
          <div className="flex items-center justify-between gap-2 sm:hidden">
            <span className="text-[11px] font-medium tracking-wide text-blue-200/85">
              ☕ Tracked Breaks
            </span>
            <Link
              href="/timer?break=1"
              className="no-print inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 text-[11px] font-medium text-blue-200 transition hover:bg-blue-500/20"
            >
              <span>Take a Break</span>
            </Link>
          </div>

          <div className="mt-2 grid grid-cols-3 divide-x divide-white/[0.06] rounded-xl bg-[#09090b]/60 py-1.5 text-center sm:hidden">
            <div className="px-1">
              <p className="text-[10px] text-blue-300/75">Today</p>
              <p className="mt-0.5 font-mono text-xs font-semibold text-blue-200 tabular-nums">
                {formatDuration(breakSummary.todaySeconds)}
              </p>
            </div>
            <div className="px-1">
              <p className="text-[10px] text-white/45">Week</p>
              <p className="mt-0.5 font-mono text-xs font-medium text-white/80 tabular-nums">
                {formatDuration(breakSummary.weekSeconds)}
              </p>
            </div>
            <div className="px-1">
              <p className="text-[10px] text-white/45">Month</p>
              <p className="mt-0.5 font-mono text-xs font-medium text-white/80 tabular-nums">
                {formatDuration(breakSummary.monthSeconds)}
              </p>
            </div>
          </div>

          <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-300/90">
                  ☕ Break Today
                </p>
                <p className="mt-0.5 font-mono text-base font-bold text-blue-200 tabular-nums">
                  {formatDuration(breakSummary.todaySeconds)}
                </p>
              </div>
              <div className="h-7 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/45">
                  Break This Week
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-white/85 tabular-nums">
                  {formatDuration(breakSummary.weekSeconds)}
                </p>
              </div>
              <div className="h-7 w-px bg-white/10" aria-hidden="true" />
              <div>
                <p className="text-[10px] font-medium uppercase tracking-wider text-white/45">
                  Break This Month
                </p>
                <p className="mt-0.5 font-mono text-sm font-semibold text-white/85 tabular-nums">
                  {formatDuration(breakSummary.monthSeconds)}
                </p>
              </div>
            </div>

            <Link
              href="/timer?break=1"
              className="no-print inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border border-blue-400/35 bg-blue-500/12 px-3 text-xs font-semibold text-blue-200 transition hover:bg-blue-500/22"
            >
              <span aria-hidden="true">☕</span>
              <span>Take a Break</span>
            </Link>
          </div>

          {todaySeconds + breakSummary.todaySeconds > 0 && (
            <div className="mt-2.5 sm:mt-3">
              <div className="flex items-center justify-between text-[10px] text-white/45 tabular-nums">
                <span>
                  Focus Ratio (
                  {Math.round(
                    (todaySeconds /
                      (todaySeconds + breakSummary.todaySeconds)) *
                      100
                  )}
                  %)
                </span>
                <span>
                  {formatDuration(todaySeconds)} focus ·{" "}
                  {formatDuration(breakSummary.todaySeconds)} break
                </span>
              </div>
              <div className="mt-1 flex h-1 w-full overflow-hidden rounded-full bg-white/[0.06] sm:mt-1.5 sm:h-1.5">
                <div
                  className="h-full bg-emerald-400 transition-all"
                  style={{
                    width: `${
                      (todaySeconds /
                        (todaySeconds + breakSummary.todaySeconds)) *
                      100
                    }%`,
                  }}
                />
                <div
                  className="h-full bg-blue-400 transition-all"
                  style={{
                    width: `${
                      (breakSummary.todaySeconds /
                        (todaySeconds + breakSummary.todaySeconds)) *
                      100
                    }%`,
                  }}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      {dashboardDensity === "full" && sessions.length > 0 && (
        <section
          className={`no-scrollbar mt-3 snap-x gap-2.5 overflow-x-auto pb-1 sm:mt-4 sm:grid-cols-3 sm:overflow-visible sm:pb-0 ${
            mobileDashTab === "insights" ? "flex sm:grid" : "hidden md:grid"
          }`}
        >
          <div className="flex min-w-[225px] shrink-0 snap-start items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#111113]/85 px-4 py-3 sm:min-w-0">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                🏆 Longest Session PR
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-white tabular-nums">
                {personalRecords.longestSession
                  ? `${formatDuration(personalRecords.longestSession.seconds)} · ${personalRecords.longestSession.subject}`
                  : "—"}
              </p>
            </div>
            {personalRecords.longestSession && (
              <span className="shrink-0 text-[11px] text-white/40">
                {personalRecords.longestSession.dateLabel}
              </span>
            )}
          </div>

          <div className="flex min-w-[225px] shrink-0 snap-start items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#111113]/85 px-4 py-3 sm:min-w-0">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                ⚡ Best Week PR
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-white tabular-nums">
                {personalRecords.bestWeekSeconds > 0
                  ? formatDuration(personalRecords.bestWeekSeconds)
                  : "—"}
              </p>
            </div>
            <span className="shrink-0 text-[11px] text-emerald-300/80">
              {personalRecords.totalHours}h total
            </span>
          </div>

          <div className="flex min-w-[225px] shrink-0 snap-start items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#111113]/85 px-4 py-3 sm:min-w-0">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                🎖️ Top Subject
              </p>
              <p className="mt-0.5 truncate text-sm font-bold text-white tabular-nums">
                {personalRecords.topSubject
                  ? `${personalRecords.topSubject.subject} · ${formatDuration(personalRecords.topSubject.seconds)}`
                  : "—"}
              </p>
            </div>
            {personalRecords.topSubject &&
              personalRecords.topSubject.milestoneHours > 0 && (
                <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums">
                  {personalRecords.topSubject.milestoneHours}h+
                </span>
              )}
          </div>
        </section>
      )}

      {dashboardDensity === "full" && (
        <div
          className={
            mobileDashTab === "insights" ? "block" : "hidden md:block"
          }
        >
          <DeepWorkInsightsCard insights={deepWorkInsights} />
        </div>
      )}

      <div className={mobileDashTab === "plan" ? "block" : "hidden md:block"}>
        <StudyRewardsCard
          userId={currentUserId}
          studiedSecondsToday={todaySeconds}
          variant="full"
        />
      </div>

      {/* STREAKS (2x3 BENTO) & DAILY GOAL */}
      <section
        className={`mt-3 grid-cols-1 gap-4 sm:mt-6 lg:grid-cols-2 ${
          mobileDashTab === "plan" ? "hidden md:grid" : "grid"
        }`}
      >
        <div
          className={`min-w-0 grid-cols-2 gap-2.5 sm:gap-3.5 ${
            mobileDashTab === "insights" ? "grid" : "hidden md:grid"
          }`}
        >
          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <p className="truncate text-xs font-medium text-white/50">
                  Current streak
                </p>
                {isPro ? (
                  <span className="shrink-0 rounded-full border border-sky-400/30 bg-sky-400/10 px-2 py-0.5 text-[10px] font-semibold text-sky-200 tabular-nums">
                    ❄️ {streakFreezes.remainingThisMonth}/{streakFreezes.monthlyLimit}
                  </span>
                ) : (
                  <Link
                    href="/pricing"
                    title="2 Streak Freezes / month on Pro"
                    className="shrink-0"
                  >
                    <ProBadge size="xs" label="❄️ SHIELD" />
                  </Link>
                )}
              </div>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {currentStreak}d 🔥
              </p>
            </div>

            {isPro && (canFreezeYesterday || canFreezeToday) && streakFreezes.remainingThisMonth > 0 ? (
              <button
                type="button"
                disabled={isApplyingFreeze}
                onClick={() =>
                  void handleUseStreakFreeze(
                    canFreezeYesterday ? yesterdayKey : todayKey
                  )
                }
                className="mt-2 h-7 w-full truncate rounded-lg border border-sky-400/35 bg-sky-400/15 px-2 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-400/25 disabled:opacity-50"
              >
                {isApplyingFreeze
                  ? "Freezing..."
                  : canFreezeYesterday
                    ? "❄️ Freeze Yesterday"
                    : "❄️ Freeze Today"}
              </button>
            ) : isPro && isTodayFrozen ? (
              <p className="mt-1.5 truncate text-[11px] font-medium text-sky-300">
                ❄️ Protected by Shield
              </p>
            ) : (
              <p className="mt-1.5 truncate text-[11px] text-white/40 tabular-nums">
                {studiedDaysThisWeek}/7 days this week
              </p>
            )}
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/50">
                Longest streak
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {longestStreak} {longestStreak === 1 ? "day" : "days"}
              </p>
            </div>
            <p
              className={`mt-1.5 truncate text-[11px] font-medium ${
                currentStreak > 0 && currentStreak >= longestStreak
                  ? "text-emerald-300"
                  : "text-white/40"
              }`}
            >
              {currentStreak > 0 && currentStreak >= longestStreak
                ? "New record! 🏆"
                : "Personal best"}
            </p>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/50">
                Best day
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {bestDay ? formatDuration(bestDay.seconds) : "—"}
              </p>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-white/40">
              {bestDay ? bestDay.dateLabel : "Log your first session"}
            </p>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/50">
                Days studied
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {totalDaysStudied} {totalDaysStudied === 1 ? "day" : "days"}
              </p>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-white/40 tabular-nums">
              {sessions.length > 0
                ? `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} · ${formatDuration(avgSessionSeconds)} avg${
                    deepWorkInsights.pauseStats
                      ? ` · ${deepWorkInsights.pauseStats.avgPausesPerSession.toFixed(1)} pauses`
                      : ""
                  }`
                : "Start building consistency"}
            </p>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/50">
                Goal hit rate
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {goalHitsLast7}/7 days
              </p>
            </div>
            <p
              className={`mt-1.5 truncate text-[11px] font-medium tabular-nums ${
                goalHitsLast7 >= 5
                  ? "text-emerald-300"
                  : goalHitsLast7 >= 3
                    ? "text-amber-300"
                    : "text-white/40"
              }`}
            >
              {goalHitsLast7 === 7
                ? "Perfect week! 🎯"
                : `${goalHitRatePct}% · last 7 days`}
            </p>
          </div>

          <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-white/50">
                Peak focus hour
              </p>
              <p className="mt-1.5 text-xl font-bold tracking-tight tabular-nums sm:text-2xl">
                {peakFocusHour ? peakFocusHour.hourLabel : "—"}
              </p>
            </div>
            <p className="mt-1.5 truncate text-[11px] text-white/55">
              {peakFocusHour
                ? peakFocusHour.chronotype
                : "Log sessions to reveal"}
            </p>
          </div>
        </div>

        <div
          data-tour="daily-goal"
          className={`st-glass-card min-w-0 flex-col justify-between rounded-2xl border p-3.5 sm:p-5 ${
            mobileDashTab === "overview" ? "flex" : "hidden md:flex"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-white/50">
                  Daily study goal
                </p>
                {examDailyPlan.includedItems.length > 0 && (
                  <div className="inline-flex rounded-lg border border-white/10 bg-[#09090b] p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleSwitchGoalMode("manual")}
                      className={`rounded-md px-2 py-0.5 font-medium transition ${
                        dailyGoalMode === "manual"
                          ? "bg-white text-black"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchGoalMode("exam_plan")}
                      className={`rounded-md px-2 py-0.5 font-medium transition ${
                        dailyGoalMode === "exam_plan"
                          ? "bg-emerald-400 text-black"
                          : "text-white/55 hover:text-white"
                      }`}
                    >
                      Exam Plan
                    </button>
                  </div>
                )}
              </div>
              <p className="mt-1 text-lg font-bold tracking-tight tabular-nums sm:text-xl">
                {formatDuration(todaySeconds)}{" "}
                <span className="font-normal text-white/40">
                  / {formatDuration(dailyGoalSeconds)}
                </span>
              </p>
            </div>

            {dailyGoalMode === "exam_plan" &&
            examDailyPlan.totalTodayTargetMinutes > 0 ? (
              <div className="flex flex-col items-end gap-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  Auto-synced from exams
                </span>
                <span className="text-[11px] text-white/45 tabular-nums">
                  {formatDuration(examDailyPlan.totalTodayTargetMinutes * 60)}/day
                </span>
              </div>
            ) : dailyGoalMode === "manual" &&
              manualSubjectPlan.totalTargetMinutes > 0 ? (
              <div className="flex flex-col items-end gap-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  Auto-synced from subjects
                </span>
                <span className="text-[11px] text-white/45 tabular-nums">
                  {formatDuration(manualSubjectPlan.totalTargetMinutes * 60)}/day
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#09090b] px-2.5 py-1.5">
                  <input
                    type="number"
                    min="0"
                    aria-label="Goal hours"
                    value={Math.floor(dailyGoalMinutes / 60)}
                    onChange={(e) => {
                      const hours = Math.max(0, Number(e.target.value));
                      const minutes = dailyGoalMinutes % 60;
                      if (dailyGoalMode !== "manual") {
                        setDailyGoalMode("manual");
                        if (currentUserId) {
                          saveDailyGoalMode(currentUserId, "manual");
                        }
                      }
                      void saveDailyGoal(hours * 60 + minutes);
                    }}
                    className="w-8 bg-transparent text-center text-sm font-medium tabular-nums outline-none"
                  />
                  <span className="text-xs text-white/40">h</span>
                </div>

                <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#09090b] px-2.5 py-1.5">
                  <input
                    type="number"
                    min="0"
                    max="59"
                    aria-label="Goal minutes"
                    value={dailyGoalMinutes % 60}
                    onChange={(e) => {
                      const minutes = Math.min(
                        59,
                        Math.max(0, Number(e.target.value))
                      );
                      const hours = Math.floor(dailyGoalMinutes / 60);
                      if (dailyGoalMode !== "manual") {
                        setDailyGoalMode("manual");
                        if (currentUserId) {
                          saveDailyGoalMode(currentUserId, "manual");
                        }
                      }
                      void saveDailyGoal(hours * 60 + minutes);
                    }}
                    className="w-8 bg-transparent text-center text-sm font-medium tabular-nums outline-none"
                  />
                  <span className="text-xs text-white/40">m</span>
                </div>
              </div>
            )}
          </div>

          <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all"
              style={{ width: `${dailyGoalProgress}%` }}
            />
          </div>

          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-white/45">
            <span>{Math.round(dailyGoalProgress)}% complete today</span>
            {dailyGoalMode === "manual" &&
              examDailyPlan.totalTodayTargetMinutes > dailyGoalMinutes && (
                <button
                  type="button"
                  onClick={() => handleSwitchGoalMode("exam_plan")}
                  className="font-medium text-amber-300 transition hover:text-amber-200 hover:underline"
                >
                  Exams need{" "}
                  {formatDuration(examDailyPlan.totalTodayTargetMinutes * 60)}{" "}
                  today · Sync &rarr;
                </button>
              )}
          </div>

          {dailyGoalMode === "manual" ? (
            <div className="mt-3.5 border-t border-white/[0.08] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                    Today&apos;s Subject Goals
                  </span>
                  {manualSubjectPlan.totalTargetMinutes > 0 && (
                    <span className="text-[11px] text-white/45 tabular-nums">
                      Total: {formatDuration(manualSubjectPlan.totalTargetMinutes * 60)}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {manualSubjectPlan.totalCount > 0 && (
                    <span className="text-[11px] text-white/50 tabular-nums">
                      {manualSubjectPlan.doneCount}/{manualSubjectPlan.totalCount} done
                    </span>
                  )}
                  {examDailyPlan.todayItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCopyExamHoursToManual}
                      className="rounded-lg border border-white/10 bg-[#09090b] px-2 py-0.5 text-[10px] font-medium text-white/65 transition hover:border-white/25 hover:text-white"
                    >
                      Copy from exams
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setIsEditingManualSubjectGoals((prev) => !prev)
                    }
                    className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                      isEditingManualSubjectGoals
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                        : "border-white/15 bg-white/[0.05] text-white/85 hover:border-white/30 hover:text-white"
                    }`}
                  >
                    {isEditingManualSubjectGoals ? "Done" : "Edit hours"}
                  </button>
                </div>
              </div>

              {isEditingManualSubjectGoals ? (
                manualSubjectCandidates.length > 0 ? (
                  <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-0.5">
                    {manualSubjectCandidates.map((subjectName) => {
                      const dotColor = resolveSubjectColor(
                        subjectName,
                        colorBySubject
                      );
                      const mins = manualSubjectGoals[subjectName] ?? 0;
                      const h = Math.floor(mins / 60);
                      const m = mins % 60;

                      return (
                        <div
                          key={subjectName}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#09090b] px-3 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <p className="truncate text-xs font-semibold text-white">
                              {subjectName}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <div className="flex items-center gap-1 rounded-lg border border-white/12 bg-[#111113] px-2 py-1">
                              <input
                                type="number"
                                min="0"
                                max="23"
                                aria-label={`${subjectName} target hours`}
                                value={h}
                                onChange={(e) => {
                                  if (!currentUserId) return;
                                  const raw = e.target.value;
                                  const nextH =
                                    raw === ""
                                      ? 0
                                      : Math.min(23, Math.max(0, Number(raw) || 0));
                                  applyUpdatedManualSubjectGoals(
                                    setManualSubjectGoalMinutes(
                                      currentUserId,
                                      subjectName,
                                      nextH * 60 + m
                                    )
                                  );
                                }}
                                className="w-8 bg-transparent text-center text-base font-medium tabular-nums text-white outline-none sm:text-xs"
                              />
                              <span className="text-[10px] text-white/45">h</span>
                            </div>

                            <div className="flex items-center gap-1 rounded-lg border border-white/12 bg-[#111113] px-2 py-1">
                              <input
                                type="number"
                                min="0"
                                max="59"
                                aria-label={`${subjectName} target minutes`}
                                value={m}
                                onChange={(e) => {
                                  if (!currentUserId) return;
                                  const raw = e.target.value;
                                  const nextM =
                                    raw === ""
                                      ? 0
                                      : Math.min(59, Math.max(0, Number(raw) || 0));
                                  applyUpdatedManualSubjectGoals(
                                    setManualSubjectGoalMinutes(
                                      currentUserId,
                                      subjectName,
                                      h * 60 + nextM
                                    )
                                  );
                                }}
                                className="w-8 bg-transparent text-center text-base font-medium tabular-nums text-white outline-none sm:text-xs"
                              />
                              <span className="text-[10px] text-white/45">m</span>
                            </div>

                            {mins > 0 && (
                              <button
                                type="button"
                                aria-label={`Clear ${subjectName} target`}
                                onClick={() => {
                                  if (!currentUserId) return;
                                  applyUpdatedManualSubjectGoals(
                                    setManualSubjectGoalMinutes(
                                      currentUserId,
                                      subjectName,
                                      0
                                    )
                                  );
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-xs text-white/45 transition hover:border-rose-400/35 hover:text-rose-300"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="mt-2 rounded-xl border border-dashed border-white/12 bg-[#09090b]/60 px-3 py-2.5 text-xs text-white/50">
                    No subjects yet —{" "}
                    <Link
                      href="/subject"
                      className="font-semibold text-emerald-300 hover:underline"
                    >
                      add a subject
                    </Link>{" "}
                    to assign manual daily hours.
                  </p>
                )
              ) : manualSubjectPlan.items.length > 0 ? (
                <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-0.5">
                  {manualSubjectPlan.items.map((item) => {
                    const dotColor = resolveSubjectColor(
                      item.subject,
                      colorBySubject
                    );
                    const timerHref = `/timer?subject=${encodeURIComponent(item.subject)}`;

                    return (
                      <div
                        key={item.subject}
                        className="rounded-xl border border-white/[0.07] bg-[#09090b] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <p className="truncate text-xs font-semibold text-white">
                              {item.subject}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {item.isDoneToday ? (
                              <span className="text-[11px] font-semibold text-emerald-300">
                                ✓ Done today
                              </span>
                            ) : (
                              <span className="font-mono text-[11px] text-white/75 tabular-nums">
                                {formatDuration(item.loggedTodaySeconds)} /{" "}
                                {formatDuration(item.targetSeconds)}
                              </span>
                            )}
                            <Link
                              href={timerHref}
                              className="inline-flex h-6 items-center rounded-lg border border-white/15 bg-white/[0.05] px-2 text-[10px] font-semibold text-white transition hover:border-emerald-400/45 hover:bg-emerald-500/15 hover:text-emerald-200"
                            >
                              ▶ Study
                            </Link>
                          </div>
                        </div>

                        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                          <div
                            className={`h-full rounded-full transition-all ${
                              item.isDoneToday
                                ? "bg-emerald-400"
                                : "bg-emerald-400/75"
                            }`}
                            style={{
                              width: `${Math.max(item.loggedTodaySeconds > 0 ? 4 : 0, item.progressPercent)}%`,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-dashed border-white/12 bg-[#09090b]/60 px-3 py-2">
                  <span className="text-[11px] text-white/50">
                    Want per-subject hours? Set how long to study each subject
                    today.
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsEditingManualSubjectGoals(true)}
                    className="shrink-0 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                  >
                    + Set subject hours
                  </button>
                </div>
              )}
            </div>
          ) : (examDailyPlan.todayItems.length > 0 ||
            examDailyPlan.offDayItems.length > 0) && (
            <div className="mt-3.5 border-t border-white/[0.08] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                  Today&apos;s Exam Breakdown
                </span>
                <div className="flex items-center gap-2.5">
                  {examDailyPlan.includedItems.length > 1 && (
                    <div
                      className="flex items-center gap-1 text-[10px]"
                      title="Max subjects/exams to focus on today"
                    >
                      <span className="text-white/40">Focus/day:</span>
                      {([1, 2, 3, "all"] as MaxSubjectsPerDay[]).map((opt) => (
                        <button
                          key={String(opt)}
                          type="button"
                          onClick={() =>
                            handleUpdatePlannerPrefs({
                              maxSubjectsPerDay: opt,
                            })
                          }
                          className={`rounded border px-1.5 py-0.5 font-semibold transition ${
                            (examPlannerPrefs.maxSubjectsPerDay ?? "all") ===
                            opt
                              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                              : "border-white/10 bg-[#09090b] text-white/55 hover:text-white"
                          }`}
                        >
                          {opt === "all" ? "All" : opt}
                        </button>
                      ))}
                    </div>
                  )}
                  <span className="text-[11px] text-white/50 tabular-nums">
                    {
                      examDailyPlan.todayItems.filter((item) => item.isDoneToday)
                        .length
                    }
                    /{examDailyPlan.todayItems.length} done
                  </span>
                </div>
              </div>

              <div className="mt-2 max-h-64 space-y-2 overflow-y-auto pr-0.5">
                {examDailyPlan.todayItems.map((item) => {
                  const dotColor = item.exam.subject
                    ? resolveSubjectColor(item.exam.subject, colorBySubject)
                    : "#34d399";
                  const timerHref = item.exam.subject
                    ? `/timer?subject=${encodeURIComponent(item.exam.subject)}`
                    : "/timer";
                  const canSwap =
                    (examPlannerPrefs.maxSubjectsPerDay ?? "all") !== "all" &&
                    examDailyPlan.includedItems.length > 1 &&
                    Boolean(currentUserId);

                  return (
                    <div
                      key={item.exam.id}
                      className="rounded-xl border border-white/[0.07] bg-[#09090b] px-3 py-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: dotColor }}
                          />
                          <p className="truncate text-xs font-semibold text-white">
                            {item.exam.title}
                          </p>
                          <span className="shrink-0 text-[10px] text-white/40 tabular-nums">
                            {item.daysLeft === 0
                              ? "Today!"
                              : `${item.daysLeft}d left`}
                          </span>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.isDoneToday ? (
                            <span className="text-[11px] font-semibold text-emerald-300">
                              ✓ Done today
                            </span>
                          ) : (
                            <span className="font-mono text-[11px] text-white/75 tabular-nums">
                              {formatDuration(item.loggedTodaySeconds)} /{" "}
                              {formatDuration(item.todayTargetMinutes * 60)}
                            </span>
                          )}

                          {canSwap && (
                            <button
                              type="button"
                              onClick={() => {
                                if (!currentUserId) return;
                                setTodayFocusOverrides(
                                  toggleTodayExamFocus(
                                    currentUserId,
                                    item.exam.id,
                                    true
                                  )
                                );
                              }}
                              title="Skip for today and rotate in another exam"
                              className="inline-flex h-6 items-center rounded-lg border border-white/10 bg-white/[0.02] px-2 text-[10px] font-medium text-white/55 transition hover:border-white/25 hover:text-white"
                            >
                              Skip
                            </button>
                          )}

                          <Link
                            href={timerHref}
                            className="inline-flex h-6 items-center rounded-lg border border-white/15 bg-white/[0.05] px-2 text-[10px] font-semibold text-white transition hover:border-emerald-400/45 hover:bg-emerald-500/15 hover:text-emerald-200"
                          >
                            ▶ Study
                          </Link>
                        </div>
                      </div>

                      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className={`h-full rounded-full transition-all ${
                            item.isDoneToday
                              ? "bg-emerald-400"
                              : "bg-emerald-400/75"
                          }`}
                          style={{
                            width: `${Math.max(item.loggedTodaySeconds > 0 ? 4 : 0, item.todayProgressPercent)}%`,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {examDailyPlan.offDayItems.length > 0 && (
                <div className="mt-2 rounded-xl border border-white/[0.06] bg-[#09090b]/70 px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-white/50">
                      Resting today ({examDailyPlan.offDayItems.length}) · Deep blocks keep you on pace
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowOffDayExams((prev) => !prev)}
                      className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200"
                    >
                      {showOffDayExams ? "Hide" : "Show"}
                    </button>
                  </div>
                  {showOffDayExams && (
                    <div className="mt-2 space-y-1.5 border-t border-white/[0.06] pt-2">
                      {examDailyPlan.offDayItems.map((item) => (
                        <div
                          key={item.exam.id}
                          className="flex items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium text-white/75">
                              {item.exam.title}
                            </span>
                            <span className="shrink-0 text-[10px] text-white/40 tabular-nums">
                              {item.daysLeft === 0
                                ? "Today!"
                                : `${item.daysLeft}d left`}
                            </span>
                          </div>
                          {currentUserId && (
                            <button
                              type="button"
                              onClick={() =>
                                setTodayFocusOverrides(
                                  toggleTodayExamFocus(
                                    currentUserId,
                                    item.exam.id,
                                    false
                                  )
                                )
                              }
                              className="shrink-0 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
                            >
                              + Study today
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {!isPro &&
                (examDailyPlan.lockedItems.length > 0 ||
                  exams.filter((e) => getExamDaysRemaining(e.exam_date) >= 0)
                    .length > FREE_MAX_PLANNED_EXAMS) && (
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/55">
                    <span className="flex items-center gap-1.5">
                      <ProBadge size="xs" />
                      <span>
                        Free syncs 1 exam · Pro auto-syncs all exams &amp;
                        buffer days
                      </span>
                    </span>
                    <Link
                      href="/pricing"
                      className="font-semibold text-amber-300 hover:text-amber-200 hover:underline"
                    >
                      Upgrade &rarr;
                    </Link>
                  </div>
                )}
            </div>
          )}
        </div>
      </section>

      <div className={mobileDashTab === "plan" ? "block" : "hidden md:block"}>
      {dashboardDensity === "full" && (
        <div data-tour="distraction-shield">
          <ScreenTimeCard
            userId={currentUserId}
            todayStudySeconds={todaySeconds}
            dailyGoalSeconds={dailyGoalSeconds}
            isPro={isPro}
          />
        </div>
      )}

      {/* EXAM FOCUS CHECK (NEGLECTED SUBJECTS) */}
      {examFocusCheck.hasAlerts && !dismissedFocusCheck && (
        <section
          aria-label="Exam Focus Check"
          className="mt-6 rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-500/[0.08] via-[#111113] to-[#111113] p-4 sm:mt-8 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-white sm:text-base">
                Exam Focus Check
              </h2>
              <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                {examFocusCheck.examAlerts.length +
                  examFocusCheck.generalNeglectedSubjects.length}{" "}
                need attention
              </span>
            </div>

            <button
              type="button"
              onClick={handleDismissFocusCheck}
              aria-label="Dismiss focus check for today"
              title="Dismiss for today"
              className="rounded-lg px-2 py-1 text-xs text-white/45 transition hover:bg-white/[0.06] hover:text-white"
            >
              Hide today
            </button>
          </div>

          {examFocusCheck.examAlerts.length > 0 && (
            <div className="mt-3 space-y-2">
              {examFocusCheck.examAlerts.slice(0, 3).map((alert) => {
                const dotColor = resolveSubjectColor(
                  alert.subject,
                  colorBySubject
                );
                return (
                  <div
                    key={alert.examId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b]/90 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-200 sm:text-sm">
                        <span aria-hidden="true">⚠️</span>
                        <span className="truncate">
                          Needs attention: {alert.title}
                        </span>
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-white/65">
                        <span
                          aria-hidden="true"
                          className="inline-block h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: dotColor }}
                        />
                        <span>
                          Subject{" "}
                          <strong className="text-white">{alert.subject}</strong>{" "}
                          has{" "}
                          <strong className="text-white tabular-nums">
                            {formatFocusCheckDuration(alert.thisWeekSeconds)}
                          </strong>{" "}
                          this week (exam {alert.examDate} &middot;{" "}
                          {alert.daysLeft === 0
                            ? "Today!"
                            : alert.daysLeft === 1
                              ? "Tomorrow"
                              : `${alert.daysLeft}d left`}
                          ).
                        </span>
                      </p>
                    </div>

                    <Link
                      href={`/timer?subject=${encodeURIComponent(alert.subject)}`}
                      className="inline-flex h-8 shrink-0 items-center rounded-xl bg-amber-300 px-3 text-xs font-semibold text-black transition hover:bg-amber-200"
                    >
                      ▶ Study Now
                    </Link>
                  </div>
                );
              })}
            </div>
          )}

          {examFocusCheck.generalNeglectedSubjects.length > 0 && (
            <div
              className={`${
                examFocusCheck.examAlerts.length > 0
                  ? "mt-3 border-t border-white/[0.07] pt-3"
                  : "mt-3"
              } flex flex-wrap items-center gap-2`}
            >
              <span className="text-[11px] font-medium text-white/55">
                {examFocusCheck.examAlerts.length > 0
                  ? "Also untouched this week:"
                  : "Subjects with 0m this week:"}
              </span>
              {examFocusCheck.generalNeglectedSubjects.map((sub) => {
                const dotColor = resolveSubjectColor(
                  sub.subject,
                  colorBySubject
                );
                return (
                  <Link
                    key={sub.subject}
                    href={`/timer?subject=${encodeURIComponent(sub.subject)}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#09090b] px-2.5 py-1 text-[11px] font-medium text-white/85 transition hover:border-amber-400/45 hover:text-amber-200"
                  >
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: dotColor }}
                    />
                    <span>{sub.subject}</span>
                    <span className="text-white/45">
                      ·{" "}
                      {sub.daysSinceLastStudied === null
                        ? "never"
                        : `${sub.daysSinceLastStudied}d ago`}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* SPACED-REPETITION DUE REVIEWS */}
      {dueReviews.length > 0 && (
        <section className="mt-6 rounded-2xl border border-violet-500/25 bg-violet-500/[0.08] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-violet-100 sm:text-base">
                🔁 Due for Review Today ({dueReviews.length})
              </h2>
              <p className="mt-0.5 text-[11px] text-white/55">
                Spaced-repetition topics scheduled to lock into long-term memory.
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {dueReviews.map((rev) => (
              <div
                key={rev.id}
                className="flex items-center justify-between gap-2.5 rounded-xl border border-white/10 bg-[#09090b]/90 px-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {rev.topic}
                  </p>
                  <p className="text-[10px] text-white/45">
                    {rev.subject} · {rev.intervalDays}d cycle
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Link
                    href={`/timer?subject=${encodeURIComponent(rev.subject)}`}
                    className="rounded-lg border border-white/15 bg-white/[0.05] px-2 py-1 text-[10px] font-semibold text-white/85 hover:text-white"
                  >
                    Study
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      snoozeReviewItem(currentUserId, rev.id, 1);
                      setDueReviews(getDueReviewItems(currentUserId));
                    }}
                    className="rounded-lg border border-white/10 px-2 py-1 text-[10px] text-white/55 hover:text-white"
                  >
                    +1d
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic("success");
                      completeReviewItem(currentUserId, rev.id);
                      setDueReviews(getDueReviewItems(currentUserId));
                      toast.success("Topic reviewed!", rev.topic);
                    }}
                    className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-2 py-1 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                  >
                    ✓
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* UPCOMING EXAMS COUNTDOWN WIDGET */}
      <section className="mt-6 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:mt-8 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold sm:text-lg">
                Upcoming Exams &amp; Study Planner
              </h2>
              {!isPro && (
                <span className="rounded-full border border-white/12 bg-[#09090b] px-2 py-0.5 text-[10px] text-white/55 tabular-nums">
                  {exams.length}/{FREE_MAX_EXAMS} free
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-white/50">
              Pin exam dates with target hours that auto-split into daily study
              goals.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {exams.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const next = !showExamCalendar;
                  setShowExamCalendar(next);
                  try {
                    window.localStorage.setItem(
                      "studytracker_exam_cal_hidden_v1",
                      next ? "0" : "1"
                    );
                  } catch {
                    // Ignore storage errors
                  }
                }}
                className="h-9 shrink-0 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs font-medium text-white/75 transition hover:border-white/25 hover:text-white"
              >
                {showExamCalendar ? "Hide Calendar" : "Show Calendar"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (!showAddExam && isAtFreeExamLimit) {
                  toast.info(
                    `Free plan limit reached (${FREE_MAX_EXAMS} exams)`,
                    "Upgrade to StudyTracker Pro or activate your 1-month free trial for unlimited exam countdowns.",
                    "/pricing"
                  );
                  return;
                }
                setShowAddExam((prev) => !prev);
              }}
              className="h-9 shrink-0 rounded-xl border border-white/15 px-3.5 text-xs font-medium transition hover:bg-white/5"
            >
              {showAddExam
                ? "Cancel"
                : isAtFreeExamLimit
                  ? "Unlock Unlimited Exams"
                  : "+ Add Exam"}
            </button>
          </div>
        </div>

        {isAtFreeExamLimit && (
          <div className="mt-3.5">
            <ProFeatureLockCard
              compact
              title="Unlimited Exam Countdowns & Exam Study Planner"
              description={`You've reached the Free limit of ${FREE_MAX_EXAMS} pinned exams. Pro unlocks unlimited exams, target hours per exam, and required daily pace.`}
            />
          </div>
        )}

        {showAddExam && !isAtFreeExamLimit && (
          <form
            onSubmit={handleAddExam}
            className="mt-4 grid grid-cols-1 gap-2.5 border-t border-white/[0.08] pt-4 sm:grid-cols-5"
          >
            <input
              type="text"
              value={examTitle}
              onChange={(e) => setExamTitle(e.target.value)}
              placeholder="Exam title (e.g. Midterm)"
              required
              maxLength={80}
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none"
            />

            <select
              value={examSubject}
              onChange={(e) => setExamSubject(e.target.value)}
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3 text-sm outline-none"
            >
              <option value="">Subject (optional)</option>
              {availableSubjects.map((sub) => (
                <option key={sub} value={sub}>
                  {sub}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              required
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3 text-sm outline-none"
            />

            <input
              type="number"
              min={1}
              max={2000}
              step="0.5"
              disabled={!canAddNewExamTarget}
              value={examTargetHours}
              onChange={(e) => setExamTargetHours(e.target.value)}
              placeholder={
                canAddNewExamTarget
                  ? "Target hrs (e.g. 20)"
                  : "Target hrs (Pro · 1/1 used)"
              }
              title={
                canAddNewExamTarget
                  ? "Total study hours goal before this exam (auto-splits into daily goals)"
                  : "Free plan includes 1 exam in Today's Study Plan — upgrade to Pro for unlimited exams"
              }
              className="h-10 rounded-xl border border-white/10 bg-[#09090b] px-3 text-sm outline-none disabled:opacity-50"
            />

            <button
              type="submit"
              disabled={isSavingExam}
              className="h-10 rounded-xl bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
            >
              {isSavingExam ? "Saving..." : "Save Exam"}
            </button>
          </form>
        )}

        {exams.some((e) => getExamDaysRemaining(e.exam_date) >= 0) && (
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-white/[0.07] bg-[#09090b] px-3.5 py-2.5 text-[11px]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-white/75">
                Adaptive Pace Settings
              </span>
              {!isPro && <ProBadge size="xs" />}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="text-white/45">Subjects/day:</span>
                {([1, 2, 3, "all"] as MaxSubjectsPerDay[]).map((count) => (
                  <button
                    key={String(count)}
                    type="button"
                    onClick={() =>
                      handleUpdatePlannerPrefs({ maxSubjectsPerDay: count })
                    }
                    className={`rounded-md border px-2 py-0.5 font-medium transition ${
                      (examPlannerPrefs.maxSubjectsPerDay ?? "all") === count
                        ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-[#111113] text-white/60 hover:text-white"
                    }`}
                  >
                    {count === "all" ? "All" : count}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-white/45">Buffer:</span>
                {[0, 1, 2, 3].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => handleUpdatePlannerPrefs({ bufferDays: days })}
                    className={`rounded-md border px-2 py-0.5 font-medium transition ${
                      (isPro ? examPlannerPrefs.bufferDays : 0) === days
                        ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-[#111113] text-white/60 hover:text-white"
                    } ${!isPro && days > 0 ? "opacity-65" : ""}`}
                  >
                    {days}d
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-white/45">Study days/wk:</span>
                {([7, 6, 5] as const).map((daysPerWk) => (
                  <button
                    key={daysPerWk}
                    type="button"
                    onClick={() =>
                      handleUpdatePlannerPrefs({ studyDaysPerWeek: daysPerWk })
                    }
                    className={`rounded-md border px-2 py-0.5 font-medium transition ${
                      (isPro ? examPlannerPrefs.studyDaysPerWeek : 7) ===
                      daysPerWk
                        ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                        : "border-white/10 bg-[#111113] text-white/60 hover:text-white"
                    } ${!isPro && daysPerWk !== 7 ? "opacity-65" : ""}`}
                  >
                    {daysPerWk}d
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {orphanedSubjects.length > 0 && availableSubjects.length > 0 && (
          <div className="mt-3.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.06] p-3">
            <p className="text-xs font-semibold text-amber-200">
              Renamed subject data found
            </p>
            <p className="mt-0.5 text-[11px] text-white/60">
              Past sessions don&apos;t match a current subject name. Link them in
              one click to restore exam &amp; chart hours:
            </p>
            <div className="mt-2.5 space-y-2">
              {orphanedSubjects.map((orphan) => {
                const activeList = availableSubjects.map((name) => ({ name }));
                const suggested =
                  orphanTargets[orphan.subject] &&
                  availableSubjects.includes(orphanTargets[orphan.subject])
                    ? orphanTargets[orphan.subject]
                    : suggestRenamedSubjectMatch(
                        orphan.subject,
                        activeList,
                        exams
                      ) ?? availableSubjects[0];
                const isLinking = linkingOrphan === orphan.subject;
                return (
                  <div
                    key={orphan.subject}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#09090b] px-2.5 py-2 text-[11px]"
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-semibold text-white">
                        {orphan.subject}
                      </span>
                      <span className="ml-2 text-white/50 tabular-nums">
                        {formatDuration(orphan.totalSeconds)} &middot;{" "}
                        {orphan.sessionCount} session
                        {orphan.sessionCount === 1 ? "" : "s"}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <select
                        value={suggested}
                        onChange={(e) =>
                          setOrphanTargets((prev) => ({
                            ...prev,
                            [orphan.subject]: e.target.value,
                          }))
                        }
                        aria-label={`Target subject for ${orphan.subject}`}
                        className="h-7 max-w-[160px] rounded-md border border-white/12 bg-[#111113] px-2 text-[11px] text-white outline-none"
                      >
                        {availableSubjects.map((sub) => (
                          <option key={sub} value={sub}>
                            {sub}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={isLinking}
                        onClick={() =>
                          void handleLinkOrphanFromDashboard(
                            orphan.subject,
                            suggested
                          )
                        }
                        className="h-7 shrink-0 rounded-md border border-emerald-400/40 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                      >
                        {isLinking ? "Syncing..." : "Merge & Sync"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-4">
          {exams.length === 0 ? (
            <p className="text-xs text-white/45">
              No upcoming exams pinned yet.
            </p>
          ) : (
            <div
              className={`grid grid-cols-1 items-start gap-4 ${
                showExamCalendar ? "lg:grid-cols-[288px_minmax(0,1fr)]" : ""
              }`}
            >
              {showExamCalendar && (
                <ExamCountdownCalendar
                  exams={exams}
                  colorBySubject={colorBySubject}
                  sessions={sessions}
                  highlightedExam={activeHighlightedExam}
                />
              )}

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {exams.map((exam) => {
                const daysLeft = getExamDaysRemaining(exam.exam_date);
                const planItem = examDailyPlan.byExamId[exam.id] ?? null;
                const subjectDot = exam.subject
                  ? resolveSubjectColor(exam.subject, colorBySubject)
                  : null;
                const loggedSubjectSeconds = exam.subject
                  ? lookupSubjectSeconds(subjectTotals, exam.subject)
                  : 0;
                const loggedHours = loggedSubjectSeconds / 3600;
                const targetHours =
                  typeof exam.target_hours === "number" && exam.target_hours > 0
                    ? exam.target_hours
                    : null;
                const hoursRemaining = targetHours
                  ? Math.max(0, targetHours - loggedHours)
                  : 0;
                const dailyPaceNeeded =
                  planItem && planItem.todayTargetMinutes > 0
                    ? planItem.todayTargetMinutes / 60
                    : targetHours && daysLeft > 0
                      ? hoursRemaining / daysLeft
                      : hoursRemaining;
                const examPct = targetHours
                  ? Math.min(100, Math.round((loggedHours / targetHours) * 100))
                  : 0;
                const dailyGoalHours = Math.max(0.25, dailyGoalMinutes / 60);
                const syllabusStatsForReadiness = getExamSyllabusStats(
                  examSyllabi[String(exam.id)]
                );
                const matchingMockScores = mockScoresList.filter(
                  (m) =>
                    m.examId === exam.id ||
                    (exam.subject && subjectsMatch(m.subject, exam.subject))
                );
                const mockAvgPercent =
                  matchingMockScores.length > 0
                    ? Math.round(
                        matchingMockScores.reduce(
                          (sum, m) => sum + m.percent,
                          0
                        ) / matchingMockScores.length
                      )
                    : null;
                const readinessScore = computeExamReadinessScore({
                  loggedHours,
                  targetHours,
                  syllabusCompleted: syllabusStatsForReadiness.done,
                  syllabusTotal: syllabusStatsForReadiness.total,
                  mockAvgPercent,
                });
                const paceStatus = !targetHours
                  ? null
                  : hoursRemaining <= 0.05
                    ? {
                        label: "Goal Met 🎉",
                        cls: "text-emerald-300",
                      }
                    : planItem && planItem.isOffDay
                      ? {
                          label: "Resting today",
                          cls: "text-white/45",
                        }
                      : planItem && planItem.todayTargetMinutes > 0
                        ? {
                            label: `Today: ${formatDuration(planItem.todayTargetMinutes * 60)}`,
                            cls:
                              dailyPaceNeeded <= dailyGoalHours
                                ? "text-emerald-300"
                                : "text-amber-300",
                          }
                        : dailyPaceNeeded <= dailyGoalHours
                        ? {
                            label: `On Track · ${dailyPaceNeeded.toFixed(1)}h/day`,
                            cls: "text-emerald-300",
                          }
                        : {
                            label: `Need ${dailyPaceNeeded.toFixed(1)}h/day`,
                            cls: "text-amber-300",
                          };

                let badgeText = `${daysLeft}d left`;
                let badgeClass = "border-white/15 bg-white/10 text-white/90";

                if (daysLeft < 0) {
                  badgeText = "Passed";
                  badgeClass = "border-white/10 bg-black/40 text-white/45";
                } else if (daysLeft === 0) {
                  badgeText = "Today!";
                  badgeClass =
                    "border-rose-500/40 bg-rose-500/15 text-rose-300";
                } else if (daysLeft === 1) {
                  badgeText = "Tomorrow";
                  badgeClass =
                    "border-amber-500/40 bg-amber-500/15 text-amber-300";
                } else if (daysLeft <= 7) {
                  badgeClass =
                    "border-amber-500/35 bg-amber-500/10 text-amber-200";
                }

                return (
                  <div
                    key={exam.id}
                    onMouseEnter={() => setHoveredExamId(exam.id)}
                    onMouseLeave={() =>
                      setHoveredExamId((prev) =>
                        prev === exam.id ? null : prev
                      )
                    }
                    className={`flex min-w-0 flex-col justify-between gap-2.5 rounded-2xl border bg-[#0b0b0e] p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] transition ${
                      activeHighlightedExam?.id === exam.id
                        ? "border-emerald-400/45 shadow-[0_0_20px_-8px_rgba(16,185,129,0.35)]"
                        : "border-white/[0.07]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold leading-snug text-white">
                          {exam.title}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-white/50">
                          {exam.subject && (
                            <span className="inline-flex min-w-0 items-center gap-1.5">
                              {subjectDot && (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: subjectDot }}
                                />
                              )}
                              <span className="truncate text-white/65">
                                {exam.subject}
                              </span>
                            </span>
                          )}
                          {exam.subject && (
                            <span className="text-white/25" aria-hidden="true">
                              &middot;
                            </span>
                          )}
                          <span className="whitespace-nowrap text-white/45 tabular-nums">
                            {exam.exam_date}
                          </span>
                          <button
                            type="button"
                            onClick={() => openExamEditor(exam)}
                            className="whitespace-nowrap font-medium text-white/60 transition hover:text-white"
                          >
                            Change
                          </button>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {readinessScore && (
                          <div
                            title={`Exam Readiness: ${readinessScore.score}% (${readinessScore.label})`}
                            className="relative flex h-8 w-8 shrink-0 items-center justify-center sm:h-9 sm:w-9"
                          >
                            <svg
                              viewBox="0 0 36 36"
                              className="h-8 w-8 -rotate-90 sm:h-9 sm:w-9"
                              aria-hidden="true"
                            >
                              <circle
                                cx="18"
                                cy="18"
                                r="14"
                                fill="none"
                                stroke="rgba(255,255,255,0.09)"
                                strokeWidth="3.2"
                              />
                              <circle
                                cx="18"
                                cy="18"
                                r="14"
                                fill="none"
                                stroke={readinessScore.strokeColor}
                                strokeWidth="3.2"
                                strokeLinecap="round"
                                strokeDasharray={`${(readinessScore.score / 100) * 87.96} 87.96`}
                              />
                            </svg>
                            <span className="absolute text-[9px] font-bold text-white tabular-nums">
                              {readinessScore.score}%
                            </span>
                          </div>
                        )}
                        <span
                          className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[10px] font-semibold sm:text-[11px] ${badgeClass}`}
                        >
                          {badgeText}
                        </span>
                      </div>
                    </div>

                    {archivingExamId === exam.id && (
                      <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px]">
                        <input
                          type="text"
                          value={archiveGradeDraft}
                          onChange={(e) => setArchiveGradeDraft(e.target.value)}
                          placeholder="Optional grade (e.g. A or 17/20)"
                          maxLength={32}
                          className="h-7 min-w-0 flex-1 rounded border border-white/15 bg-[#09090b] px-2 text-xs text-white outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleArchiveExam(exam, loggedHours)}
                          className="h-7 rounded bg-amber-300 px-2.5 font-semibold text-black hover:bg-amber-200"
                        >
                          Save &amp; Archive
                        </button>
                      </div>
                    )}

                    {/* Adaptive Exam Study Planner Bar */}
                    <div className="border-t border-white/[0.07] pt-2">
                      {editingTargetExamId === exam.id ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <select
                            value={editingExamSubjectVal}
                            onChange={(e) =>
                              setEditingExamSubjectVal(e.target.value)
                            }
                            aria-label="Exam subject"
                            className="h-7 max-w-[160px] rounded-lg border border-white/15 bg-[#111113] px-2 text-xs text-white outline-none"
                          >
                            <option value="">No subject</option>
                            {availableSubjects.map((sub) => (
                              <option key={sub} value={sub}>
                                {sub}
                              </option>
                            ))}
                            {exam.subject &&
                              !availableSubjects.includes(exam.subject) && (
                                <option value={exam.subject}>
                                  {exam.subject}
                                </option>
                              )}
                          </select>
                          <input
                            type="date"
                            value={editingExamDateVal}
                            onChange={(e) =>
                              setEditingExamDateVal(e.target.value)
                            }
                            aria-label="Exam date"
                            className="h-7 rounded-lg border border-white/15 bg-[#111113] px-2 text-xs text-white outline-none"
                          />
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              max={2000}
                              step="0.5"
                              value={editingTargetHoursVal}
                              onChange={(e) =>
                                setEditingTargetHoursVal(e.target.value)
                              }
                              aria-label="Target study hours"
                              placeholder="hrs"
                              className="h-7 w-16 rounded-lg border border-white/15 bg-[#111113] px-2 text-xs outline-none"
                            />
                            <span className="text-[11px] text-white/45">
                              hrs
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleSaveExamTarget(exam.id)}
                            className="h-7 rounded-lg bg-white px-2.5 text-[11px] font-semibold text-black"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTargetExamId(null);
                              setEditingTargetHoursVal("");
                              setEditingExamDateVal("");
                              setEditingExamSubjectVal("");
                            }}
                            className="h-7 rounded-lg border border-white/12 px-2 text-[11px] text-white/60"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : targetHours ? (
                        <div>
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-white/65 tabular-nums">
                              {loggedHours.toFixed(1)}h / {targetHours}h
                            </span>
                            <div className="flex items-center gap-2">
                              {paceStatus && (
                                <span
                                  className={`font-semibold ${paceStatus.cls}`}
                                >
                                  {paceStatus.label}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => openExamEditor(exam, String(targetHours))}
                                className="text-white/40 hover:text-white"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                          {planItem?.lockedByFreePlan && (
                            <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-amber-200/80">
                              <span className="flex items-center gap-1">
                                <ProBadge size="xs" />
                                <span>Pro for multi-exam sync</span>
                              </span>
                            </div>
                          )}
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-emerald-400 transition-all"
                              style={{ width: `${Math.max(4, examPct)}%` }}
                            />
                          </div>
                          {(() => {
                            const fallbackPaceHours =
                              activePlannedExamCount > 0
                                ? dailyAverageSeconds /
                                  3600 /
                                  activePlannedExamCount
                                : dailyAverageSeconds / 3600;
                            const subjectPace = exam.subject
                              ? lookupSubjectSeconds(
                                  recent7DaySubjectPaceHours,
                                  exam.subject
                                )
                              : 0;
                            const forecast = computeExamReadinessForecast({
                              targetHours,
                              loggedHours,
                              daysLeft,
                              recent7DayPaceHoursPerDay:
                                subjectPace > 0 ? subjectPace : fallbackPaceHours,
                            });
                            const remainingHours = Math.max(
                              0,
                              targetHours - loggedHours
                            );
                            const isWhatIfOpen = whatIfExamId === exam.id;
                            const projDays =
                              whatIfHoursPerDay > 0
                                ? Math.ceil(remainingHours / whatIfHoursPerDay)
                                : 0;
                            const projDiff = daysLeft - projDays;
                            return (
                              <>
                                <div className="mt-2 flex items-center justify-between gap-2 text-[10px]">
                                  <span
                                    className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-semibold ${forecast.toneClass}`}
                                  >
                                    {forecast.badgeLabel}
                                  </span>
                                  <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
                                    <span className="truncate text-right text-[11px] text-white/55">
                                      {forecast.detailLabel}
                                    </span>
                                    {remainingHours > 0 && daysLeft > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          triggerHaptic("light");
                                          if (isWhatIfOpen) {
                                            setWhatIfExamId(null);
                                          } else {
                                            const basePace = Math.max(
                                              0.5,
                                              Math.min(
                                                6,
                                                Math.round(
                                                  (remainingHours /
                                                    Math.max(1, daysLeft)) *
                                                    2
                                                ) / 2
                                              )
                                            );
                                            setWhatIfHoursPerDay(basePace);
                                            setWhatIfExamId(exam.id);
                                          }
                                        }}
                                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                          isWhatIfOpen
                                            ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                                            : "border-white/12 bg-white/[0.04] text-white/60 hover:border-white/25 hover:text-white"
                                        }`}
                                      >
                                        🎛️ What-If
                                      </button>
                                    )}
                                  </div>
                                </div>
                                {isWhatIfOpen && remainingHours > 0 && (
                                  <div className="mt-2 rounded-xl border border-sky-400/25 bg-sky-500/[0.06] px-2.5 py-2">
                                    <div className="flex items-center justify-between gap-2 text-[10px]">
                                      <span className="font-semibold text-sky-200">
                                        Study {whatIfHoursPerDay.toFixed(1)}h / day
                                      </span>
                                      <span
                                        className={`font-medium tabular-nums ${
                                          projDiff >= 0
                                            ? "text-emerald-300"
                                            : "text-amber-300"
                                        }`}
                                      >
                                        {projDays <= 0
                                          ? "Already done!"
                                          : projDiff >= 0
                                            ? `Finishes in ${projDays}d (${projDiff}d early)`
                                            : `Finishes in ${projDays}d (${Math.abs(projDiff)}d past exam)`}
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      min={0.5}
                                      max={6}
                                      step={0.5}
                                      value={whatIfHoursPerDay}
                                      onChange={(e) =>
                                        setWhatIfHoursPerDay(
                                          Number(e.target.value)
                                        )
                                      }
                                      aria-label={`What-if daily hours for ${exam.title}`}
                                      className="mt-1.5 h-1.5 w-full cursor-pointer accent-sky-400"
                                    />
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      ) : daysLeft >= 0 ? (
                        canAddNewExamTarget ? (
                          <button
                            type="button"
                            onClick={() => openExamEditor(exam, "15")}
                            className="text-[11px] text-emerald-300/80 hover:text-emerald-200 hover:underline"
                          >
                            + Set target study hours
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              toast.info(
                                `Free plan syncs ${FREE_MAX_PLANNED_EXAMS} active exam`,
                                "Upgrade to StudyTracker Pro or activate your 1-month free trial to sync multiple exams into Today's Study Plan.",
                                "/pricing"
                              )
                            }
                            className="inline-flex items-center gap-1.5 text-[11px] text-amber-200/85 hover:text-amber-100 hover:underline"
                          >
                            <ProBadge size="xs" />
                            <span>+ Add to Daily Plan</span>
                          </button>
                        )
                      ) : (
                        <span className="text-[11px] text-white/35">
                          Exam date passed
                        </span>
                      )}
                    </div>

                    {/* Clean Action Pill Footer */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.06] pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {exam.subject && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic("light");
                              setPinnedExamId((prev) =>
                                prev === exam.id ? null : exam.id
                              );
                              if (!showExamCalendar) {
                                setShowExamCalendar(true);
                                try {
                                  window.localStorage.setItem(
                                    "studytracker_exam_cal_hidden_v1",
                                    "0"
                                  );
                                } catch {
                                  // Ignore storage errors
                                }
                              }
                            }}
                            className={`inline-flex h-6.5 items-center rounded-full border px-2.5 text-[10px] font-medium transition ${
                              pinnedExamId === exam.id
                                ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                                : "border-white/12 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white"
                            }`}
                          >
                            ✨ Calendar
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setInsightExam(exam)}
                          className="inline-flex h-6.5 items-center rounded-full border border-sky-400/20 bg-sky-500/[0.08] px-2.5 text-[10px] font-medium text-sky-200 transition hover:bg-sky-500/15"
                        >
                          <span>
                            📈 Pace<span className="hidden sm:inline"> &amp; Scores</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setArchiveGradeDraft("");
                            setArchivingExamId((prev) =>
                              prev === exam.id ? null : exam.id
                            );
                          }}
                          className="inline-flex h-6.5 items-center rounded-full border border-amber-400/20 bg-amber-500/[0.08] px-2.5 text-[10px] font-medium text-amber-200/90 transition hover:bg-amber-500/15"
                        >
                          🎓 Archive
                        </button>
                        {isPro && (
                          <a
                            href={buildGoogleCalendarExamUrl(exam)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-6.5 items-center rounded-full border border-emerald-400/20 bg-emerald-500/[0.08] px-2.5 text-[10px] font-medium text-emerald-200 transition hover:bg-emerald-500/15"
                          >
                            + GCal
                          </a>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteExam(exam.id)}
                        className="inline-flex h-6.5 items-center rounded-full px-2 text-[10px] font-medium text-white/40 transition hover:bg-rose-500/10 hover:text-rose-300"
                      >
                        Remove
                      </button>
                    </div>

                    {/* Exam Syllabus / Chapter Checklist */}
                    {(() => {
                      const chapters = examSyllabi[String(exam.id)] ?? [];
                      const syllabusStats = getExamSyllabusStats(chapters);
                      const isExpanded = expandedSyllabusExamId === exam.id;
                      return (
                        <div className="border-t border-white/[0.06] pt-2">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <button
                              type="button"
                              onClick={() => {
                                setNewChapterTitle("");
                                setExpandedSyllabusExamId((prev) =>
                                  prev === exam.id ? null : exam.id
                                );
                              }}
                              className="inline-flex items-center gap-1.5 font-medium text-white/65 hover:text-white"
                            >
                              <span>
                                {syllabusStats.total > 0
                                  ? `📚 Topics: ${syllabusStats.done}/${syllabusStats.total} (${syllabusStats.percent}%)`
                                  : "📚 + Add syllabus chapters"}
                              </span>
                              <span className="text-[10px] text-white/35">
                                {isExpanded ? "▲" : "▼"}
                              </span>
                            </button>
                            {syllabusStats.nextChapter && !isExpanded && (
                              <span className="max-w-[140px] truncate text-[10px] text-emerald-300/80">
                                Next: {syllabusStats.nextChapter.title}
                              </span>
                            )}
                          </div>

                          {syllabusStats.total > 0 && (() => {
                            const hardCount = chapters.filter(
                              (c) => c.confidence === "hard"
                            ).length;
                            const goodCount = chapters.filter(
                              (c) => c.confidence === "good"
                            ).length;
                            const easyCount = chapters.filter(
                              (c) => c.confidence === "easy"
                            ).length;
                            const ratedTotal = hardCount + goodCount + easyCount;
                            return (
                              <div className="mt-1.5 space-y-1">
                                <div className="h-1 overflow-hidden rounded-full bg-white/[0.07]">
                                  <div
                                    className="h-full rounded-full bg-sky-400 transition-all"
                                    style={{ width: `${syllabusStats.percent}%` }}
                                  />
                                </div>
                                {ratedTotal > 0 && (
                                  <div className="space-y-1">
                                    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
                                      {hardCount > 0 && (
                                        <div
                                          className="h-full bg-rose-400 transition-all"
                                          style={{
                                            width: `${(hardCount / ratedTotal) * 100}%`,
                                          }}
                                        />
                                      )}
                                      {goodCount > 0 && (
                                        <div
                                          className="h-full bg-amber-400 transition-all"
                                          style={{
                                            width: `${(goodCount / ratedTotal) * 100}%`,
                                          }}
                                        />
                                      )}
                                      {easyCount > 0 && (
                                        <div
                                          className="h-full bg-emerald-400 transition-all"
                                          style={{
                                            width: `${(easyCount / ratedTotal) * 100}%`,
                                          }}
                                        />
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-[9px] text-white/50 tabular-nums">
                                      {hardCount > 0 && (
                                        <span className="text-rose-300">
                                          😰 {hardCount} hard
                                        </span>
                                      )}
                                      {goodCount > 0 && (
                                        <span className="text-amber-300">
                                          🙂 {goodCount} ok
                                        </span>
                                      )}
                                      {easyCount > 0 && (
                                        <span className="text-emerald-300">
                                          😎 {easyCount} ready
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })()}

                          {isExpanded && (
                            <div className="mt-2 space-y-1.5 rounded-lg border border-white/[0.07] bg-[#111113] p-2.5">
                              {chapters.map((ch) => (
                                <div
                                  key={ch.id}
                                  className="flex items-center justify-between gap-2 text-[11px]"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      triggerHaptic("light");
                                      setExamSyllabi(
                                        toggleExamChapter(
                                          currentUserId,
                                          exam.id,
                                          ch.id
                                        )
                                      );
                                    }}
                                    className={`flex min-w-0 flex-1 items-center gap-2 text-left ${
                                      ch.done
                                        ? "text-white/40 line-through"
                                        : "text-white/85"
                                    }`}
                                  >
                                    <span
                                      className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border text-[9px] ${
                                        ch.done
                                          ? "border-emerald-400 bg-emerald-400 text-black"
                                          : "border-white/30"
                                      }`}
                                    >
                                      {ch.done ? "✓" : ""}
                                    </span>
                                    <span className="truncate">{ch.title}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExamSyllabi(
                                        deleteExamChapter(
                                          currentUserId,
                                          exam.id,
                                          ch.id
                                        )
                                      )
                                    }
                                    aria-label={`Remove ${ch.title}`}
                                    className="text-white/30 hover:text-rose-300"
                                  >
                                    &times;
                                  </button>
                                </div>
                              ))}

                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  if (!newChapterTitle.trim()) return;
                                  triggerHaptic("light");
                                  setExamSyllabi(
                                    addExamChapter(
                                      currentUserId,
                                      exam.id,
                                      newChapterTitle
                                    )
                                  );
                                  setNewChapterTitle("");
                                }}
                                className="flex items-center gap-1.5 pt-1"
                              >
                                <input
                                  type="text"
                                  value={newChapterTitle}
                                  onChange={(e) =>
                                    setNewChapterTitle(e.target.value)
                                  }
                                  maxLength={100}
                                  placeholder="Add chapter, TD, or past paper..."
                                  className="h-7 min-w-0 flex-1 rounded-md border border-white/12 bg-[#09090b] px-2 text-[11px] text-white outline-none"
                                />
                                <button
                                  type="submit"
                                  className="h-7 shrink-0 rounded-md bg-white px-2.5 text-[11px] font-semibold text-black"
                                >
                                  Add
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setBulkSyllabusText("");
                                    setBulkSyllabusExamId((prev) =>
                                      prev === exam.id ? null : exam.id
                                    );
                                  }}
                                  className="h-7 shrink-0 rounded-md border border-white/15 px-2 text-[11px] text-white/75 hover:text-white"
                                >
                                  📋 Paste
                                </button>
                              </form>

                              {bulkSyllabusExamId === exam.id && (
                                <div className="space-y-1.5 border-t border-white/[0.07] pt-2">
                                  <textarea
                                    rows={3}
                                    value={bulkSyllabusText}
                                    onChange={(e) =>
                                      setBulkSyllabusText(e.target.value)
                                    }
                                    placeholder={"Paste syllabus chapters (one per line):\n1. Introduction\n2. Search Algorithms"}
                                    className="w-full rounded-md border border-white/12 bg-[#09090b] p-2 text-[11px] text-white outline-none"
                                  />
                                  <div className="flex justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => setBulkSyllabusExamId(null)}
                                      className="h-7 rounded border border-white/12 px-2 text-[11px] text-white/60"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (!bulkSyllabusText.trim()) return;
                                        setExamSyllabi(
                                          bulkAddExamChapters(
                                            currentUserId,
                                            exam.id,
                                            bulkSyllabusText
                                          )
                                        );
                                        setBulkSyllabusText("");
                                        setBulkSyllabusExamId(null);
                                        triggerHaptic("success");
                                        toast.success("Syllabus topics imported!");
                                      }}
                                      className="h-7 rounded bg-sky-400 px-2.5 text-[11px] font-semibold text-black"
                                    >
                                      Import Chapters
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
              </div>
            </div>
          )}
          {archivedExams.length > 0 && (
            <div className="mt-4 border-t border-white/[0.07] pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                🏆 Completed Exams Trophy Case ({archivedExams.length})
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {archivedExams.slice(0, 8).map((arch) => (
                  <div
                    key={arch.id}
                    className="inline-flex items-center gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-1.5 text-xs"
                  >
                    <span className="font-semibold text-white">{arch.title}</span>
                    <span className="text-white/55">{arch.logged_hours}h</span>
                    {arch.final_grade && (
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-200">
                        {arch.final_grade}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setArchivedExams(
                          deleteArchivedExam(currentUserId, arch.id)
                        )
                      }
                      aria-label={`Remove ${arch.title} from archive`}
                      className="text-white/40 hover:text-rose-300"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* DAILY TIME-BLOCKING SCHEDULE */}
      {dashboardDensity === "full" && currentUserId && (
        <DailyScheduleCard
          userId={currentUserId}
          subjects={availableSubjects}
          colorBySubject={colorBySubject}
          examPlanItems={examDailyPlan.todayItems.map((i) => ({
            subject: i.exam.subject,
            todayTargetMinutes: i.todayTargetMinutes,
          }))}
        />
      )}
      </div>

      {/* WEEKLY CHART & MONTHLY CALENDAR */}
      <section
        className={`st-cv-section mt-3 grid-cols-1 gap-4 sm:mt-8 sm:gap-5 lg:grid-cols-2 ${
          mobileDashTab === "plan" ? "hidden md:grid" : "grid"
        }`}
      >
        <div
          className={`st-glass-card min-w-0 flex-col justify-between rounded-2xl border p-3.5 sm:p-6 ${
            mobileDashTab === "overview" ? "flex" : "hidden md:flex"
          }`}
        >
          {(() => {
            const { scaleMaxSeconds, goalLinePct, topLabel, midLabel } =
              computeWeeklyChartScale(maxDaySeconds, dailyGoalSeconds);
            const todayWeekday = [
              "Sun",
              "Mon",
              "Tue",
              "Wed",
              "Thu",
              "Fri",
              "Sat",
            ][today.getDay()];

            return (
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-semibold sm:text-lg">
                    Study this week
                  </h2>
                  <span className="rounded-full border border-white/10 bg-[#09090b] px-2.5 py-0.5 text-[11px] font-medium text-white/70 tabular-nums">
                    {formatDuration(weekSeconds)}
                  </span>
                </div>

                {/* Top duration labels */}
                <div className="mt-4 flex items-center gap-2.5">
                  <div className="w-7 shrink-0" />
                  <div className="grid flex-1 grid-cols-7 gap-1.5 text-center sm:gap-2.5">
                    {weekData.map(({ day: dayLabel, seconds }) => (
                      <p
                        key={dayLabel}
                        className={`truncate text-[10px] tabular-nums sm:text-xs ${
                          seconds > 0
                            ? "font-medium text-white/75"
                            : "text-white/35"
                        }`}
                      >
                        {seconds > 0 ? formatCompact(seconds) : "0m"}
                      </p>
                    ))}
                  </div>
                </div>

                {/* Y-axis + Fixed-height bar plot */}
                <div className="mt-1.5 flex items-stretch gap-2.5">
                  <div className="flex h-36 w-7 shrink-0 flex-col justify-between text-right text-[10px] leading-none text-white/35 tabular-nums sm:h-40">
                    <span>{topLabel}</span>
                    <span>{midLabel}</span>
                    <span>0h</span>
                  </div>

                  <div className="relative grid h-36 flex-1 grid-cols-7 items-end gap-1.5 sm:h-40 sm:gap-2.5">
                    <div className="pointer-events-none absolute inset-0">
                      <div className="absolute inset-x-0 top-0 border-t border-dashed border-white/[0.06]" />
                      <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/[0.06]" />
                      <div className="absolute inset-x-0 bottom-0 border-t border-white/[0.09]" />
                      {goalLinePct !== null && (
                        <div
                          className="absolute inset-x-0 border-t border-dashed border-emerald-400/40"
                          style={{ bottom: `${goalLinePct}%` }}
                          title={`Daily goal: ${formatDuration(dailyGoalSeconds)}`}
                        />
                      )}
                    </div>

                    {weekData.map(({ day: dayLabel, seconds, segments }) => {
                      const heightPct =
                        seconds > 0
                          ? Math.min(
                              100,
                              Math.max((seconds / scaleMaxSeconds) * 100, 3)
                            )
                          : 0;

                      return (
                        <div
                          key={dayLabel}
                          className="relative flex h-full items-end justify-center"
                        >
                          {seconds > 0 ? (
                            <div
                              className="flex w-full max-w-7 flex-col overflow-hidden rounded-t-lg shadow-[0_0_16px_-4px_rgba(255,255,255,0.12)] sm:max-w-9"
                              style={{ height: `${heightPct}%` }}
                            >
                              {segments.map((seg, idx) => (
                                <div
                                  key={seg.subject}
                                  title={`${seg.subject}: ${formatDuration(seg.seconds)}`}
                                  style={{
                                    height: `${(seg.seconds / seconds) * 100}%`,
                                    backgroundColor: seg.color,
                                    borderTop:
                                      idx > 0
                                        ? "1px solid rgba(9, 9, 11, 0.35)"
                                        : undefined,
                                  }}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="h-[2px] w-full max-w-7 rounded-full bg-white/12 sm:max-w-9" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Bottom weekday labels */}
                <div className="mt-1.5 flex items-center gap-2.5">
                  <div className="w-7 shrink-0" />
                  <div className="grid flex-1 grid-cols-7 gap-1.5 text-center sm:gap-2.5">
                    {weekData.map(({ day: dayLabel }) => {
                      const isTodayCol = dayLabel === todayWeekday;
                      return (
                        <span
                          key={dayLabel}
                          className={`text-[11px] sm:text-xs ${
                            isTodayCol
                              ? "font-semibold text-emerald-300"
                              : "text-white/45"
                          }`}
                        >
                          {dayLabel}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="mt-5 border-t border-white/[0.07] pt-4">
            <ProChartGate
              isPro={isPro}
              title="Monthly Study Trend Analytics"
              description="Track long-term momentum across the past 6 months with StudyTracker Pro."
              teaserPill={
                sessions.length > 0
                  ? `${sessions.length} study sessions ready to trend`
                  : "6-month pace comparison"
              }
              highlights={[
                "Month-over-month hour comparison",
                "Peak focus month detection",
                "Interactive trend breakdown",
              ]}
            >
              <MonthlyStudyTrendChart sessions={sessions} />
            </ProChartGate>
          </div>
        </div>

        <div
          className={`st-glass-card min-w-0 rounded-2xl border p-3.5 sm:p-6 ${
            mobileDashTab === "insights" ? "block" : "hidden md:block"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold sm:text-lg">
                Study calendar
              </h2>
              <p className="mt-0.5 text-[11px] text-white/45 tabular-nums">
                Goal: {formatDuration(dailyGoalSeconds)}/day
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={previousMonth}
                aria-label="Previous month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-xs hover:bg-white/5"
              >
                ←
              </button>

              <p className="min-w-24 text-center text-xs font-semibold sm:text-sm">
                {calendarTitle}
              </p>

              <button
                onClick={nextMonth}
                aria-label="Next month"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-xs hover:bg-white/5"
              >
                →
              </button>
            </div>
          </div>

          <div className="mt-3">
            <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-medium text-white/45 sm:text-xs">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="mt-1 grid grid-cols-7 gap-1.5">
              {calendarDays.map(({ date, seconds, isCurrentMonth }) => {
                const cellIsoKey = toLocalIsoDateKey(date);
                const isTodayCell = cellIsoKey === todayKey;
                const isFrozenCell = frozenSet.has(cellIsoKey);
                const goalTier =
                  seconds > 0
                    ? getGoalProgressColor(seconds, dailyGoalSeconds)
                    : null;

                const tooltipParts = [
                  date.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  }),
                ];
                if (seconds > 0 && goalTier) {
                  tooltipParts.push(
                    `${formatDuration(seconds)} / ${formatDuration(dailyGoalSeconds)} (${goalTier.pct}% · ${goalTier.label})`
                  );
                } else {
                  tooltipParts.push("No study logged");
                }

                return (
                  <div
                    key={date.toISOString()}
                    title={tooltipParts.join(" · ")}
                    style={
                      goalTier
                        ? {
                            backgroundColor: goalTier.cellBg,
                            borderColor: goalTier.cellBorder,
                          }
                        : undefined
                    }
                    className={`flex min-h-[54px] min-w-0 flex-col justify-between rounded-xl border p-1.5 transition sm:min-h-[64px] ${
                      !goalTier
                        ? isCurrentMonth
                          ? "border-white/[0.06] bg-[#09090b]/75"
                          : "border-white/[0.03] bg-black/25 opacity-40"
                        : isCurrentMonth
                          ? ""
                          : "opacity-45"
                    } ${isTodayCell ? "ring-1 ring-emerald-400/70" : ""}`}
                  >
                    <div className="flex items-center justify-between gap-0.5">
                      <p
                        className={`text-[10px] font-medium tabular-nums sm:text-xs ${
                          isTodayCell
                            ? "font-semibold text-emerald-300"
                            : isCurrentMonth
                              ? seconds > 0
                                ? "text-white/85"
                                : "text-white/55"
                              : "text-white/30"
                        }`}
                      >
                        {date.getDate()}
                      </p>
                      <div className="flex items-center gap-0.5 leading-none">
                        {goalTier?.metGoal && (
                          <span
                            title="Daily goal reached"
                            className="text-[10px] font-bold text-emerald-300"
                          >
                            ✓
                          </span>
                        )}
                        {isFrozenCell && (
                          <span
                            title="Protected by Streak Freeze"
                            className="text-[10px]"
                          >
                            ❄️
                          </span>
                        )}
                      </div>
                    </div>

                    {seconds > 0 && goalTier && (
                      <div>
                        <div
                          className="truncate rounded-md border px-1 py-0.5 text-center text-[9px] font-semibold leading-tight tabular-nums sm:text-[10px]"
                          style={{
                            backgroundColor: goalTier.pillBg,
                            borderColor: goalTier.pillBorder,
                            color: goalTier.pillText,
                          }}
                        >
                          {formatCompact(seconds)}
                        </div>
                        <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.max(8, Math.min(100, goalTier.pct))}%`,
                              backgroundColor: goalTier.barColor,
                            }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {(() => {
              const daysMetInMonth = calendarDays.filter(
                (d) =>
                  d.isCurrentMonth &&
                  dailyGoalSeconds > 0 &&
                  d.seconds >= dailyGoalSeconds
              ).length;
              const monthShort = calendarDate.toLocaleString("en-US", {
                month: "short",
              });

              return (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/45">
                  <div className="flex items-center gap-1.5">
                    <span>Far</span>
                    <div className="flex items-center gap-1">
                      {GOAL_COLOR_SCALE_SWATCHES.map((hex) => (
                        <span
                          key={hex}
                          className="h-2.5 w-3.5 rounded-sm"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                    <span>Goal met</span>
                  </div>
                  <span className="text-white/55 tabular-nums">
                    {daysMetInMonth} goal{" "}
                    {daysMetInMonth === 1 ? "day" : "days"} in {monthShort}
                  </span>
                </div>
              );
            })()}
          </div>
        </div>
      </section>

      <div
        className={
          mobileDashTab === "insights" ? "block" : "hidden md:block"
        }
      >
      {dashboardDensity === "full" && (
        <div className="st-cv-section">
          <StudyHeatmap sessions={sessions} dailyGoalMinutes={dailyGoalMinutes} />

          <div className="mt-6 sm:mt-8">
            <ProChartGate
              isPro={isPro}
              title="24-Hour Peak Focus Chart"
              description="Discover which hours of the day you lock in best with StudyTracker Pro."
              teaserPill={
                peakFocusHour
                  ? `Your #1 focus hour: ${peakFocusHour.hourLabel}`
                  : `${totalDaysStudied} days ready for hour mapping`
              }
              highlights={[
                "24-hour circadian focus profile",
                "Discover morning vs night peak hours",
                "Optimize daily reminder timing",
              ]}
            >
              <StudyHoursByDayChart sessions={sessions} />
            </ProChartGate>
          </div>
        </div>
      )}

      {/* COLOR-CODED STUDY BY SUBJECT */}
      <section className="st-cv-section mt-4 sm:mt-8">
        <h2 className="text-base font-semibold sm:text-lg">Study by subject</h2>

        <div className="st-glass-card mt-2.5 overflow-hidden rounded-2xl border sm:mt-3">
          {subjectData.length === 0 ? (
            <div className="px-5 py-6 text-xs text-white/50 sm:text-sm">
              No study data yet.
            </div>
          ) : (
            subjectData.map(({ subject, seconds, color, sharePercent }) => {
              const subjectTodayRange = todaySubjectTimeRanges[subject];
              const subjectTodayRangeLabel = subjectTodayRange
                ? formatTimeRange(
                    subjectTodayRange.startMs,
                    subjectTodayRange.endMs
                  )
                : null;
              return (
                <div
                  key={subject}
                  className="border-b border-white/[0.07] px-4 py-3.5 last:border-b-0 sm:px-5"
                >
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: color }}
                      />
                      <p className="truncate font-medium">{subject}</p>
                      {subjectTodayRangeLabel && (
                        <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-300/90 tabular-nums">
                          Today {subjectTodayRangeLabel}
                        </span>
                      )}
                    </div>

                    <p className="shrink-0 font-semibold tabular-nums">
                      {formatDuration(seconds)}{" "}
                      <span className="ml-1 text-xs font-normal text-white/45">
                        ({sharePercent}%)
                      </span>
                    </p>
                  </div>

                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(sharePercent, 3)}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* ACHIEVEMENTS & BADGES (2-COL ON MOBILE, 4-COL ON DESKTOP) */}
      {dashboardDensity === "full" && (() => {
        const standardAchievements = achievements.filter(
          (a) => !a.difficulty || a.difficulty === "standard"
        );
        const hardAchievements = achievements.filter(
          (a) => a.difficulty === "hard" || a.difficulty === "mythic"
        );

        return (
      <section className="st-cv-section mt-6 sm:mt-8">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold sm:text-lg">
              Achievements 🏆
            </h2>
            <p className="mt-0.5 text-xs text-white/50 tabular-nums">
              {unlockedCount} / {achievements.length} unlocked
              {activeProfileEffect
                ? ` · Active effect: ${activeProfileEffect.icon} ${activeProfileEffect.name}`
                : ""}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setEffectPickerInitialTab("nameplates");
                setIsEffectPickerOpen(true);
              }}
              className="h-9 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 text-xs font-semibold text-amber-200 transition hover:border-amber-300/60 hover:bg-amber-500/20"
            >
              ⚡ Nameplates
            </button>
            <button
              type="button"
              onClick={() => {
                setEffectPickerInitialTab("profile");
                setIsEffectPickerOpen(true);
              }}
              className="h-9 rounded-xl border border-white/15 bg-[#111113] px-3 text-xs font-semibold text-white/90 transition hover:border-white/30 hover:bg-white/[0.06]"
            >
              ✨ Profile Effects
            </button>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {standardAchievements.map((badge) => {
            const effectRewards = getProfileEffectsForAchievement(badge.id);

            return (
              <div
                key={badge.id}
                className={`rounded-2xl border p-3.5 transition sm:p-4 ${
                  badge.unlocked
                    ? "border-amber-500/35 bg-amber-500/[0.08]"
                    : "border-white/[0.07] bg-[#111113] opacity-55"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xl">{badge.icon}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                      badge.unlocked
                        ? "bg-amber-400/20 text-amber-200"
                        : "bg-white/10 text-white/55"
                    }`}
                  >
                    {badge.unlocked ? "Unlocked" : badge.progressText}
                  </span>
                </div>

                <p className="mt-2.5 text-sm font-semibold">{badge.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-white/60">
                  {badge.description}
                </p>

                {effectRewards.length > 0 && (
                  <p className="mt-2 text-[10px] font-medium text-white/55">
                    ✨ Unlocks{" "}
                    <span className="text-white/85">
                      {effectRewards.map((r) => r.name).join(" · ")}
                    </span>
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white sm:text-base">
                Hard Nameplate Challenges ⚡
              </h3>
              <p className="mt-0.5 text-xs text-white/50">
                Conquer these 10 milestones to unlock exclusive animated
                &ldquo;Studying Now&rdquo; nameplates.
              </p>
            </div>
            <span className="rounded-full border border-white/10 bg-[#111113] px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-white/65">
              {hardAchievements.filter((a) => a.unlocked).length} /{" "}
              {hardAchievements.length}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-5">
            {hardAchievements.map((badge) => {
              const nameplateReward = getNameplateEffectForAchievement(badge.id);
              const isMythic = badge.difficulty === "mythic";

              return (
                <button
                  key={badge.id}
                  type="button"
                  onClick={() => {
                    setEffectPickerInitialTab("nameplates");
                    setIsEffectPickerOpen(true);
                  }}
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                    badge.unlocked
                      ? isMythic
                        ? "border-amber-400/60 bg-amber-500/[0.12] hover:border-yellow-300/80"
                        : `${nameplateReward?.borderClass ?? "border-sky-400/45"} bg-[#141418]`
                      : isMythic
                        ? "border-amber-500/25 bg-[#111113] opacity-85 hover:border-amber-400/50 hover:opacity-100"
                        : "border-white/[0.08] bg-[#111113] opacity-70 hover:border-white/25 hover:opacity-100"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xl">{badge.icon}</span>
                      <span
                        className={`rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                          isMythic
                            ? "border-amber-300/55 bg-amber-400/20 text-amber-100"
                            : "border-sky-400/35 bg-sky-500/15 text-sky-200"
                        }`}
                      >
                        {isMythic ? "Mythic" : "Hard"}
                      </span>
                    </div>

                    <p className="mt-2.5 text-sm font-semibold text-white">
                      {badge.title}
                    </p>
                    <p className="mt-0.5 text-[11px] leading-snug text-white/60">
                      {badge.description}
                    </p>
                  </div>

                  <div className="mt-2.5 space-y-1.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                        badge.unlocked
                          ? isMythic
                            ? "bg-amber-400/25 text-amber-100"
                            : "bg-emerald-500/20 text-emerald-200"
                          : "bg-white/10 text-white/60"
                      }`}
                    >
                      {badge.unlocked ? "Unlocked" : badge.progressText}
                    </span>
                    {nameplateReward && (
                      <p className="flex items-center gap-1.5 text-[10px] font-medium text-white/60">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: nameplateReward.accentHex }}
                        />
                        <span className="truncate text-white/85">
                          {nameplateReward.name}
                        </span>
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
        );
      })()}
      </div>

      {/* RECENT SESSIONS */}
      <section
        className={`st-cv-section mt-4 sm:mt-8 ${
          mobileDashTab === "overview" ? "block" : "hidden md:block"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold sm:text-lg">Recent sessions</h2>
          {todayTimeRangeLabel && (
            <span className="rounded-full border border-white/10 bg-[#111113] px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-300/90 tabular-nums">
              Today&apos;s span: 🕒 {todayTimeRangeLabel}
            </span>
          )}
        </div>

        <div className="st-glass-card mt-2.5 overflow-hidden rounded-2xl border sm:mt-3">
          {sessions.length === 0 ? (
            <div className="px-5 py-6 text-xs text-white/50 sm:text-sm">
              No study sessions yet.
            </div>
          ) : (
            sessions.slice(0, 5).map((session) => {
              const dotColor = resolveSubjectColor(
                session.subject,
                colorBySubject
              );
              const finishedDate = new Date(session.created_at);
              const startMs = resolveSessionStartMs(session);
              const timeRange = formatTimeRange(startMs, session.created_at);

              return (
                <div
                  key={session.id}
                  className="flex items-center justify-between gap-3 border-b border-white/[0.07] px-4 py-3.5 last:border-b-0 sm:px-5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: dotColor }}
                      />
                      <p className="truncate text-sm font-medium">
                        {session.subject}
                      </p>
                    </div>
                    {session.note && (
                      <p className="mt-0.5 truncate text-xs text-white/70">
                        {session.note}
                      </p>
                    )}
                    <p className="mt-0.5 text-[11px] text-white/45 tabular-nums">
                      {finishedDate.toLocaleDateString()}
                      {timeRange ? (
                        <span className="ml-1.5 font-mono text-white/65">
                          · {timeRange}
                        </span>
                      ) : (
                        ` · ${finishedDate.toLocaleTimeString()}`
                      )}
                    </p>
                  </div>

                  <p className="shrink-0 font-mono text-sm font-semibold tabular-nums">
                    {formatDuration(session.duration)}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </section>

      {showShareCard && (
        <StudyCardModal
          open={showShareCard}
          initialPeriod={shareCardPeriod}
          onClose={() => setShowShareCard(false)}
          data={{
            username,
            avatarUrl,
            todaySeconds,
            weekSeconds,
            dailyAvgSeconds: dailyAverageSeconds,
            dailyGoalSeconds,
            currentStreak,
            longestStreak,
            unlockedIcons: achievements
              .filter((a) => a.unlocked)
              .map((a) => a.icon),
            unlockedCount,
            totalBadges: achievements.length,
            todaySubjects: todaySubjectSummary,
            weekSubjects: weekSubjectSummary,
            weekDays: weekCardDays,
            todayTimeRangeLabel,
            monthWrapped,
            locationSplit: (() => {
              const split = { home: 0, coffee: 0, library: 0 };
              for (const s of sessions) {
                const loc = parseSessionNoteAndTags(s.note).location;
                if (loc === "home" || loc === "coffee" || loc === "library") {
                  split[loc] += 1;
                }
              }
              return split;
            })(),
            avgFocusScore: monthWrapped?.avgFocusScore ?? null,
            referralCode: shareReferralCode,
          }}
        />
      )}

      {showOnboarding && currentUserId && (
        <OnboardingWizardModal
          open={showOnboarding}
          userId={currentUserId}
          initialUsername={username}
          initialSubjects={availableSubjects}
          onDismiss={() => setShowOnboarding(false)}
          onComplete={({
            username: nextUsername,
            subjects: createdSubs,
            dailyGoalMinutes: newGoal,
            dailyGoalMode: nextMode,
            createdExam,
            startTour,
            openTimer,
          }) => {
            setShowOnboarding(false);
            if (nextUsername) {
              setUsername(nextUsername);
            }
            setDailyGoalMinutes(newGoal);
            setDailyGoalMode(nextMode);

            const mergedNames = Array.from(
              new Set([
                ...availableSubjects,
                ...createdSubs.map((s) => s.name),
              ])
            );
            setAvailableSubjects(mergedNames);
            setColorBySubject((prev) => {
              const next = { ...prev };
              for (const sub of createdSubs) {
                next[sub.name] = sub.color;
              }
              return next;
            });

            if (createdExam) {
              setExams((prev) => {
                const withoutDup = prev.filter((e) => e.id !== createdExam.id);
                return [...withoutDup, createdExam].sort((a, b) =>
                  a.exam_date.localeCompare(b.exam_date)
                );
              });
            }

            if (startTour) {
              startAppGuideTour(0);
            } else if (openTimer) {
              router.push("/timer");
            }
          }}
        />
      )}

      {insightExam && currentUserId && (
        <ExamInsightsDrawer
          key={insightExam.id}
          open={Boolean(insightExam)}
          userId={currentUserId}
          exam={insightExam}
          sessions={sessions}
          onClose={() => setInsightExam(null)}
        />
      )}

      {activeMilestone && currentUserId && (
        <MilestoneCelebrationModal
          milestone={activeMilestone}
          onClose={() => {
            markMilestoneCelebrated(currentUserId, activeMilestone.id);
            setActiveMilestone(null);
          }}
        />
      )}

      {showWeeklyReport && (
        <WeeklyReportModal
          open={showWeeklyReport}
          onClose={() => setShowWeeklyReport(false)}
          sessions={sessions}
          exams={exams}
          colorBySubject={colorBySubject}
          username={username}
          isPro={isPro}
        />
      )}

      {isEffectPickerOpen && (
        <ProfileEffectPicker
          mode="modal"
          initialTab={effectPickerInitialTab}
          open={isEffectPickerOpen}
          onClose={() => setIsEffectPickerOpen(false)}
          userId={currentUserId}
          username={username}
          avatarUrl={avatarUrl}
          achievements={achievements}
          unlockedChallengeEffects={unlockedChallengeEffects}
          preference={effectPref}
          customGifUrl={customGifUrl}
          isPro={isPro}
          onBundleChange={(nextBundle) => {
            setEffectPref(nextBundle.effectPref);
            setCustomGifUrl(nextBundle.customGifUrl);
          }}
        />
      )}
    </main>
  );
}
