"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import MusicNameplateEffect, {
  getMusicAvatarRingClass,
  getMusicNameplateBorderClass,
} from "@/components/music-nameplate-effect";
import NameplateEffect, {
  getNameplateAvatarRingClass,
  getNameplateBorderClass,
} from "@/components/nameplate-effect";
import { ProBadge } from "@/components/pro-gate-badge";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import UserAvatar from "@/components/user-avatar";
import {
  evaluateAchievements,
  type SessionForAchievements,
} from "@/lib/achievements";
import { isProfileRowPro } from "@/lib/billing";
import { isLiveBreakStatus, parseLiveBreakStatus } from "@/lib/break-tracker";
import { CLOUD_PREFS_HYDRATED_EVENT } from "@/lib/cloud-prefs-sync";
import {
  loadLocalResolvedNameplate,
  NAMEPLATE_EFFECT_UPDATED_EVENT,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromBundleFields,
  resolveDisplayNameplateFromProfileEffect,
  type NameplateEffectId,
  type NameplateEffectPreference,
} from "@/lib/nameplate-effects";
import { parseProfileEffectBundle } from "@/lib/profile-effects";
import { NOW_PLAYING_UPDATED_EVENT } from "@/lib/now-playing";
import {
  formatNowPlayingDisplay,
  getNowPlayingSourceMeta,
  resolveVisibleNowPlaying,
} from "@/lib/now-playing-math";
import {
  loadPrivacyPrefs,
  PRIVACY_PREFS_UPDATED_EVENT,
} from "@/lib/privacy-prefs";
import { resolveSubjectColor } from "@/lib/subject-colors";
import { supabase } from "@/lib/supabase";

const MAX_LIVE_SESSION_MS = 6 * 60 * 60 * 1000;

type LiveStudyingFriend = {
  userId: string;
  username: string;
  avatarUrl: string | null;
  subject: string;
  isOnBreak: boolean;
  startedAtIso: string;
  isPro: boolean;
  nameplateEffectId: NameplateEffectId | null;
  nowPlaying?: unknown;
  shareListening?: boolean | null;
};

type RawFriendshipRow = {
  requester_id: string;
  addressee_id: string;
  status: string;
};

let liveCardMetaFallbackOnly = false;
let liveCardStatusFallbackOnly = false;
const FRIEND_IDS_CACHE_TTL_MS = 300_000;

type RawProfileRow = {
  user_id: string;
  username: string | null;
  avatar_url?: string | null;
  studying_subject?: string | null;
  studying_started_at?: string | null;
  plan?: string | null;
  is_comped?: boolean | null;
  premium_expires_at?: string | null;
  profile_effect?: string | null;
  now_playing?: unknown;
  share_listening?: boolean | null;
};

function formatLiveElapsed(startedAtIso: string, nowMs: number): string {
  if (!startedAtIso || nowMs <= 0) return "";
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return "";

  const elapsedSec = Math.max(0, Math.floor((nowMs - startMs) / 1000));
  const hours = Math.floor(elapsedSec / 3600);
  const minutes = Math.floor((elapsedSec % 3600) / 60);
  const secs = elapsedSec % 60;

  if (hours > 0) {
    return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  }
  return `${minutes}m ${String(secs).padStart(2, "0")}s`;
}

function isActiveSession(
  startedAtIso: string | null | undefined,
  nowMs: number
): boolean {
  if (!startedAtIso) return false;
  const startMs = new Date(startedAtIso).getTime();
  if (Number.isNaN(startMs)) return false;
  const diff = nowMs - startMs;
  return diff >= -300_000 && diff <= MAX_LIVE_SESSION_MS;
}

function getProfileHref(
  friend: LiveStudyingFriend,
  currentUserId: string | null
): string {
  if (currentUserId && friend.userId === currentUserId) {
    return "/profile";
  }
  if (friend.username && friend.username !== "student") {
    return `/profile?u=${encodeURIComponent(friend.username)}`;
  }
  return `/profile?id=${encodeURIComponent(friend.userId)}`;
}

const LiveStudyingFriendsCard = memo(function LiveStudyingFriendsCard({
  userId,
  variant = "card",
}: {
  userId: string | null;
  variant?: "card" | "minimal";
}) {
  const [scope, setScope] = useState<"friends" | "global">("global");
  const [liveFriends, setLiveFriends] = useState<LiveStudyingFriend[]>([]);
  const [liveGlobal, setLiveGlobal] = useState<LiveStudyingFriend[]>([]);
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingGlobal, setIsLoadingGlobal] = useState(true);
  const [hasLoadedGlobal, setHasLoadedGlobal] = useState(false);
  const [showAllGlobal, setShowAllGlobal] = useState(false);
  const [showSelfOnGlobalLive, setShowSelfOnGlobalLive] = useState(true);
  const [ghostModeEnabled, setGhostModeEnabled] = useState(false);
  const [isRefreshingManual, setIsRefreshingManual] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const effectsDisabled = useEffectsDisabled();

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;
    const syncPrivacy = () => {
      const prefs = loadPrivacyPrefs(userId);
      setShowSelfOnGlobalLive(prefs.showOnGlobalLive);
      setGhostModeEnabled(Boolean(prefs.ghostMode));
    };
    const t = window.setTimeout(syncPrivacy, 0);
    window.addEventListener(PRIVACY_PREFS_UPDATED_EVENT, syncPrivacy);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, syncPrivacy);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener(PRIVACY_PREFS_UPDATED_EVENT, syncPrivacy);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, syncPrivacy);
    };
  }, [userId]);

  const scopeRef = useRef<"friends" | "global">("global");
  const friendIdsRef = useRef<Set<string>>(new Set());
  const friendIdsFetchedAtRef = useRef<number>(0);
  const checkedAutoNameplateIdsRef = useRef<Set<string>>(new Set());
  const inFlightFriendsRef = useRef<boolean>(false);
  const inFlightGlobalRef = useRef<boolean>(false);
  const profileMetaCacheRef = useRef<
    Map<
      string,
      {
        username: string;
        avatarUrl: string | null;
        isPro: boolean;
        nameplateEffectId: NameplateEffectId | null;
      }
    >
  >(new Map());
  const lastFetchAtRef = useRef<number>(0);
  const lastGlobalFetchAtRef = useRef<number>(0);
  const realtimeDebounceRef = useRef<number | null>(null);
  const retryTimerRef = useRef<number | null>(null);
  const lastLiveSignatureByUserRef = useRef<Map<string, string>>(new Map());
  const loadLiveFriendsRef = useRef<(retryCount?: number) => Promise<void>>(null);
  const loadLiveGlobalRef = useRef<(retryCount?: number) => Promise<void>>(null);

  const friendIdsKey = useMemo(() => [...friendIds].sort().join(","), [friendIds]);
  const friendIdSet = useMemo(() => new Set(friendIds), [friendIds]);
  const totalFriendsCount = friendIds.length;

  const hydrateProfiles = useCallback(
    async (
      liveRows: RawProfileRow[]
    ): Promise<LiveStudyingFriend[]> => {
      const missingMetaIds = liveRows
        .map((r) => r.user_id)
        .filter((id) => !profileMetaCacheRef.current.has(id));

      if (missingMetaIds.length > 0) {
        const resolvedMetaRes = liveCardMetaFallbackOnly
          ? await supabase
              .from("profiles")
              .select("user_id, username, avatar_url")
              .in("user_id", missingMetaIds)
          : await supabase
              .from("profiles")
              .select(
                "user_id, username, avatar_url, plan, is_comped, premium_expires_at, profile_effect"
              )
              .in("user_id", missingMetaIds)
              .then(async (fullMetaRes) => {
                if (!fullMetaRes.error) return fullMetaRes;
                liveCardMetaFallbackOnly = true;
                return supabase
                  .from("profiles")
                  .select("user_id, username, avatar_url")
                  .in("user_id", missingMetaIds);
              });

        if (!resolvedMetaRes.error && Array.isArray(resolvedMetaRes.data)) {
          const missingAutoIds: string[] = [];
          for (const m of resolvedMetaRes.data as RawProfileRow[]) {
            const bundle = parseProfileEffectBundle(m.profile_effect);
            let nameplateEffectId = resolveDisplayNameplateFromProfileEffect(
              m.profile_effect
            );
            if (!nameplateEffectId && (bundle.nameplatePref ?? "auto") === "auto") {
              if (userId && m.user_id === userId) {
                nameplateEffectId = loadLocalResolvedNameplate();
              }
              if (
                !nameplateEffectId &&
                !checkedAutoNameplateIdsRef.current.has(m.user_id) &&
                ((userId && m.user_id === userId) ||
                  friendIdsRef.current.has(m.user_id))
              ) {
                checkedAutoNameplateIdsRef.current.add(m.user_id);
                missingAutoIds.push(m.user_id);
              }
            }
            profileMetaCacheRef.current.set(m.user_id, {
              username: (m.username || "").trim() || "student",
              avatarUrl: m.avatar_url ?? null,
              isPro: isProfileRowPro(m),
              nameplateEffectId,
            });
          }

          if (missingAutoIds.length > 0) {
            try {
              const sessionsRes = await supabase
                .from("study_sessions")
                .select("user_id, duration, created_at")
                .in("user_id", missingAutoIds)
                .gt("duration", 0)
                .order("created_at", { ascending: false })
                .limit(500);

              if (!sessionsRes.error && Array.isArray(sessionsRes.data)) {
                const byUser = new Map<string, SessionForAchievements[]>();
                for (const row of sessionsRes.data as Array<{
                  user_id: string;
                  duration: number;
                  created_at: string;
                }>) {
                  const list = byUser.get(row.user_id) ?? [];
                  list.push({
                    duration: row.duration,
                    created_at: row.created_at,
                  });
                  byUser.set(row.user_id, list);
                }

                for (const targetId of missingAutoIds) {
                  const userSessions = byUser.get(targetId);
                  if (!userSessions || userSessions.length === 0) continue;
                  const unlockedIds = evaluateAchievements(userSessions)
                    .filter((a) => a.unlocked)
                    .map((a) => a.id);
                  const highestNp =
                    resolveActiveNameplateEffect("auto", unlockedIds)?.id ??
                    null;
                  if (!highestNp) continue;
                  const existing = profileMetaCacheRef.current.get(targetId);
                  if (existing) {
                    profileMetaCacheRef.current.set(targetId, {
                      ...existing,
                      nameplateEffectId: highestNp,
                    });
                  }
                }
              }
            } catch {
              // Ignore optional session fallback errors
            }
          }
        }
      }

      return liveRows
        .map((row) => {
          const cachedMeta = profileMetaCacheRef.current.get(row.user_id);
          const rawSubject = (row.studying_subject || "").trim();
          return {
            userId: row.user_id,
            username: cachedMeta?.username || "student",
            avatarUrl: cachedMeta?.avatarUrl ?? null,
            subject: rawSubject,
            isOnBreak: isLiveBreakStatus(rawSubject),
            startedAtIso: row.studying_started_at as string,
            isPro: cachedMeta?.isPro ?? false,
            nameplateEffectId: cachedMeta?.nameplateEffectId ?? null,
            nowPlaying: row.now_playing ?? null,
            shareListening: row.share_listening ?? true,
          };
        })
        .sort(
          (a, b) =>
            new Date(a.startedAtIso).getTime() -
            new Date(b.startedAtIso).getTime()
        );
    },
    [userId]
  );

  const loadLiveFriends = useCallback(
    async (retryCount = 0) => {
      if (!userId || inFlightFriendsRef.current) return;
      inFlightFriendsRef.current = true;

      try {
        const nowCheck = Date.now();
        let uniqueFriendIds: string[];
        if (
          friendIdsFetchedAtRef.current > 0 &&
          nowCheck - friendIdsFetchedAtRef.current < FRIEND_IDS_CACHE_TTL_MS
        ) {
          uniqueFriendIds = Array.from(friendIdsRef.current);
        } else {
          const { data: friendshipRows, error: friendshipError } = await supabase
            .from("friendships")
            .select("requester_id, addressee_id, status")
            .eq("status", "accepted")
            .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);

          if (friendshipError || !Array.isArray(friendshipRows)) {
            if (retryCount < 1 && document.visibilityState === "visible") {
              if (retryTimerRef.current !== null) {
                window.clearTimeout(retryTimerRef.current);
              }
              retryTimerRef.current = window.setTimeout(() => {
                retryTimerRef.current = null;
                void loadLiveFriendsRef.current?.(retryCount + 1);
              }, 2500);
            }
            setIsLoading(false);
            return;
          }

          uniqueFriendIds = Array.from(
            new Set(
              (friendshipRows as RawFriendshipRow[])
                .filter(
                  (row) =>
                    row.requester_id === userId || row.addressee_id === userId
                )
                .map((row) =>
                  row.requester_id === userId ? row.addressee_id : row.requester_id
                )
                .filter((id): id is string => Boolean(id && id !== userId))
            )
          );

          friendIdsRef.current = new Set(uniqueFriendIds);
          friendIdsFetchedAtRef.current = nowCheck;
          setFriendIds(uniqueFriendIds);
        }

        if (uniqueFriendIds.length === 0) {
          lastFetchAtRef.current = Date.now();
          lastLiveSignatureByUserRef.current.clear();
          setLiveFriends([]);
          setIsLoading(false);
          return;
        }

        // Lightweight status query — excludes heavy avatar_url blobs on every poll
        const statusRes = liveCardStatusFallbackOnly
          ? await supabase
              .from("profiles")
              .select("user_id, studying_subject, studying_started_at")
              .in("user_id", uniqueFriendIds)
              .not("studying_started_at", "is", null)
          : await supabase
              .from("profiles")
              .select(
                "user_id, studying_subject, studying_started_at, now_playing, share_listening"
              )
              .in("user_id", uniqueFriendIds)
              .not("studying_started_at", "is", null)
              .then(async (fullStatusRes) => {
                if (!fullStatusRes.error) return fullStatusRes;
                liveCardStatusFallbackOnly = true;
                return supabase
                  .from("profiles")
                  .select("user_id, studying_subject, studying_started_at")
                  .in("user_id", uniqueFriendIds)
                  .not("studying_started_at", "is", null);
              });

        if (statusRes.error || !Array.isArray(statusRes.data)) {
          if (retryCount < 1 && document.visibilityState === "visible") {
            if (retryTimerRef.current !== null) {
              window.clearTimeout(retryTimerRef.current);
            }
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              void loadLiveFriendsRef.current?.(retryCount + 1);
            }, 2500);
          }
          setIsLoading(false);
          return;
        }

        const now = Date.now();
        lastFetchAtRef.current = now;
        const liveRows = (statusRes.data as RawProfileRow[]).filter((row) => {
          const subject = (row.studying_subject || "").trim();
          return Boolean(
            subject && isActiveSession(row.studying_started_at, now)
          );
        });

        const nextSignatures = new Map<string, string>();
        for (const row of liveRows) {
          const npSig =
            row.now_playing == null ? "" : JSON.stringify(row.now_playing);
          const shareSig = row.share_listening === false ? "0" : "1";
          nextSignatures.set(
            row.user_id,
            `${(row.studying_subject || "").trim()}::${row.studying_started_at || ""}::${shareSig}::${npSig}`
          );
        }
        lastLiveSignatureByUserRef.current = nextSignatures;

        const activeList = await hydrateProfiles(liveRows);
        setNowMs(now);
        setLiveFriends(activeList);
      } catch {
        if (retryCount < 1 && document.visibilityState === "visible") {
          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            void loadLiveFriendsRef.current?.(retryCount + 1);
          }, 2500);
        }
      } finally {
        inFlightFriendsRef.current = false;
        setIsLoading(false);
      }
    },
    [hydrateProfiles, userId]
  );

  const loadLiveGlobal = useCallback(
    async (retryCount = 0) => {
      if (!userId || inFlightGlobalRef.current) return;
      inFlightGlobalRef.current = true;

      try {
        const cutoffIso = new Date(
          Date.now() - MAX_LIVE_SESSION_MS
        ).toISOString();
        const statusRes = liveCardStatusFallbackOnly
          ? await supabase
              .from("profiles")
              .select("user_id, studying_subject, studying_started_at")
              .not("studying_subject", "is", null)
              .not("studying_started_at", "is", null)
              .gte("studying_started_at", cutoffIso)
              .order("studying_started_at", { ascending: true })
              .limit(60)
          : await supabase
              .from("profiles")
              .select(
                "user_id, studying_subject, studying_started_at, now_playing, share_listening"
              )
              .not("studying_subject", "is", null)
              .not("studying_started_at", "is", null)
              .gte("studying_started_at", cutoffIso)
              .order("studying_started_at", { ascending: true })
              .limit(60)
              .then(async (fullStatusRes) => {
                if (!fullStatusRes.error) return fullStatusRes;
                liveCardStatusFallbackOnly = true;
                return supabase
                  .from("profiles")
                  .select("user_id, studying_subject, studying_started_at")
                  .not("studying_subject", "is", null)
                  .not("studying_started_at", "is", null)
                  .gte("studying_started_at", cutoffIso)
                  .order("studying_started_at", { ascending: true })
                  .limit(60);
              });

        if (statusRes.error || !Array.isArray(statusRes.data)) {
          if (retryCount < 1 && document.visibilityState === "visible") {
            if (retryTimerRef.current !== null) {
              window.clearTimeout(retryTimerRef.current);
            }
            retryTimerRef.current = window.setTimeout(() => {
              retryTimerRef.current = null;
              void loadLiveGlobalRef.current?.(retryCount + 1);
            }, 2500);
          }
          setIsLoadingGlobal(false);
          return;
        }

        const now = Date.now();
        lastGlobalFetchAtRef.current = now;
        const liveRows = (statusRes.data as RawProfileRow[]).filter((row) => {
          const subject = (row.studying_subject || "").trim();
          return Boolean(
            subject && isActiveSession(row.studying_started_at, now)
          );
        });

        const activeList = await hydrateProfiles(liveRows);
        setNowMs(now);
        setLiveGlobal(activeList);
        setHasLoadedGlobal(true);
      } catch {
        if (retryCount < 1 && document.visibilityState === "visible") {
          if (retryTimerRef.current !== null) {
            window.clearTimeout(retryTimerRef.current);
          }
          retryTimerRef.current = window.setTimeout(() => {
            retryTimerRef.current = null;
            void loadLiveGlobalRef.current?.(retryCount + 1);
          }, 2500);
        }
      } finally {
        inFlightGlobalRef.current = false;
        setIsLoadingGlobal(false);
      }
    },
    [hydrateProfiles, userId]
  );

  useEffect(() => {
    loadLiveFriendsRef.current = loadLiveFriends;
    loadLiveGlobalRef.current = loadLiveGlobal;
  }, [loadLiveFriends, loadLiveGlobal]);

  const handleSwitchScope = useCallback(
    (nextScope: "friends" | "global") => {
      scopeRef.current = nextScope;
      setScope(nextScope);
      if (nextScope === "global") {
        if (!hasLoadedGlobal) {
          setIsLoadingGlobal(true);
          void loadLiveGlobal();
        } else if (Date.now() - lastGlobalFetchAtRef.current >= 3_000) {
          void loadLiveGlobal();
        }
      } else if (Date.now() - lastFetchAtRef.current >= 3_000) {
        void loadLiveFriends();
      }
    },
    [hasLoadedGlobal, loadLiveFriends, loadLiveGlobal]
  );

  const handleManualRefresh = useCallback(async () => {
    if (isRefreshingManual) return;
    setIsRefreshingManual(true);
    try {
      if (scopeRef.current === "global") {
        await loadLiveGlobal();
      } else {
        await loadLiveFriends();
      }
    } finally {
      setIsRefreshingManual(false);
    }
  }, [isRefreshingManual, loadLiveFriends, loadLiveGlobal]);

  useEffect(() => {
    if (!userId) return;

    const initialTimer = window.setTimeout(() => {
      void loadLiveFriends();
      void loadLiveGlobal();
    }, 0);

    const refreshInterval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        if (scopeRef.current === "global") {
          void loadLiveGlobal();
        } else {
          void loadLiveFriends();
        }
      }
    }, 60_000);

    const refreshActiveScope = (minGapMs: number) => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (scopeRef.current === "global") {
        if (minGapMs === 0 || now - lastGlobalFetchAtRef.current >= minGapMs) {
          void loadLiveGlobal();
        }
      } else if (minGapMs === 0 || now - lastFetchAtRef.current >= minGapMs) {
        void loadLiveFriends();
      }
    };

    const handleWakeOrFocus = () => refreshActiveScope(30_000);
    const handleOnline = () => refreshActiveScope(0);

    const {
      data: { subscription: authSubscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") {
        refreshActiveScope(0);
      }
    });

    document.addEventListener("visibilitychange", handleWakeOrFocus);
    window.addEventListener("focus", handleWakeOrFocus);
    window.addEventListener("pageshow", handleWakeOrFocus);
    window.addEventListener("online", handleOnline);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(refreshInterval);
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      authSubscription.unsubscribe();
      document.removeEventListener("visibilitychange", handleWakeOrFocus);
      window.removeEventListener("focus", handleWakeOrFocus);
      window.removeEventListener("pageshow", handleWakeOrFocus);
      window.removeEventListener("online", handleOnline);
    };
  }, [loadLiveFriends, loadLiveGlobal, userId]);

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;

    const patchSelfNowPlaying = (
      nextNowPlaying: unknown,
      nextShareListening?: boolean
    ) => {
      const normalized = nextNowPlaying ?? null;
      const nextSig = normalized === null ? "" : JSON.stringify(normalized);
      const patchList = (prev: LiveStudyingFriend[]) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (entry.userId !== userId) return entry;
          const prevSig =
            entry.nowPlaying == null ? "" : JSON.stringify(entry.nowPlaying);
          const resolvedShare =
            typeof nextShareListening === "boolean"
              ? nextShareListening
              : (entry.shareListening ?? true);
          if (
            prevSig === nextSig &&
            (entry.shareListening ?? true) === resolvedShare
          ) {
            return entry;
          }
          changed = true;
          return {
            ...entry,
            nowPlaying: normalized,
            shareListening: resolvedShare,
          };
        });
        return changed ? next : prev;
      };
      setNowMs(Date.now());
      setLiveGlobal(patchList);
      setLiveFriends(patchList);
    };

    const handleExtensionNowPlaying = (event: MessageEvent) => {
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
      patchSelfNowPlaying(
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
      if (custom.detail?.userId && custom.detail.userId !== userId) return;
      patchSelfNowPlaying(
        custom.detail?.nowPlaying ?? null,
        custom.detail?.shareListening
      );
    };

    window.addEventListener("message", handleExtensionNowPlaying);
    window.addEventListener(NOW_PLAYING_UPDATED_EVENT, handleLocalNowPlayingEvent);
    return () => {
      window.removeEventListener("message", handleExtensionNowPlaying);
      window.removeEventListener(
        NOW_PLAYING_UPDATED_EVENT,
        handleLocalNowPlayingEvent
      );
    };
  }, [userId]);

  useEffect(() => {
    if (!userId || typeof window === "undefined") return;

    const patchSelfNameplate = (nextNameplateId: NameplateEffectId | null) => {
      const cached = profileMetaCacheRef.current.get(userId);
      if (cached) {
        profileMetaCacheRef.current.set(userId, {
          ...cached,
          nameplateEffectId: nextNameplateId,
        });
      }
      const patchList = (prev: LiveStudyingFriend[]) => {
        let changed = false;
        const next = prev.map((entry) => {
          if (entry.userId !== userId) return entry;
          if (entry.nameplateEffectId === nextNameplateId) return entry;
          changed = true;
          return { ...entry, nameplateEffectId: nextNameplateId };
        });
        return changed ? next : prev;
      };
      setLiveGlobal(patchList);
      setLiveFriends(patchList);
    };

    const handleNameplateUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        preference?: NameplateEffectPreference;
        resolvedNameplateId?: NameplateEffectId | null;
      }>;
      if (!custom.detail) return;
      patchSelfNameplate(
        resolveDisplayNameplateFromBundleFields(
          custom.detail.preference,
          custom.detail.resolvedNameplateId
        )
      );
    };

    window.addEventListener(
      NAMEPLATE_EFFECT_UPDATED_EVENT,
      handleNameplateUpdated
    );
    return () => {
      window.removeEventListener(
        NAMEPLATE_EFFECT_UPDATED_EVENT,
        handleNameplateUpdated
      );
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    const scheduleRealtimeRefresh = () => {
      if (realtimeDebounceRef.current !== null) {
        window.clearTimeout(realtimeDebounceRef.current);
      }
      realtimeDebounceRef.current = window.setTimeout(() => {
        realtimeDebounceRef.current = null;
        void loadLiveFriends();
      }, 1500);
    };

    const channel = supabase
      .channel(`timer-live-friends-${userId}-${scope}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
          filter: `requester_id=eq.${userId}`,
        },
        () => {
          friendIdsFetchedAtRef.current = 0;
          void loadLiveFriends();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "friendships",
          filter: `addressee_id=eq.${userId}`,
        },
        () => {
          friendIdsFetchedAtRef.current = 0;
          void loadLiveFriends();
        }
      );

    if (scope === "friends" && friendIdsKey.length > 0) {
      const ids = friendIdsKey.split(",").filter(Boolean);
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
      if (ids.length <= 50) {
        profileSubConfig.filter = `user_id=in.(${ids.join(",")})`;
      }

      channel.on("postgres_changes", profileSubConfig, (payload) => {
        const row = payload.new as {
          user_id?: string;
          studying_subject?: string | null;
          studying_started_at?: string | null;
          profile_effect?: string | null;
          now_playing?: unknown;
          share_listening?: boolean | null;
        } | null;
        if (!row?.user_id || !friendIdsRef.current.has(row.user_id)) return;

        let nameplateChanged = false;
        if ("profile_effect" in row) {
          const nextNp = resolveDisplayNameplateFromProfileEffect(
            row.profile_effect
          );
          const cached = profileMetaCacheRef.current.get(row.user_id);
          if (cached && cached.nameplateEffectId !== nextNp) {
            profileMetaCacheRef.current.set(row.user_id, {
              ...cached,
              nameplateEffectId: nextNp,
            });
            nameplateChanged = true;
          }
        }

        const npSig =
          row.now_playing == null ? "" : JSON.stringify(row.now_playing);
        const shareSig = row.share_listening === false ? "0" : "1";
        const nextSig = `${(row.studying_subject || "").trim()}::${row.studying_started_at || ""}::${shareSig}::${npSig}`;
        const prevSig =
          lastLiveSignatureByUserRef.current.get(row.user_id) ?? "::1::";
        if (nextSig === prevSig && !nameplateChanged) return;

        if (!(row.studying_subject || "").trim() && !row.studying_started_at) {
          lastLiveSignatureByUserRef.current.delete(row.user_id);
        } else {
          lastLiveSignatureByUserRef.current.set(row.user_id, nextSig);
        }
        scheduleRealtimeRefresh();
      });
    }

    channel.subscribe();

    return () => {
      if (realtimeDebounceRef.current !== null) {
        window.clearTimeout(realtimeDebounceRef.current);
        realtimeDebounceRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [userId, scope, friendIdsKey, loadLiveFriends]);

  const displayedUsers = useMemo(() => {
    if (scope !== "global") {
      if (!ghostModeEnabled || !userId) return liveFriends;
      return liveFriends.filter((item) => item.userId !== userId);
    }
    if (!userId || (showSelfOnGlobalLive && !ghostModeEnabled)) {
      return liveGlobal;
    }
    return liveGlobal.filter((item) => item.userId !== userId);
  }, [ghostModeEnabled, liveFriends, liveGlobal, scope, showSelfOnGlobalLive, userId]);

  useEffect(() => {
    if (displayedUsers.length === 0) return;

    const tick = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    }, 1000);

    return () => window.clearInterval(tick);
  }, [displayedUsers.length]);

  if (!userId) return null;

  if (variant === "minimal") {
    if (liveFriends.length === 0) return null;

    const studyingCount = liveFriends.filter((f) => !f.isOnBreak).length;
    const breakCount = liveFriends.length - studyingCount;
    const onlyBreaks = studyingCount === 0 && breakCount > 0;

    const summaryTitle = liveFriends
      .map(
        (friend) =>
          `@${friend.username} (${
            friend.isOnBreak
              ? parseLiveBreakStatus(friend.subject).label
              : friend.subject
          })`
      )
      .join(", ");

    const statusCopy =
      onlyBreaks
        ? `${breakCount} ${breakCount === 1 ? "friend" : "friends"} on break`
        : breakCount > 0
          ? `${studyingCount} studying · ${breakCount} on break`
          : `${studyingCount} ${studyingCount === 1 ? "friend" : "friends"} studying with you`;

    return (
      <div className="mt-8 flex justify-center">
        <div
          title={summaryTitle}
          className={`inline-flex max-w-full items-center gap-2.5 rounded-full border bg-[#111113]/90 px-3.5 py-1.5 ${
            onlyBreaks ? "border-blue-500/30" : "border-emerald-500/25"
          }`}
        >
          <div className="flex -space-x-2">
            {liveFriends.slice(0, 3).map((friend) => (
              <UserAvatar
                key={friend.userId}
                avatarUrl={friend.avatarUrl}
                name={friend.username}
                size="xs"
                className="ring-2 ring-[#111113]"
              />
            ))}
          </div>
          <span
            className={`flex items-center gap-1.5 text-xs font-medium ${
              onlyBreaks ? "text-blue-200" : "text-emerald-200"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 animate-pulse rounded-full ${
                onlyBreaks ? "bg-blue-400" : "bg-emerald-400"
              }`}
            />
            <span>{statusCopy}</span>
          </span>
        </div>
      </div>
    );
  }

  const activeLoading = scope === "global" ? isLoadingGlobal : isLoading;
  const visibleUsers =
    scope === "global" && !showAllGlobal
      ? displayedUsers.slice(0, 8)
      : displayedUsers;
  const displayedStudyingCount = displayedUsers.filter((u) => !u.isOnBreak).length;
  const cardOnlyBreaks = displayedUsers.length > 0 && displayedStudyingCount === 0;

  return (
    <section
      aria-label={scope === "global" ? "Global studying now" : "Friends studying now"}
      className="mt-3 rounded-2xl border border-white/[0.08] bg-[#111113] p-3.5 sm:mt-4 sm:p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              displayedUsers.length > 0
                ? cardOnlyBreaks
                  ? "animate-pulse bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.75)]"
                  : "animate-pulse bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
                : "bg-white/25"
            }`}
          />
          <h2 className="truncate text-xs font-semibold text-white sm:text-sm">
            <span className="hidden sm:inline">
              {scope === "global" ? "Global " : "Friends "}
            </span>
            Studying Now
          </h2>
          {displayedUsers.length > 0 && (
            <span
              className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tabular-nums ${
                cardOnlyBreaks
                  ? "border-blue-500/35 bg-blue-500/15 text-blue-300"
                  : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
              }`}
            >
              {displayedUsers.length} live
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => void handleManualRefresh()}
            disabled={isRefreshingManual}
            aria-label="Refresh live studying list"
            title="Refresh"
            className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-[#09090b] text-white/60 transition hover:border-white/25 hover:text-white disabled:opacity-50"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={`h-3 w-3 ${isRefreshingManual ? "animate-spin" : ""}`}
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
          </button>

          <div className="inline-flex items-center rounded-lg border border-white/10 bg-[#09090b] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => handleSwitchScope("global")}
              className={`rounded-md px-2 py-0.5 font-semibold transition ${
                scope === "global"
                  ? "bg-white text-black"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Global
            </button>
            <button
              type="button"
              onClick={() => handleSwitchScope("friends")}
              className={`rounded-md px-2 py-0.5 font-semibold transition ${
                scope === "friends"
                  ? "bg-white text-black"
                  : "text-white/60 hover:text-white"
              }`}
            >
              Friends
            </button>
          </div>

          <Link
            href={scope === "global" ? "/friends?tab=global" : "/friends"}
            className="hidden shrink-0 text-xs font-medium text-white/60 transition hover:text-white sm:inline"
          >
            {scope === "global" ? "Global →" : "Friends →"}
          </Link>
        </div>
      </div>

      {activeLoading ? (
        <p className="mt-2.5 text-xs text-white/45">
          {scope === "global"
            ? "Checking who's studying globally..."
            : "Checking who's studying..."}
        </p>
      ) : displayedUsers.length > 0 ? (
        <>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {visibleUsers.map((entry) => {
              const subjectColor = entry.isOnBreak
                ? "#60a5fa"
                : resolveSubjectColor(entry.subject);
              const elapsedText = formatLiveElapsed(entry.startedAtIso, nowMs);
              const isSelf = entry.userId === userId;
              const isFriend = !isSelf && friendIdSet.has(entry.userId);
              const visibleNowPlaying =
                nowMs > 0
                  ? resolveVisibleNowPlaying(
                      entry.nowPlaying,
                      entry.shareListening,
                      nowMs
                    )
                  : null;
              const musicMeta = visibleNowPlaying
                ? getNowPlayingSourceMeta(visibleNowPlaying.source)
                : null;
              const activeNameplateId =
                !effectsDisabled ? entry.nameplateEffectId : null;
              const musicEffectSource =
                !effectsDisabled &&
                !activeNameplateId &&
                entry.isPro &&
                visibleNowPlaying
                  ? visibleNowPlaying.source
                  : null;
              const tileBorderClass = activeNameplateId
                ? getNameplateBorderClass(activeNameplateId)
                : getMusicNameplateBorderClass(musicEffectSource);
              const tileAvatarRingClass = activeNameplateId
                ? getNameplateAvatarRingClass(activeNameplateId)
                : getMusicAvatarRingClass(musicEffectSource);

              return (
                <Link
                  key={entry.userId}
                  href={getProfileHref(entry, userId)}
                  className={`relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border bg-[#09090b] px-3 ${
                    visibleNowPlaying ? "py-2" : "py-2.5"
                  } transition ${
                    tileBorderClass
                      ? tileBorderClass
                      : entry.isOnBreak
                        ? "border-blue-500/30 hover:border-blue-400/50"
                        : "border-emerald-500/20 hover:border-emerald-400/40"
                  }`}
                >
                  {activeNameplateId ? (
                    <NameplateEffect
                      effectId={activeNameplateId}
                      variant="tile"
                    />
                  ) : (
                    <MusicNameplateEffect
                      source={musicEffectSource}
                      variant="tile"
                    />
                  )}

                  <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
                    <div
                      className={`relative shrink-0 rounded-full ${tileAvatarRingClass}`}
                    >
                      <UserAvatar
                        avatarUrl={entry.avatarUrl}
                        name={entry.username}
                        size="xs"
                      />
                      <span
                        aria-hidden="true"
                        className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#09090b] ${
                          entry.isOnBreak ? "bg-blue-400" : "bg-emerald-400"
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-white">
                          @{entry.username}
                        </span>
                        {entry.isPro && <ProBadge size="xs" />}
                        {scope === "global" && isSelf && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[9px] font-medium text-white/75">
                            You
                          </span>
                        )}
                        {scope === "global" && isFriend && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-medium text-emerald-300">
                            Friend
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: subjectColor }}
                        />
                        {entry.isOnBreak ? (() => {
                          const brk = parseLiveBreakStatus(entry.subject);
                          return (
                            <span className="truncate text-[11px] font-medium text-blue-300">
                              {brk.emoji} {brk.label}
                            </span>
                          );
                        })() : (
                          <span className="truncate text-[11px] text-white/65">
                            {entry.subject}
                          </span>
                        )}
                      </div>

                      {visibleNowPlaying && musicMeta && (
                        <div
                          title={`Listening on ${musicMeta.label}: ${formatNowPlayingDisplay(visibleNowPlaying)}`}
                          className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] leading-tight"
                        >
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-[10px] leading-none"
                            style={{ color: musicMeta.accentColor }}
                          >
                            ♪
                          </span>
                          <span className="truncate text-white/55">
                            <span className="font-medium text-white/70">
                              {visibleNowPlaying.title}
                            </span>
                            {visibleNowPlaying.artist && (
                              <span className="text-white/40">
                                {" "}· {visibleNowPlaying.artist}
                              </span>
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {elapsedText && (
                    <span
                      className={`relative z-10 shrink-0 font-mono text-[11px] font-semibold tabular-nums ${
                        entry.isOnBreak ? "text-blue-400" : "text-emerald-300"
                      }`}
                    >
                      {elapsedText}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>

          {scope === "global" && displayedUsers.length > 8 && (
            <button
              type="button"
              onClick={() => setShowAllGlobal((prev) => !prev)}
              className="mt-2.5 text-[11px] font-medium text-white/55 transition hover:text-white"
            >
              {showAllGlobal
                ? "Show fewer"
                : `Show all ${displayedUsers.length} live`}
            </button>
          )}
        </>
      ) : (
        <p className="mt-2.5 text-xs text-white/50">
          {scope === "global" ? (
            "No one is studying live globally right now — start your timer to be the first live."
          ) : totalFriendsCount === 0 ? (
            <>
              No friends yet —{" "}
              <Link
                href="/friends"
                className="font-medium text-emerald-300 transition hover:text-emerald-200 hover:underline"
              >
                add friends
              </Link>{" "}
              to study together live.
            </>
          ) : (
            `None of your ${totalFriendsCount} ${
              totalFriendsCount === 1 ? "friend is" : "friends are"
            } live right now — start your timer to show up live.`
          )}
        </p>
      )}
    </section>
  );
});

export default LiveStudyingFriendsCard;
