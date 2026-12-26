"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LiveElapsedText } from "@/components/live-elapsed-text";
import {
  computeWeeklyChartScale,
  getGoalProgressColor,
  GOAL_COLOR_SCALE_SWATCHES,
} from "@/lib/goal-color";
import { useNotifications } from "@/components/notification-provider";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import { ProfileSkeleton } from "@/components/page-skeletons";
import { ProBadge, ProChartGate } from "@/components/pro-gate-badge";
import { syncUserSessionsDelta } from "@/lib/local-study-cache";
import { findOrphanedSessionSubjects } from "@/lib/subject-matching";

const MonthlyStudyTrendChart = dynamic(
  () => import("@/components/monthly-study-trend-chart"),
  { ssr: false }
);
const ExamCountdownCalendar = dynamic(
  () => import("@/components/exam-countdown-calendar"),
  { ssr: false }
);
const ProfileEffectPicker = dynamic(
  () => import("@/components/profile-effect-picker"),
  { ssr: false }
);
const StudyHeatmap = dynamic(() => import("@/components/study-heatmap"), {
  ssr: false,
});
const StudyHoursByDayChart = dynamic(
  () => import("@/components/study-hours-by-day-chart"),
  { ssr: false }
);
const OwnerUserInsightsCard = dynamic(
  () => import("@/components/owner-user-insights-card"),
  { ssr: false }
);

let profileLiveGhostModeMissing = false;
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import MusicNameplateEffect, {
  getMusicNameplateBorderClass,
} from "@/components/music-nameplate-effect";
import NameplateEffect, {
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import NowPlayingPill from "@/components/now-playing-pill";
import UserAvatar from "@/components/user-avatar";
import {
  getNameplateEffectForAchievement,
  loadLocalNameplatePref,
  loadLocalResolvedNameplate,
  NAMEPLATE_EFFECT_UPDATED_EVENT,
  notifyNameplateEffectUpdated,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
  type NameplateEffectPreference,
} from "@/lib/nameplate-effects";
import {
  loadLocalShareListening,
  NOW_PLAYING_UPDATED_EVENT,
  saveShareListeningSetting,
} from "@/lib/now-playing";
import { resolveVisibleNowPlaying } from "@/lib/now-playing-math";
import { evaluateAchievements } from "@/lib/achievements";
import { isLiveBreakStatus, parseLiveBreakStatus } from "@/lib/break-tracker";
import {
  BILLING_UPDATED_EVENT,
  isProfileRowPro,
  loadUserBillingProfile,
} from "@/lib/billing";
import { fetchUnlockedChallengeEffectsForUsers } from "@/lib/challenges";
import {
  computeExamDailyPlan,
  DEFAULT_EXAM_PLANNER_PREFS,
  loadExamPlannerPrefs,
  type ExamPlanInput,
} from "@/lib/exam-planner";
import {
  encodeProfileEffectBundle,
  loadLocalProfileEffectBundle,
  loadLocalProfileQuote,
  loadUnlockedChallengeEffects,
  MAX_PROFILE_QUOTE_CHARS,
  mergeUnlockKeys,
  notifyProfileQuoteUpdated,
  parseProfileEffectBundle,
  PROFILE_QUOTE_UPDATED_EVENT,
  resolveActiveProfileEffect,
  resolveProfileQuote,
  sanitizeProfileQuote,
  saveLocalProfileQuote,
  sanitizeUnlockedChallengeEffects,
  saveUnlockedChallengeEffects,
  type ProfileEffectId,
  type ProfileEffectPreference,
} from "@/lib/profile-effects";
import {
  evaluateScreenTimeRisk,
  formatScreenDuration,
  getTodayLocalDateKey,
  loadCategoryOverrides,
  recomputeTotalsWithOverrides,
  type ScreenTimeLogRow,
} from "@/lib/screen-time";
import { toLocalIsoDateKey } from "@/lib/streak-freezes";
import {
  getStudyDayDate,
  getStudyMonthInfo,
  getStudyWeekStartDate,
  toCalendarDateKey,
  toStudyDayKey,
} from "@/lib/study-day";
import { resolveSubjectColor } from "@/lib/subject-colors";
import { getFastSessionUser, supabase } from "@/lib/supabase";
import {
  COURSE_PROFILE_UPDATED_EVENT,
  formatCourseLabel,
  getResourcePlatformMeta,
  getStudyFieldMeta,
  validateAndNormalizeResourceUrl,
} from "@/lib/course-hub";
import {
  formatCountryBadge,
  loadCachedCountryCode,
  PROFILE_COUNTRY_UPDATED_EVENT,
  syncUserCountryFromIp,
} from "@/lib/country-sync";
import {
  canViewerSeeProfileStats,
  loadPrivacyPrefs,
  PRIVACY_PREFS_UPDATED_EVENT,
} from "@/lib/privacy-prefs";

type TargetProfileRow = {
  user_id: string;
  username: string | null;
  country_code?: string | null;
  avatar_url?: string | null;
  daily_goal_minutes?: number | null;
  studying_subject?: string | null;
  studying_started_at?: string | null;
  profile_effect?: string | null;
  profile_quote?: string | null;
  unlocked_effects?: unknown;
  plan?: string | null;
  is_comped?: boolean | null;
  premium_expires_at?: string | null;
  now_playing?: unknown;
  share_listening?: boolean | null;
  study_field?: string | null;
  study_major?: string | null;
  notion_url?: string | null;
  ghost_mode?: boolean | null;
};

type StudySession = {
  id: number;
  subject: string;
  duration: number;
  created_at: string;
};

type FriendshipRow = {
  id: number;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
};

const MAX_LIVE_SESSION_MS = 6 * 60 * 60 * 1000;

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);

  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${safe}s`;
}

function formatCompact(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);

  if (hours > 0 && minutes > 0) return `${hours}h${minutes}m`;
  if (hours > 0) return `${hours}h`;
  if (minutes > 0) return `${minutes}m`;
  return `${safe}s`;
}

type ScreenTimeTodaySummary = {
  totalSeconds: number;
  distractingSeconds: number;
  studySeconds: number;
  hasData: boolean;
};

const EMPTY_SCREEN_TIME: ScreenTimeTodaySummary = {
  totalSeconds: 0,
  distractingSeconds: 0,
  studySeconds: 0,
  hasData: false,
};

function getExamDaysRemaining(examDateStr: string, baseNowMs: number): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(examDateStr);
  if (!match) return 999;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const today = new Date(baseNowMs);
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
    const raw = window.localStorage.getItem(`studyExamTargets_${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object") return {};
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

function ProfilePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useNotifications();
  const effectsDisabled = useEffectsDisabled();

  const queryUsername = (searchParams.get("u") || "").trim().replace(/^@+/, "");
  const queryUserId = (searchParams.get("id") || "").trim();
  const queryEffectsTab = (searchParams.get("effects") || "").trim().toLowerCase();

  const [viewerId, setViewerId] = useState<string | null>(null);
  const [profile, setProfile] = useState<TargetProfileRow | null>(null);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [exams, setExams] = useState<ExamPlanInput[]>([]);
  const [screenTimeToday, setScreenTimeToday] =
    useState<ScreenTimeTodaySummary>(EMPTY_SCREEN_TIME);
  const [colorBySubject, setColorBySubject] = useState<
    Record<string, string | null>
  >({});
  const [calendarDate, setCalendarDate] = useState(() => new Date());
  const [effectPref, setEffectPref] = useState<ProfileEffectPreference>("auto");
  const [nameplatePref, setNameplatePref] =
    useState<NameplateEffectPreference>("auto");
  const [customGifUrl, setCustomGifUrl] = useState<string | null>(null);
  const [profileQuote, setProfileQuote] = useState<string | null>(null);
  const [isEditingQuote, setIsEditingQuote] = useState(false);
  const [quoteDraft, setQuoteDraft] = useState("");
  const [isSavingQuote, setIsSavingQuote] = useState(false);
  const [unlockedChallengeEffects, setUnlockedChallengeEffects] = useState<
    ProfileEffectId[]
  >([]);
  const [isEffectPickerOpen, setIsEffectPickerOpen] = useState(false);
  const [effectPickerInitialTab, setEffectPickerInitialTab] = useState<
    "profile" | "nameplates"
  >("profile");
  const [isGifLightboxOpen, setIsGifLightboxOpen] = useState(false);
  const lastAutoSyncedNameplateRef = useRef<string | null>(null);

  const [isFriend, setIsFriend] = useState(false);
  const [isGroupMate, setIsGroupMate] = useState(false);
  const [pendingDirection, setPendingDirection] = useState<
    "incoming" | "outgoing" | null
  >(null);
  const [friendshipId, setFriendshipId] = useState<number | null>(null);
  const [isMutatingRelation, setIsMutatingRelation] = useState(false);

  const [isLoading, setIsLoading] = useState(true);

  const isSelfForEffects = Boolean(
    viewerId && profile && profile.user_id === viewerId
  );

  useEffect(() => {
    if (
      !isSelfForEffects ||
      isLoading ||
      (queryEffectsTab !== "profile" && queryEffectsTab !== "nameplates") ||
      typeof window === "undefined"
    ) {
      return;
    }

    const targetTab =
      queryEffectsTab === "nameplates" ? "nameplates" : "profile";
    const t = window.setTimeout(() => {
      setEffectPickerInitialTab(targetTab);
      setIsEffectPickerOpen(true);
      const url = new URL(window.location.href);
      if (url.searchParams.has("effects")) {
        url.searchParams.delete("effects");
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`
        );
      }
    }, 0);

    return () => window.clearTimeout(t);
  }, [isSelfForEffects, isLoading, queryEffectsTab]);
  const [notFound, setNotFound] = useState(false);
  const [viewerIsPro, setViewerIsPro] = useState(false);
  const [viewerIsAdmin, setViewerIsAdmin] = useState(false);
  const [shareListening, setShareListening] = useState(true);
  const [isSavingShareListening, setIsSavingShareListening] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadProfileData = useCallback(async () => {
    const user = await getFastSessionUser();

    if (!user) {
      router.push("/login");
      return;
    }

    setViewerId(user.id);

    const resolveTargetRow = async (): Promise<TargetProfileRow | null> => {
      const selectAttempts = [
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening, study_field, study_major, notion_url, ghost_mode",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening, study_field, study_major, notion_url",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects, plan, is_comped, premium_expires_at, country_code",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects, plan, is_comped, premium_expires_at",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, unlocked_effects, plan, is_comped, premium_expires_at",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, profile_quote, unlocked_effects",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect, unlocked_effects",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, profile_effect",
        "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at",
        "user_id, username, avatar_url, daily_goal_minutes",
        "user_id, username, daily_goal_minutes",
      ];

      for (const columns of selectAttempts) {
        let query = supabase.from("profiles").select(columns);
        if (queryUserId) {
          query = query.eq("user_id", queryUserId);
        } else if (queryUsername) {
          const escaped = queryUsername.replace(/[%_]/g, "\\$&");
          query = query.ilike("username", escaped);
        } else {
          query = query.eq("user_id", user.id);
        }

        const res = await query.maybeSingle();
        if (!res.error) {
          return (res.data as TargetProfileRow | null) ?? null;
        }
        if (res.error.code !== "42703" && !res.error.message.includes("column")) {
          break;
        }
      }

      return null;
    };

    const likelySelfView =
      (!queryUserId && !queryUsername) || queryUserId === user.id;

    let resolvedProfile: TargetProfileRow | null = null;
    let prefetchedSelfSessions: StudySession[] | null = null;
    let prefetchedSelfSubjects: { name: string; color?: string | null }[] | null =
      null;
    const billingPromise = loadUserBillingProfile(user.id);

    if (likelySelfView) {
      const [profileRow, initialSessionsRes, subjectsRes] = await Promise.all([
        resolveTargetRow(),
        syncUserSessionsDelta(user.id, {
          includeNote: false,
          maxRows: 5000,
        }),
        supabase
          .from("subjects")
          .select("name, color")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true }),
      ]);
      resolvedProfile = profileRow;
      prefetchedSelfSubjects =
        !subjectsRes.error && subjectsRes.data
          ? (subjectsRes.data as { name: string; color?: string | null }[])
          : [];
      let sessionsRes = initialSessionsRes;
      if (
        sessionsRes.usedDelta &&
        prefetchedSelfSubjects.length > 0 &&
        findOrphanedSessionSubjects(
          sessionsRes.sessions,
          prefetchedSelfSubjects
        ).length > 0
      ) {
        sessionsRes = await syncUserSessionsDelta(user.id, {
          includeNote: false,
          forceFull: true,
          maxRows: 5000,
        });
      }
      prefetchedSelfSessions = sessionsRes.sessions as StudySession[];
    } else {
      resolvedProfile = await resolveTargetRow();
    }

    const billing = await billingPromise;
    setViewerIsPro(billing.isPro);
    setViewerIsAdmin(billing.isAdmin);

    if (!resolvedProfile) {
      setProfile(null);
      setNotFound(true);
      setIsLoading(false);
      return;
    }

    setNotFound(false);
    setProfile(resolvedProfile);

    const targetIsSelf = resolvedProfile.user_id === user.id;
    if (targetIsSelf) {
      setShareListening(
        typeof resolvedProfile.share_listening === "boolean"
          ? resolvedProfile.share_listening
          : loadLocalShareListening(user.id)
      );
    }
    if (targetIsSelf && !resolvedProfile.country_code) {
      void syncUserCountryFromIp(user.id, { force: true });
    }
    const resolvedBundle = resolvedProfile.profile_effect
      ? parseProfileEffectBundle(resolvedProfile.profile_effect)
      : targetIsSelf
        ? loadLocalProfileEffectBundle()
        : {
            effectPref: "auto" as const,
            customGifUrl: null,
            profileQuote: null,
            nameplatePref: "auto" as const,
          };
    setEffectPref(resolvedBundle.effectPref);
    setNameplatePref(
      resolvedBundle.nameplatePref ??
        (targetIsSelf ? loadLocalNameplatePref() : "auto")
    );
    setCustomGifUrl(resolvedBundle.customGifUrl);

    const resolvedQuote =
      resolveProfileQuote(resolvedProfile) ??
      (targetIsSelf ? loadLocalProfileQuote() : null);
    setProfileQuote(resolvedQuote);
    if (targetIsSelf) {
      saveLocalProfileQuote(resolvedQuote);
    }

    let dbUnlocked: ProfileEffectId[] = [];
    if ("unlocked_effects" in resolvedProfile) {
      dbUnlocked = sanitizeUnlockedChallengeEffects(
        resolvedProfile.unlocked_effects
      );
    } else {
      const dbUnlockedMap = await fetchUnlockedChallengeEffectsForUsers([
        resolvedProfile.user_id,
      ]);
      dbUnlocked = dbUnlockedMap[resolvedProfile.user_id] ?? [];
    }

    const mergedTargetEffects = targetIsSelf
      ? Array.from(
          new Set([...dbUnlocked, ...loadUnlockedChallengeEffects(user.id)])
        )
      : dbUnlocked;
    setUnlockedChallengeEffects(mergedTargetEffects);
    if (targetIsSelf && dbUnlocked.length > 0) {
      saveUnlockedChallengeEffects(user.id, mergedTargetEffects);
    }

    let nextIsFriend = false;
    let nextIsGroupMate = false;
    let nextPendingDirection: "incoming" | "outgoing" | null = null;
    let nextFriendshipId: number | null = null;

    if (!targetIsSelf) {
      const [friendRes, groupRes] = await Promise.all([
        supabase
          .from("friendships")
          .select("id, requester_id, addressee_id, status")
          .or(
            `and(requester_id.eq.${user.id},addressee_id.eq.${resolvedProfile.user_id}),and(requester_id.eq.${resolvedProfile.user_id},addressee_id.eq.${user.id})`
          )
          .maybeSingle(),
        supabase
          .from("study_group_members")
          .select("group_id, user_id")
          .in("user_id", [user.id, resolvedProfile.user_id]),
      ]);

      const rel = friendRes.data as FriendshipRow | null;
      if (rel) {
        nextFriendshipId = rel.id;
        if (rel.status === "accepted") {
          nextIsFriend = true;
        } else {
          nextPendingDirection =
            rel.requester_id === user.id ? "outgoing" : "incoming";
        }
      }

      if (!groupRes.error && Array.isArray(groupRes.data)) {
        const viewerGroups = new Set<number>();
        const targetGroups = new Set<number>();
        groupRes.data.forEach((row) => {
          if (row.user_id === user.id) viewerGroups.add(row.group_id);
          if (row.user_id === resolvedProfile.user_id) {
            targetGroups.add(row.group_id);
          }
        });
        nextIsGroupMate = Array.from(viewerGroups).some((gid) =>
          targetGroups.has(gid)
        );
      }
    }

    setIsFriend(nextIsFriend);
    setIsGroupMate(nextIsGroupMate);
    setPendingDirection(nextPendingDirection);
    setFriendshipId(nextFriendshipId);

    const allowedToView =
      targetIsSelf || nextIsFriend || nextIsGroupMate || billing.isAdmin;
    if (allowedToView) {
      if (targetIsSelf && prefetchedSelfSessions && prefetchedSelfSubjects) {
        setSessions(prefetchedSelfSessions);
        const colors: Record<string, string | null> = {};
        prefetchedSelfSubjects.forEach((row) => {
          colors[row.name] = row.color ?? null;
        });
        setColorBySubject(colors);
      } else {
        const [sessionsRes, subjectsRes] = await Promise.all([
          supabase
            .from("study_sessions")
            .select("id, subject, duration, created_at")
            .eq("user_id", resolvedProfile.user_id)
            .order("created_at", { ascending: false }),
          supabase
            .from("subjects")
            .select("name, color")
            .eq("user_id", resolvedProfile.user_id)
            .order("created_at", { ascending: true }),
        ]);

        if (!sessionsRes.error && sessionsRes.data) {
          setSessions(sessionsRes.data as StudySession[]);
        } else {
          setSessions([]);
        }

        const colors: Record<string, string | null> = {};
        if (!subjectsRes.error && subjectsRes.data) {
          subjectsRes.data.forEach((row) => {
            colors[row.name] = row.color ?? null;
          });
        }
        setColorBySubject(colors);
      }

      const localTargets = targetIsSelf ? readLocalExamTargets(user.id) : {};
      let resolvedExams: ExamPlanInput[] = [];
      let resolvedScreenTime: ScreenTimeTodaySummary = EMPTY_SCREEN_TIME;
      let loadedExtrasViaRpc = false;

      const rpcRes = await supabase.rpc("get_friend_profile_extras", {
        target_user_id: resolvedProfile.user_id,
      });

      if (!rpcRes.error && rpcRes.data && typeof rpcRes.data === "object") {
        const payload = rpcRes.data as {
          allowed?: boolean;
          exams?: unknown;
          screen_time_today?: {
            has_data?: boolean;
            total_seconds?: number;
            distracting_seconds?: number;
            study_seconds?: number;
          } | null;
        };

        if (payload.allowed) {
          loadedExtrasViaRpc = true;
          if (Array.isArray(payload.exams)) {
            resolvedExams = payload.exams.map((row) => {
              const item = row as Partial<ExamPlanInput>;
              const id = Number(item.id);
              return {
                id,
                title: String(item.title || ""),
                subject: String(item.subject || ""),
                exam_date: String(item.exam_date || ""),
                target_hours:
                  typeof item.target_hours === "number"
                    ? item.target_hours
                    : localTargets[String(id)] ?? null,
              };
            });
          }

          if (
            payload.screen_time_today &&
            payload.screen_time_today.has_data
          ) {
            resolvedScreenTime = {
              hasData: true,
              totalSeconds: Math.max(
                0,
                Number(payload.screen_time_today.total_seconds) || 0
              ),
              distractingSeconds: Math.max(
                0,
                Number(payload.screen_time_today.distracting_seconds) || 0
              ),
              studySeconds: Math.max(
                0,
                Number(payload.screen_time_today.study_seconds) || 0
              ),
            };
          }
        }
      }

      if (!loadedExtrasViaRpc && targetIsSelf) {
        const [examsRes, screenRes] = await Promise.all([
          supabase
            .from("exams")
            .select("id, title, subject, exam_date, target_hours")
            .eq("user_id", user.id)
            .order("exam_date", { ascending: true }),
          supabase
            .from("screen_time_logs")
            .select(
              "source, log_date, total_seconds, distracting_seconds, study_seconds, apps, updated_at"
            )
            .eq("user_id", user.id)
            .order("updated_at", { ascending: false })
            .limit(8),
        ]);

        if (!examsRes.error && Array.isArray(examsRes.data)) {
          resolvedExams = examsRes.data.map((row) => ({
            id: Number(row.id),
            title: String(row.title || ""),
            subject: String(row.subject || ""),
            exam_date: String(row.exam_date || ""),
            target_hours:
              typeof row.target_hours === "number"
                ? row.target_hours
                : localTargets[String(row.id)] ?? null,
          }));
        } else if (
          examsRes.error &&
          examsRes.error.message.includes("target_hours")
        ) {
          const fallbackExams = await supabase
            .from("exams")
            .select("id, title, subject, exam_date")
            .eq("user_id", user.id)
            .order("exam_date", { ascending: true });
          if (!fallbackExams.error && Array.isArray(fallbackExams.data)) {
            resolvedExams = fallbackExams.data.map((row) => ({
              id: Number(row.id),
              title: String(row.title || ""),
              subject: String(row.subject || ""),
              exam_date: String(row.exam_date || ""),
              target_hours: localTargets[String(row.id)] ?? null,
            }));
          }
        }

        if (!screenRes.error && Array.isArray(screenRes.data)) {
          const todayKey = getTodayLocalDateKey();
          const todayRows = (screenRes.data as ScreenTimeLogRow[]).filter(
            (row) => {
              if (row.log_date === todayKey) return true;
              if (row.updated_at) {
                const parsed = new Date(row.updated_at);
                if (!Number.isNaN(parsed.getTime())) {
                  return getTodayLocalDateKey(parsed) === todayKey;
                }
              }
              return false;
            }
          );

          if (todayRows.length > 0) {
            const overrides = loadCategoryOverrides();
            let totalSeconds = 0;
            let distractingSeconds = 0;
            let studySeconds = 0;
            const seenSources = new Set<string>();

            for (const row of todayRows) {
              if (seenSources.has(row.source)) continue;
              seenSources.add(row.source);
              if (Array.isArray(row.apps) && row.apps.length > 0) {
                const computed = recomputeTotalsWithOverrides(
                  row.apps,
                  overrides
                );
                totalSeconds += computed.totalSeconds;
                distractingSeconds += computed.distractingSeconds;
                studySeconds += computed.studySeconds;
              } else {
                totalSeconds += Math.max(0, Number(row.total_seconds) || 0);
                distractingSeconds += Math.max(
                  0,
                  Number(row.distracting_seconds) || 0
                );
                studySeconds += Math.max(0, Number(row.study_seconds) || 0);
              }
            }

            resolvedScreenTime = {
              hasData: true,
              totalSeconds,
              distractingSeconds,
              studySeconds,
            };
          }
        }
      }

      if (targetIsSelf && resolvedExams.length === 0 && typeof window !== "undefined") {
        try {
          const rawLocalExams = window.localStorage.getItem(
            `studyExams_${user.id}`
          );
          if (rawLocalExams) {
            const parsed = JSON.parse(rawLocalExams);
            if (Array.isArray(parsed)) {
              resolvedExams = parsed.map((row) => ({
                id: Number(row.id),
                title: String(row.title || ""),
                subject: String(row.subject || ""),
                exam_date: String(row.exam_date || ""),
                target_hours:
                  typeof row.target_hours === "number"
                    ? row.target_hours
                    : localTargets[String(row.id)] ?? null,
              }));
            }
          }
        } catch {
          // Ignore malformed local exam cache
        }
      }

      setExams(resolvedExams);
      setScreenTimeToday(resolvedScreenTime);
    } else {
      setSessions([]);
      setExams([]);
      setScreenTimeToday(EMPTY_SCREEN_TIME);
      setColorBySubject({});
    }

    setNowMs(Date.now());
    setIsLoading(false);
  }, [queryUserId, queryUsername, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadProfileData();
    }, 0);

    const handleBillingUpdated = () => {
      void loadProfileData();
    };
    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    };
  }, [loadProfileData]);

  const isSelf = Boolean(viewerId && profile && profile.user_id === viewerId);
  const canViewStats = canViewerSeeProfileStats({
    isSelf,
    isFriend,
    isGroupMate,
    viewerIsAdmin,
    targetGhostMode: profile?.ghost_mode,
  });

  const [countryTick, setCountryTick] = useState(0);
  useEffect(() => {
    const handleCountry = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        countryCode?: string | null;
      }>;
      const uid = custom.detail?.userId;
      if (uid) {
        setProfile((prev) =>
          prev && prev.user_id === uid
            ? { ...prev, country_code: custom.detail?.countryCode ?? null }
            : prev
        );
      }
      setCountryTick((t) => t + 1);
    };
    const handlePrivacy = () => setCountryTick((t) => t + 1);
    window.addEventListener(PROFILE_COUNTRY_UPDATED_EVENT, handleCountry);
    window.addEventListener(PRIVACY_PREFS_UPDATED_EVENT, handlePrivacy);
    return () => {
      window.removeEventListener(PROFILE_COUNTRY_UPDATED_EVENT, handleCountry);
      window.removeEventListener(PRIVACY_PREFS_UPDATED_EVENT, handlePrivacy);
    };
  }, []);

  const countryBadge = useMemo(() => {
    void countryTick;
    if (!profile) return null;
    if (isSelf && viewerId && !loadPrivacyPrefs(viewerId).showCountryOnProfile) {
      return null;
    }
    return formatCountryBadge(
      profile.country_code ?? (isSelf ? loadCachedCountryCode(viewerId) : null)
    );
  }, [profile, isSelf, viewerId, countryTick]);

  useEffect(() => {
    if (!isSelf) return;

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

    const handleChallengeUpdate = (event: Event) => {
      const custom = event as CustomEvent<{ effects?: ProfileEffectId[] }>;
      if (Array.isArray(custom.detail?.effects)) {
        setUnlockedChallengeEffects(custom.detail.effects);
      }
    };

    const handleQuoteUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ profileQuote?: string | null }>;
      if (custom.detail && "profileQuote" in custom.detail) {
        setProfileQuote(custom.detail.profileQuote ?? null);
      }
    };

    const handleNowPlayingUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        shareListening?: boolean;
        nowPlaying?: unknown;
      }>;
      if (custom.detail?.userId && viewerId && custom.detail.userId !== viewerId) {
        return;
      }
      if (typeof custom.detail?.shareListening === "boolean") {
        setShareListening(custom.detail.shareListening);
      }
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              ...(typeof custom.detail?.shareListening === "boolean"
                ? { share_listening: custom.detail.shareListening }
                : {}),
              ...("nowPlaying" in (custom.detail || {})
                ? { now_playing: custom.detail?.nowPlaying ?? null }
                : {}),
            }
          : prev
      );
    };

    const handleCourseProfileUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        studyField?: string | null;
        studyMajor?: string | null;
        notionUrl?: string | null;
      }>;
      if (custom.detail?.userId && viewerId && custom.detail.userId !== viewerId) {
        return;
      }
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              ...("studyField" in (custom.detail || {})
                ? { study_field: custom.detail?.studyField ?? null }
                : {}),
              ...("studyMajor" in (custom.detail || {})
                ? { study_major: custom.detail?.studyMajor ?? null }
                : {}),
              ...("notionUrl" in (custom.detail || {})
                ? { notion_url: custom.detail?.notionUrl ?? null }
                : {}),
            }
          : prev
      );
    };

    window.addEventListener("profile-effect-updated", handleEffectUpdated);
    window.addEventListener("challenge-effects-updated", handleChallengeUpdate);
    window.addEventListener(PROFILE_QUOTE_UPDATED_EVENT, handleQuoteUpdated);
    window.addEventListener(NOW_PLAYING_UPDATED_EVENT, handleNowPlayingUpdated);
    window.addEventListener(COURSE_PROFILE_UPDATED_EVENT, handleCourseProfileUpdated);
    return () => {
      window.removeEventListener("profile-effect-updated", handleEffectUpdated);
      window.removeEventListener(
        "challenge-effects-updated",
        handleChallengeUpdate
      );
      window.removeEventListener(
        PROFILE_QUOTE_UPDATED_EVENT,
        handleQuoteUpdated
      );
      window.removeEventListener(
        NOW_PLAYING_UPDATED_EVENT,
        handleNowPlayingUpdated
      );
      window.removeEventListener(
        COURSE_PROFILE_UPDATED_EVENT,
        handleCourseProfileUpdated
      );
    };
  }, [isSelf, viewerId]);

  useEffect(() => {
    const targetUserId = profile?.user_id;
    if (!targetUserId) return;

    let refreshing = false;
    let lastRefreshAt = 0;

    const patchLiveFields = (row: Partial<TargetProfileRow>) => {
      if (isSelf && typeof row.share_listening === "boolean") {
        setShareListening(row.share_listening);
      }
      setProfile((prev) => {
        if (!prev || prev.user_id !== targetUserId) return prev;
        const nextSubject =
          "studying_subject" in row
            ? (row.studying_subject ?? null)
            : (prev.studying_subject ?? null);
        const nextStartedAt =
          "studying_started_at" in row
            ? (row.studying_started_at ?? null)
            : (prev.studying_started_at ?? null);
        const nextNowPlaying =
          "now_playing" in row
            ? (row.now_playing ?? null)
            : (prev.now_playing ?? null);
        const nextShare =
          "share_listening" in row
            ? (row.share_listening ?? true)
            : (prev.share_listening ?? true);
        const nextGhostMode =
          "ghost_mode" in row
            ? Boolean(row.ghost_mode)
            : Boolean(prev.ghost_mode);

        const prevNpSig =
          prev.now_playing == null ? "" : JSON.stringify(prev.now_playing);
        const nextNpSig =
          nextNowPlaying == null ? "" : JSON.stringify(nextNowPlaying);

        if (
          (prev.studying_subject ?? null) === nextSubject &&
          (prev.studying_started_at ?? null) === nextStartedAt &&
          prevNpSig === nextNpSig &&
          (prev.share_listening ?? true) === nextShare &&
          Boolean(prev.ghost_mode) === nextGhostMode
        ) {
          return prev;
        }

        return {
          ...prev,
          studying_subject: nextSubject,
          studying_started_at: nextStartedAt,
          now_playing: nextNowPlaying,
          share_listening: nextShare,
          ghost_mode: nextGhostMode,
        };
      });
    };

    const refreshLiveProfile = async (force = false) => {
      if (refreshing) return;
      const nowMs = Date.now();
      if (!force && nowMs - lastRefreshAt < 20000) return;

      refreshing = true;
      lastRefreshAt = nowMs;
      try {
        const res = profileLiveGhostModeMissing
          ? await supabase
              .from("profiles")
              .select(
                "studying_subject, studying_started_at, now_playing, share_listening"
              )
              .eq("user_id", targetUserId)
              .maybeSingle()
          : await supabase
              .from("profiles")
              .select(
                "studying_subject, studying_started_at, now_playing, share_listening, ghost_mode"
              )
              .eq("user_id", targetUserId)
              .maybeSingle()
              .then(async (fullRes) => {
                if (!fullRes.error) return fullRes;
                profileLiveGhostModeMissing = true;
                return supabase
                  .from("profiles")
                  .select(
                    "studying_subject, studying_started_at, now_playing, share_listening"
                  )
                  .eq("user_id", targetUserId)
                  .maybeSingle();
              });

        if (!res.error && res.data) {
          patchLiveFields(res.data as Partial<TargetProfileRow>);
        }
      } catch {
        // Ignore transient poll errors
      } finally {
        refreshing = false;
      }
    };

    const channel = supabase
      .channel(
        `profile-live-${targetUserId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `user_id=eq.${targetUserId}`,
        },
        (payload) => {
          patchLiveFields(payload.new as Partial<TargetProfileRow>);
        }
      )
      .subscribe();

    const liveInterval = window.setInterval(() => {
      if (document.visibilityState !== "hidden") {
        void refreshLiveProfile(true);
      }
    }, 60000);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== "hidden") {
        void refreshLiveProfile(false);
      }
    };

    const handleExtensionWindowMessage = (event: MessageEvent) => {
      if (!isSelf) return;
      if (event.source !== window || event.origin !== window.location.origin) {
        return;
      }
      const data = event.data as
        | {
            type?: string;
            payload?: { nowPlaying?: unknown; shareListening?: boolean };
          }
        | undefined;
      if (data?.type !== "STUDYTRACKER_EXT_NOW_PLAYING" || !data.payload) {
        return;
      }
      patchLiveFields({
        now_playing: data.payload.nowPlaying ?? null,
        ...(typeof data.payload.shareListening === "boolean"
          ? { share_listening: data.payload.shareListening }
          : {}),
      });
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    if (isSelf) {
      window.addEventListener("message", handleExtensionWindowMessage);
    }

    return () => {
      window.clearInterval(liveInterval);
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      if (isSelf) {
        window.removeEventListener("message", handleExtensionWindowMessage);
      }
    };
  }, [profile?.user_id, isSelf]);

  useEffect(() => {
    if (!isGifLightboxOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsGifLightboxOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isGifLightboxOpen]);

  const isStudyingNow = useMemo(() => {
    if (!isSelf && Boolean(profile?.ghost_mode)) {
      return false;
    }
    if (!profile?.studying_subject || !profile?.studying_started_at) {
      return false;
    }
    const startedMs = new Date(profile.studying_started_at).getTime();
    if (Number.isNaN(startedMs)) return false;
    return (
      nowMs - startedMs >= -60000 && nowMs - startedMs < MAX_LIVE_SESSION_MS
    );
  }, [isSelf, profile, nowMs]);

  const handleSendFriendRequest = async () => {
    if (!viewerId || !profile || isMutatingRelation) return;
    setIsMutatingRelation(true);
    const { error } = await supabase.from("friendships").insert({
      requester_id: viewerId,
      addressee_id: profile.user_id,
      status: "pending",
    });
    setIsMutatingRelation(false);

    if (error) {
      toast.error("Could not send friend request", error.message);
      return;
    }

    toast.success("Friend request sent");
    await loadProfileData();
  };

  const handleAcceptFriendRequest = async () => {
    if (!friendshipId || isMutatingRelation) return;
    setIsMutatingRelation(true);
    const { error } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", friendshipId);
    setIsMutatingRelation(false);

    if (error) {
      toast.error("Could not accept friend request", error.message);
      return;
    }

    toast.success("Friend added");
    await loadProfileData();
  };

  const handleSaveProfileQuote = async (rawText: string) => {
    if (!viewerId || !isSelf || isSavingQuote) return;
    const cleaned = sanitizeProfileQuote(rawText);
    const encodedBundle = encodeProfileEffectBundle(
      effectPref,
      customGifUrl,
      cleaned,
      {
        pref: nameplatePref,
        resolvedId: loadLocalResolvedNameplate(),
      }
    );

    setIsSavingQuote(true);
    let { error } = await supabase
      .from("profiles")
      .update({
        profile_quote: cleaned,
        profile_effect: encodedBundle,
      })
      .eq("user_id", viewerId);

    if (
      error &&
      (error.code === "42703" || error.message.includes("profile_quote"))
    ) {
      const fallback = await supabase
        .from("profiles")
        .update({ profile_effect: encodedBundle })
        .eq("user_id", viewerId);
      error = fallback.error;
    }

    setIsSavingQuote(false);

    if (
      error &&
      !error.message.includes("profile_effect") &&
      error.code !== "42703"
    ) {
      toast.error("Could not save profile quote", error.message);
      return;
    }

    setProfileQuote(cleaned);
    setQuoteDraft(cleaned ?? "");
    setIsEditingQuote(false);
    notifyProfileQuoteUpdated(cleaned);
    toast.success(cleaned ? "Profile quote updated!" : "Profile quote cleared");
  };

  const dailyGoalMinutes =
    typeof profile?.daily_goal_minutes === "number" &&
    profile.daily_goal_minutes > 0
      ? profile.daily_goal_minutes
      : 120;
  const dailyGoalSeconds = dailyGoalMinutes * 60;

  const achievements = useMemo(() => evaluateAchievements(sessions), [sessions]);
  const unlockedIds = useMemo(
    () => achievements.filter((a) => a.unlocked).map((a) => a.id),
    [achievements]
  );
  const unlockedCount = unlockedIds.length;

  const activeEffect = useMemo(
    () =>
      resolveActiveProfileEffect(
        effectPref,
        mergeUnlockKeys(unlockedIds, unlockedChallengeEffects)
      ),
    [effectPref, unlockedIds, unlockedChallengeEffects]
  );

  const activeNameplate = useMemo(
    () => resolveActiveNameplateEffect(nameplatePref, unlockedIds),
    [nameplatePref, unlockedIds]
  );

  useEffect(() => {
    if (!isSelf || !viewerId || !profile || nameplatePref !== "auto") return;
    const highestNp = activeNameplate?.id ?? null;
    if (!highestNp) return;
    const remoteNp = resolveDisplayNameplateFromProfileEffect(
      profile.profile_effect
    );
    const localNp = loadLocalResolvedNameplate();
    const syncKey = `${viewerId}:${highestNp}`;
    if (
      (remoteNp === highestNp && localNp === highestNp) ||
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
    void supabase
      .from("profiles")
      .update({ profile_effect: encoded })
      .eq("user_id", viewerId);
  }, [isSelf, viewerId, profile, nameplatePref, activeNameplate, effectPref, customGifUrl]);

  useEffect(() => {
    if (!isSelf) return;
    const handleNameplateEvent = (event: Event) => {
      const custom = event as CustomEvent<{
        preference?: NameplateEffectPreference;
      }>;
      if (custom.detail?.preference) {
        setNameplatePref(custom.detail.preference);
      }
    };
    window.addEventListener(NAMEPLATE_EFFECT_UPDATED_EVENT, handleNameplateEvent);
    return () =>
      window.removeEventListener(
        NAMEPLATE_EFFECT_UPDATED_EVENT,
        handleNameplateEvent
      );
  }, [isSelf]);

  const statsSnapshot = useMemo(() => {
    const refNow = new Date(nowMs);
    const today = getStudyDayDate(refNow);
    const currentTodayKey = toCalendarDateKey(today);

    const startOfWeek = getStudyWeekStartDate(refNow);
    const startOfWeekCal = new Date(
      startOfWeek.getFullYear(),
      startOfWeek.getMonth(),
      startOfWeek.getDate()
    );
    const studyMonth = getStudyMonthInfo(refNow);

    const todaySeconds = sessions
      .filter((session) => toStudyDayKey(new Date(session.created_at)) === currentTodayKey)
      .reduce((sum, s) => sum + s.duration, 0);

    const weekSeconds = sessions
      .filter((session) => {
        const d = new Date(session.created_at);
        return d >= startOfWeek && d <= refNow;
      })
      .reduce((sum, s) => sum + s.duration, 0);

    const monthSeconds = sessions
      .filter((session) => {
        const m = getStudyMonthInfo(new Date(session.created_at));
        return m.year === studyMonth.year && m.month === studyMonth.month;
      })
      .reduce((sum, s) => sum + s.duration, 0);

    const studiedDaysThisWeek = new Set(
      sessions
        .filter((session) => {
          const d = new Date(session.created_at);
          return d >= startOfWeek && d <= refNow;
        })
        .map((session) => toStudyDayKey(new Date(session.created_at)))
    ).size;

    const startOfLast7Days = new Date(today);
    startOfLast7Days.setDate(today.getDate() - 6);
    startOfLast7Days.setHours(4, 0, 0, 0);

    const last7DaysSeconds = sessions
      .filter((session) => {
        const d = new Date(session.created_at);
        return d >= startOfLast7Days && d <= refNow;
      })
      .reduce((sum, s) => sum + s.duration, 0);

    const dailyAverageSeconds = Math.floor(last7DaysSeconds / 7);

    const studiedDays = Array.from(
      new Set(
        sessions.map((session) =>
          getStudyDayDate(new Date(session.created_at)).getTime()
        )
      )
    ).sort((a, b) => a - b);

    let longestStreak = 0;
    let runningStreak = 0;
    let previousDay: number | null = null;

    studiedDays.forEach((dayTs) => {
      if (
        previousDay !== null &&
        Math.round((dayTs - previousDay) / (24 * 60 * 60 * 1000)) === 1
      ) {
        runningStreak += 1;
      } else {
        runningStreak = 1;
      }
      longestStreak = Math.max(longestStreak, runningStreak);
      previousDay = dayTs;
    });

    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    let currentStreak = 0;
    let streakCheckDate = new Date(today);
    if (!studiedDays.includes(today.getTime())) {
      streakCheckDate = yesterday;
    }
    while (studiedDays.includes(streakCheckDate.getTime())) {
      currentStreak += 1;
      streakCheckDate.setDate(streakCheckDate.getDate() - 1);
    }

    const weekData = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
      (dayLabel, index) => {
        const date = new Date(startOfWeekCal);
        date.setDate(startOfWeekCal.getDate() + index);
        const dayKey = toCalendarDateKey(date);

        const daySessions = sessions.filter(
          (session) => toStudyDayKey(new Date(session.created_at)) === dayKey
        );

        const totalSeconds = daySessions.reduce(
          (sum, s) => sum + s.duration,
          0
        );
        const perSubject: Record<string, number> = {};
        daySessions.forEach((s) => {
          perSubject[s.subject] = (perSubject[s.subject] || 0) + s.duration;
        });

        const segments = Object.entries(perSubject)
          .map(([subject, seconds]) => ({
            subject,
            seconds,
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

    const maxDaySeconds = Math.max(...weekData.map((d) => d.seconds), 1);

    const dailyTotals: Record<string, number> = {};
    const hourTotals = new Array<number>(24).fill(0);
    const subjectTotals: Record<string, number> = {};
    const todaySubjectTotals: Record<string, number> = {};

    for (const s of sessions) {
      if (s.duration <= 0) continue;
      const d = new Date(s.created_at);
      const key = toStudyDayKey(d);
      dailyTotals[key] = (dailyTotals[key] || 0) + s.duration;
      const hour = d.getHours();
      hourTotals[hour] = (hourTotals[hour] || 0) + s.duration;
      if (s.subject) {
        subjectTotals[s.subject] = (subjectTotals[s.subject] || 0) + s.duration;
        if (key === currentTodayKey) {
          todaySubjectTotals[s.subject] =
            (todaySubjectTotals[s.subject] || 0) + s.duration;
        }
      }
    }

    const totalDaysStudied = Object.keys(dailyTotals).length;

    let bestKey: string | null = null;
    let bestSeconds = 0;
    for (const [key, secs] of Object.entries(dailyTotals)) {
      if (secs > bestSeconds) {
        bestSeconds = secs;
        bestKey = key;
      }
    }

    let bestDay: { seconds: number; dateLabel: string } | null = null;
    if (bestKey && bestSeconds > 0) {
      let dateLabel = bestKey;
      if (bestKey === currentTodayKey) {
        dateLabel = "Today";
      } else {
        const [y, m, d] = bestKey.split("-").map(Number);
        const parsed = new Date(y, (m || 1) - 1, d || 1);
        dateLabel = parsed.toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: y === today.getFullYear() ? undefined : "numeric",
        });
      }
      bestDay = { seconds: bestSeconds, dateLabel };
    }

    let goalHitsLast7 = 0;
    if (dailyGoalSeconds > 0) {
      for (let i = 0; i < 7; i += 1) {
        const check = new Date(today);
        check.setDate(today.getDate() - i);
        const key = toCalendarDateKey(check);
        if ((dailyTotals[key] || 0) >= dailyGoalSeconds) {
          goalHitsLast7 += 1;
        }
      }
    }
    const goalHitRatePct = Math.round((goalHitsLast7 / 7) * 100);

    let peakHourIdx = -1;
    let peakHourSecs = 0;
    for (let h = 0; h < 24; h += 1) {
      if (hourTotals[h] > peakHourSecs) {
        peakHourSecs = hourTotals[h];
        peakHourIdx = h;
      }
    }

    let peakFocusHour: { hourLabel: string; chronotype: string } | null = null;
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

      peakFocusHour = { hourLabel, chronotype };
    }

    const validSessionsCount = sessions.filter((s) => s.duration > 0).length;
    const totalSecs = sessions.reduce(
      (sum, s) => sum + (s.duration > 0 ? s.duration : 0),
      0
    );
    const longestSessionSeconds = sessions.reduce(
      (max, s) => (s.duration > max ? s.duration : max),
      0
    );
    const avgSessionSeconds =
      validSessionsCount > 0 ? Math.round(totalSecs / validSessionsCount) : 0;

    const distinctSubjectsCount = Object.keys(subjectTotals).length;
    const topSubjects = Object.entries(subjectTotals)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([subject, seconds]) => ({
        subject,
        seconds,
        color: resolveSubjectColor(subject, colorBySubject),
        sharePct: totalSecs > 0 ? Math.round((seconds / totalSecs) * 100) : 0,
      }));

    return {
      todaySeconds,
      weekSeconds,
      monthSeconds,
      dailyAverageSeconds,
      totalAllTimeSeconds: totalSecs,
      longestSessionSeconds,
      studiedDaysThisWeekCount: studiedDaysThisWeek,
      currentStreak,
      longestStreak,
      bestDay,
      totalDaysStudied,
      avgSessionSeconds,
      goalHitsLast7,
      goalHitRatePct,
      peakFocusHour,
      subjectTotals,
      todaySubjectTotals,
      distinctSubjectsCount,
      topSubjects,
      weekData,
      maxDaySeconds,
    };
  }, [sessions, colorBySubject, nowMs, dailyGoalSeconds]);

  const examDailyPlan = useMemo(
    () =>
      computeExamDailyPlan({
        exams,
        subjectTotals: statsSnapshot.subjectTotals,
        todaySubjectTotals: statsSnapshot.todaySubjectTotals,
        isPro: isProfileRowPro(profile),
        prefs:
          isSelf && viewerId
            ? loadExamPlannerPrefs(viewerId)
            : DEFAULT_EXAM_PLANNER_PREFS,
        getDaysRemaining: (dateStr) => getExamDaysRemaining(dateStr, nowMs),
      }),
    [
      exams,
      statsSnapshot.subjectTotals,
      statsSnapshot.todaySubjectTotals,
      profile,
      isSelf,
      viewerId,
      nowMs,
    ]
  );

  const screenTimeRisk = useMemo(
    () =>
      evaluateScreenTimeRisk({
        distractingSeconds: screenTimeToday.distractingSeconds,
        totalScreenSeconds: screenTimeToday.totalSeconds,
        studySecondsToday: statsSnapshot.todaySeconds,
        dailyGoalSeconds,
      }),
    [screenTimeToday, statsSnapshot.todaySeconds, dailyGoalSeconds]
  );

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
      const seconds = daySessions.reduce((sum, s) => sum + s.duration, 0);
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

  const calendarTitle = calendarDate.toLocaleString("en-US", {
    month: "short",
    year: "numeric",
  });

  if (isLoading) {
    return <ProfileSkeleton />;
  }

  if (notFound || !profile) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-8 text-center">
          <h1 className="text-lg font-semibold text-white">Profile not found</h1>
          <p className="mt-1.5 text-sm text-white/55">
            This user profile could not be found or hasn&apos;t set a username
            yet.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              href="/friends"
              className="inline-flex h-9 items-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
            >
              Back to Friends
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-9 items-center rounded-xl border border-white/15 px-4 text-xs font-medium text-white/80 transition hover:text-white"
            >
              Dashboard
            </Link>
          </div>
        </div>
      </main>
    );
  }

  const displayName = profile.username || "student";
  const dailyGoalProgress =
    dailyGoalSeconds > 0
      ? Math.min((statsSnapshot.todaySeconds / dailyGoalSeconds) * 100, 100)
      : 0;

  const kpiTiles: Array<{
    label: string;
    value: string;
    sub: string;
    subClass?: string;
  }> = [
    {
      label: "Today",
      value: formatDuration(statsSnapshot.todaySeconds),
      sub: `${Math.round(dailyGoalProgress)}% of goal`,
      subClass: dailyGoalProgress >= 100 ? "text-emerald-300" : undefined,
    },
    {
      label: "This week",
      value: formatDuration(statsSnapshot.weekSeconds),
      sub: `${statsSnapshot.studiedDaysThisWeekCount}/7 days active`,
    },
    {
      label: "This month",
      value: formatDuration(statsSnapshot.monthSeconds),
      sub: "Current month",
    },
    {
      label: "Daily avg",
      value: formatDuration(statsSnapshot.dailyAverageSeconds),
      sub: "Last 7 days",
    },
    {
      label: "All-time total",
      value: formatDuration(statsSnapshot.totalAllTimeSeconds),
      sub: `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"}`,
    },
    {
      label: "Current streak",
      value: `${statsSnapshot.currentStreak}d 🔥`,
      sub: `${statsSnapshot.studiedDaysThisWeekCount}/7 this week`,
    },
    {
      label: "Longest streak",
      value: `${statsSnapshot.longestStreak} ${statsSnapshot.longestStreak === 1 ? "day" : "days"}`,
      sub:
        statsSnapshot.currentStreak > 0 &&
        statsSnapshot.currentStreak >= statsSnapshot.longestStreak
          ? "New record! 🏆"
          : "Personal best",
      subClass:
        statsSnapshot.currentStreak > 0 &&
        statsSnapshot.currentStreak >= statsSnapshot.longestStreak
          ? "font-medium text-emerald-300"
          : undefined,
    },
    {
      label: "Best day",
      value: statsSnapshot.bestDay
        ? formatDuration(statsSnapshot.bestDay.seconds)
        : "—",
      sub: statsSnapshot.bestDay
        ? statsSnapshot.bestDay.dateLabel
        : "No sessions yet",
    },
    {
      label: "Days studied",
      value: `${statsSnapshot.totalDaysStudied} ${statsSnapshot.totalDaysStudied === 1 ? "day" : "days"}`,
      sub:
        sessions.length > 0
          ? `${formatDuration(statsSnapshot.avgSessionSeconds)} avg session`
          : "Start studying",
    },
    {
      label: "Longest session",
      value:
        statsSnapshot.longestSessionSeconds > 0
          ? formatDuration(statsSnapshot.longestSessionSeconds)
          : "—",
      sub: "Deepest block",
    },
    {
      label: "Goal hit rate",
      value: `${statsSnapshot.goalHitsLast7}/7 days`,
      sub:
        statsSnapshot.goalHitsLast7 === 7
          ? "Perfect week! 🎯"
          : `${statsSnapshot.goalHitRatePct}% · last 7d`,
      subClass:
        statsSnapshot.goalHitsLast7 >= 5
          ? "font-medium text-emerald-300"
          : statsSnapshot.goalHitsLast7 >= 3
            ? "font-medium text-amber-300"
            : undefined,
    },
    {
      label: "Peak focus hour",
      value: statsSnapshot.peakFocusHour
        ? statsSnapshot.peakFocusHour.hourLabel
        : "—",
      sub: statsSnapshot.peakFocusHour
        ? statsSnapshot.peakFocusHour.chronotype
        : "No sessions yet",
      subClass: statsSnapshot.peakFocusHour ? "text-white/55" : undefined,
    },
  ];

  const difficultyRank = (d?: string) =>
    d === "mythic" ? 3 : d === "hard" ? 2 : 1;
  const showcasedBadges = achievements
    .filter((a) => a.unlocked)
    .slice()
    .sort(
      (a, b) => difficultyRank(b.difficulty) - difficultyRank(a.difficulty)
    )
    .slice(0, 6);
  const nextHardAchievement =
    achievements.find(
      (a) =>
        !a.unlocked && (a.difficulty === "hard" || a.difficulty === "mythic")
    ) ?? null;
  const nextHardNameplate = nextHardAchievement
    ? getNameplateEffectForAchievement(nextHardAchievement.id)
    : null;
  const maxTopSubjectSeconds = statsSnapshot.topSubjects[0]?.seconds || 1;

  const visibleProfileNowPlaying = resolveVisibleNowPlaying(
    profile.now_playing,
    profile.share_listening,
    nowMs
  );
  const nameplateFallbackId =
    !effectsDisabled && !activeEffect && activeNameplate
      ? activeNameplate.id
      : null;
  const nameplateBorderClass = getNameplateBorderClass(nameplateFallbackId);
  const musicFallbackSource =
    !effectsDisabled &&
    !activeEffect &&
    !nameplateFallbackId &&
    isProfileRowPro(profile) &&
    visibleProfileNowPlaying
      ? visibleProfileNowPlaying.source
      : null;
  const musicBorderClass = getMusicNameplateBorderClass(musicFallbackSource);

  return (
    <main className="mx-auto w-full max-w-6xl overflow-x-clip px-4 py-5 sm:px-6 sm:py-10">
      {/* TOP GRID: COMPACT DISCORD PROFILE CARD (TOP-LEFT) + STATS & GOAL (TOP-RIGHT) */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[340px_1fr] lg:items-stretch">
        {/* LEFT COLUMN: COMPACT DISCORD-STYLE PROFILE CARD */}
        <div
          className={`relative flex flex-col overflow-hidden rounded-2xl border bg-[#111113] ${
            !effectsDisabled && activeEffect
              ? activeEffect.borderClass
              : nameplateBorderClass || musicBorderClass || "border-white/[0.08]"
          }`}
        >
          <ProfileEffectOverlay
            effectId={activeEffect?.id ?? null}
            intensity="normal"
          />
          {!activeEffect && nameplateFallbackId ? (
            <NameplateEffect effectId={nameplateFallbackId} variant="card" />
          ) : !activeEffect ? (
            <MusicNameplateEffect source={musicFallbackSource} variant="card" />
          ) : null}

          {/* Compact Crisp Banner Background */}
          <div className="relative h-36 w-full shrink-0 overflow-hidden">
            {!effectsDisabled && customGifUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={customGifUrl}
                  alt={`@${displayName} profile banner`}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setIsGifLightboxOpen(true)}
                  className="absolute right-3 top-3 z-20 inline-flex h-6 items-center gap-1 rounded-md border border-white/20 bg-black/65 px-2 text-[10px] font-medium text-white/90 backdrop-blur-md transition hover:border-white/40 hover:bg-black/80"
                >
                  <span>Expand</span>
                  <span aria-hidden="true">↗</span>
                </button>
              </>
            ) : (
              <div
                aria-hidden="true"
                className="h-full w-full bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.08),transparent_70%),linear-gradient(180deg,#18181b_0%,#111113_100%)]"
              />
            )}

            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#111113] via-[#111113]/20 to-transparent"
            />
          </div>

          {/* Identity Cutout & Actions */}
          <div className="relative z-10 flex flex-1 flex-col justify-between px-5 pb-5">
            <div>
              <div className="-mt-10 relative inline-block w-fit rounded-full bg-[#111113] p-1 shadow-2xl">
                <UserAvatar
                  avatarUrl={profile.avatar_url}
                  name={displayName}
                  size="lg"
                  effectId={activeEffect?.id ?? null}
                  className="!h-[72px] !w-[72px] !text-xl"
                />
                <span
                  aria-hidden="true"
                  title={isStudyingNow ? "Currently studying" : "Offline / idle"}
                  className={`absolute bottom-1.5 right-1.5 z-20 h-3.5 w-3.5 rounded-full border-[3px] border-[#111113] ${
                    isStudyingNow ? "bg-emerald-400" : "bg-zinc-600"
                  }`}
                />
              </div>

              <div className="mt-2.5 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h1 className="truncate font-mono text-lg font-bold tracking-tight text-white">
                    @{displayName}
                  </h1>
                  {isProfileRowPro(profile) && <ProBadge size="xs" />}
                  {countryBadge && (
                    <span
                      title={`Location: ${countryBadge.name}`}
                      className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-white/80"
                    >
                      <span aria-hidden="true">{countryBadge.flag}</span>
                      <span>{countryBadge.name}</span>
                    </span>
                  )}

                  {isSelf ? (
                    <span className="rounded-full border border-white/15 bg-white/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/85">
                      You
                    </span>
                  ) : isFriend ? (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                      Friend
                    </span>
                  ) : isGroupMate ? (
                    <span className="rounded-full border border-sky-500/30 bg-sky-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sky-300">
                      Study Group
                    </span>
                  ) : viewerIsAdmin ? (
                    <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200">
                      Owner View
                    </span>
                  ) : null}

                  <ProfileEffectPill effectId={activeEffect?.id ?? null} />
                </div>

                {(() => {
                  const fieldMeta = getStudyFieldMeta(profile.study_field);
                  const courseText = formatCourseLabel(
                    profile.study_field,
                    profile.study_major
                  );
                  const notionCheck = profile.notion_url
                    ? validateAndNormalizeResourceUrl(profile.notion_url)
                    : null;
                  if (!courseText && !notionCheck?.ok) return null;
                  const pMeta =
                    notionCheck && notionCheck.ok
                      ? getResourcePlatformMeta(notionCheck.platform)
                      : null;

                  return (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      {courseText && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            fieldMeta
                              ? fieldMeta.badgeClass
                              : "border-white/15 bg-white/[0.06] text-white/80"
                          }`}
                        >
                          {fieldMeta && (
                            <span aria-hidden="true">{fieldMeta.emoji}</span>
                          )}
                          <span className="truncate">{courseText}</span>
                        </span>
                      )}
                      {notionCheck && notionCheck.ok && pMeta && (
                        <a
                          href={notionCheck.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={`${pMeta.label} (${notionCheck.hostname})`}
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition hover:brightness-110 ${pMeta.badgeClass}`}
                        >
                          <span aria-hidden="true">{pMeta.emoji}</span>
                          <span>Study Notes ↗</span>
                        </a>
                      )}
                    </div>
                  );
                })()}

                {!effectsDisabled && activeNameplate &&
                  (isSelf ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEffectPickerInitialTab("nameplates");
                        setIsEffectPickerOpen(true);
                      }}
                      className={`relative mt-2.5 flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border bg-[#09090b] px-3 py-2 text-left transition hover:brightness-110 ${getNameplateBorderClass(activeNameplate.id)}`}
                    >
                      <NameplateEffect
                        effectId={activeNameplate.id}
                        variant="tile"
                      />
                      <div className="relative z-10 flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-sm">
                          {activeNameplate.icon}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-xs font-bold text-white">
                              {activeNameplate.name}
                            </span>
                            <span
                              className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${activeNameplate.badgeClass}`}
                            >
                              {activeNameplate.isMythic
                                ? "👑 Mythic"
                                : `Tier ${activeNameplate.tier}`}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span className="relative z-10 shrink-0 text-[10px] font-semibold text-white/75">
                        Swap →
                      </span>
                    </button>
                  ) : (
                    <div
                      className={`relative mt-2.5 flex w-full items-center justify-between gap-2 overflow-hidden rounded-xl border bg-[#09090b] px-3 py-2 ${getNameplateBorderClass(activeNameplate.id)}`}
                    >
                      <NameplateEffect
                        effectId={activeNameplate.id}
                        variant="tile"
                      />
                      <div className="relative z-10 flex min-w-0 items-center gap-2">
                        <span className="shrink-0 text-sm">
                          {activeNameplate.icon}
                        </span>
                        <span className="truncate text-xs font-bold text-white">
                          {activeNameplate.name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${activeNameplate.badgeClass}`}
                        >
                          {activeNameplate.isMythic
                            ? "👑 Mythic"
                            : `Tier ${activeNameplate.tier}`}
                        </span>
                      </div>
                    </div>
                  ))}

                {canViewStats && (
                  <p className="mt-1.5 text-xs text-white/55 tabular-nums">
                    {unlockedCount} / {achievements.length} achievements
                  </p>
                )}

                {isStudyingNow &&
                  profile.studying_started_at &&
                  (isLiveBreakStatus(profile.studying_subject) ? (() => {
                    const brk = parseLiveBreakStatus(profile.studying_subject);
                    return (
                    <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2.5 py-0.5 text-[11px] font-medium text-blue-300 tabular-nums">
                      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-blue-400" />
                      <span className="truncate">
                        {brk.emoji} {brk.label} ·{" "}
                        <LiveElapsedText
                          startedAtIso={profile.studying_started_at}
                        />
                      </span>
                    </div>
                    );
                  })() : (
                    <div className="mt-2 inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 tabular-nums">
                      <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-400" />
                      <span className="truncate">
                        Studying {profile.studying_subject} ·{" "}
                        <LiveElapsedText
                          startedAtIso={profile.studying_started_at}
                        />
                      </span>
                    </div>
                  ))}

                <NowPlayingPill
                  nowPlaying={profile.now_playing}
                  shareListening={
                    isSelf
                      ? shareListening
                      : (profile.share_listening ?? true)
                  }
                  className="mt-2"
                />

                {isEditingQuote && isSelf ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSaveProfileQuote(quoteDraft);
                    }}
                    className="mt-3 rounded-xl border border-white/15 bg-[#09090b]/90 p-2.5"
                  >
                    <textarea
                      rows={2}
                      maxLength={MAX_PROFILE_QUOTE_CHARS}
                      value={quoteDraft}
                      onChange={(e) => setQuoteDraft(e.target.value)}
                      placeholder="Write a personal quote or study motto..."
                      aria-label="Profile quote"
                      className="w-full resize-none rounded-lg border border-white/10 bg-[#111113] px-2.5 py-1.5 text-xs text-white outline-none placeholder:text-white/35 focus:border-white/30"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] text-white/40 tabular-nums">
                        {quoteDraft.trim().length}/{MAX_PROFILE_QUOTE_CHARS}
                      </span>
                      <div className="flex items-center gap-1.5">
                        {profileQuote && (
                          <button
                            type="button"
                            disabled={isSavingQuote}
                            onClick={() => void handleSaveProfileQuote("")}
                            className="h-7 rounded-lg border border-white/12 px-2 text-[11px] text-white/60 transition hover:text-rose-300 disabled:opacity-50"
                          >
                            Clear
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isSavingQuote}
                          onClick={() => {
                            setIsEditingQuote(false);
                            setQuoteDraft(profileQuote ?? "");
                          }}
                          className="h-7 rounded-lg border border-white/12 px-2 text-[11px] text-white/70 transition hover:text-white"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSavingQuote}
                          className="h-7 rounded-lg bg-white px-2.5 text-[11px] font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                        >
                          {isSavingQuote ? "Saving..." : "Save"}
                        </button>
                      </div>
                    </div>
                  </form>
                ) : profileQuote ? (
                  <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#09090b]/75 px-3 py-2.5">
                    <p className="break-words text-xs italic leading-relaxed text-white/85">
                      &ldquo;{profileQuote}&rdquo;
                    </p>
                    {isSelf && (
                      <div className="mt-1.5 flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setQuoteDraft(profileQuote);
                            setIsEditingQuote(true);
                          }}
                          className="text-[10px] font-medium text-white/45 transition hover:text-white"
                        >
                          Edit quote
                        </button>
                      </div>
                    )}
                  </div>
                ) : isSelf ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuoteDraft("");
                      setIsEditingQuote(true);
                    }}
                    className="mt-3 w-full rounded-xl border border-dashed border-white/15 bg-[#09090b]/45 px-3 py-2 text-left text-xs text-white/45 transition hover:border-white/30 hover:text-white/75"
                  >
                    + Add a profile quote...
                  </button>
                ) : null}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3.5">
              {isSelf ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setEffectPickerInitialTab("profile");
                      setIsEffectPickerOpen(true);
                    }}
                    className="h-8 flex-1 rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90"
                  >
                    Customize Profile
                  </button>
                  <Link
                    href="/settings"
                    className="inline-flex h-8 items-center rounded-xl border border-white/15 bg-[#09090b]/80 px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
                  >
                    Settings
                  </Link>
                  {profile.username && (
                    <Link
                      href={`/u/${encodeURIComponent(profile.username)}`}
                      className="inline-flex h-8 items-center rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
                    >
                      🔗 Public Card
                    </Link>
                  )}
                  <div className="mt-1 flex w-full items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#09090b]/75 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[11px] font-semibold text-white">
                        🎵 Share what I&apos;m listening to
                      </p>
                      <p className="truncate text-[10px] text-white/45">
                        Show live Spotify, YT Music &amp; SoundCloud status
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={shareListening}
                      disabled={isSavingShareListening || !viewerId}
                      onClick={async () => {
                        if (!viewerId || isSavingShareListening) return;
                        const next = !shareListening;
                        setShareListening(next);
                        setIsSavingShareListening(true);
                        const res = await saveShareListeningSetting(viewerId, next);
                        setIsSavingShareListening(false);
                        if (!res.ok && res.error) {
                          toast.info("Listening toggle saved locally", res.error);
                        } else {
                          toast.success(
                            next
                              ? "Listening status sharing enabled"
                              : "Listening status hidden"
                          );
                        }
                      }}
                      className={`h-7 min-w-[44px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                        shareListening
                          ? "bg-emerald-400 text-black"
                          : "border border-white/15 bg-[#111113] text-white/55"
                      }`}
                    >
                      {shareListening ? "On" : "Off"}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <Link
                    href="/friends"
                    className="inline-flex h-8 items-center rounded-xl border border-white/15 bg-[#09090b]/80 px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
                  >
                    Back to Friends
                  </Link>

                  {!isFriend && pendingDirection === null && (
                    <button
                      type="button"
                      disabled={isMutatingRelation}
                      onClick={handleSendFriendRequest}
                      className="h-8 flex-1 rounded-xl bg-white px-3 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                    >
                      Add Friend
                    </button>
                  )}

                  {pendingDirection === "incoming" && (
                    <button
                      type="button"
                      disabled={isMutatingRelation}
                      onClick={handleAcceptFriendRequest}
                      className="h-8 flex-1 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      Accept Request
                    </button>
                  )}

                  {pendingDirection === "outgoing" && (
                    <span className="inline-flex h-8 flex-1 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] px-3 text-xs font-medium text-white/55">
                      Request Sent
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: SYMMETRIC 3x4 KPI GRID + TOP SUBJECTS & TROPHY SHELF */}
        {canViewStats ? (
          <div className="flex min-w-0 flex-col gap-3 sm:gap-3.5">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5">
              {kpiTiles.map((stat) => (
                <article
                  key={stat.label}
                  className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:p-4"
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-white/50">
                      {stat.label}
                    </p>
                    <p className="mt-1.5 truncate text-lg font-bold tracking-tight tabular-nums sm:text-xl">
                      {stat.value}
                    </p>
                  </div>
                  <p
                    className={`mt-1.5 truncate text-[11px] tabular-nums ${
                      stat.subClass ?? "text-white/40"
                    }`}
                  >
                    {stat.sub}
                  </p>
                </article>
              ))}
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5">
              {/* Top Subjects Mastery Card */}
              <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                      Top Subjects
                    </h3>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/55 tabular-nums">
                      {statsSnapshot.distinctSubjectsCount}{" "}
                      {statsSnapshot.distinctSubjectsCount === 1
                        ? "subject"
                        : "subjects"}
                    </span>
                  </div>

                  {statsSnapshot.topSubjects.length > 0 ? (
                    <div className="mt-3 space-y-2.5">
                      {statsSnapshot.topSubjects.map((item) => (
                        <div key={item.subject} className="min-w-0">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                aria-hidden="true"
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: item.color }}
                              />
                              <span className="truncate font-medium text-white/90">
                                {item.subject}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-white/60 tabular-nums">
                              {formatDuration(item.seconds)} · {item.sharePct}%
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                            <div
                              className="h-full rounded-full transition-all"
                              style={{
                                width: `${Math.max(6, Math.round((item.seconds / maxTopSubjectSeconds) * 100))}%`,
                                backgroundColor: item.color,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-white/45">
                      Complete sessions to see your top subjects.
                    </p>
                  )}
                </div>
              </div>

              {/* Trophy Shelf & Next Nameplate Card */}
              <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                      Trophy Shelf
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/55 tabular-nums">
                        {unlockedCount}/{achievements.length}
                      </span>
                      {isSelf && (
                        <button
                          type="button"
                          onClick={() => {
                            setEffectPickerInitialTab("nameplates");
                            setIsEffectPickerOpen(true);
                          }}
                          className="text-[11px] font-semibold text-amber-300 transition hover:text-amber-200 hover:underline"
                        >
                          Nameplates →
                        </button>
                      )}
                    </div>
                  </div>

                  {showcasedBadges.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {showcasedBadges.map((badge) => (
                        <span
                          key={badge.id}
                          title={badge.description}
                          className={`inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${
                            badge.difficulty === "mythic"
                              ? "border-amber-300/50 bg-amber-400/15 text-amber-100"
                              : badge.difficulty === "hard"
                                ? "border-sky-400/35 bg-sky-500/12 text-sky-200"
                                : "border-white/12 bg-white/[0.05] text-white/85"
                          }`}
                        >
                          <span aria-hidden="true">{badge.icon}</span>
                          <span className="truncate">{badge.title}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-4 text-xs text-white/45">
                      Log your first session to start earning badges.
                    </p>
                  )}
                </div>

                <div className="mt-3 border-t border-white/[0.07] pt-2.5">
                  {nextHardAchievement ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="truncate text-white/55">
                        Next:{" "}
                        <span className="font-medium text-white/85">
                          {nextHardAchievement.icon} {nextHardAchievement.title}
                        </span>{" "}
                        <span className="tabular-nums text-white/45">
                          ({nextHardAchievement.progressText})
                        </span>
                      </span>
                      {nextHardNameplate && (
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[10px] font-medium text-white/75">
                          <span
                            aria-hidden="true"
                            className="h-2 w-2 rounded-full"
                            style={{
                              backgroundColor: nextHardNameplate.accentHex,
                            }}
                          />
                          {nextHardNameplate.name}
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] font-semibold text-amber-300">
                      👑 All 10 hard nameplates unlocked!
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#111113] p-8 text-center">
            <h2 className="text-base font-semibold text-white">
              {profile.ghost_mode
                ? "👻 Private Study Analytics"
                : "Private Study Analytics"}
            </h2>
            <p className="mt-1.5 max-w-md text-xs text-white/55 sm:text-sm">
              {profile.ghost_mode ? (
                <>
                  <span className="font-mono text-white/85">
                    @{displayName}
                  </span>{" "}
                  keeps their study hours private.
                </>
              ) : (
                <>
                  Add{" "}
                  <span className="font-mono text-white/85">
                    @{displayName}
                  </span>{" "}
                  as a friend (or join the same study group) to view their study
                  totals, distractions, upcoming exams, weekly chart, calendar,
                  and consistency heatmap.
                </>
              )}
            </p>
          </div>
        )}
      </section>

      {viewerIsAdmin && profile && (
        <OwnerUserInsightsCard targetUserId={profile.user_id} />
      )}

      {canViewStats && (
        <>
          {/* DAILY GOAL + EXAM BREAKDOWN & DISTRACTION SUMMARY */}
          <section className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-white/50">
                      Daily study goal
                    </p>
                    <p className="mt-1 text-lg font-bold tracking-tight tabular-nums sm:text-xl">
                      {formatDuration(statsSnapshot.todaySeconds)}{" "}
                      <span className="font-normal text-white/40">
                        / {formatDuration(dailyGoalSeconds)}
                      </span>
                    </p>
                  </div>

                  <span className="rounded-lg border border-white/10 bg-[#09090b] px-2.5 py-1 text-xs font-medium text-white/75 tabular-nums">
                    {Math.round(dailyGoalProgress)}% today
                  </span>
                </div>

                <div className="mt-3.5 h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full rounded-full bg-emerald-400 transition-all"
                    style={{ width: `${dailyGoalProgress}%` }}
                  />
                </div>

                <p className="mt-1.5 text-xs text-white/45">
                  {Math.round(dailyGoalProgress)}% complete today
                </p>
              </div>

              {examDailyPlan.includedItems.length > 0 && (
                <div className="mt-4 border-t border-white/[0.08] pt-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                      Today&apos;s Exam Breakdown
                    </span>
                    <span className="text-[11px] text-white/50 tabular-nums">
                      {
                        examDailyPlan.includedItems.filter(
                          (item) => item.isDoneToday
                        ).length
                      }
                      /{examDailyPlan.includedItems.length} done
                    </span>
                  </div>

                  <div className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-0.5">
                    {examDailyPlan.includedItems.map((item) => {
                      const dotColor = item.exam.subject
                        ? resolveSubjectColor(item.exam.subject, colorBySubject)
                        : "#34d399";
                      const timerHref = item.exam.subject
                        ? `/timer?subject=${encodeURIComponent(item.exam.subject)}`
                        : "/timer";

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

                            <div className="flex shrink-0 items-center gap-2">
                              {item.isDoneToday ? (
                                <span className="text-[11px] font-semibold text-emerald-300">
                                  ✓ Done today
                                </span>
                              ) : (
                                <span className="font-mono text-[11px] text-white/75 tabular-nums">
                                  {formatDuration(item.loggedTodaySeconds)} /{" "}
                                  {formatDuration(
                                    item.todayTargetMinutes * 60
                                  )}
                                </span>
                              )}

                              {isSelf && (
                                <Link
                                  href={timerHref}
                                  className="inline-flex h-6 items-center rounded-lg border border-white/15 bg-white/[0.05] px-2 text-[10px] font-semibold text-white transition hover:border-emerald-400/45 hover:bg-emerald-500/15 hover:text-emerald-200"
                                >
                                  ▶ Study
                                </Link>
                              )}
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
                </div>
              )}
            </div>

            {/* DISTRACTION & FOCUS TODAY */}
            <div
              className={`flex min-w-0 flex-col justify-between rounded-2xl border bg-[#111113] p-4 sm:p-5 ${
                screenTimeToday.hasData
                  ? screenTimeRisk.borderClass
                  : "border-white/[0.08]"
              }`}
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold sm:text-base">
                      Distraction &amp; Focus Today
                    </h2>
                    {screenTimeToday.hasData && (
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${screenTimeRisk.badgeClass}`}
                      >
                        {screenTimeRisk.label}
                      </span>
                    )}
                  </div>
                  {screenTimeToday.hasData && (
                    <span
                      className="font-mono text-xs font-bold tabular-nums"
                      style={{ color: screenTimeRisk.barColor }}
                    >
                      Risk {screenTimeRisk.score}/100
                    </span>
                  )}
                </div>

                <p className="mt-1 text-xs text-white/55">
                  {screenTimeToday.hasData
                    ? screenTimeRisk.headline
                    : "Screen-time distraction tracking across Web, PC Guard, and Android."}
                </p>

                <div className="mt-4 grid grid-cols-3 gap-2.5">
                  <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
                    <p className="truncate text-[11px] text-white/50">
                      Distracting Time
                    </p>
                    <p
                      className={`mt-1 font-mono text-base font-bold tabular-nums sm:text-lg ${
                        screenTimeToday.distractingSeconds > 0
                          ? "text-amber-200"
                          : "text-white"
                      }`}
                    >
                      {formatScreenDuration(screenTimeToday.distractingSeconds)}
                    </p>
                  </div>

                  <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
                    <p className="truncate text-[11px] text-white/50">
                      Study Screen
                    </p>
                    <p className="mt-1 font-mono text-base font-bold tabular-nums sm:text-lg">
                      {formatScreenDuration(screenTimeToday.totalSeconds)}
                    </p>
                  </div>

                  <div className="min-w-0 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
                    <p className="truncate text-[11px] text-white/50">
                      Studied Today
                    </p>
                    <p className="mt-1 font-mono text-base font-bold text-emerald-300 tabular-nums sm:text-lg">
                      {formatScreenDuration(statsSnapshot.todaySeconds)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-3.5 rounded-xl border border-white/[0.06] bg-[#09090b]/80 px-3 py-2 text-[11px] text-white/50">
                {screenTimeToday.hasData
                  ? screenTimeRisk.advice
                  : "No screen-time distraction data synced today yet."}
              </div>
            </div>
          </section>

          {/* UPCOMING EXAMS */}
          <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:mt-6 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold sm:text-lg">
                  Upcoming Exams
                </h2>
                <span className="rounded-full border border-white/12 bg-[#09090b] px-2.5 py-0.5 text-[11px] text-white/60 tabular-nums">
                  {exams.filter((e) => getExamDaysRemaining(e.exam_date, nowMs) >= 0).length}{" "}
                  upcoming
                </span>
              </div>

              {isSelf && (
                <Link
                  href="/dashboard"
                  className="text-xs font-medium text-emerald-400 hover:underline"
                >
                  Manage in Dashboard &rarr;
                </Link>
              )}
            </div>

            {exams.length === 0 ? (
              <p className="mt-3 text-xs text-white/45">
                No upcoming exams pinned yet.
              </p>
            ) : (
              <div className="mt-3.5 grid grid-cols-1 items-start gap-4 lg:grid-cols-[288px_minmax(0,1fr)]">
                <ExamCountdownCalendar
                  exams={exams}
                  colorBySubject={colorBySubject}
                  sessions={sessions}
                />

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {exams.map((exam) => {
                  const daysLeft = getExamDaysRemaining(exam.exam_date, nowMs);
                  const planItem = examDailyPlan.byExamId[exam.id] ?? null;
                  const subjectDot = exam.subject
                    ? resolveSubjectColor(exam.subject, colorBySubject)
                    : null;
                  const loggedSubjectSeconds = exam.subject
                    ? statsSnapshot.subjectTotals[exam.subject] || 0
                    : 0;
                  const loggedHours = loggedSubjectSeconds / 3600;
                  const targetHours =
                    typeof exam.target_hours === "number" &&
                    exam.target_hours > 0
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
                  const paceStatus = !targetHours
                    ? null
                    : hoursRemaining <= 0.05
                      ? { label: "Goal Met 🎉", cls: "text-emerald-300" }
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
                      className="flex min-w-0 flex-col justify-between gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {exam.title}
                          </p>
                          {exam.subject && (
                            <p className="mt-1 flex items-center gap-1.5 text-xs text-white/60">
                              {subjectDot && (
                                <span
                                  className="h-2 w-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: subjectDot }}
                                />
                              )}
                              <span className="truncate">{exam.subject}</span>
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-white/40 tabular-nums">
                            {exam.exam_date}
                          </p>
                        </div>

                        <span
                          className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                        >
                          {badgeText}
                        </span>
                      </div>

                      {targetHours && (
                        <div className="border-t border-white/[0.07] pt-2">
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-white/65 tabular-nums">
                              {loggedHours.toFixed(1)}h / {targetHours}h
                            </span>
                            {paceStatus && (
                              <span
                                className={`font-semibold ${paceStatus.cls}`}
                              >
                                {paceStatus.label}
                              </span>
                            )}
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-emerald-400 transition-all"
                              style={{ width: `${Math.max(4, examPct)}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </section>

          {/* WEEKLY CHART & STUDY CALENDAR */}
          <section className="mt-5 grid grid-cols-1 gap-5 sm:mt-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col justify-between rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
              {(() => {
                const { scaleMaxSeconds, goalLinePct, topLabel, midLabel } =
                  computeWeeklyChartScale(
                    statsSnapshot.maxDaySeconds,
                    dailyGoalSeconds
                  );
                const todayDate = new Date(nowMs);
                const todayWeekday = [
                  "Sun",
                  "Mon",
                  "Tue",
                  "Wed",
                  "Thu",
                  "Fri",
                  "Sat",
                ][todayDate.getDay()];

                return (
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-base font-semibold sm:text-lg">
                        Study this week
                      </h2>
                      <span className="rounded-full border border-white/10 bg-[#09090b] px-2.5 py-0.5 text-[11px] font-medium text-white/70 tabular-nums">
                        {formatDuration(statsSnapshot.weekSeconds)}
                      </span>
                    </div>

                    {/* Top duration labels */}
                    <div className="mt-4 flex items-center gap-2.5">
                      <div className="w-7 shrink-0" />
                      <div className="grid flex-1 grid-cols-7 gap-1.5 text-center sm:gap-2.5">
                        {statsSnapshot.weekData.map(
                          ({ day: dayLabel, seconds }) => (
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
                          )
                        )}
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

                        {statsSnapshot.weekData.map(
                          ({ day: dayLabel, seconds, segments }) => {
                            const heightPct =
                              seconds > 0
                                ? Math.min(
                                    100,
                                    Math.max(
                                      (seconds / scaleMaxSeconds) * 100,
                                      3
                                    )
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
                          }
                        )}
                      </div>
                    </div>

                    {/* Bottom weekday labels */}
                    <div className="mt-1.5 flex items-center gap-2.5">
                      <div className="w-7 shrink-0" />
                      <div className="grid flex-1 grid-cols-7 gap-1.5 text-center sm:gap-2.5">
                        {statsSnapshot.weekData.map(({ day: dayLabel }) => {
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
                  isPro={viewerIsPro}
                  title="Monthly Study Trend Analytics"
                  description="Track long-term momentum across the past 6 months with StudyTracker Pro."
                >
                  <MonthlyStudyTrendChart sessions={sessions} />
                </ProChartGate>
              </div>
            </div>

            <div className="min-w-0 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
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
                    type="button"
                    onClick={() =>
                      setCalendarDate(
                        new Date(calendarYear, calendarMonth - 1, 1)
                      )
                    }
                    aria-label="Previous month"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-xs hover:bg-white/5"
                  >
                    ←
                  </button>

                  <p className="min-w-24 text-center text-xs font-semibold sm:text-sm">
                    {calendarTitle}
                  </p>

                  <button
                    type="button"
                    onClick={() =>
                      setCalendarDate(
                        new Date(calendarYear, calendarMonth + 1, 1)
                      )
                    }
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

                {(() => {
                  const todayIsoKey = toStudyDayKey(new Date(nowMs));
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
                    <>
                      <div className="mt-1 grid grid-cols-7 gap-1.5">
                        {calendarDays.map(({ date, seconds, isCurrentMonth }) => {
                          const cellIsoKey = toLocalIsoDateKey(date);
                          const isTodayCell = cellIsoKey === todayIsoKey;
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
                                {goalTier?.metGoal && (
                                  <span
                                    title="Daily goal reached"
                                    className="text-[10px] font-bold text-emerald-300"
                                  >
                                    ✓
                                  </span>
                                )}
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
                          {daysMetInMonth === 1 ? "day" : "days"} in{" "}
                          {monthShort}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </section>

          {/* 52-WEEK CONSISTENCY HEATMAP */}
          <StudyHeatmap
            sessions={sessions}
            dailyGoalMinutes={dailyGoalMinutes}
          />

          {/* 24-HOUR STUDY DISTRIBUTION */}
          <div className="mt-6 sm:mt-8">
            <ProChartGate
              isPro={viewerIsPro}
              title="24-Hour Peak Focus Chart"
              description="Discover which hours of the day you lock in best with StudyTracker Pro."
            >
              <StudyHoursByDayChart sessions={sessions} />
            </ProChartGate>
          </div>
        </>
      )}

      {/* BANNER GIF LIGHTBOX MODAL */}
      {isGifLightboxOpen && customGifUrl && !effectsDisabled && (
        <div
          onClick={() => setIsGifLightboxOpen(false)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`@${displayName} profile banner GIF`}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#111113] shadow-2xl"
          >
            <div className="bg-[#09090b] p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={customGifUrl}
                alt={`@${displayName} full profile banner`}
                className="mx-auto max-h-[75vh] w-full rounded-xl object-contain"
              />
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/[0.08] px-4 py-3">
              <div className="flex items-center gap-2 text-xs text-white/65">
                <span className="font-mono font-semibold text-white">
                  @{displayName}
                </span>
                <span>·</span>
                <span>Profile Banner GIF</span>
              </div>

              <button
                type="button"
                onClick={() => setIsGifLightboxOpen(false)}
                className="h-8 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/80 transition hover:text-white"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {isSelf && isEffectPickerOpen && (
        <ProfileEffectPicker
          mode="modal"
          initialTab={effectPickerInitialTab}
          open={isEffectPickerOpen}
          onClose={() => setIsEffectPickerOpen(false)}
          userId={viewerId}
          username={displayName}
          avatarUrl={profile.avatar_url ?? null}
          achievements={achievements}
          unlockedChallengeEffects={unlockedChallengeEffects}
          preference={effectPref}
          customGifUrl={customGifUrl}
          isPro={viewerIsPro}
          onBundleChange={(nextBundle) => {
            setEffectPref(nextBundle.effectPref);
            setCustomGifUrl(nextBundle.customGifUrl);
          }}
        />
      )}
    </main>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <ProfilePageContent />
    </Suspense>
  );
}
