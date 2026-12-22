"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import ChampionQuoteBanner from "@/components/champion-quote-banner";
import { LiveElapsedText } from "@/components/live-elapsed-text";
import MusicNameplateEffect, {
  getMusicNameplateBorderClass,
} from "@/components/music-nameplate-effect";
import NameplateEffect, {
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import NowPlayingPill from "@/components/now-playing-pill";
import { useNotifications } from "@/components/notification-provider";
import { FriendsSkeleton } from "@/components/page-skeletons";
import ProfileEffectOverlay, {
  ProfileEffectPill,
} from "@/components/profile-effect-overlay";
import { ProBadge } from "@/components/pro-gate-badge";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import UserAvatar from "@/components/user-avatar";
import {
  LIVE_BREAK_STATUS_TOKEN,
  isLiveBreakStatus,
  loadActiveBreak,
  parseLiveBreakStatus,
} from "@/lib/break-tracker";
import {
  STUDY_NUDGE_PRESET,
  getStudyNudgeCooldownRemainingMin,
  sendFriendCheer,
  sendStudyNudge,
} from "@/lib/friend-cheers";
import {
  FRIENDSHIPS_UPDATED_EVENT,
  type FriendshipsUpdatedDetail,
  notifyFriendshipsUpdated,
} from "@/lib/friend-requests";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";

const ChallengesPanel = dynamic(() => import("@/components/challenges-panel"), {
  ssr: false,
});
const CourseHubPanel = dynamic(() => import("@/components/course-hub-panel"), {
  ssr: false,
});
const GlobalDailyLeaderboard = dynamic(
  () => import("@/components/global-daily-leaderboard"),
  { ssr: false }
);
const ProfileEffectPicker = dynamic(
  () => import("@/components/profile-effect-picker"),
  { ssr: false }
);
const StudyRoomsPanel = dynamic(() => import("@/components/study-rooms-panel"), {
  ssr: false,
});
const StudyDuosCard = dynamic(() => import("@/components/study-duos-card"), {
  ssr: false,
});
const SquadWeeklyGoalCard = dynamic(
  () => import("@/components/squad-weekly-goal-card"),
  { ssr: false }
);
const WeeklyPledgeCard = dynamic(
  () => import("@/components/weekly-pledge-card"),
  { ssr: false }
);
import { isProfileRowPro, loadUserBillingProfile } from "@/lib/billing";
import { formatCountryBadge } from "@/lib/country-format";
import { evaluateAchievements, type Achievement } from "@/lib/achievements";
import { notifyAvatarUpdated, resizeAvatarFile } from "@/lib/avatar";
import { uploadImageDataUrlToStorage } from "@/lib/media-storage";
import {
  encodeDailyChampionQuote,
  parseDailyChampionQuote,
  toLocalDateKey,
  type ChampionQuoteDraft,
} from "@/lib/champion-quote";
import {
  fetchUnlockedChallengeEffectsForUsers,
  fetchUserChallenges,
  type ChallengeParticipantRow,
  type StudyChallengeRow,
} from "@/lib/challenges";
import {
  encodeProfileEffectBundle,
  getProfileEffectById,
  loadLocalProfileEffectBundle,
  loadLocalProfileQuote,
  loadUnlockedChallengeEffects,
  mergeUnlockKeys,
  notifyEffectsDisabledUpdated,
  notifyProfileEffectBundleUpdated,
  parseProfileEffectBundle,
  resolveActiveProfileEffect,
  saveResolvedActiveEffectId,
  saveUnlockedChallengeEffects,
  type ProfileEffectId,
  type ProfileEffectPreference,
} from "@/lib/profile-effects";
import {
  loadLocalNameplatePref,
  loadLocalResolvedNameplate,
  notifyNameplateEffectUpdated,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
  type NameplateEffectId,
} from "@/lib/nameplate-effects";
import { getStudyDayDate, getStudyDayStartDate, getStudyWeekStartDate, toCalendarDateKey, toStudyDayKey } from "@/lib/study-day";
import { getFastSessionUser, supabase } from "@/lib/supabase";
import { markSocialVisited } from "@/lib/app-guide";
import { NOW_PLAYING_UPDATED_EVENT } from "@/lib/now-playing";
import { resolveVisibleNowPlaying } from "@/lib/now-playing-math";
import { loadPrivacyPrefs } from "@/lib/privacy-prefs";

type ProfileRow = {
  user_id: string;
  username: string | null;
  country_code?: string | null;
  avatar_url?: string | null;
  daily_goal_minutes?: number | null;
  studying_subject?: string | null;
  studying_started_at?: string | null;
  champion_quote?: string | null;
  profile_effect?: string | null;
  plan?: string | null;
  is_comped?: boolean | null;
  premium_expires_at?: string | null;
  now_playing?: unknown;
  share_listening?: boolean | null;
  ghost_mode?: boolean | null;
};

type FriendshipRow = {
  id: number;
  requester_id: string;
  addressee_id: string;
  status: "pending" | "accepted";
  created_at: string;
};

type StudyGroupRow = {
  id: number;
  name: string;
  invite_code: string;
  created_by: string;
  champion_quote: string | null;
  champion_quote_author_id: string | null;
  champion_quote_updated_at?: string | null;
  weekly_goal_hours?: number | null;
  created_at: string;
};

type GroupMemberRow = {
  group_id: number;
  user_id: string;
  joined_at: string;
};

type SessionRow = {
  user_id: string;
  subject: string;
  duration: number;
  created_at: string;
};

type SubjectSummary = {
  subject: string;
  seconds: number;
};

type ProfileMeta = {
  username: string;
  countryCode?: string | null;
  avatarUrl: string | null;
  studyingSubject: string | null;
  studyingStartedAt: string | null;
  championQuote: string | null;
  profileEffect: string | null;
  unlockedEffects?: ProfileEffectId[];
  isPro?: boolean;
  nowPlaying?: unknown;
  shareListening?: boolean | null;
  ghostMode?: boolean;
};

type LeaderboardEntry = {
  user_id: string;
  username: string;
  country_code?: string | null;
  avatar_url: string | null;
  is_self: boolean;
  is_pro: boolean;
  today_seconds: number;
  week_seconds: number;
  first_place_days: number;
  avg_rank: number | null;
  ranked_days: number;
  current_streak: number;
  unlocked_badges: Achievement[];
  active_effect: ProfileEffectId | null;
  active_nameplate: NameplateEffectId | null;
  custom_gif_url: string | null;
  studying_subject: string | null;
  studying_started_at: string | null;
  champion_quote: string | null;
  now_playing?: unknown;
  share_listening?: boolean | null;
  today_subjects: SubjectSummary[];
  week_subjects: SubjectSummary[];
};

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;
const MAX_LIVE_SESSION_MS = 6 * 60 * 60 * 1000;
const INVITE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateInviteCode() {
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += INVITE_CHARS[Math.floor(Math.random() * INVITE_CHARS.length)];
  }
  return code;
}

function computeCurrentStreak(sessionDates: string[]) {
  if (sessionDates.length === 0) return 0;

  const studiedKeys = new Set(
    sessionDates.map((iso) => toStudyDayKey(new Date(iso)))
  );

  const checkDate = getStudyDayDate(new Date());

  if (!studiedKeys.has(toCalendarDateKey(checkDate))) {
    checkDate.setDate(checkDate.getDate() - 1);
  }

  let streak = 0;
  while (studiedKeys.has(toCalendarDateKey(checkDate))) {
    streak += 1;
    checkDate.setDate(checkDate.getDate() - 1);
  }

  return streak;
}

function getTimeBoundaries() {
  const now = new Date();

  return {
    todayStart: getStudyDayStartDate(now),
    weekStart: getStudyWeekStartDate(now),
  };
}

function formatDuration(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${safeSeconds}s`;
}

function computeDailyRankStats(
  memberIds: string[],
  allSessions: SessionRow[]
): Record<
  string,
  { firstPlaceDays: number; avgRank: number | null; rankedDays: number }
> {
  const uniqueIds = Array.from(new Set(memberIds));
  const memberSet = new Set(uniqueIds);

  const stats: Record<
    string,
    { firstPlaceDays: number; rankSum: number; rankedDays: number }
  > = {};
  for (const id of uniqueIds) {
    stats[id] = { firstPlaceDays: 0, rankSum: 0, rankedDays: 0 };
  }

  const dayTotals = new Map<string, Record<string, number>>();
  const firstActiveDay: Record<string, string> = {};

  for (const s of allSessions) {
    if (!memberSet.has(s.user_id)) continue;
    const dur = Math.max(0, Number(s.duration) || 0);
    if (dur <= 0) continue;
    const created = new Date(s.created_at);
    if (Number.isNaN(created.getTime())) continue;
    const dateKey = toLocalDateKey(created);

    if (!firstActiveDay[s.user_id] || dateKey < firstActiveDay[s.user_id]) {
      firstActiveDay[s.user_id] = dateKey;
    }

    let perDay = dayTotals.get(dateKey);
    if (!perDay) {
      perDay = {};
      dayTotals.set(dateKey, perDay);
    }
    perDay[s.user_id] = (perDay[s.user_id] || 0) + dur;
  }

  for (const [dateKey, totals] of dayTotals.entries()) {
    const eligibleIds = uniqueIds.filter(
      (id) => firstActiveDay[id] && firstActiveDay[id] <= dateKey
    );
    if (eligibleIds.length === 0) continue;

    const sortedIds = [...eligibleIds].sort(
      (a, b) => (totals[b] || 0) - (totals[a] || 0)
    );
    const topSeconds = totals[sortedIds[0]] || 0;
    if (topSeconds <= 0) continue;

    let prevSeconds = -1;
    let prevRank = 1;

    sortedIds.forEach((id, idx) => {
      const sec = totals[id] || 0;
      const rank = idx > 0 && sec === prevSeconds ? prevRank : idx + 1;
      prevSeconds = sec;
      prevRank = rank;

      stats[id].rankSum += rank;
      stats[id].rankedDays += 1;
      if (rank === 1 && sec > 0) {
        stats[id].firstPlaceDays += 1;
      }
    });
  }

  const out: Record<
    string,
    { firstPlaceDays: number; avgRank: number | null; rankedDays: number }
  > = {};
  for (const id of uniqueIds) {
    const entry = stats[id];
    out[id] = {
      firstPlaceDays: entry.firstPlaceDays,
      avgRank:
        entry.rankedDays > 0
          ? Number((entry.rankSum / entry.rankedDays).toFixed(1))
          : null,
      rankedDays: entry.rankedDays,
    };
  }
  return out;
}

function buildLeaderboardEntries(
  memberIds: string[],
  allSessions: SessionRow[],
  profileLookup: Record<string, ProfileMeta>,
  currentUserId: string,
  currentTimestamp: number
): LeaderboardEntry[] {
  const { todayStart, weekStart } = getTimeBoundaries();
  const uniqueIds = Array.from(new Set(memberIds)).filter(
    (memberId) =>
      memberId === currentUserId || profileLookup[memberId]?.ghostMode !== true
  );
  const dailyRankStatsByUser = computeDailyRankStats(uniqueIds, allSessions);
  const sessionsByUser = new Map<string, SessionRow[]>();
  for (const s of allSessions) {
    const list = sessionsByUser.get(s.user_id);
    if (list) {
      list.push(s);
    } else {
      sessionsByUser.set(s.user_id, [s]);
    }
  }

  return uniqueIds.map((memberId) => {
    const memberSessions = sessionsByUser.get(memberId) ?? [];

    let todaySeconds = 0;
    let weekSeconds = 0;
    const todaySubjectSeconds: Record<string, number> = {};
    const weekSubjectSeconds: Record<string, number> = {};

    memberSessions.forEach((s) => {
      const created = new Date(s.created_at);
      const dur = Number(s.duration) || 0;

      if (created >= todayStart) {
        todaySeconds += dur;
        todaySubjectSeconds[s.subject] =
          (todaySubjectSeconds[s.subject] || 0) + dur;
      }
      if (created >= weekStart) {
        weekSeconds += dur;
        weekSubjectSeconds[s.subject] =
          (weekSubjectSeconds[s.subject] || 0) + dur;
      }
    });

    const todaySubjects: SubjectSummary[] = Object.entries(todaySubjectSeconds)
      .map(([subject, seconds]) => ({ subject, seconds }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3);

    const weekSubjects: SubjectSummary[] = Object.entries(weekSubjectSeconds)
      .map(([subject, seconds]) => ({ subject, seconds }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3);

    const currentStreak = computeCurrentStreak(
      memberSessions.map((s) => s.created_at)
    );

    const meta = profileLookup[memberId];
    const unlockedBadges = evaluateAchievements(memberSessions).filter(
      (b) => b.unlocked
    );
    const parsedEffectBundle = parseProfileEffectBundle(meta?.profileEffect);
    const activeEffect =
      resolveActiveProfileEffect(
        parsedEffectBundle.effectPref,
        mergeUnlockKeys(
          unlockedBadges.map((b) => b.id),
          meta?.unlockedEffects
        )
      )?.id ?? null;
    const activeNameplate =
      resolveActiveNameplateEffect(
        parsedEffectBundle.nameplatePref ?? "auto",
        unlockedBadges.map((b) => b.id)
      )?.id ?? null;

    let activeStudyingSubject: string | null = null;
    let activeStudyingStartedAt: string | null = null;

    if (meta?.studyingSubject && meta?.studyingStartedAt) {
      const startedMs = new Date(meta.studyingStartedAt).getTime();
      if (
        !Number.isNaN(startedMs) &&
        currentTimestamp - startedMs >= -60000 &&
        currentTimestamp - startedMs < MAX_LIVE_SESSION_MS
      ) {
        activeStudyingSubject = meta.studyingSubject;
        activeStudyingStartedAt = meta.studyingStartedAt;
      }
    }

    const rankStats = dailyRankStatsByUser[memberId] ?? {
      firstPlaceDays: 0,
      avgRank: null,
      rankedDays: 0,
    };

    return {
      user_id: memberId,
      username: meta?.username || (memberId === currentUserId ? "you" : "student"),
      country_code: meta?.countryCode ?? null,
      avatar_url: meta?.avatarUrl ?? null,
      is_self: memberId === currentUserId,
      is_pro: Boolean(meta?.isPro),
      today_seconds: todaySeconds,
      week_seconds: weekSeconds,
      first_place_days: rankStats.firstPlaceDays,
      avg_rank: rankStats.avgRank,
      ranked_days: rankStats.rankedDays,
      current_streak: currentStreak,
      unlocked_badges: unlockedBadges,
      active_effect: activeEffect,
      active_nameplate: activeNameplate,
      custom_gif_url: parsedEffectBundle.customGifUrl,
      studying_subject: activeStudyingSubject,
      studying_started_at: activeStudyingStartedAt,
      champion_quote: meta?.championQuote ?? null,
      now_playing: meta?.nowPlaying ?? null,
      share_listening: meta?.shareListening ?? true,
      today_subjects: todaySubjects,
      week_subjects: weekSubjects,
    };
  });
}

const MAX_PAST_LEADERBOARD_DAYS = 89;

function getLocalOffsetDate(daysAgo: number): Date {
  const date = getStudyDayDate(new Date());
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - Math.max(0, daysAgo));
  return date;
}

function applyDaySnapshotToEntries(
  entries: LeaderboardEntry[],
  allSessions: SessionRow[],
  targetDateKey: string
): LeaderboardEntry[] {
  const secondsByUser: Record<string, number> = {};
  const subjectsByUser: Record<string, Record<string, number>> = {};

  for (const session of allSessions) {
    const created = new Date(session.created_at);
    if (Number.isNaN(created.getTime())) continue;
    if (toLocalDateKey(created) !== targetDateKey) continue;

    const dur = Number(session.duration) || 0;
    secondsByUser[session.user_id] = (secondsByUser[session.user_id] || 0) + dur;
    if (!subjectsByUser[session.user_id]) {
      subjectsByUser[session.user_id] = {};
    }
    subjectsByUser[session.user_id][session.subject] =
      (subjectsByUser[session.user_id][session.subject] || 0) + dur;
  }

  return entries.map((entry) => {
    const daySubjectMap = subjectsByUser[entry.user_id] ?? {};
    const daySubjects: SubjectSummary[] = Object.entries(daySubjectMap)
      .map(([subject, seconds]) => ({ subject, seconds }))
      .sort((a, b) => b.seconds - a.seconds)
      .slice(0, 3);

    return {
      ...entry,
      today_seconds: secondsByUser[entry.user_id] || 0,
      today_subjects: daySubjects,
    };
  });
}

function isTodayIso(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return false;
  return toLocalDateKey(parsed) === toLocalDateKey(new Date());
}

function getDailyChampion(entries: LeaderboardEntry[]) {
  const ranked = [...entries]
    .filter((entry) => entry.today_seconds > 0)
    .sort(
      (a, b) =>
        b.today_seconds - a.today_seconds ||
        b.week_seconds - a.week_seconds ||
        a.username.localeCompare(b.username)
    );
  return ranked[0] ?? null;
}

export default function FriendsPage() {
  const router = useRouter();
  const { toast } = useNotifications();
  const effectsDisabled = useEffectsDisabled();
  const avatarInputId = useId();

  const [activeTab, setActiveTab] = useState<
    "friends" | "groups" | "rooms" | "courses" | "global"
  >("friends");
  const [initialRoomCode, setInitialRoomCode] = useState<string | null>(null);
  const [quoteSpotlightActive, setQuoteSpotlightActive] = useState(false);
  const [leaderboardPeriod, setLeaderboardPeriod] = useState<
    "today" | "week" | "avg_rank"
  >("today");

  useEffect(() => {
    let active = true;
    const syncInitialTab = async () => {
      await Promise.resolve();
      if (!active || typeof window === "undefined") return;
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get("tab");
      const roomParam = params.get("room");
      const spotlightParam = params.get("spotlight");
      if (
        tabParam === "global" ||
        tabParam === "groups" ||
        tabParam === "rooms" ||
        tabParam === "courses"
      ) {
        setActiveTab(tabParam);
      }
      if (roomParam) {
        setInitialRoomCode(roomParam);
        setActiveTab("rooms");
      }
      if (
        spotlightParam === "quote" ||
        window.location.hash === "#champion-quote"
      ) {
        setActiveTab("friends");
        setLeaderboardPeriod("today");
        setQuoteSpotlightActive(true);
      }
    };
    void syncInitialTab();
    return () => {
      active = false;
    };
  }, []);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isCurrentUserAdmin, setIsCurrentUserAdmin] = useState(false);
  const [myUsername, setMyUsername] = useState<string | null>(null);
  const [myAvatarUrl, setMyAvatarUrl] = useState<string | null>(null);
  const [hasProfileRow, setHasProfileRow] = useState(false);
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(120);
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameMessage, setUsernameMessage] = useState("");
  const [isSavingUsername, setIsSavingUsername] = useState(false);
  const [showMoreProfileActions, setShowMoreProfileActions] = useState(false);
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const [isEditingUsername, setIsEditingUsername] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ProfileRow[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isSearching, setIsSearching] = useState(false);

  const [friendships, setFriendships] = useState<FriendshipRow[]>([]);
  const [usernamesById, setUsernamesById] = useState<Record<string, string>>(
    {}
  );
  const [avatarsById, setAvatarsById] = useState<Record<string, string | null>>(
    {}
  );
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [selectedDayOffset, setSelectedDayOffset] = useState(0);
  const [snapshotTimestamp, setSnapshotTimestamp] = useState(() => Date.now());

  // Groups & Champion Quote state
  const [groupsSetupRequired, setGroupsSetupRequired] = useState(false);
  const [myGroups, setMyGroups] = useState<StudyGroupRow[]>([]);
  const [groupMembersByGroupId, setGroupMembersByGroupId] = useState<
    Record<number, string[]>
  >({});
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [cachedSessions, setCachedSessions] = useState<SessionRow[]>([]);
  const [cachedProfileLookup, setCachedProfileLookup] = useState<
    Record<string, ProfileMeta>
  >({});
  const [newGroupName, setNewGroupName] = useState("");
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [isJoiningGroup, setIsJoiningGroup] = useState(false);
  const [isSavingQuote, setIsSavingQuote] = useState(false);
  const [myEffectPref, setMyEffectPref] =
    useState<ProfileEffectPreference>("auto");
  const [myCustomGifUrl, setMyCustomGifUrl] = useState<string | null>(null);
  const [isEffectPickerOpen, setIsEffectPickerOpen] = useState(false);

  // Challenges state
  const [challenges, setChallenges] = useState<StudyChallengeRow[]>([]);
  const [challengeParticipants, setChallengeParticipants] = useState<
    ChallengeParticipantRow[]
  >([]);
  const [challengesSetupRequired, setChallengesSetupRequired] = useState(false);
  const [myUnlockedChallengeEffects, setMyUnlockedChallengeEffects] = useState<
    ProfileEffectId[]
  >([]);

  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!quoteSpotlightActive || isLoading || typeof window === "undefined") {
      return;
    }
    const scrollTimer = window.setTimeout(() => {
      const el = document.getElementById("champion-quote");
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      if (window.location.search.includes("spotlight=quote")) {
        const url = new URL(window.location.href);
        url.searchParams.delete("spotlight");
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`
        );
      }
    }, 120);

    const clearTimer = window.setTimeout(() => {
      setQuoteSpotlightActive(false);
    }, 4000);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [quoteSpotlightActive, isLoading]);
  const [setupRequired, setSetupRequired] = useState(false);
  const [sendingNudgeUserId, setSendingNudgeUserId] = useState<string | null>(
    null
  );
  const [nudgeTick, setNudgeTick] = useState(0);

  const visibleUserIdsRef = useRef<Set<string>>(new Set());
  const unlockedEffectsByUserRef = useRef<Record<string, ProfileEffectId[]>>({});
  const myGroupIdsRef = useRef<Set<number>>(new Set());
  const myChallengeIdsRef = useRef<Set<number>>(new Set());
  const reloadDebounceRef = useRef<number | null>(null);
  const isFetchingFriendsRef = useRef(false);
  const isRefreshingLiveRef = useRef(false);
  const lastLiveRefreshAtRef = useRef(0);

  const refreshLiveProfiles = useCallback(async (force = false) => {
    const ids = Array.from(visibleUserIdsRef.current);
    if (ids.length === 0 || isRefreshingLiveRef.current) return;
    const nowMs = Date.now();
    if (!force && nowMs - lastLiveRefreshAtRef.current < 2000) return;

    isRefreshingLiveRef.current = true;
    lastLiveRefreshAtRef.current = nowMs;
    try {
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "user_id, studying_subject, studying_started_at, now_playing, share_listening"
        )
        .in("user_id", ids);

      if (error || !Array.isArray(data)) return;

      const liveByUserId = new Map<
        string,
        {
          studying_subject: string | null;
          studying_started_at: string | null;
          now_playing: unknown;
          now_playing_sig: string;
          share_listening: boolean;
        }
      >();

      const checkNowMs = Date.now();
      for (const row of data as Partial<ProfileRow>[]) {
        if (!row.user_id) continue;
        let subject: string | null = row.studying_subject ?? null;
        let startedAt: string | null = row.studying_started_at ?? null;
        if (subject && startedAt) {
          const startedMs = new Date(startedAt).getTime();
          if (
            Number.isNaN(startedMs) ||
            checkNowMs - startedMs < -60000 ||
            checkNowMs - startedMs >= MAX_LIVE_SESSION_MS
          ) {
            subject = null;
            startedAt = null;
          }
        } else {
          subject = null;
          startedAt = null;
        }
        const np = row.now_playing ?? null;
        liveByUserId.set(row.user_id, {
          studying_subject: subject,
          studying_started_at: startedAt,
          now_playing: np,
          now_playing_sig: np === null ? "" : JSON.stringify(np),
          share_listening: row.share_listening ?? true,
        });
      }

      if (liveByUserId.size === 0) return;

      setCachedProfileLookup((prev) => {
        let changed = false;
        const next: Record<string, ProfileMeta> = { ...prev };
        for (const [uid, live] of liveByUserId.entries()) {
          const existing = prev[uid];
          if (!existing) continue;
          const prevNpSig =
            existing.nowPlaying == null ? "" : JSON.stringify(existing.nowPlaying);
          if (
            (existing.studyingSubject ?? null) === live.studying_subject &&
            (existing.studyingStartedAt ?? null) === live.studying_started_at &&
            prevNpSig === live.now_playing_sig &&
            (existing.shareListening ?? true) === live.share_listening
          ) {
            continue;
          }
          changed = true;
          next[uid] = {
            ...existing,
            studyingSubject: live.studying_subject,
            studyingStartedAt: live.studying_started_at,
            nowPlaying: live.now_playing,
            shareListening: live.share_listening,
          };
        }
        return changed ? next : prev;
      });

      setLeaderboard((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          const live = liveByUserId.get(entry.user_id);
          if (!live) return entry;
          const prevNpSig =
            entry.now_playing == null ? "" : JSON.stringify(entry.now_playing);
          if (
            (entry.studying_subject ?? null) === live.studying_subject &&
            (entry.studying_started_at ?? null) === live.studying_started_at &&
            prevNpSig === live.now_playing_sig &&
            (entry.share_listening ?? true) === live.share_listening
          ) {
            return entry;
          }
          changed = true;
          return {
            ...entry,
            studying_subject: live.studying_subject,
            studying_started_at: live.studying_started_at,
            now_playing: live.now_playing,
            share_listening: live.share_listening,
          };
        });
        return changed ? next : prev;
      });
    } catch {
      // Ignore transient live presence poll errors
    } finally {
      isRefreshingLiveRef.current = false;
    }
  }, []);

  const loadFriendsData = useCallback(async (userId: string) => {
    if (isFetchingFriendsRef.current) return;
    isFetchingFriendsRef.current = true;
    try {
      const fetchMyProfile = async (): Promise<{
        profile: ProfileRow | null;
        setupMissing: boolean;
      }> => {
        const listeningProfileRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening"
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (!listeningProfileRes.error) {
          return {
            profile: listeningProfileRes.data as ProfileRow | null,
            setupMissing: false,
          };
        }

        const countryProfileRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at, country_code"
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (!countryProfileRes.error) {
          return {
            profile: countryProfileRes.data as ProfileRow | null,
            setupMissing: false,
          };
        }

        const billingProfileRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at"
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (!billingProfileRes.error) {
          return {
            profile: billingProfileRes.data as ProfileRow | null,
            setupMissing: false,
          };
        }

        const fullProfileRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, champion_quote, profile_effect"
          )
          .eq("user_id", userId)
          .maybeSingle();

        if (!fullProfileRes.error) {
          return {
            profile: fullProfileRes.data as ProfileRow | null,
            setupMissing: false,
          };
        }

        if (
          fullProfileRes.error.message.includes("profile_effect") ||
          fullProfileRes.error.message.includes("champion_quote") ||
          fullProfileRes.error.message.includes("avatar_url") ||
          fullProfileRes.error.message.includes("studying_")
        ) {
          const quoteProfileRes = await supabase
            .from("profiles")
            .select(
              "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at, champion_quote"
            )
            .eq("user_id", userId)
            .maybeSingle();

          if (!quoteProfileRes.error) {
            return {
              profile: quoteProfileRes.data as ProfileRow | null,
              setupMissing: false,
            };
          }

          const avatarStudyRes = await supabase
            .from("profiles")
            .select(
              "user_id, username, avatar_url, daily_goal_minutes, studying_subject, studying_started_at"
            )
            .eq("user_id", userId)
            .maybeSingle();

          if (!avatarStudyRes.error) {
            return {
              profile: avatarStudyRes.data as ProfileRow | null,
              setupMissing: false,
            };
          }

          const midRes = await supabase
            .from("profiles")
            .select(
              "user_id, username, daily_goal_minutes, studying_subject, studying_started_at"
            )
            .eq("user_id", userId)
            .maybeSingle();

          if (!midRes.error) {
            return {
              profile: midRes.data as ProfileRow | null,
              setupMissing: false,
            };
          }

          const basicProfileRes = await supabase
            .from("profiles")
            .select("user_id, username, daily_goal_minutes")
            .eq("user_id", userId)
            .maybeSingle();

          if (basicProfileRes.error) {
            if (
              basicProfileRes.error.message.includes("username") ||
              basicProfileRes.error.code === "42703"
            ) {
              return { profile: null, setupMissing: true };
            }
            return { profile: null, setupMissing: false };
          }
          return {
            profile: basicProfileRes.data as ProfileRow | null,
            setupMissing: false,
          };
        }

        if (
          fullProfileRes.error.message.includes("username") ||
          fullProfileRes.error.code === "42703"
        ) {
          return { profile: null, setupMissing: true };
        }

        console.error("Profile fetch error:", fullProfileRes.error);
        return { profile: null, setupMissing: false };
      };

      const [myProfileResult, friendshipsRes, myMembershipRes] =
        await Promise.all([
          fetchMyProfile(),
          supabase
            .from("friendships")
            .select("id, requester_id, addressee_id, status, created_at")
            .order("created_at", { ascending: false }),
          supabase
            .from("study_group_members")
            .select("group_id")
            .eq("user_id", userId),
        ]);

      if (myProfileResult.setupMissing) {
        setSetupRequired(true);
        setIsLoading(false);
        return;
      }

      const myProfile = myProfileResult.profile;

      let resolvedMyUsername: string | null = null;
      let resolvedMyAvatar: string | null = null;
      const resolvedMyBundle = myProfile?.profile_effect
        ? parseProfileEffectBundle(myProfile.profile_effect)
        : loadLocalProfileEffectBundle();
      setMyEffectPref(resolvedMyBundle.effectPref);
      setMyCustomGifUrl(resolvedMyBundle.customGifUrl);

      if (myProfile) {
        setHasProfileRow(true);
        resolvedMyUsername = myProfile.username ?? null;
        resolvedMyAvatar = myProfile.avatar_url ?? null;
        setMyUsername(resolvedMyUsername);
        setMyAvatarUrl(resolvedMyAvatar);
        setUsernameInput(resolvedMyUsername ?? "");
        if (typeof myProfile.daily_goal_minutes === "number") {
          setDailyGoalMinutes(myProfile.daily_goal_minutes);
        }
      }

      const { data: friendshipRows, error: friendshipsError } = friendshipsRes;

      if (friendshipsError) {
        if (
          friendshipsError.code === "42P01" ||
          friendshipsError.code === "PGRST205" ||
          friendshipsError.message.includes("friendships")
        ) {
          setSetupRequired(true);
          setIsLoading(false);
          return;
        }
        console.error("Friendships fetch error:", friendshipsError);
      }

      const typedFriendships = (friendshipRows || []) as FriendshipRow[];
      setFriendships(typedFriendships);

      let loadedGroups: StudyGroupRow[] = [];
      const nextGroupMembersById: Record<number, string[]> = {};
      const groupMemberIds: string[] = [];

      if (myMembershipRes.error) {
        if (
          myMembershipRes.error.code === "42P01" ||
          myMembershipRes.error.code === "PGRST205" ||
          myMembershipRes.error.message.includes("study_group")
        ) {
          setGroupsSetupRequired(true);
        } else {
          console.error("Group membership error:", myMembershipRes.error);
        }
      } else {
        setGroupsSetupRequired(false);
        const myGroupIds = Array.from(
          new Set((myMembershipRes.data || []).map((row) => row.group_id))
        );

        if (myGroupIds.length > 0) {
          let groupsRes = await supabase
            .from("study_groups")
            .select(
              "id, name, invite_code, created_by, champion_quote, champion_quote_author_id, champion_quote_updated_at, weekly_goal_hours, created_at"
            )
            .in("id", myGroupIds)
            .order("created_at", { ascending: false });

          if (
            groupsRes.error &&
            groupsRes.error.message.includes("weekly_goal_hours")
          ) {
            groupsRes = (await supabase
              .from("study_groups")
              .select(
                "id, name, invite_code, created_by, champion_quote, champion_quote_author_id, champion_quote_updated_at, created_at"
              )
              .in("id", myGroupIds)
              .order("created_at", { ascending: false })) as typeof groupsRes;
          }

          const allGroupMembersRes = await supabase
            .from("study_group_members")
            .select("group_id, user_id, joined_at")
            .in("group_id", myGroupIds);

          if (!groupsRes.error && groupsRes.data) {
            loadedGroups = groupsRes.data as StudyGroupRow[];
          }
          if (!allGroupMembersRes.error && allGroupMembersRes.data) {
            (allGroupMembersRes.data as GroupMemberRow[]).forEach((m) => {
              if (!nextGroupMembersById[m.group_id]) {
                nextGroupMembersById[m.group_id] = [];
              }
              nextGroupMembersById[m.group_id].push(m.user_id);
              groupMemberIds.push(m.user_id);
            });
          }
        }
      }

      setMyGroups(loadedGroups);
      setGroupMembersByGroupId(nextGroupMembersById);
      setSelectedGroupId((prev) => {
        if (prev !== null && loadedGroups.some((g) => g.id === prev)) {
          return prev;
        }
        return loadedGroups[0]?.id ?? null;
      });

      const friendshipOtherIds = typedFriendships.map((f) =>
        f.requester_id === userId ? f.addressee_id : f.requester_id
      );
      const otherUserIds = Array.from(
        new Set([...friendshipOtherIds, ...groupMemberIds])
      ).filter((id) => id !== userId);

      const myGhostMode = loadPrivacyPrefs(userId).ghostMode;
      const localActiveBreak = loadActiveBreak(userId);
      const encodedLocalBreak = localActiveBreak
        ? LIVE_BREAK_STATUS_TOKEN
        : null;
      const effectiveMySubject = myGhostMode
        ? null
        : (myProfile?.studying_subject ?? encodedLocalBreak);
      const effectiveMyStartedAt = myGhostMode
        ? null
        : myProfile?.studying_subject
          ? (myProfile?.studying_started_at ?? null)
          : localActiveBreak
            ? new Date(localActiveBreak.startedAtMs).toISOString()
            : null;

      if (
        !myGhostMode &&
        !myProfile?.studying_subject &&
        localActiveBreak &&
        encodedLocalBreak
      ) {
        void supabase
          .from("profiles")
          .update({
            studying_subject: encodedLocalBreak,
            studying_started_at: new Date(
              localActiveBreak.startedAtMs
            ).toISOString(),
          })
          .eq("user_id", userId);
      }

      const usernameMap: Record<string, string> = {};
      const avatarMap: Record<string, string | null> = {
        [userId]: resolvedMyAvatar,
      };
      const profileLookup: Record<string, ProfileMeta> = {
        [userId]: {
          username: resolvedMyUsername || "you",
          countryCode: myProfile?.country_code ?? null,
          avatarUrl: resolvedMyAvatar,
          studyingSubject: effectiveMySubject,
          studyingStartedAt: effectiveMyStartedAt,
          championQuote: myProfile?.champion_quote ?? null,
          profileEffect: encodeProfileEffectBundle(
            resolvedMyBundle.effectPref,
            resolvedMyBundle.customGifUrl,
            resolvedMyBundle.profileQuote ?? loadLocalProfileQuote(),
            {
              pref: resolvedMyBundle.nameplatePref ?? loadLocalNameplatePref(),
              resolvedId:
                resolvedMyBundle.resolvedNameplateId ??
                loadLocalResolvedNameplate(),
            }
          ),
          isPro: isProfileRowPro(myProfile),
          nowPlaying: myProfile?.now_playing ?? null,
          shareListening: myProfile?.share_listening ?? true,
        },
      };

      const fetchRelatedProfiles = async (): Promise<ProfileRow[]> => {
        if (otherUserIds.length === 0) return [];
        const ghostRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening, ghost_mode"
          )
          .in("user_id", otherUserIds);

        if (!ghostRelatedRes.error) {
          return (ghostRelatedRes.data || []) as ProfileRow[];
        }

        const listeningRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at, country_code, now_playing, share_listening"
          )
          .in("user_id", otherUserIds);

        if (!listeningRelatedRes.error) {
          return (listeningRelatedRes.data || []) as ProfileRow[];
        }

        const countryRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at, country_code"
          )
          .in("user_id", otherUserIds);

        if (!countryRelatedRes.error) {
          return (countryRelatedRes.data || []) as ProfileRow[];
        }

        const billingRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote, profile_effect, plan, is_comped, premium_expires_at"
          )
          .in("user_id", otherUserIds);

        if (!billingRelatedRes.error) {
          return (billingRelatedRes.data || []) as ProfileRow[];
        }

        const fullRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote, profile_effect"
          )
          .in("user_id", otherUserIds);

        if (!fullRelatedRes.error) {
          return (fullRelatedRes.data || []) as ProfileRow[];
        }

        const quoteRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at, champion_quote"
          )
          .in("user_id", otherUserIds);

        if (!quoteRelatedRes.error) {
          return (quoteRelatedRes.data || []) as ProfileRow[];
        }

        const avatarStudyRelatedRes = await supabase
          .from("profiles")
          .select(
            "user_id, username, avatar_url, studying_subject, studying_started_at"
          )
          .in("user_id", otherUserIds);

        if (!avatarStudyRelatedRes.error) {
          return (avatarStudyRelatedRes.data || []) as ProfileRow[];
        }

        const midRelatedRes = await supabase
          .from("profiles")
          .select("user_id, username, studying_subject, studying_started_at")
          .in("user_id", otherUserIds);

        if (!midRelatedRes.error) {
          return (midRelatedRes.data || []) as ProfileRow[];
        }

        const basicRelatedRes = await supabase
          .from("profiles")
          .select("user_id, username")
          .in("user_id", otherUserIds);
        return (basicRelatedRes.data || []) as ProfileRow[];
      };

      const acceptedFriendIds = typedFriendships
        .filter((f) => f.status === "accepted")
        .map((f) =>
          f.requester_id === userId ? f.addressee_id : f.requester_id
        );

      const friendsCircleIds = Array.from(
        new Set([userId, ...acceptedFriendIds])
      );
      const allVisibleIds = Array.from(
        new Set([...friendsCircleIds, ...groupMemberIds])
      );
      const loadedGroupIds = loadedGroups.map((g) => g.id);

      const ninetyDaysAgoIso = new Date(
        Date.now() - 90 * 86400 * 1000
      ).toISOString();

      const fetchFriendSessionsSummary = async () => {
        const rpcRes = await supabase.rpc("get_friends_activity_summary", {
          p_since: ninetyDaysAgoIso,
        });

        if (!rpcRes.error && Array.isArray(rpcRes.data)) {
          const visibleSet = new Set(allVisibleIds);
          const filtered = (rpcRes.data as SessionRow[]).filter((row) =>
            visibleSet.has(row.user_id)
          );
          return { data: filtered, error: null };
        }

        return supabase
          .from("study_sessions")
          .select("user_id, subject, duration, created_at")
          .in("user_id", allVisibleIds)
          .gte("created_at", ninetyDaysAgoIso)
          .order("created_at", { ascending: false })
          .limit(2500);
      };

      const [
        relatedProfiles,
        unlockedEffectsByUser,
        challengeData,
        sessionsQueryRes,
      ] = await Promise.all([
        fetchRelatedProfiles(),
        fetchUnlockedChallengeEffectsForUsers(allVisibleIds),
        fetchUserChallenges(userId, loadedGroupIds),
        fetchFriendSessionsSummary(),
      ]);

      relatedProfiles.forEach((p) => {
        if (p.username) {
          usernameMap[p.user_id] = p.username;
        }
        avatarMap[p.user_id] = p.avatar_url ?? null;
        profileLookup[p.user_id] = {
          username: p.username || "student",
          countryCode: p.country_code ?? null,
          avatarUrl: p.avatar_url ?? null,
          studyingSubject: p.studying_subject ?? null,
          studyingStartedAt: p.studying_started_at ?? null,
          championQuote: p.champion_quote ?? null,
          profileEffect: p.profile_effect ?? null,
          isPro: isProfileRowPro(p),
          nowPlaying: p.now_playing ?? null,
          shareListening: p.share_listening ?? true,
          ghostMode: Boolean(p.ghost_mode),
        };
      });

      const localMyUnlocked = loadUnlockedChallengeEffects(userId);
      const dbMyUnlocked = unlockedEffectsByUser[userId] ?? [];
      const mergedMyUnlocked = Array.from(
        new Set([...dbMyUnlocked, ...localMyUnlocked])
      );
      setMyUnlockedChallengeEffects(mergedMyUnlocked);
      if (dbMyUnlocked.length > 0) {
        saveUnlockedChallengeEffects(userId, mergedMyUnlocked);
      }

      const nextUnlockedEffectsByUser: Record<string, ProfileEffectId[]> = {};
      for (const id of allVisibleIds) {
        const resolvedUnlocked =
          id === userId ? mergedMyUnlocked : (unlockedEffectsByUser[id] ?? []);
        nextUnlockedEffectsByUser[id] = resolvedUnlocked;
        if (profileLookup[id]) {
          profileLookup[id] = {
            ...profileLookup[id],
            unlockedEffects: resolvedUnlocked,
          };
        }
      }
      unlockedEffectsByUserRef.current = nextUnlockedEffectsByUser;

      visibleUserIdsRef.current = new Set(allVisibleIds);
      myGroupIdsRef.current = new Set(loadedGroupIds);
      myChallengeIdsRef.current = new Set(
        challengeData.challenges.map((c) => c.id)
      );

      setChallenges(challengeData.challenges);
      setChallengeParticipants(challengeData.participants);
      setChallengesSetupRequired(challengeData.setupRequired);

      setUsernamesById(usernameMap);
      setAvatarsById(avatarMap);
      setCachedProfileLookup(profileLookup);

      const { data: sessionRows, error: sessionsError } = sessionsQueryRes;

      if (sessionsError) {
        console.error("Leaderboard sessions error:", sessionsError);
      }

      const allSessions = (sessionRows || []) as SessionRow[];
      const currentTimestamp = Date.now();

      const nextLeaderboard = buildLeaderboardEntries(
        friendsCircleIds,
        allSessions,
        profileLookup,
        userId,
        currentTimestamp
      );

      const selfEntry = nextLeaderboard.find((entry) => entry.is_self);
      if (selfEntry) {
        saveResolvedActiveEffectId(selfEntry.active_effect);
        const activeNpPref =
          resolvedMyBundle.nameplatePref ?? loadLocalNameplatePref();
        const highestNp = selfEntry.active_nameplate;
        if (activeNpPref === "auto" && highestNp) {
          const remoteNp = resolveDisplayNameplateFromProfileEffect(
            myProfile?.profile_effect
          );
          if (remoteNp !== highestNp) {
            notifyNameplateEffectUpdated("auto", highestNp);
            const encoded = encodeProfileEffectBundle(
              resolvedMyBundle.effectPref,
              resolvedMyBundle.customGifUrl,
              resolvedMyBundle.profileQuote ?? loadLocalProfileQuote(),
              { pref: "auto", resolvedId: highestNp }
            );
            void supabase
              .from("profiles")
              .update({ profile_effect: encoded })
              .eq("user_id", userId);
          }
        }
      }

      setCachedSessions(allSessions);
      setSnapshotTimestamp(currentTimestamp);
      setLeaderboard(nextLeaderboard);
      setSetupRequired(false);
      setIsLoading(false);

      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem(
            `studytracker_friends_cache_v1_${userId}`,
            JSON.stringify({
              myGroups: loadedGroups,
              groupMembersByGroupId: nextGroupMembersById,
              usernamesById: usernameMap,
              avatarsById: avatarMap,
              cachedProfileLookup: profileLookup,
              leaderboard: nextLeaderboard,
              cachedSessions: allSessions.slice(0, 250),
              snapshotTimestamp: currentTimestamp,
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      }
    } finally {
      isFetchingFriendsRef.current = false;
    }
  }, []);

  useEffect(() => {
    let activeUserId: string | null = null;

    const scheduleDebouncedReload = () => {
      if (!activeUserId) return;
      if (reloadDebounceRef.current !== null) {
        window.clearTimeout(reloadDebounceRef.current);
      }
      reloadDebounceRef.current = window.setTimeout(() => {
        reloadDebounceRef.current = null;
        if (activeUserId && document.visibilityState !== "hidden") {
          void loadFriendsData(activeUserId);
        }
      }, 1200);
    };

    const init = async () => {
      const user = await getFastSessionUser();

      if (!user) {
        router.push("/login");
        return;
      }

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const joinParam = params.get("join");
        if (joinParam && joinParam.trim()) {
          setJoinCodeInput(joinParam.trim().toUpperCase().slice(0, 8));
          setActiveTab("groups");
        }
      }

      activeUserId = user.id;
      markSocialVisited(user.id);
      setCurrentUserId(user.id);
      void loadUserBillingProfile(user.id).then((b) =>
        setIsCurrentUserAdmin(b.isAdmin)
      );

      if (typeof window !== "undefined") {
        try {
          const rawCache = window.sessionStorage.getItem(
            `studytracker_friends_cache_v1_${user.id}`
          );
          if (rawCache) {
            const parsed = JSON.parse(rawCache) as {
              myGroups?: StudyGroupRow[];
              groupMembersByGroupId?: Record<number, string[]>;
              usernamesById?: Record<string, string>;
              avatarsById?: Record<string, string | null>;
              cachedProfileLookup?: Record<string, ProfileMeta>;
              leaderboard?: LeaderboardEntry[];
              cachedSessions?: SessionRow[];
              snapshotTimestamp?: number;
            };
            if (Array.isArray(parsed.leaderboard)) {
              setMyGroups(parsed.myGroups ?? []);
              setGroupMembersByGroupId(parsed.groupMembersByGroupId ?? {});
              setSelectedGroupId((prev) => prev ?? parsed.myGroups?.[0]?.id ?? null);
              setUsernamesById(parsed.usernamesById ?? {});
              setAvatarsById(parsed.avatarsById ?? {});
              setCachedProfileLookup(parsed.cachedProfileLookup ?? {});
              setLeaderboard(parsed.leaderboard);
              if (visibleUserIdsRef.current.size === 0) {
                visibleUserIdsRef.current = new Set(
                  parsed.leaderboard.map((e) => e.user_id).filter(Boolean)
                );
              }
              setCachedSessions(parsed.cachedSessions ?? []);
              if (typeof parsed.snapshotTimestamp === "number") {
                setSnapshotTimestamp(parsed.snapshotTimestamp);
              }
              setIsLoading(false);
            }
          }
        } catch {
          // Ignore malformed cache
        }
      }

      await loadFriendsData(user.id);
    };

    init();

    const pollInterval = setInterval(() => {
      if (activeUserId && document.visibilityState !== "hidden") {
        void loadFriendsData(activeUserId);
      }
    }, 600000);

    const livePollInterval = setInterval(() => {
      if (activeUserId && document.visibilityState !== "hidden") {
        void refreshLiveProfiles(true);
      }
    }, 12000);

    const handleVisibilityOrFocus = () => {
      if (activeUserId && document.visibilityState !== "hidden") {
        void refreshLiveProfiles(false);
      }
    };

    const applySelfNowPlayingPatch = (
      nextNowPlaying: unknown,
      nextShareListening?: boolean
    ) => {
      if (!activeUserId) return;
      const uid = activeUserId;
      const normalized = nextNowPlaying ?? null;
      const nextSig = normalized === null ? "" : JSON.stringify(normalized);

      setCachedProfileLookup((prev) => {
        const existing = prev[uid];
        if (!existing) return prev;
        const prevSig =
          existing.nowPlaying == null ? "" : JSON.stringify(existing.nowPlaying);
        const resolvedShare =
          typeof nextShareListening === "boolean"
            ? nextShareListening
            : (existing.shareListening ?? true);
        if (prevSig === nextSig && (existing.shareListening ?? true) === resolvedShare) {
          return prev;
        }
        return {
          ...prev,
          [uid]: {
            ...existing,
            nowPlaying: normalized,
            shareListening: resolvedShare,
          },
        };
      });

      setLeaderboard((prev) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (entry.user_id !== uid) return entry;
          const prevSig =
            entry.now_playing == null ? "" : JSON.stringify(entry.now_playing);
          const resolvedShare =
            typeof nextShareListening === "boolean"
              ? nextShareListening
              : (entry.share_listening ?? true);
          if (prevSig === nextSig && (entry.share_listening ?? true) === resolvedShare) {
            return entry;
          }
          changed = true;
          return {
            ...entry,
            now_playing: normalized,
            share_listening: resolvedShare,
          };
        });
        return changed ? next : prev;
      });
    };

    const handleExtensionWindowMessage = (event: MessageEvent) => {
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
      applySelfNowPlayingPatch(
        data.payload.nowPlaying ?? null,
        data.payload.shareListening
      );
    };

    const handleLocalNowPlayingEvent = (event: Event) => {
      const custom = event as CustomEvent<{
        userId?: string;
        nowPlaying?: unknown;
        shareListening?: boolean;
      }>;
      if (custom.detail?.userId && activeUserId && custom.detail.userId !== activeUserId) {
        return;
      }
      applySelfNowPlayingPatch(
        custom.detail?.nowPlaying ?? null,
        custom.detail?.shareListening
      );
    };

    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    window.addEventListener("focus", handleVisibilityOrFocus);
    window.addEventListener("message", handleExtensionWindowMessage);
    window.addEventListener(NOW_PLAYING_UPDATED_EVENT, handleLocalNowPlayingEvent);

    const channel = supabase
      .channel(
        `friends-live-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles" },
        (payload) => {
          const row = payload.new as Partial<ProfileRow>;
          const uid = row.user_id;
          if (!uid || !visibleUserIdsRef.current.has(uid)) return;

          const nowMs = Date.now();
          const resolveLiveStatus = (
            subj: string | null | undefined,
            startedAt: string | null | undefined
          ) => {
            if (!subj || !startedAt) {
              return { subject: null, startedAt: null };
            }
            const startedMs = new Date(startedAt).getTime();
            if (
              !Number.isNaN(startedMs) &&
              nowMs - startedMs >= -60000 &&
              nowMs - startedMs < MAX_LIVE_SESSION_MS
            ) {
              return { subject: subj, startedAt };
            }
            return { subject: null, startedAt: null };
          };

          const hasUsername = "username" in row;
          const hasAvatar = "avatar_url" in row;
          const hasStudyingSubject = "studying_subject" in row;
          const hasStudyingStartedAt = "studying_started_at" in row;
          const hasChampionQuote = "champion_quote" in row;
          const hasProfileEffect = "profile_effect" in row;
          const hasNowPlaying = "now_playing" in row;
          const hasShareListening = "share_listening" in row;
          const hasProFields =
            "plan" in row ||
            "is_comped" in row ||
            "premium_expires_at" in row;

          if (hasUsername && row.username) {
            const nextUsername = row.username;
            setUsernamesById((prev) =>
              prev[uid] === nextUsername
                ? prev
                : { ...prev, [uid]: nextUsername }
            );
          }

          if (hasAvatar) {
            const nextAvatar = row.avatar_url ?? null;
            setAvatarsById((prev) =>
              prev[uid] === nextAvatar ? prev : { ...prev, [uid]: nextAvatar }
            );
          }

          setCachedProfileLookup((prev) => {
            const existing = prev[uid];
            if (!existing) return prev;
            return {
              ...prev,
              [uid]: {
                ...existing,
                username:
                  hasUsername && row.username
                    ? row.username
                    : existing.username,
                avatarUrl: hasAvatar
                  ? (row.avatar_url ?? null)
                  : existing.avatarUrl,
                studyingSubject: hasStudyingSubject
                  ? (row.studying_subject ?? null)
                  : existing.studyingSubject,
                studyingStartedAt: hasStudyingStartedAt
                  ? (row.studying_started_at ?? null)
                  : existing.studyingStartedAt,
                championQuote: hasChampionQuote
                  ? (row.champion_quote ?? null)
                  : existing.championQuote,
                profileEffect: hasProfileEffect
                  ? (row.profile_effect ?? null)
                  : existing.profileEffect,
                isPro: hasProFields
                  ? isProfileRowPro(row as ProfileRow)
                  : existing.isPro,
                nowPlaying: hasNowPlaying
                  ? (row.now_playing ?? null)
                  : existing.nowPlaying,
                shareListening: hasShareListening
                  ? (row.share_listening ?? true)
                  : existing.shareListening,
              },
            };
          });

          setLeaderboard((prev) =>
            prev.map((entry) => {
              if (entry.user_id !== uid) return entry;

              const rawSubject = hasStudyingSubject
                ? (row.studying_subject ?? null)
                : entry.studying_subject;
              const rawStartedAt = hasStudyingStartedAt
                ? (row.studying_started_at ?? null)
                : entry.studying_started_at;
              const liveStatus = resolveLiveStatus(rawSubject, rawStartedAt);

              let nextActiveEffect = entry.active_effect;
              let nextCustomGifUrl = entry.custom_gif_url;
              if (hasProfileEffect) {
                const parsedBundle = parseProfileEffectBundle(
                  row.profile_effect ?? null
                );
                nextCustomGifUrl = parsedBundle.customGifUrl;
                nextActiveEffect =
                  resolveActiveProfileEffect(
                    parsedBundle.effectPref,
                    mergeUnlockKeys(
                      entry.unlocked_badges.map((b) => b.id),
                      unlockedEffectsByUserRef.current[uid]
                    )
                  )?.id ?? null;
              }

              return {
                ...entry,
                username:
                  hasUsername && row.username ? row.username : entry.username,
                avatar_url: hasAvatar
                  ? (row.avatar_url ?? null)
                  : entry.avatar_url,
                is_pro: hasProFields
                  ? isProfileRowPro(row as ProfileRow)
                  : entry.is_pro,
                studying_subject: liveStatus.subject,
                studying_started_at: liveStatus.startedAt,
                champion_quote: hasChampionQuote
                  ? (row.champion_quote ?? null)
                  : entry.champion_quote,
                active_effect: nextActiveEffect,
                custom_gif_url: nextCustomGifUrl,
                now_playing: hasNowPlaying
                  ? (row.now_playing ?? null)
                  : entry.now_playing,
                share_listening: hasShareListening
                  ? (row.share_listening ?? true)
                  : entry.share_listening,
              };
            })
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "study_groups" },
        (payload) => {
          const row = (payload.new || payload.old) as {
            id?: number;
            created_by?: string;
          };
          if (
            (row.id !== undefined && myGroupIdsRef.current.has(row.id)) ||
            (row.created_by && row.created_by === activeUserId)
          ) {
            scheduleDebouncedReload();
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "study_challenges" },
        (payload) => {
          const row = (payload.new || payload.old) as {
            id?: number;
            creator_id?: string;
            group_id?: number | null;
          };
          if (
            (row.id !== undefined && myChallengeIdsRef.current.has(row.id)) ||
            (row.creator_id && row.creator_id === activeUserId) ||
            (row.group_id !== undefined &&
              row.group_id !== null &&
              myGroupIdsRef.current.has(row.group_id))
          ) {
            scheduleDebouncedReload();
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "study_challenge_participants",
        },
        (payload) => {
          const row = (payload.new || payload.old) as {
            challenge_id?: number;
            user_id?: string;
          };
          if (
            (row.user_id && row.user_id === activeUserId) ||
            (row.challenge_id !== undefined &&
              myChallengeIdsRef.current.has(row.challenge_id))
          ) {
            scheduleDebouncedReload();
          }
        }
      )
      .subscribe();

    const handleEffectUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        preference?: ProfileEffectPreference;
        customGifUrl?: string | null;
        resolvedEffectId?: ProfileEffectId | null;
      }>;
      const nextPref = custom.detail?.preference;
      const hasCustomGif = Boolean(
        custom.detail && "customGifUrl" in custom.detail
      );
      const nextCustomGif = hasCustomGif
        ? (custom.detail?.customGifUrl ?? null)
        : undefined;
      const nextEffectId = custom.detail?.resolvedEffectId ?? null;
      if (nextPref) {
        setMyEffectPref(nextPref);
      }
      if (hasCustomGif) {
        setMyCustomGifUrl(nextCustomGif ?? null);
      }
      if (activeUserId) {
        const uid = activeUserId;
        setCachedProfileLookup((prev) => {
          const existing = prev[uid];
          if (!existing) return prev;
          const prevBundle = parseProfileEffectBundle(existing.profileEffect);
          return {
            ...prev,
            [uid]: {
              ...existing,
              profileEffect: encodeProfileEffectBundle(
                nextPref ?? prevBundle.effectPref,
                hasCustomGif ? (nextCustomGif ?? null) : prevBundle.customGifUrl,
                prevBundle.profileQuote ?? loadLocalProfileQuote(),
                {
                  pref: prevBundle.nameplatePref ?? loadLocalNameplatePref(),
                  resolvedId:
                    prevBundle.resolvedNameplateId ??
                    loadLocalResolvedNameplate(),
                }
              ),
            },
          };
        });
        setLeaderboard((prev) =>
          prev.map((entry) =>
            entry.is_self
              ? {
                  ...entry,
                  active_effect: nextEffectId,
                  ...(hasCustomGif
                    ? { custom_gif_url: nextCustomGif ?? null }
                    : {}),
                }
              : entry
          )
        );
      }
    };

    const handleChallengeEffectsUpdate = (event: Event) => {
      const custom = event as CustomEvent<{ effects?: ProfileEffectId[] }>;
      if (Array.isArray(custom.detail?.effects)) {
        setMyUnlockedChallengeEffects(custom.detail.effects);
      }
    };

    const handleFriendshipsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<FriendshipsUpdatedDetail>).detail;
      if (detail?.source === "notification" && activeUserId) {
        void loadFriendsData(activeUserId);
      }
    };

    window.addEventListener("profile-effect-updated", handleEffectUpdated);
    window.addEventListener(
      "challenge-effects-updated",
      handleChallengeEffectsUpdate
    );
    window.addEventListener(
      FRIENDSHIPS_UPDATED_EVENT,
      handleFriendshipsUpdated
    );

    return () => {
      clearInterval(pollInterval);
      clearInterval(livePollInterval);
      if (reloadDebounceRef.current !== null) {
        window.clearTimeout(reloadDebounceRef.current);
        reloadDebounceRef.current = null;
      }
      supabase.removeChannel(channel);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      window.removeEventListener("message", handleExtensionWindowMessage);
      window.removeEventListener(NOW_PLAYING_UPDATED_EVENT, handleLocalNowPlayingEvent);
      window.removeEventListener("profile-effect-updated", handleEffectUpdated);
      window.removeEventListener(
        "challenge-effects-updated",
        handleChallengeEffectsUpdate
      );
      window.removeEventListener(
        FRIENDSHIPS_UPDATED_EVENT,
        handleFriendshipsUpdated
      );
    };
  }, [router, loadFriendsData, refreshLiveProfiles]);

  const myAchievements = useMemo(() => {
    if (!currentUserId) return evaluateAchievements([]);
    return evaluateAchievements(
      cachedSessions.filter((s) => s.user_id === currentUserId)
    );
  }, [cachedSessions, currentUserId]);

  const myActiveEffect = useMemo(
    () =>
      resolveActiveProfileEffect(
        myEffectPref,
        mergeUnlockKeys(
          myAchievements.filter((a) => a.unlocked).map((a) => a.id),
          myUnlockedChallengeEffects
        )
      ),
    [myEffectPref, myAchievements, myUnlockedChallengeEffects]
  );

  const friendUserIds = useMemo(() => {
    const ids = new Set<string>();
    if (!currentUserId) return ids;
    for (const f of friendships) {
      if (f.status === "accepted") {
        ids.add(f.requester_id === currentUserId ? f.addressee_id : f.requester_id);
      }
    }
    return ids;
  }, [friendships, currentUserId]);

  const pendingUserIds = useMemo(() => {
    const ids = new Set<string>();
    if (!currentUserId) return ids;
    for (const f of friendships) {
      if (f.status === "pending") {
        ids.add(f.requester_id === currentUserId ? f.addressee_id : f.requester_id);
      }
    }
    return ids;
  }, [friendships, currentUserId]);

  const acceptedFriendOptions = useMemo(() => {
    if (!currentUserId) return [];
    return friendships
      .filter((f) => f.status === "accepted")
      .map((f) => {
        const otherId =
          f.requester_id === currentUserId ? f.addressee_id : f.requester_id;
        return {
          userId: otherId,
          username:
            usernamesById[otherId] ||
            cachedProfileLookup[otherId]?.username ||
            "friend",
          avatarUrl:
            avatarsById[otherId] ??
            cachedProfileLookup[otherId]?.avatarUrl ??
            null,
        };
      });
  }, [friendships, currentUserId, usernamesById, avatarsById, cachedProfileLookup]);

  const handleEquipChallengeEffect = useCallback(
    async (effectId: ProfileEffectId) => {
      if (!currentUserId) return;
      const nextBundle = {
        effectPref: effectId as ProfileEffectPreference,
        customGifUrl: myCustomGifUrl,
      };
      notifyProfileEffectBundleUpdated(nextBundle, effectId);
      setMyEffectPref(effectId);

      const encoded = encodeProfileEffectBundle(
        effectId,
        myCustomGifUrl,
        loadLocalProfileQuote(),
        {
          pref: loadLocalNameplatePref(),
          resolvedId: loadLocalResolvedNameplate(),
        }
      );
      await supabase
        .from("profiles")
        .update({ profile_effect: encoded })
        .eq("user_id", currentUserId);
      await loadFriendsData(currentUserId);
    },
    [currentUserId, myCustomGifUrl, loadFriendsData]
  );

  const selectedGroup = useMemo(
    () => myGroups.find((g) => g.id === selectedGroupId) ?? myGroups[0] ?? null,
    [myGroups, selectedGroupId]
  );

  const groupLeaderboard = useMemo(() => {
    if (!selectedGroup || !currentUserId) return [];
    const memberIds = groupMembersByGroupId[selectedGroup.id] ?? [currentUserId];
    return buildLeaderboardEntries(
      memberIds,
      cachedSessions,
      cachedProfileLookup,
      currentUserId,
      snapshotTimestamp
    );
  }, [
    selectedGroup,
    currentUserId,
    groupMembersByGroupId,
    cachedSessions,
    cachedProfileLookup,
    snapshotTimestamp,
  ]);

  const handleSaveUsername = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || isSavingUsername) return;

    const cleaned = usernameInput.trim().replace(/^@+/, "");

    if (!USERNAME_REGEX.test(cleaned)) {
      setUsernameMessage(
        "Username must be 3–24 characters using letters, numbers, or underscores."
      );
      return;
    }

    setIsSavingUsername(true);
    setUsernameMessage("");

    const { error } = await supabase.from("profiles").upsert(
      {
        user_id: currentUserId,
        username: cleaned,
        daily_goal_minutes: dailyGoalMinutes,
      },
      { onConflict: "user_id" }
    );

    setIsSavingUsername(false);

    if (error) {
      if (error.code === "23505") {
        setUsernameMessage("That username is already taken. Try another one.");
      } else {
        setUsernameMessage(`Could not save username: ${error.message}`);
      }
      return;
    }

    setHasProfileRow(true);
    setMyUsername(cleaned);
    setUsernameInput(cleaned);
    setIsEditingUsername(false);
    setUsernameMessage("");
    toast.success("Username saved!", `@${cleaned}`);
    await loadFriendsData(currentUserId);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file || !currentUserId) return;

    try {
      setIsSavingAvatar(true);
      setUsernameMessage("Uploading photo...");
      const dataUrl = await resizeAvatarFile(file);
      const storedUrl = await uploadImageDataUrlToStorage(
        currentUserId,
        "avatar",
        dataUrl
      );

      const res = hasProfileRow
        ? await supabase
            .from("profiles")
            .update({ avatar_url: storedUrl })
            .eq("user_id", currentUserId)
        : await supabase.from("profiles").insert({
            user_id: currentUserId,
            avatar_url: storedUrl,
            daily_goal_minutes: dailyGoalMinutes,
          });

      setIsSavingAvatar(false);

      if (res.error) {
        if (res.error.message.includes("avatar_url")) {
          setUsernameMessage(
            "Run `ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;` in Supabase SQL Editor first."
          );
        } else {
          setUsernameMessage(`Could not save photo: ${res.error.message}`);
        }
        return;
      }

      setHasProfileRow(true);
      setMyAvatarUrl(storedUrl);
      notifyAvatarUpdated(storedUrl);
      setUsernameMessage("");
      toast.success("Profile picture updated!");
      await loadFriendsData(currentUserId);
    } catch (err) {
      setIsSavingAvatar(false);
      setUsernameMessage(
        err instanceof Error ? err.message : "Could not process image."
      );
    } finally {
      input.value = "";
    }
  };

  const handleSearchUsers = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) return;

    const cleaned = searchQuery.trim().replace(/^@+/, "");
    if (!cleaned) {
      setSearchResults([]);
      setHasSearched(false);
      return;
    }

    setIsSearching(true);
    setHasSearched(true);

    const escaped = cleaned.replace(/[%_]/g, "\\$&");

    const fullSearch = await supabase
      .from("profiles")
      .select("user_id, username, avatar_url")
      .not("username", "is", null)
      .neq("user_id", currentUserId)
      .ilike("username", `%${escaped}%`)
      .limit(8);

    if (fullSearch.error && fullSearch.error.message.includes("avatar_url")) {
      const fallbackSearch = await supabase
        .from("profiles")
        .select("user_id, username")
        .not("username", "is", null)
        .neq("user_id", currentUserId)
        .ilike("username", `%${escaped}%`)
        .limit(8);

      setIsSearching(false);

      if (fallbackSearch.error) {
        toast.error("Could not search usernames");
        return;
      }

      setSearchResults((fallbackSearch.data || []) as ProfileRow[]);
      return;
    }

    setIsSearching(false);

    if (fullSearch.error) {
      toast.error("Could not search usernames");
      return;
    }

    setSearchResults((fullSearch.data || []) as ProfileRow[]);
  };

  const sendFriendRequest = async (targetUserId: string) => {
    if (!currentUserId) return;

    if (!myUsername) {
      toast.info(
        "Choose a @username first",
        "Set your @username above before sending friend requests."
      );
      return;
    }

    const { error } = await supabase.from("friendships").insert({
      requester_id: currentUserId,
      addressee_id: targetUserId,
      status: "pending",
    });

    if (error) {
      if (error.code === "23505") {
        toast.info("Request already exists");
      } else {
        toast.error("Could not send friend request", error.message);
      }
      return;
    }

    toast.success("Friend request sent!");
    await loadFriendsData(currentUserId);
  };

  const acceptFriendRequest = async (friendshipId: number) => {
    if (!currentUserId) return;
    const target = friendships.find((f) => f.id === friendshipId);

    const { data, error } = await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", friendshipId)
      .select("id");

    if (error || !data || data.length === 0) {
      toast.error("Could not accept friend request");
      return;
    }

    toast.success("Friend added! 🎉");
    notifyFriendshipsUpdated({
      source: "friends_page",
      action: "accepted",
      friendshipId,
      requesterId: target?.requester_id,
    });
    await loadFriendsData(currentUserId);
  };

  const removeFriendship = async (
    friendshipId: number,
    confirmMessage?: string
  ) => {
    if (!currentUserId) return;

    if (confirmMessage && !window.confirm(confirmMessage)) {
      return;
    }

    const { data, error } = await supabase
      .from("friendships")
      .delete()
      .eq("id", friendshipId)
      .select("id");

    if (error || !data || data.length === 0) {
      toast.error("Could not remove friend");
      return;
    }

    notifyFriendshipsUpdated({
      source: "friends_page",
      action: "rejected",
      friendshipId,
    });
    await loadFriendsData(currentUserId);
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || isCreatingGroup) return;

    const cleanedName = newGroupName.trim().slice(0, 40);
    if (cleanedName.length < 2) {
      toast.error("Group name must be at least 2 characters.");
      return;
    }

    setIsCreatingGroup(true);
    const inviteCode = generateInviteCode();

    const { data: createdGroup, error: createError } = await supabase
      .from("study_groups")
      .insert({
        name: cleanedName,
        invite_code: inviteCode,
        created_by: currentUserId,
      })
      .select(
        "id, name, invite_code, created_by, champion_quote, champion_quote_author_id, created_at"
      )
      .single();

    if (createError || !createdGroup) {
      setIsCreatingGroup(false);
      toast.error(
        "Could not create group",
        createError?.message || "Please try again."
      );
      return;
    }

    const { error: memberError } = await supabase
      .from("study_group_members")
      .insert({
        group_id: createdGroup.id,
        user_id: currentUserId,
      });

    setIsCreatingGroup(false);

    if (memberError) {
      toast.error("Created group, but failed to join", memberError.message);
      return;
    }

    setNewGroupName("");
    setSelectedGroupId(createdGroup.id);
    toast.success("Study group created!", `Invite code: ${createdGroup.invite_code}`);
    await loadFriendsData(currentUserId);
  };

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId || isJoiningGroup) return;

    const code = joinCodeInput.trim().toUpperCase();
    if (code.length < 4) {
      toast.error("Enter a valid group invite code.");
      return;
    }

    setIsJoiningGroup(true);

    const { data: targetGroup, error: lookupError } = await supabase
      .from("study_groups")
      .select("id, name, invite_code")
      .eq("invite_code", code)
      .maybeSingle();

    if (lookupError) {
      setIsJoiningGroup(false);
      toast.error("Could not look up invite code", lookupError.message);
      return;
    }

    if (!targetGroup) {
      setIsJoiningGroup(false);
      toast.error("Group not found", `No group matches code "${code}".`);
      return;
    }

    if (myGroups.some((g) => g.id === targetGroup.id)) {
      setIsJoiningGroup(false);
      setSelectedGroupId(targetGroup.id);
      setJoinCodeInput("");
      toast.info(`You're already in ${targetGroup.name}`);
      return;
    }

    const { error: joinError } = await supabase
      .from("study_group_members")
      .insert({
        group_id: targetGroup.id,
        user_id: currentUserId,
      });

    setIsJoiningGroup(false);

    if (joinError) {
      if (joinError.code === "23505") {
        setSelectedGroupId(targetGroup.id);
        toast.info(`You're already in ${targetGroup.name}`);
        await loadFriendsData(currentUserId);
        return;
      }
      toast.error("Could not join group", joinError.message);
      return;
    }

    setJoinCodeInput("");
    setSelectedGroupId(targetGroup.id);
    toast.success(`Joined ${targetGroup.name}! 🎉`);
    await loadFriendsData(currentUserId);
  };

  const handleLeaveOrDeleteGroup = async (group: StudyGroupRow) => {
    if (!currentUserId) return;

    const isCreator = group.created_by === currentUserId;
    const confirmed = window.confirm(
      isCreator
        ? `Delete "${group.name}" for all members?`
        : `Leave "${group.name}"?`
    );
    if (!confirmed) return;

    if (isCreator) {
      const { error } = await supabase
        .from("study_groups")
        .delete()
        .eq("id", group.id)
        .eq("created_by", currentUserId);

      if (error) {
        toast.error("Could not delete group", error.message);
        return;
      }
      toast.info(`Deleted ${group.name}`);
    } else {
      const { error } = await supabase
        .from("study_group_members")
        .delete()
        .eq("group_id", group.id)
        .eq("user_id", currentUserId);

      if (error) {
        toast.error("Could not leave group", error.message);
        return;
      }
      toast.info(`Left ${group.name}`);
    }

    await loadFriendsData(currentUserId);
  };

  const handleCopyInvite = async (
    group: StudyGroupRow,
    mode: "code" | "link"
  ) => {
    try {
      const value =
        mode === "code"
          ? group.invite_code
          : `${window.location.origin}/friends?join=${group.invite_code}`;
      await navigator.clipboard.writeText(value);
      toast.success(
        mode === "code" ? "Invite code copied!" : "Invite link copied!",
        mode === "code" ? group.invite_code : "Send it to your study mates."
      );
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  const handleSaveFriendsQuote = async (
    draftQuote: ChampionQuoteDraft
  ): Promise<boolean> => {
    if (!currentUserId || isSavingQuote) return false;
    setIsSavingQuote(true);

    const finalImageUrl = draftQuote.imageUrl
      ? await uploadImageDataUrlToStorage(
          currentUserId,
          "quote",
          draftQuote.imageUrl
        )
      : null;
    const payloadQuote = encodeDailyChampionQuote(
      draftQuote.text,
      finalImageUrl
    );
    const { error } = await supabase
      .from("profiles")
      .update({ champion_quote: payloadQuote })
      .eq("user_id", currentUserId);

    setIsSavingQuote(false);

    if (error) {
      if (error.message.includes("champion_quote") || error.code === "42703") {
        toast.error(
          "SQL setup required",
          "Run supabase-groups-setup.sql in Supabase SQL Editor first."
        );
      } else {
        toast.error("Could not save champion quote", error.message);
      }
      return false;
    }

    toast.success(
      payloadQuote
        ? "Today's champion quote updated! 👑"
        : "Champion quote & photo cleared"
    );
    await loadFriendsData(currentUserId);
    return true;
  };

  const handleSaveGroupQuote = async (
    groupId: number,
    draftQuote: ChampionQuoteDraft
  ): Promise<boolean> => {
    if (!currentUserId || isSavingQuote) return false;
    setIsSavingQuote(true);

    const finalImageUrl = draftQuote.imageUrl
      ? await uploadImageDataUrlToStorage(
          currentUserId,
          "quote",
          draftQuote.imageUrl
        )
      : null;
    const payloadQuote = encodeDailyChampionQuote(
      draftQuote.text,
      finalImageUrl
    );
    const { error } = await supabase
      .from("study_groups")
      .update({
        champion_quote: payloadQuote,
        champion_quote_author_id: payloadQuote ? currentUserId : null,
        champion_quote_updated_at: payloadQuote
          ? new Date().toISOString()
          : null,
      })
      .eq("id", groupId);

    setIsSavingQuote(false);

    if (error) {
      toast.error("Could not save group quote", error.message);
      return false;
    }

    toast.success(
      payloadQuote
        ? "Today's group quote updated! 👑"
        : "Group quote & photo cleared"
    );
    await loadFriendsData(currentUserId);
    return true;
  };

  const incomingRequests = friendships.filter(
    (f) => f.status === "pending" && f.addressee_id === currentUserId
  );

  const outgoingRequests = friendships.filter(
    (f) => f.status === "pending" && f.requester_id === currentUserId
  );

  const findRelationship = (otherUserId: string) =>
    friendships.find(
      (f) =>
        (f.requester_id === currentUserId && f.addressee_id === otherUserId) ||
        (f.addressee_id === currentUserId && f.requester_id === otherUserId)
    );

  const sortLeaderboard = (entries: LeaderboardEntry[]) =>
    [...entries].sort((a, b) => {
      if (leaderboardPeriod === "avg_rank") {
        if (a.avg_rank !== null && b.avg_rank !== null) {
          return (
            a.avg_rank - b.avg_rank ||
            b.first_place_days - a.first_place_days ||
            b.week_seconds - a.week_seconds ||
            a.username.localeCompare(b.username)
          );
        }
        if (a.avg_rank !== null) return -1;
        if (b.avg_rank !== null) return 1;
        return a.username.localeCompare(b.username);
      }

      if (leaderboardPeriod === "today") {
        return (
          b.today_seconds - a.today_seconds ||
          b.week_seconds - a.week_seconds ||
          a.username.localeCompare(b.username)
        );
      }

      return (
        b.week_seconds - a.week_seconds ||
        b.today_seconds - a.today_seconds ||
        a.username.localeCompare(b.username)
      );
    });

  const renderLeaderboardPeriodToggle = () => (
    <div className="inline-flex h-9 shrink-0 items-center rounded-xl border border-white/10 bg-[#111113] p-1">
      <button
        type="button"
        onClick={() => setLeaderboardPeriod("today")}
        className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
          leaderboardPeriod === "today"
            ? "bg-white text-black"
            : "text-white/60 hover:text-white"
        }`}
      >
        Daily
      </button>
      <button
        type="button"
        onClick={() => setLeaderboardPeriod("week")}
        className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
          leaderboardPeriod === "week"
            ? "bg-white text-black"
            : "text-white/60 hover:text-white"
        }`}
      >
        Weekly
      </button>
      <button
        type="button"
        onClick={() => setLeaderboardPeriod("avg_rank")}
        className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition sm:px-3 ${
          leaderboardPeriod === "avg_rank"
            ? "bg-white text-black"
            : "text-white/60 hover:text-white"
        }`}
      >
        Avg Rank
      </button>
    </div>
  );

  const selectedDateObj = getLocalOffsetDate(selectedDayOffset);
  const selectedDateKey = toCalendarDateKey(selectedDateObj);
  const todayDateKey = toCalendarDateKey(getLocalOffsetDate(0));
  const minDateKey = toCalendarDateKey(getLocalOffsetDate(MAX_PAST_LEADERBOARD_DAYS));
  const selectedDayShortLabel =
    selectedDayOffset === 0
      ? "Today"
      : selectedDayOffset === 1
        ? "Yesterday"
        : selectedDateObj.toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          });
  const selectedDayFullLabel =
    selectedDayOffset === 0
      ? "Today"
      : selectedDayOffset === 1
        ? `Yesterday · ${selectedDateObj.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          })}`
        : selectedDateObj.toLocaleDateString(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric",
          });
  const isViewingPastDay =
    leaderboardPeriod === "today" && selectedDayOffset > 0;

  const handlePickLeaderboardDate = (dateValue: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateValue.trim());
    if (!match) return;
    const todayNoon = getLocalOffsetDate(0);
    const pickedNoon = new Date(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]),
      12,
      0,
      0,
      0
    );
    if (Number.isNaN(pickedNoon.getTime())) return;
    const diffDays = Math.round(
      (todayNoon.getTime() - pickedNoon.getTime()) / 86_400_000
    );
    setSelectedDayOffset(
      Math.max(0, Math.min(MAX_PAST_LEADERBOARD_DAYS, diffDays))
    );
  };

  const renderLeaderboardDaySwitcher = () => (
    <div className="no-scrollbar mt-3 flex items-center justify-between gap-2 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#111113] px-3 py-2">
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() =>
            setSelectedDayOffset((prev) =>
              Math.min(MAX_PAST_LEADERBOARD_DAYS, prev + 1)
            )
          }
          disabled={selectedDayOffset >= MAX_PAST_LEADERBOARD_DAYS}
          aria-label="Previous day"
          title="Previous day"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#09090b] text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          &larr;
        </button>

        <input
          type="date"
          aria-label="Leaderboard date"
          value={selectedDateKey}
          min={minDateKey}
          max={todayDateKey}
          onChange={(e) => handlePickLeaderboardDate(e.target.value)}
          className="h-7 rounded-lg border border-white/10 bg-[#09090b] px-2 text-xs font-medium text-white outline-none transition [color-scheme:dark] focus:border-white/30"
        />

        <button
          type="button"
          onClick={() => setSelectedDayOffset((prev) => Math.max(0, prev - 1))}
          disabled={selectedDayOffset === 0}
          aria-label="Next day"
          title="Next day"
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-[#09090b] text-xs font-semibold text-white/80 transition hover:border-white/25 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          &rarr;
        </button>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedDayOffset(0)}
          className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition ${
            selectedDayOffset === 0
              ? "bg-white text-black"
              : "border border-white/10 bg-[#09090b] text-white/65 hover:text-white"
          }`}
        >
          Today
        </button>
        <button
          type="button"
          onClick={() => setSelectedDayOffset(1)}
          className={`h-7 rounded-lg px-2.5 text-xs font-semibold transition ${
            selectedDayOffset === 1
              ? "bg-white text-black"
              : "border border-white/10 bg-[#09090b] text-white/65 hover:text-white"
          }`}
        >
          Yesterday
        </button>
        {selectedDayOffset > 1 && (
          <span className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-200">
            {selectedDayShortLabel} ({selectedDayOffset}d ago)
          </span>
        )}
      </div>
    </div>
  );

  const displayedFriendsEntries = useMemo(
    () =>
      selectedDayOffset === 0
        ? leaderboard
        : applyDaySnapshotToEntries(leaderboard, cachedSessions, selectedDateKey),
    [cachedSessions, leaderboard, selectedDateKey, selectedDayOffset]
  );

  const displayedGroupEntries = useMemo(
    () =>
      selectedDayOffset === 0
        ? groupLeaderboard
        : applyDaySnapshotToEntries(
            groupLeaderboard,
            cachedSessions,
            selectedDateKey
          ),
    [cachedSessions, groupLeaderboard, selectedDateKey, selectedDayOffset]
  );

  const sortedFriendsLeaderboard = sortLeaderboard(displayedFriendsEntries);
  const maxFriendsPeriodSeconds = Math.max(
    ...sortedFriendsLeaderboard.map((entry) =>
      leaderboardPeriod === "today" ? entry.today_seconds : entry.week_seconds
    ),
    1
  );

  const friendsDailyChampion = getDailyChampion(leaderboard);
  const friendsSelectedDayChampion = getDailyChampion(displayedFriendsEntries);

  const sortedGroupLeaderboard = sortLeaderboard(displayedGroupEntries);
  const maxGroupPeriodSeconds = Math.max(
    ...sortedGroupLeaderboard.map((entry) =>
      leaderboardPeriod === "today" ? entry.today_seconds : entry.week_seconds
    ),
    1
  );
  const groupDailyChampion = getDailyChampion(groupLeaderboard);
  const groupSelectedDayChampion = getDailyChampion(displayedGroupEntries);

  const handleSendStudyNudge = async (entry: LeaderboardEntry) => {
    if (!currentUserId || sendingNudgeUserId || entry.is_self) return;
    setSendingNudgeUserId(entry.user_id);
    const activeSelfEntry = leaderboard.find((item) => item.is_self);
    const activeSelfSubject =
      activeSelfEntry &&
      activeSelfEntry.studying_subject &&
      !isLiveBreakStatus(activeSelfEntry.studying_subject)
        ? activeSelfEntry.studying_subject
        : null;
    const res = await sendStudyNudge({
      senderId: currentUserId,
      recipientId: entry.user_id,
      subject: activeSelfSubject,
    });
    setSendingNudgeUserId(null);

    if (!res.ok) {
      toast.info("Could not invite friend", res.error);
      return;
    }

    setNudgeTick((prev) => prev + 1);
    triggerHaptic("success");
    playSubtleCue("cheer");
    toast.success(
      `${STUDY_NUDGE_PRESET.emoji} Study invite sent to @${entry.username}!`,
      activeSelfSubject
        ? `Invited to study ${activeSelfSubject} together.`
        : "They'll get a live nudge to join you."
    );
  };

  const handleDuoCheerNudge = useCallback(
    async (friendId: string, friendUsername: string) => {
      if (!currentUserId) return;
      const res = await sendFriendCheer({
        senderId: currentUserId,
        recipientId: friendId,
        emoji: "🔥",
        message: "Duo reminder — let's keep our streak alive!",
      });
      if (!res.ok) {
        toast.info("Could not nudge Duo", res.error);
        return;
      }
      triggerHaptic("success");
      playSubtleCue("cheer");
      toast.success(
        `🔥 Nudged @${friendUsername}!`,
        "Duo reminder — let's keep our streak alive!"
      );
    },
    [currentUserId, toast]
  );

  const renderLeaderboardCards = (
    entries: LeaderboardEntry[],
    maxPeriodSeconds: number,
    allowRemoveFriend: boolean,
    championUserId: string | null
  ) => {
    if (entries.length === 0) {
      return (
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-8 text-center">
          <p className="text-xs text-white/55 sm:text-sm">
            No study activity yet.
          </p>
        </div>
      );
    }

    return entries.map((entry, index) => {
      const rank = index + 1;
      const rankBadgeClass =
        rank === 1
          ? "border-amber-400/35 bg-amber-400/10 text-amber-300"
          : rank === 2
            ? "border-zinc-400/30 bg-zinc-400/10 text-zinc-200"
            : rank === 3
              ? "border-orange-400/30 bg-orange-400/10 text-orange-300"
              : "border-white/10 bg-white/[0.04] text-white/55";
      const profileHref = entry.is_self
        ? "/profile"
        : entry.username && entry.username !== "student"
          ? `/profile?u=${encodeURIComponent(entry.username)}`
          : `/profile?id=${encodeURIComponent(entry.user_id)}`;
      const activeSeconds =
        leaderboardPeriod === "today"
          ? entry.today_seconds
          : entry.week_seconds;
      const progressPercent =
        leaderboardPeriod === "avg_rank"
          ? entry.avg_rank === null
            ? 0
            : entries.length <= 1
              ? 100
              : Math.max(
                  12,
                  Math.min(
                    100,
                    Math.round(
                      ((entries.length - entry.avg_rank) /
                        (entries.length - 1)) *
                        100
                    )
                  )
                )
          : activeSeconds > 0
            ? Math.max((activeSeconds / maxPeriodSeconds) * 100, 4)
            : 0;
      const activeSubjects =
        leaderboardPeriod === "today"
          ? entry.today_subjects
          : entry.week_subjects;
      const acceptedFriendRelation = !entry.is_self
        ? findRelationship(entry.user_id)
        : undefined;
      const relation = allowRemoveFriend ? acceptedFriendRelation : undefined;
      const isStudyingNow =
        !isViewingPastDay &&
        Boolean(entry.studying_subject && entry.studying_started_at);
      const isWeeklyChampion = championUserId === entry.user_id;
      const cardEffect = getProfileEffectById(entry.active_effect);
      const cardNameplateId =
        !effectsDisabled && !cardEffect ? entry.active_nameplate : null;
      const nameplateBorderClass = getNameplateBorderClass(cardNameplateId);
      const visibleEntryNowPlaying = !isViewingPastDay
        ? resolveVisibleNowPlaying(entry.now_playing, entry.share_listening)
        : null;
      const musicFallbackSource =
        !effectsDisabled &&
        !cardEffect &&
        !cardNameplateId &&
        entry.is_pro &&
        visibleEntryNowPlaying
          ? visibleEntryNowPlaying.source
          : null;
      const musicBorderClass = getMusicNameplateBorderClass(musicFallbackSource);

      return (
        <div
          key={entry.user_id}
          className={`relative overflow-hidden rounded-2xl border ${
            !effectsDisabled && cardEffect
              ? `${cardEffect.borderClass} ${
                  entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                }`
              : nameplateBorderClass
                ? `${nameplateBorderClass} ${
                    entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                  }`
                : musicBorderClass
                  ? `${musicBorderClass} ${
                      entry.is_self ? "bg-[#151518]" : "bg-[#111113]"
                    }`
                  : entry.is_self
                    ? "border-white/25 bg-[#151518]"
                    : "border-white/[0.08] bg-[#111113]"
          }`}
        >
          <ProfileEffectOverlay effectId={entry.active_effect} />
          {!cardEffect && cardNameplateId ? (
            <NameplateEffect effectId={cardNameplateId} variant="card" />
          ) : !cardEffect ? (
            <MusicNameplateEffect source={musicFallbackSource} variant="card" />
          ) : null}

          <div className="relative z-10 p-4 sm:p-5">
            {/* Top Row: Identity + Desktop Stats + Actions */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <span
                      className={`inline-flex h-7 min-w-8 shrink-0 items-center justify-center rounded-lg border px-1.5 font-mono text-xs font-bold tabular-nums ${rankBadgeClass}`}
                    >
                      #{rank}
                    </span>

                    <Link href={profileHref} className="shrink-0">
                      <UserAvatar
                        avatarUrl={entry.avatar_url}
                        name={entry.username}
                        size="sm"
                        effectId={entry.active_effect}
                      />
                    </Link>

                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <Link
                        href={profileHref}
                        className="truncate font-mono text-sm font-bold text-white transition hover:underline sm:text-base"
                      >
                        @{entry.username}
                      </Link>
                      {entry.is_pro && <ProBadge size="xs" />}
                      {(() => {
                        const badge = formatCountryBadge(entry.country_code);
                        if (!badge) return null;
                        return (
                          <span
                            title={badge.name}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/75"
                          >
                            <span aria-hidden="true">{badge.flag}</span>
                            <span>{badge.name}</span>
                          </span>
                        );
                      })()}
                      {entry.is_self && (
                        <span className="shrink-0 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-semibold text-white/90">
                          You
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                    {!entry.is_self && acceptedFriendRelation && (() => {
                      const cooldownMin =
                        nudgeTick >= 0
                          ? getStudyNudgeCooldownRemainingMin(entry.user_id)
                          : 0;
                      const isSendingThis = sendingNudgeUserId === entry.user_id;
                      return (
                        <button
                          type="button"
                          aria-label={`Invite @${entry.username} to study with you`}
                          title="Study With Me invite"
                          disabled={Boolean(sendingNudgeUserId) || cooldownMin > 0}
                          onClick={() => void handleSendStudyNudge(entry)}
                          className={`inline-flex h-7 items-center justify-center gap-1 rounded-lg border px-2 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
                            cooldownMin > 0
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                              : "border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400/55 hover:bg-emerald-500/25"
                          }`}
                        >
                          <span>{STUDY_NUDGE_PRESET.emoji}</span>
                          {isSendingThis ? (
                            <span>...</span>
                          ) : cooldownMin > 0 ? (
                            <span>{cooldownMin}m</span>
                          ) : null}
                        </button>
                      );
                    })()}
                    <Link
                      href={profileHref}
                      className="inline-flex h-7 items-center rounded-lg border border-white/12 bg-white/[0.03] px-2.5 text-[11px] font-medium text-white/80 transition hover:border-white/25 hover:text-white"
                    >
                      Profile
                    </Link>
                    {relation && (
                      <button
                        type="button"
                        aria-label={`Remove @${entry.username}`}
                        title="Remove friend"
                        onClick={() =>
                          removeFriendship(
                            relation.id,
                            `Remove @${entry.username} from your friends?`
                          )
                        }
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 text-xs text-white/45 transition hover:border-red-500/30 hover:text-red-400"
                      >
                        ✕
                      </button>
                    )}
                  </div>
                </div>

                {(isWeeklyChampion ||
                  entry.first_place_days > 0 ||
                  entry.current_streak > 0 ||
                  (!effectsDisabled && Boolean(cardEffect)) ||
                  (isStudyingNow && Boolean(entry.studying_started_at)) ||
                  (!isViewingPastDay &&
                    resolveVisibleNowPlaying(
                      entry.now_playing,
                      entry.share_listening
                    ) !== null)) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-1.5 sm:pl-[92px]">
                    {isWeeklyChampion && (
                      <span className="rounded-full border border-amber-400/35 bg-amber-400/12 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                        {isViewingPastDay
                          ? `Top · ${selectedDayShortLabel}`
                          : "Top Today"}
                      </span>
                    )}
                    {entry.first_place_days > 0 && (
                      <span
                        title={`Finished #1 on ${entry.first_place_days} ${entry.first_place_days === 1 ? "day" : "days"}`}
                        className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-200 tabular-nums"
                      >
                        👑 {entry.first_place_days}d #1
                      </span>
                    )}
                    {entry.current_streak > 0 && (
                      <span className="rounded-full border border-white/12 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-white/75 tabular-nums">
                        {entry.current_streak}d streak
                      </span>
                    )}
                    <ProfileEffectPill effectId={entry.active_effect} />
                    {isStudyingNow &&
                      entry.studying_started_at &&
                      (isLiveBreakStatus(entry.studying_subject) ? (() => {
                        const brk = parseLiveBreakStatus(entry.studying_subject);
                        return (
                        <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-blue-500/35 bg-blue-500/12 px-2 py-0.5 text-[11px] text-blue-300 tabular-nums">
                          <span className="relative flex h-1.5 w-1.5 shrink-0">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-blue-400 opacity-75" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-blue-400" />
                          </span>
                          <span className="truncate">
                            {brk.emoji} <strong>{brk.label}</strong> ·{" "}
                            <LiveElapsedText
                              startedAtIso={entry.studying_started_at}
                            />
                          </span>
                        </div>
                        );
                      })() : (
                        <div className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300 tabular-nums">
                          <span className="relative flex h-1.5 w-1.5 shrink-0">
                            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                            <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          </span>
                          <span className="truncate">
                            Studying <strong>{entry.studying_subject}</strong> ·{" "}
                            <LiveElapsedText
                              startedAtIso={entry.studying_started_at}
                            />
                          </span>
                        </div>
                      ))}
                    {!isViewingPastDay && (
                      <NowPlayingPill
                        nowPlaying={entry.now_playing}
                        shareListening={entry.share_listening}
                        compact
                      />
                    )}
                  </div>
                )}
              </div>

            {/* Symmetrical 3-up Grid on Mobile, Compact Row on Desktop */}
            <div className="flex items-center gap-2.5">
              <div className="grid flex-1 grid-cols-3 gap-1.5 sm:flex sm:flex-none sm:gap-2">
                <div
                  className={`rounded-xl border px-2.5 py-1.5 text-left sm:min-w-22 sm:px-3 sm:text-right ${
                    leaderboardPeriod === "today"
                      ? "border-white/20 bg-white/[0.08]"
                      : "border-white/[0.07] bg-[#09090b]"
                  }`}
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                    {isViewingPastDay ? selectedDayShortLabel : "Today"}
                  </p>
                  <p className="font-mono text-xs font-bold tabular-nums sm:text-base">
                    {formatDuration(entry.today_seconds)}
                  </p>
                </div>

                <div
                  className={`rounded-xl border px-2.5 py-1.5 text-left sm:min-w-22 sm:px-3 sm:text-right ${
                    leaderboardPeriod === "week"
                      ? "border-white/20 bg-white/[0.08]"
                      : "border-white/[0.07] bg-[#09090b]"
                  }`}
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                    This week
                  </p>
                  <p className="font-mono text-xs font-bold tabular-nums sm:text-base">
                    {formatDuration(entry.week_seconds)}
                  </p>
                </div>

                <div
                  title={
                    entry.avg_rank !== null
                      ? `Average daily rank across ${entry.ranked_days} active ${entry.ranked_days === 1 ? "day" : "days"} · ${entry.first_place_days}d at #1`
                      : "No ranked study days yet"
                  }
                  className={`rounded-xl border px-2.5 py-1.5 text-left sm:min-w-20 sm:px-3 sm:text-right ${
                    leaderboardPeriod === "avg_rank"
                      ? "border-white/20 bg-white/[0.08]"
                      : "border-white/[0.07] bg-[#09090b]"
                  }`}
                >
                  <p className="text-[10px] font-medium uppercase tracking-wide text-white/45">
                    Avg Rank
                  </p>
                  <p className="font-mono text-xs font-bold tabular-nums sm:text-base">
                    {entry.avg_rank !== null ? `#${entry.avg_rank.toFixed(1)}` : "—"}
                  </p>
                </div>
              </div>

              {!entry.is_self && acceptedFriendRelation && (() => {
                const cooldownMin =
                  nudgeTick >= 0
                    ? getStudyNudgeCooldownRemainingMin(entry.user_id)
                    : 0;
                const isSendingThis = sendingNudgeUserId === entry.user_id;
                return (
                  <button
                    type="button"
                    disabled={Boolean(sendingNudgeUserId) || cooldownMin > 0}
                    onClick={() => void handleSendStudyNudge(entry)}
                    className={`hidden h-8 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:inline-flex ${
                      cooldownMin > 0
                        ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                        : "border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:border-emerald-400/55 hover:bg-emerald-500/25"
                    }`}
                  >
                    <span>{STUDY_NUDGE_PRESET.emoji}</span>
                    <span>
                      {isSendingThis
                        ? "Sending..."
                        : cooldownMin > 0
                          ? `Sent (${cooldownMin}m)`
                          : "Study With Me"}
                    </span>
                  </button>
                );
              })()}

              <Link
                href={profileHref}
                className="hidden h-8 shrink-0 rounded-lg border border-white/12 bg-white/[0.03] px-2.5 text-xs font-medium text-white/80 transition hover:border-white/25 hover:text-white sm:inline-flex sm:items-center"
              >
                Profile
              </Link>

              {relation && (
                <button
                  onClick={() =>
                    removeFriendship(
                      relation.id,
                      `Remove @${entry.username} from your friends?`
                    )
                  }
                  className="hidden h-8 shrink-0 rounded-lg border border-white/10 px-2.5 text-xs text-white/45 transition hover:border-red-500/30 hover:text-red-400 sm:inline-flex sm:items-center"
                >
                  Remove
                </button>
              )}
            </div>
          </div>

          {/* Progress bar */}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.08]">
            <div
              className="h-full rounded-full bg-white transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          {/* Subjects studied / Rank breakdown */}
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {leaderboardPeriod === "avg_rank" && (
              <>
                <span className="rounded-lg border border-amber-400/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200 tabular-nums">
                  👑 {entry.first_place_days}{" "}
                  {entry.first_place_days === 1 ? "day" : "days"} at #1
                </span>
                <span className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-0.5 text-[11px] text-white/70 tabular-nums">
                  Ranked across {entry.ranked_days}d
                </span>
              </>
            )}
            {activeSubjects.length === 0 ? (
              leaderboardPeriod !== "avg_rank" && (
                <span className="text-[11px] text-white/35">
                  {leaderboardPeriod === "today"
                    ? isViewingPastDay
                      ? `No sessions logged on ${selectedDayShortLabel}`
                      : "No sessions logged today"
                    : "No sessions logged this week"}
                </span>
              )
            ) : (
              activeSubjects.map((item) => (
                <span
                  key={item.subject}
                  className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-0.5 text-[11px] text-white/75 tabular-nums"
                >
                  {item.subject} ·{" "}
                  <span className="font-semibold text-white">
                    {formatDuration(item.seconds)}
                  </span>
                </span>
              ))
            )}
          </div>
          </div>
        </div>
      );
    });
  };

  if (isLoading) {
    return <FriendsSkeleton />;
  }

  if (setupRequired) {
    return (
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-bold sm:text-3xl">Friends &amp; Groups</h1>
        <div className="mt-5 rounded-2xl border border-orange-500/30 bg-orange-500/10 p-5">
          <h2 className="text-base font-semibold text-orange-300">
            One-time Supabase SQL setup required
          </h2>
          <p className="mt-2 text-xs leading-relaxed text-white/80 sm:text-sm">
            Open your <strong>Supabase Dashboard → SQL Editor</strong>, paste
            the contents of <code>supabase-friends-setup.sql</code>, and click{" "}
            <strong>Run</strong>. Then refresh this page.
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl overflow-x-clip px-3.5 py-3.5 sm:px-6 sm:py-10">
      {/* HEADER + FRIENDS / GROUPS SWITCHER */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight sm:text-3xl sm:font-bold">
              Friends &amp; Groups
            </h1>
            <p className="mt-0.5 hidden text-xs text-white/55 sm:block sm:text-sm">
              Study together, compete in groups, and claim the #1 Champion Quote.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={effectsDisabled}
            onClick={() => notifyEffectsDisabledUpdated(!effectsDisabled)}
            title="Toggle distraction-free mode (hide all profile effects and banner GIFs)"
            className={`inline-flex h-7 shrink-0 items-center rounded-full border px-2.5 text-[11px] font-medium transition sm:hidden ${
              effectsDisabled
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-white/[0.08] bg-[#111114] text-white/70 hover:border-white/25 hover:text-white"
            }`}
          >
            <span>{effectsDisabled ? "Effects Off" : "Effects On"}</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={effectsDisabled}
            onClick={() => notifyEffectsDisabledUpdated(!effectsDisabled)}
            title="Toggle distraction-free mode (hide all profile effects and banner GIFs)"
            className={`hidden h-9 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition sm:inline-flex ${
              effectsDisabled
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-white/10 bg-[#111113] text-white/75 hover:border-white/25 hover:text-white"
            }`}
          >
            <span>{effectsDisabled ? "Effects Off" : "Effects On"}</span>
          </button>

          <div
            data-tour="friends-social"
            className="grid h-8 w-full shrink-0 grid-cols-5 items-center rounded-xl border border-white/[0.06] bg-[#111114] p-0.5 sm:inline-flex sm:h-9 sm:w-auto sm:border-white/10 sm:bg-[#111113] sm:p-1"
          >
            <button
              type="button"
              onClick={() => setActiveTab("friends")}
              className={`h-7 whitespace-nowrap rounded-[10px] px-1.5 text-center text-[10.5px] font-semibold transition sm:rounded-lg sm:px-3.5 sm:text-xs ${
                activeTab === "friends"
                  ? "bg-white/[0.12] text-white sm:bg-white sm:text-black"
                  : "text-white/50 hover:text-white sm:text-white/60"
              }`}
            >
              Friends
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("groups")}
              className={`h-7 whitespace-nowrap rounded-[10px] px-1.5 text-center text-[10.5px] font-semibold transition sm:rounded-lg sm:px-3.5 sm:text-xs ${
                activeTab === "groups"
                  ? "bg-white/[0.12] text-white sm:bg-white sm:text-black"
                  : "text-white/50 hover:text-white sm:text-white/60"
              }`}
            >
              Groups{myGroups.length > 0 ? ` (${myGroups.length})` : ""}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("courses")}
              className={`h-7 whitespace-nowrap rounded-[10px] px-1.5 text-center text-[10.5px] font-semibold transition sm:rounded-lg sm:px-3.5 sm:text-xs ${
                activeTab === "courses"
                  ? "bg-white/[0.12] text-white sm:bg-white sm:text-black"
                  : "text-white/50 hover:text-white sm:text-white/60"
              }`}
            >
              Courses
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("rooms")}
              className={`h-7 whitespace-nowrap rounded-[10px] px-1.5 text-center text-[10.5px] font-semibold transition sm:rounded-lg sm:px-3.5 sm:text-xs ${
                activeTab === "rooms"
                  ? "bg-white/[0.12] text-white sm:bg-white sm:text-black"
                  : "text-white/50 hover:text-white sm:text-white/60"
              }`}
            >
              Rooms
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("global")}
              className={`h-7 whitespace-nowrap rounded-[10px] px-1.5 text-center text-[10.5px] font-semibold transition sm:rounded-lg sm:px-3.5 sm:text-xs ${
                activeTab === "global"
                  ? "bg-white/[0.12] text-white sm:bg-white sm:text-black"
                  : "text-white/50 hover:text-white sm:text-white/60"
              }`}
            >
              Global<span className="hidden sm:inline"> Rank</span>
            </button>
          </div>
        </div>
      </div>

      {activeTab === "friends" ? (
        <>
          {/* YOUR PROFILE & USERNAME CARD */}
          <section
            className={`relative mt-3.5 overflow-hidden rounded-2xl border bg-[#111114]/95 sm:mt-7 ${
              !effectsDisabled && myActiveEffect
                ? myActiveEffect.borderClass
                : "border-white/[0.06]"
            }`}
          >
            <ProfileEffectOverlay effectId={myActiveEffect?.id ?? null} />

            <div className="relative z-10 p-3.5 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
              <div className="flex items-center gap-3">
                <UserAvatar
                  avatarUrl={myAvatarUrl}
                  name={myUsername || "you"}
                  size="md"
                  effectId={myActiveEffect?.id ?? null}
                />

                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-[11px] font-medium text-white/45">
                      Your profile
                    </p>
                    <ProfileEffectPill effectId={myActiveEffect?.id ?? null} />
                  </div>
                  {myUsername && !isEditingUsername ? (
                    <Link
                      href="/profile"
                      className="font-mono text-sm font-bold text-white transition hover:underline sm:text-lg"
                    >
                      @{myUsername}
                    </Link>
                  ) : (
                    <p className="text-xs text-white/65">
                      Choose a unique @username so friends can find you.
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:flex-wrap sm:gap-2">
                <input
                  id={avatarInputId}
                  type="file"
                  accept="image/*"
                  disabled={isSavingAvatar}
                  onChange={handleAvatarUpload}
                  className="sr-only"
                />

                <Link
                  href="/profile"
                  className="inline-flex h-8 items-center justify-center rounded-full bg-white px-3 text-[11px] font-semibold text-black transition hover:bg-white/90 sm:h-9 sm:rounded-xl sm:px-3.5 sm:text-xs"
                >
                  <span className="sm:hidden">Profile</span>
                  <span className="hidden sm:inline">View Profile</span>
                </Link>

                <button
                  type="button"
                  onClick={() => setIsEffectPickerOpen(true)}
                  className="inline-flex h-8 items-center justify-center rounded-full border border-white/[0.1] bg-[#09090b]/80 px-3 text-[11px] font-medium text-white/85 transition hover:border-white/30 hover:bg-white/5 sm:h-9 sm:rounded-xl sm:text-xs"
                >
                  <span className="sm:hidden">Style</span>
                  <span className="hidden sm:inline">Customize Profile</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowMoreProfileActions((prev) => !prev)}
                  aria-expanded={showMoreProfileActions}
                  aria-label="More profile options"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/[0.1] bg-[#09090b]/80 text-xs text-white/70 transition hover:text-white sm:hidden"
                >
                  •••
                </button>

                <label
                  htmlFor={avatarInputId}
                  className={`hidden h-9 cursor-pointer items-center justify-center rounded-xl border border-white/15 px-3 text-xs font-medium transition hover:bg-white/5 sm:inline-flex ${
                    isSavingAvatar ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  {isSavingAvatar
                    ? "Uploading..."
                    : myAvatarUrl
                      ? "Change photo"
                      : "Add photo"}
                </label>

                {myUsername && !isEditingUsername && (
                  <button
                    type="button"
                    onClick={() => {
                      setUsernameInput(myUsername);
                      setUsernameMessage("");
                      setIsEditingUsername(true);
                    }}
                    className="hidden h-9 items-center justify-center rounded-xl border border-white/15 px-3 text-xs font-medium transition hover:bg-white/5 sm:inline-flex"
                  >
                    Edit @username
                  </button>
                )}
              </div>
            </div>

            {showMoreProfileActions && (
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-white/[0.06] pt-2.5 sm:hidden">
                <label
                  htmlFor={avatarInputId}
                  className={`inline-flex h-8 cursor-pointer items-center justify-center rounded-xl border border-white/[0.1] bg-[#09090b]/60 px-3 text-[11px] font-medium text-white/85 ${
                    isSavingAvatar ? "pointer-events-none opacity-50" : ""
                  }`}
                >
                  {isSavingAvatar
                    ? "Uploading..."
                    : myAvatarUrl
                      ? "Change photo"
                      : "Add photo"}
                </label>
                {myUsername && !isEditingUsername && (
                  <button
                    type="button"
                    onClick={() => {
                      setUsernameInput(myUsername);
                      setUsernameMessage("");
                      setIsEditingUsername(true);
                      setShowMoreProfileActions(false);
                    }}
                    className="inline-flex h-8 items-center justify-center rounded-xl border border-white/[0.1] bg-[#09090b]/60 px-3 text-[11px] font-medium text-white/85"
                  >
                    Edit @username
                  </button>
                )}
              </div>
            )}

            {(!myUsername || isEditingUsername) && (
              <form
                onSubmit={handleSaveUsername}
                className="mt-3.5 flex flex-col gap-2.5 sm:flex-row"
              >
                <div className="relative flex-1">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-white/40">
                    @
                  </span>
                  <input
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="your_username"
                    maxLength={24}
                    className="h-10 w-full rounded-xl border border-white/10 bg-[#09090b] pl-8 pr-3.5 text-sm outline-none"
                  />
                </div>

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={isSavingUsername}
                    className="h-10 flex-1 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50 sm:flex-none sm:text-sm"
                  >
                    {isSavingUsername ? "Saving..." : "Save"}
                  </button>

                  {myUsername && isEditingUsername && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditingUsername(false);
                        setUsernameMessage("");
                      }}
                      className="h-10 rounded-xl border border-white/10 px-3.5 text-xs text-white/70 hover:text-white"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            )}

            {usernameMessage && (
              <p className="mt-2.5 text-xs text-white/70">{usernameMessage}</p>
            )}
            </div>
          </section>

          {/* INCOMING & OUTGOING REQUESTS */}
          {(incomingRequests.length > 0 || outgoingRequests.length > 0) && (
            <section className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 md:grid-cols-2">
              {incomingRequests.length > 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
                  <h2 className="text-sm font-semibold sm:text-base">
                    Friend requests ({incomingRequests.length})
                  </h2>

                  <div className="mt-3 space-y-2.5">
                    {incomingRequests.map((req) => {
                      const senderName =
                        usernamesById[req.requester_id] || "student";

                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              avatarUrl={avatarsById[req.requester_id]}
                              name={senderName}
                              size="xs"
                            />
                            <span className="truncate font-mono text-xs font-medium sm:text-sm">
                              @{senderName}
                            </span>
                          </div>

                          <div className="flex shrink-0 gap-1.5">
                            <button
                              onClick={() => acceptFriendRequest(req.id)}
                              className="h-8 rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                            >
                              Accept
                            </button>

                            <button
                              onClick={() => removeFriendship(req.id)}
                              className="h-8 rounded-lg border border-white/10 px-2.5 text-xs text-white/60 transition hover:text-white"
                            >
                              Decline
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {outgoingRequests.length > 0 && (
                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
                  <h2 className="text-sm font-semibold sm:text-base">
                    Sent requests ({outgoingRequests.length})
                  </h2>

                  <div className="mt-3 space-y-2.5">
                    {outgoingRequests.map((req) => {
                      const recipientName =
                        usernamesById[req.addressee_id] || "student";

                      return (
                        <div
                          key={req.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <UserAvatar
                              avatarUrl={avatarsById[req.addressee_id]}
                              name={recipientName}
                              size="xs"
                            />
                            <span className="truncate font-mono text-xs text-white/80 sm:text-sm">
                              @{recipientName}
                            </span>
                          </div>

                          <button
                            onClick={() => removeFriendship(req.id)}
                            className="h-8 shrink-0 rounded-lg border border-white/10 px-3 text-xs text-white/60 transition hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* FIND FRIENDS BY USERNAME */}
          <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:mt-6 sm:p-5">
            <h2 className="text-sm font-semibold sm:text-base">Add a friend</h2>

            <form onSubmit={handleSearchUsers} className="mt-3 flex gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search @username..."
                className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
              />

              <button
                type="submit"
                disabled={isSearching}
                className="h-10 shrink-0 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50 sm:text-sm"
              >
                {isSearching ? "..." : "Search"}
              </button>
            </form>

            {hasSearched && (
              <div className="mt-3 space-y-2">
                {searchResults.length === 0 ? (
                  <p className="py-1.5 text-xs text-white/50">
                    No users found matching that username.
                  </p>
                ) : (
                  searchResults.map((profile) => {
                    const relation = findRelationship(profile.user_id);

                    return (
                      <div
                        key={profile.user_id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5"
                      >
                        <Link
                          href={
                            profile.username
                              ? `/profile?u=${encodeURIComponent(profile.username)}`
                              : `/profile?id=${encodeURIComponent(profile.user_id)}`
                          }
                          className="flex min-w-0 items-center gap-2.5 transition hover:opacity-90"
                        >
                          <UserAvatar
                            avatarUrl={profile.avatar_url}
                            name={profile.username}
                            size="xs"
                          />
                          <span className="truncate font-mono text-xs font-medium hover:underline sm:text-sm">
                            @{profile.username}
                          </span>
                        </Link>

                        {!relation ? (
                          <button
                            onClick={() => sendFriendRequest(profile.user_id)}
                            className="h-8 shrink-0 rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                          >
                            Add Friend
                          </button>
                        ) : relation.status === "accepted" ? (
                          <span className="shrink-0 text-xs font-medium text-emerald-400">
                            Friends ✓
                          </span>
                        ) : relation.requester_id === currentUserId ? (
                          <span className="shrink-0 text-xs text-white/45">
                            Sent
                          </span>
                        ) : (
                          <button
                            onClick={() => acceptFriendRequest(relation.id)}
                            className="h-8 shrink-0 rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                          >
                            Accept
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </section>

          {/* FRIENDS #1 DAILY CHAMPION QUOTE */}
          <section
            id="champion-quote"
            className={`mt-5 scroll-mt-24 rounded-2xl transition-all duration-500 sm:mt-6 ${
              quoteSpotlightActive
                ? "ring-2 ring-amber-400/75 shadow-[0_0_40px_-8px_rgba(251,191,36,0.45)]"
                : ""
            }`}
          >
            <ChampionQuoteBanner
              scopeLabel="Friends #1 Today"
              champion={
                friendsDailyChampion
                  ? (() => {
                      const parsedQuote = parseDailyChampionQuote(
                        friendsDailyChampion.champion_quote
                      );
                      return {
                        username: friendsDailyChampion.username,
                        avatarUrl: friendsDailyChampion.avatar_url,
                        effectId: friendsDailyChampion.active_effect,
                        isSelf: friendsDailyChampion.is_self,
                        scoreLabel: formatDuration(
                          friendsDailyChampion.today_seconds
                        ),
                        quote: parsedQuote.text,
                        imageUrl: parsedQuote.imageUrl,
                      };
                    })()
                  : null
              }
              onSaveQuote={handleSaveFriendsQuote}
              isSaving={isSavingQuote}
            />
          </section>

          {/* FRIEND CHALLENGES */}
          {currentUserId && (
            <div className="mt-5 sm:mt-6">
              <ChallengesPanel
                scope="friend"
                currentUserId={currentUserId}
                acceptedFriends={acceptedFriendOptions}
                profileLookup={cachedProfileLookup}
                sessions={cachedSessions}
                challenges={challenges}
                participants={challengeParticipants}
                setupRequired={challengesSetupRequired}
                unlockedChallengeEffects={myUnlockedChallengeEffects}
                onRefresh={() => loadFriendsData(currentUserId)}
                onUnlockedEffectsChange={(nextEffects) =>
                  setMyUnlockedChallengeEffects(nextEffects)
                }
                onEquipEffect={handleEquipChallengeEffect}
              />
            </div>
          )}

          {/* DUO ACCOUNTABILITY STREAKS */}
          {currentUserId && (
            <StudyDuosCard
              currentUserId={currentUserId}
              friends={acceptedFriendOptions.map((f) => ({
                user_id: f.userId,
                username: f.username,
                avatar_url: f.avatarUrl,
              }))}
              sessions={cachedSessions}
              onCheerNudge={handleDuoCheerNudge}
            />
          )}

          {/* WEEKLY ACCOUNTABILITY PLEDGE */}
          {currentUserId && (
            <WeeklyPledgeCard
              userId={currentUserId}
              myWeekSeconds={
                leaderboard.find((e) => e.is_self)?.week_seconds ?? 0
              }
            />
          )}

          {/* FRIENDS DAILY, WEEKLY & AVG RANK LEADERBOARD */}
          <section className="mt-6 sm:mt-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold sm:text-lg">
                  {leaderboardPeriod === "today"
                    ? "Daily Leaderboard"
                    : leaderboardPeriod === "week"
                      ? "Weekly Leaderboard"
                      : "Average Rank Leaderboard"}
                </h2>
                <p className="mt-0.5 text-xs text-white/45">
                  {leaderboardPeriod === "today"
                    ? isViewingPastDay
                      ? `Ranked by study time · ${selectedDayFullLabel}`
                      : "Ranked by study time today"
                    : leaderboardPeriod === "week"
                      ? "Resets Monday · Ranked by weekly hours"
                      : "Ranked by best average daily rank & #1 days"}
                </p>
              </div>

              {renderLeaderboardPeriodToggle()}
            </div>

            {leaderboardPeriod === "today" && renderLeaderboardDaySwitcher()}

            <div className="mt-3.5 space-y-3">
              {renderLeaderboardCards(
                sortedFriendsLeaderboard,
                maxFriendsPeriodSeconds,
                true,
                friendsSelectedDayChampion?.user_id ?? null
              )}
            </div>

            {sortedFriendsLeaderboard.length === 1 && (
              <p className="mt-4 text-center text-xs text-white/45">
                Search for a friend&apos;s @username above to add them to your
                leaderboard!
              </p>
            )}
          </section>
        </>
      ) : activeTab === "courses" ? (
        currentUserId ? (
          <CourseHubPanel
            userId={currentUserId}
            isAdmin={isCurrentUserAdmin}
            friendUserIds={friendUserIds}
            pendingUserIds={pendingUserIds}
            onSendFriendRequest={async (targetUserId) => {
              await sendFriendRequest(targetUserId);
            }}
          />
        ) : null
      ) : activeTab === "rooms" ? (
        <StudyRoomsPanel
          currentUserId={currentUserId}
          initialRoomCode={initialRoomCode}
        />
      ) : activeTab === "global" ? (
        <GlobalDailyLeaderboard
          currentUserId={currentUserId}
          friendUserIds={friendUserIds}
          pendingUserIds={pendingUserIds}
          onSendFriendRequest={async (targetUserId) => {
            await sendFriendRequest(targetUserId);
          }}
        />
      ) : (
        /* STUDY GROUPS TAB */
        <section className="mt-5 space-y-5 sm:mt-7">
          {groupsSetupRequired ? (
            <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 p-5">
              <h2 className="text-base font-semibold text-orange-300">
                One-time Groups SQL setup required
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-white/80 sm:text-sm">
                Open your <strong>Supabase Dashboard → SQL Editor</strong>,
                paste <code>supabase-groups-setup.sql</code>, and click{" "}
                <strong>Run</strong>. Then refresh this page.
              </p>
            </div>
          ) : (
            <>
              {/* CREATE OR JOIN GROUP CARDS */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <form
                  onSubmit={handleCreateGroup}
                  className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
                >
                  <h2 className="text-sm font-semibold sm:text-base">
                    Create a Study Group
                  </h2>
                  <p className="mt-0.5 text-xs text-white/50">
                    Start a group for your class, friends, or exam squad.
                  </p>

                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newGroupName}
                      onChange={(e) => setNewGroupName(e.target.value)}
                      maxLength={40}
                      placeholder="e.g. Med School 2026"
                      className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
                    />

                    <button
                      type="submit"
                      disabled={isCreatingGroup}
                      className="h-10 shrink-0 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50 sm:text-sm"
                    >
                      {isCreatingGroup ? "..." : "Create"}
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={handleJoinGroup}
                  className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
                >
                  <h2 className="text-sm font-semibold sm:text-base">
                    Join by Invite Code
                  </h2>
                  <p className="mt-0.5 text-xs text-white/50">
                    Enter a 6-character code shared by a group member.
                  </p>

                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={joinCodeInput}
                      onChange={(e) =>
                        setJoinCodeInput(e.target.value.toUpperCase())
                      }
                      maxLength={8}
                      placeholder="e.g. K7P2MW"
                      className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 font-mono text-sm uppercase tracking-wider outline-none focus:border-white/25"
                    />

                    <button
                      type="submit"
                      disabled={isJoiningGroup}
                      className="h-10 shrink-0 rounded-xl border border-white/20 bg-white/[0.06] px-4 text-xs font-semibold text-white transition hover:bg-white/10 disabled:opacity-50 sm:text-sm"
                    >
                      {isJoiningGroup ? "..." : "Join"}
                    </button>
                  </div>
                </form>
              </div>

              {myGroups.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-8 text-center">
                  <p className="text-sm font-medium text-white/80">
                    You haven&apos;t joined any study groups yet.
                  </p>
                  <p className="mt-1 text-xs text-white/50">
                    Create a group above or enter a friend&apos;s invite code to
                    join one.
                  </p>
                </div>
              ) : (
                selectedGroup && (
                  <>
                    {/* GROUP SELECTOR PILLS */}
                    <div className="flex flex-wrap items-center gap-2">
                      {myGroups.map((group) => {
                        const isSelected = group.id === selectedGroup.id;
                        const memberCount =
                          groupMembersByGroupId[group.id]?.length ?? 1;

                        return (
                          <button
                            key={group.id}
                            type="button"
                            onClick={() => setSelectedGroupId(group.id)}
                            className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3.5 text-xs font-semibold transition ${
                              isSelected
                                ? "border-white/30 bg-white text-black"
                                : "border-white/10 bg-[#111113] text-white/75 hover:border-white/25 hover:text-white"
                            }`}
                          >
                            <span className="max-w-[160px] truncate">
                              {group.name}
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] tabular-nums ${
                                isSelected
                                  ? "bg-black/10 text-black/80"
                                  : "bg-white/[0.06] text-white/55"
                              }`}
                            >
                              {memberCount}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* SELECTED GROUP HEADER CARD */}
                    <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="text-lg font-bold tracking-tight sm:text-xl">
                              {selectedGroup.name}
                            </h2>
                            <span className="rounded-full border border-white/10 bg-[#09090b] px-2.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-emerald-300">
                              Code: {selectedGroup.invite_code}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-white/50">
                            {groupMembersByGroupId[selectedGroup.id]?.length ??
                              1}{" "}
                            {(groupMembersByGroupId[selectedGroup.id]?.length ??
                              1) === 1
                              ? "member"
                              : "members"}{" "}
                            · Ranked by study time
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyInvite(selectedGroup, "code")
                            }
                            className="h-8 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/85 transition hover:border-white/30"
                          >
                            Copy Code
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleCopyInvite(selectedGroup, "link")
                            }
                            className="h-8 rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/85 transition hover:border-white/30"
                          >
                            Copy Link
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              handleLeaveOrDeleteGroup(selectedGroup)
                            }
                            className="h-8 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20"
                          >
                            {selectedGroup.created_by === currentUserId
                              ? "Delete"
                              : "Leave"}
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* COOPERATIVE SQUAD WEEKLY TARGET */}
                    <SquadWeeklyGoalCard
                      key={selectedGroup.id}
                      groupId={selectedGroup.id}
                      groupName={selectedGroup.name}
                      initialGoalHours={selectedGroup.weekly_goal_hours}
                      members={groupLeaderboard.map((entry) => ({
                        user_id: entry.user_id,
                        username: entry.username,
                        week_seconds: entry.week_seconds,
                      }))}
                      isCreator={selectedGroup.created_by === currentUserId}
                      onGoalUpdated={(nextHours) => {
                        setMyGroups((prev) =>
                          prev.map((g) =>
                            g.id === selectedGroup.id
                              ? { ...g, weekly_goal_hours: nextHours }
                              : g
                          )
                        );
                      }}
                    />

                    {/* GROUP #1 DAILY CHAMPION QUOTE */}
                    <ChampionQuoteBanner
                      scopeLabel="Group #1 Today"
                      champion={
                        groupDailyChampion
                          ? (() => {
                              const isAuthorsQuoteToday =
                                selectedGroup.champion_quote_author_id ===
                                  groupDailyChampion.user_id &&
                                isTodayIso(
                                  selectedGroup.champion_quote_updated_at
                                );
                              const parsedQuote = isAuthorsQuoteToday
                                ? parseDailyChampionQuote(
                                    selectedGroup.champion_quote
                                  )
                                : { text: null, imageUrl: null };
                              return {
                                username: groupDailyChampion.username,
                                avatarUrl: groupDailyChampion.avatar_url,
                                effectId: groupDailyChampion.active_effect,
                                isSelf: groupDailyChampion.is_self,
                                scoreLabel: formatDuration(
                                  groupDailyChampion.today_seconds
                                ),
                                quote: parsedQuote.text,
                                imageUrl: parsedQuote.imageUrl,
                              };
                            })()
                          : null
                      }
                      onSaveQuote={(q) =>
                        handleSaveGroupQuote(selectedGroup.id, q)
                      }
                      isSaving={isSavingQuote}
                    />

                    {/* GROUP CHALLENGES */}
                    {currentUserId && (
                      <ChallengesPanel
                        scope="group"
                        groupId={selectedGroup.id}
                        groupName={selectedGroup.name}
                        currentUserId={currentUserId}
                        profileLookup={cachedProfileLookup}
                        sessions={cachedSessions}
                        challenges={challenges}
                        participants={challengeParticipants}
                        setupRequired={challengesSetupRequired}
                        unlockedChallengeEffects={myUnlockedChallengeEffects}
                        onRefresh={() => loadFriendsData(currentUserId)}
                        onUnlockedEffectsChange={(nextEffects) =>
                          setMyUnlockedChallengeEffects(nextEffects)
                        }
                        onEquipEffect={handleEquipChallengeEffect}
                      />
                    )}

                    {/* GROUP DAILY, WEEKLY & AVG RANK LEADERBOARD */}
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-base font-semibold sm:text-lg">
                            {leaderboardPeriod === "today"
                              ? "Group Daily Leaderboard"
                              : leaderboardPeriod === "week"
                                ? "Group Weekly Leaderboard"
                                : "Group Average Rank"}
                          </h3>
                          <p className="mt-0.5 text-xs text-white/45">
                            {leaderboardPeriod === "today"
                              ? isViewingPastDay
                                ? `Ranked by study time · ${selectedDayFullLabel}`
                                : "Ranked by study time today"
                              : leaderboardPeriod === "week"
                                ? "Resets Monday · Ranked by weekly hours"
                                : "Ranked by best average daily rank & #1 days"}
                          </p>
                        </div>

                        {renderLeaderboardPeriodToggle()}
                      </div>

                      {leaderboardPeriod === "today" &&
                        renderLeaderboardDaySwitcher()}

                      <div className="mt-3.5 space-y-3">
                        {renderLeaderboardCards(
                          sortedGroupLeaderboard,
                          maxGroupPeriodSeconds,
                          false,
                          groupSelectedDayChampion?.user_id ?? null
                        )}
                      </div>
                    </div>
                  </>
                )
              )}
            </>
          )}
        </section>
      )}

      {isEffectPickerOpen && (
        <ProfileEffectPicker
          mode="modal"
          open={isEffectPickerOpen}
          onClose={() => setIsEffectPickerOpen(false)}
          userId={currentUserId}
          username={myUsername}
          avatarUrl={myAvatarUrl}
          achievements={myAchievements}
          unlockedChallengeEffects={myUnlockedChallengeEffects}
          preference={myEffectPref}
          customGifUrl={myCustomGifUrl}
          isPro={Boolean(currentUserId && cachedProfileLookup[currentUserId]?.isPro)}
          onBundleChange={(nextBundle, resolvedEffectId) => {
            setMyEffectPref(nextBundle.effectPref);
            setMyCustomGifUrl(nextBundle.customGifUrl);
            if (currentUserId) {
              const encoded = encodeProfileEffectBundle(
                nextBundle.effectPref,
                nextBundle.customGifUrl,
                loadLocalProfileQuote(),
                {
                  pref: nextBundle.nameplatePref,
                  resolvedId: nextBundle.resolvedNameplateId,
                }
              );
              setCachedProfileLookup((prev) => {
                const existing = prev[currentUserId];
                if (!existing) return prev;
                return {
                  ...prev,
                  [currentUserId]: { ...existing, profileEffect: encoded },
                };
              });
              setLeaderboard((prev) =>
                prev.map((entry) =>
                  entry.is_self
                    ? {
                        ...entry,
                        active_effect: resolvedEffectId,
                        active_nameplate:
                          nextBundle.nameplatePref === "none"
                            ? null
                            : nextBundle.nameplatePref &&
                                nextBundle.nameplatePref !== "auto"
                              ? nextBundle.nameplatePref
                              : (nextBundle.resolvedNameplateId ??
                                entry.active_nameplate),
                        custom_gif_url: nextBundle.customGifUrl,
                      }
                    : entry
                )
              );
            }
          }}
        />
      )}
    </main>
  );
}
