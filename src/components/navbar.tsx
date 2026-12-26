"use client";

import { Capacitor } from "@capacitor/core";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAmbientBackground } from "@/components/ambient-background";
import { useNotifications } from "@/components/notification-provider";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import {
  AMBIENT_BACKGROUNDS,
  saveAndApplyAmbientBackground,
  toggleAmbientBackground,
} from "@/lib/ambient-background";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  flushOfflineSessionQueue,
  getOfflineQueueCount,
  OFFLINE_QUEUE_UPDATED_EVENT,
} from "@/lib/offline-session-queue";

const CommandPalette = dynamic(() => import("@/components/command-palette"), {
  ssr: false,
});
const FeedbackModal = dynamic(() => import("@/components/feedback-modal"), {
  ssr: false,
});
import {
  evaluateAchievements,
  type SessionForAchievements,
} from "@/lib/achievements";
import { syncUserSessionsDelta } from "@/lib/local-study-cache";
import {
  loadLocalNameplatePref,
  loadLocalResolvedNameplate,
  notifyNameplateEffectUpdated,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
} from "@/lib/nameplate-effects";
import UserAvatar from "@/components/user-avatar";
import {
  encodeProfileEffectBundle,
  loadLocalProfileQuote,
  loadResolvedActiveEffectId,
  notifyEffectsDisabledUpdated,
  parseProfileEffectBundle,
  type ProfileEffectId,
} from "@/lib/profile-effects";
import {
  APP_NAV_GLOW_CLICKED_KEY,
  shouldGlowAppNav,
} from "@/lib/android-beta-modal";
import { getFastSessionUser, supabase } from "@/lib/supabase";

function formatRelativeTime(iso: string) {
  const diffSec = Math.max(
    0,
    Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  );
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  return `${diffDays}d ago`;
}

export default function Navbar() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    notifications,
    unreadCount,
    pendingFriendRequests,
    processingFriendRequestIds,
    acceptFriendRequest,
    rejectFriendRequest,
    refreshPendingFriendRequests,
    allNotificationsMuted,
    toggleAllNotificationsMuted,
    markAsRead,
    markAllAsRead,
    clearNotifications,
    toast,
  } = useNotifications();

  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [appNavClicked, setAppNavClicked] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [effectId, setEffectId] = useState<ProfileEffectId | null>(null);
  const [displayName, setDisplayName] = useState<string>("?");
  const ambientBg = useAmbientBackground();
  const effectsDisabled = useEffectsDisabled();
  const [bellOpen, setBellOpen] = useState(false);
  const [ambientOpen, setAmbientOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isFlushingOffline, setIsFlushingOffline] = useState(false);
  const bellContainerRef = useRef<HTMLDivElement | null>(null);
  const lastAutoSyncedNameplateRef = useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncNetworkAndQueue = () => {
      setIsOnline(typeof navigator === "undefined" ? true : navigator.onLine);
      setOfflineQueueCount(getOfflineQueueCount());
    };
    const initTimer = window.setTimeout(syncNetworkAndQueue, 0);
    const handleOnline = () => syncNetworkAndQueue();
    const handleOffline = () => syncNetworkAndQueue();
    const handleQueueUpdate = () => setOfflineQueueCount(getOfflineQueueCount());

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handleQueueUpdate);
    return () => {
      window.clearTimeout(initTimer);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(OFFLINE_QUEUE_UPDATED_EVENT, handleQueueUpdate);
    };
  }, []);

  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setBellOpen(false);
        setAmbientOpen(false);
        setCommandOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, []);

  const normalizedPath =
    pathname && pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";

  useEffect(() => {
    if (typeof window === "undefined") return;
    let active = true;
    const syncAppGlowState = async () => {
      await Promise.resolve();
      if (!active) return;
      try {
        if (normalizedPath === "/download") {
          window.localStorage.setItem(APP_NAV_GLOW_CLICKED_KEY, "1");
          setAppNavClicked(true);
          return;
        }
        const clickedRaw = window.localStorage.getItem(APP_NAV_GLOW_CLICKED_KEY);
        setAppNavClicked(clickedRaw === "1");
      } catch {
        setAppNavClicked(true);
      }
    };
    void syncAppGlowState();
    return () => {
      active = false;
    };
  }, [normalizedPath]);

  const markAppNavClicked = () => {
    setAppNavClicked(true);
    try {
      window.localStorage.setItem(APP_NAV_GLOW_CLICKED_KEY, "1");
    } catch {
      // Ignore storage quota errors
    }
  };

  const showAppNavGlow = shouldGlowAppNav(
    appNavClicked ? "1" : null,
    isNativeApp
  );

  const isActive = (href: string) => normalizedPath === href;

  useEffect(() => {
    const NAVBAR_CACHE_PREFIX = "studytracker_nav_v1_";

    const autoSyncHighestNameplate = async (userId: string) => {
      if (lastAutoSyncedNameplateRef.current === userId) return;
      lastAutoSyncedNameplateRef.current = userId;
      try {
        const [profileRes, sessionsRes] = await Promise.all([
          supabase
            .from("profiles")
            .select("profile_effect")
            .eq("user_id", userId)
            .maybeSingle(),
          syncUserSessionsDelta(userId, { includeNote: false }),
        ]);
        if (profileRes.error) return;
        const raw =
          typeof profileRes.data?.profile_effect === "string"
            ? profileRes.data.profile_effect
            : null;
        const bundle = parseProfileEffectBundle(raw);
        const pref = bundle.nameplatePref ?? loadLocalNameplatePref();
        if (pref !== "auto") return;

        const unlockedIds = evaluateAchievements(
          (sessionsRes.sessions || []) as SessionForAchievements[]
        )
          .filter((a) => a.unlocked)
          .map((a) => a.id);
        const highestNp =
          resolveActiveNameplateEffect("auto", unlockedIds)?.id ?? null;
        if (!highestNp) return;

        const remoteNp = resolveDisplayNameplateFromProfileEffect(raw);
        const localNp = loadLocalResolvedNameplate();
        if (remoteNp === highestNp && localNp === highestNp) return;

        notifyNameplateEffectUpdated("auto", highestNp);
        if (remoteNp !== highestNp) {
          const encoded = encodeProfileEffectBundle(
            bundle.effectPref,
            bundle.customGifUrl,
            bundle.profileQuote ?? loadLocalProfileQuote(),
            { pref: "auto", resolvedId: highestNp }
          );
          await supabase
            .from("profiles")
            .update({ profile_effect: encoded })
            .eq("user_id", userId);
        }
      } catch {
        // Ignore transient sync errors
      }
    };

    const loadProfileBadge = async (userId: string, email?: string) => {
      const res = await supabase
        .from("profiles")
        .select("username, avatar_url")
        .eq("user_id", userId)
        .maybeSingle();

      let nextName = email || "?";
      let nextAvatar: string | null = null;

      if (res.error && res.error.message.includes("avatar_url")) {
        const fallback = await supabase
          .from("profiles")
          .select("username")
          .eq("user_id", userId)
          .maybeSingle();
        nextName = fallback.data?.username || email || "?";
        nextAvatar = null;
      } else {
        nextName = res.data?.username || email || "?";
        nextAvatar = res.data?.avatar_url ?? null;
      }

      setDisplayName(nextName);
      setAvatarUrl(nextAvatar);

      try {
        const cacheAvatar =
          nextAvatar && nextAvatar.length <= 64000 ? nextAvatar : null;
        sessionStorage.setItem(
          `${NAVBAR_CACHE_PREFIX}${userId}`,
          JSON.stringify({ displayName: nextName, avatarUrl: cacheAvatar })
        );
      } catch {
        // Ignore storage errors
      }
    };

    const checkUser = async () => {
      const native = Capacitor.isNativePlatform();
      setIsNativeApp(native);
      const user = await getFastSessionUser();

      setIsLoggedIn(!!user);
      if (user) {
        try {
          const cached = sessionStorage.getItem(`${NAVBAR_CACHE_PREFIX}${user.id}`);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              displayName?: string;
              avatarUrl?: string | null;
            };
            if (parsed.displayName) setDisplayName(parsed.displayName);
            if ("avatarUrl" in parsed) setAvatarUrl(parsed.avatarUrl ?? null);
          }
        } catch {
          // Ignore malformed cache
        }
        setEffectId(loadResolvedActiveEffectId());
        await loadProfileBadge(user.id, user.email);
        void autoSyncHighestNameplate(user.id);
      } else {
        lastAutoSyncedNameplateRef.current = null;
        setAvatarUrl(null);
        setEffectId(null);
      }
    };

    checkUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      setIsLoggedIn(!!user);
      if (user) {
        setEffectId(loadResolvedActiveEffectId());
        loadProfileBadge(user.id, user.email);
        void autoSyncHighestNameplate(user.id);
      } else {
        lastAutoSyncedNameplateRef.current = null;
        setAvatarUrl(null);
        setEffectId(null);
      }
    });

    const handleAvatarUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ avatarUrl: string | null }>;
      setAvatarUrl(custom.detail?.avatarUrl ?? null);
    };

    const handleEffectUpdated = (event: Event) => {
      const custom = event as CustomEvent<{
        resolvedEffectId?: ProfileEffectId | null;
      }>;
      setEffectId(custom.detail?.resolvedEffectId ?? null);
    };

    window.addEventListener("profile-avatar-updated", handleAvatarUpdated);
    window.addEventListener("profile-effect-updated", handleEffectUpdated);

    const handleOpenFeedback = () => {
      setBellOpen(false);
      setAmbientOpen(false);
      setFeedbackOpen(true);
    };
    window.addEventListener("open-studytracker-feedback", handleOpenFeedback);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("profile-avatar-updated", handleAvatarUpdated);
      window.removeEventListener("profile-effect-updated", handleEffectUpdated);
      window.removeEventListener("open-studytracker-feedback", handleOpenFeedback);
    };
  }, []);

  useEffect(() => {
    if (!bellOpen && !ambientOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      if (
        bellContainerRef.current &&
        !bellContainerRef.current.contains(e.target as Node)
      ) {
        setBellOpen(false);
        setAmbientOpen(false);
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBellOpen(false);
        setAmbientOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [bellOpen, ambientOpen]);

  const handleLogout = async () => {
    setBellOpen(false);
    setAmbientOpen(false);
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i -= 1) {
        const key = sessionStorage.key(i);
        if (key && key.startsWith("studytracker_")) {
          sessionStorage.removeItem(key);
        }
      }
    } catch {
      // Ignore storage errors
    }
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const desktopLinks = isLoggedIn
    ? [
        { href: "/dashboard", label: "Dashboard" },
        { href: "/timer", label: "Timer" },
        { href: "/subject", label: "Subjects" },
        { href: "/history", label: "History" },
        { href: "/friends", label: "Friends" },
        { href: "/invite", label: "Invite" },
        { href: "/profile", label: "Profile" },
        ...(!isNativeApp
          ? [
              { href: "/pricing", label: "Pricing" },
              { href: "/download", label: "App" },
            ]
          : []),
      ]
    : [
        { href: "/timer", label: "Timer" },
        ...(!isNativeApp
          ? [
              { href: "/pricing", label: "Pricing" },
              { href: "/download", label: "Download App" },
            ]
          : []),
      ];

  const mobileTabs = isLoggedIn
    ? [
        {
          href: "/dashboard",
          label: "Home",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <rect x="3" y="3" width="7" height="9" rx="1.5" />
              <rect x="14" y="3" width="7" height="5" rx="1.5" />
              <rect x="14" y="12" width="7" height="9" rx="1.5" />
              <rect x="3" y="16" width="7" height="5" rx="1.5" />
            </svg>
          ),
        },
        {
          href: "/timer",
          label: "Timer",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5" />
              <path d="M10 2h4" />
            </svg>
          ),
        },
        {
          href: "/subject",
          label: "Subjects",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
              <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
            </svg>
          ),
        },
        {
          href: "/history",
          label: "History",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
              <path d="M3 3v5h5" />
              <path d="M12 7v5l4 2" />
            </svg>
          ),
        },
        {
          href: "/friends",
          label: "Friends",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          ),
        },
      ]
    : [
        {
          href: "/timer",
          label: "Timer",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <circle cx="12" cy="13" r="8" />
              <path d="M12 9v4l2.5 2.5" />
              <path d="M10 2h4" />
            </svg>
          ),
        },
        {
          href: "/login",
          label: "Login",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
              <polyline points="10 17 15 12 10 7" />
              <line x1="15" y1="12" x2="3" y2="12" />
            </svg>
          ),
        },
        {
          href: "/register",
          label: "Sign Up",
          icon: (
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-[18px] w-[18px]"
            >
              <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="8.5" cy="7" r="4" />
              <line x1="20" y1="8" x2="20" y2="14" />
              <line x1="23" y1="11" x2="17" y2="11" />
            </svg>
          ),
        },
      ];

  const handleOfflineBadgeClick = async () => {
    if (!isOnline) {
      toast.info(
        "Offline mode active",
        offlineQueueCount > 0
          ? `${offlineQueueCount} session(s) are safely saved on this device and will sync automatically when you're back online.`
          : "Any sessions you finish while offline are saved locally and auto-sync later."
      );
      return;
    }
    if (offlineQueueCount === 0 || isFlushingOffline) return;
    setIsFlushingOffline(true);
    try {
      const user = await getFastSessionUser();
      if (!user) return;
      const res = await flushOfflineSessionQueue(user.id);
      setOfflineQueueCount(res.remainingCount);
      if (res.syncedCount > 0) {
        toast.success(
          `Synced ${res.syncedCount} offline ${res.syncedCount === 1 ? "session" : "sessions"}!`
        );
      } else if (res.remainingCount > 0) {
        toast.info("Still waiting to sync", "Check your connection and tap again.");
      }
    } finally {
      setIsFlushingOffline(false);
    }
  };

  const renderOfflineStatusPill = (compact: boolean) => {
    if (isOnline && offlineQueueCount === 0) return null;
    return (
      <button
        type="button"
        onClick={() => void handleOfflineBadgeClick()}
        disabled={isFlushingOffline}
        title={
          !isOnline
            ? "Offline mode — tap for details"
            : `${offlineQueueCount} offline session(s) queued — tap to sync now`
        }
        className={`inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-2 text-[10px] font-semibold tabular-nums transition ${
          !isOnline
            ? "border-amber-400/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20"
            : "border-emerald-400/35 bg-emerald-500/12 text-emerald-200 hover:bg-emerald-500/20"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            !isOnline ? "bg-amber-400" : "animate-pulse bg-emerald-400"
          }`}
        />
        <span>
          {!isOnline
            ? compact
              ? offlineQueueCount > 0
                ? `${offlineQueueCount}q`
                : "Offline"
              : offlineQueueCount > 0
                ? `Offline · ${offlineQueueCount} queued`
                : "Offline"
            : isFlushingOffline
              ? compact
                ? "…"
                : "Syncing…"
              : compact
                ? `${offlineQueueCount}q`
                : `Sync ${offlineQueueCount}`}
        </span>
      </button>
    );
  };

  const renderFeedbackButton = () => (
    <button
      type="button"
      onClick={() => {
        setBellOpen(false);
        setAmbientOpen(false);
        setFeedbackOpen(true);
      }}
      aria-label="Report a bug or give feedback"
      title="Report a Bug / Give Feedback"
      className="flex h-8 w-8 items-center justify-center rounded-full border border-white/12 bg-white/[0.03] text-white/75 transition hover:border-emerald-400/40 hover:bg-emerald-500/10 hover:text-emerald-300"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-4 w-4"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    </button>
  );

  const renderBellIcon = (muted: boolean, className = "h-4 w-4") =>
    muted ? (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      >
        <path d="M10.268 21a2 2 0 0 0 3.464 0" />
        <path d="M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742" />
        <path d="m2 2 20 20" />
        <path d="M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05" />
      </svg>
    ) : (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
      >
        <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.73 21a2 2 0 0 1-3.46 0" />
      </svg>
    );

  const renderMuteToggleButton = (compact = false) => (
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
      title={
        allNotificationsMuted
          ? "All notifications are off — click to turn back on"
          : "Turn off all notifications"
      }
      className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 transition ${
        allNotificationsMuted
          ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
          : "border-white/12 bg-white/[0.03] text-white/80 hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
      }`}
    >
      {renderBellIcon(
        allNotificationsMuted,
        `h-3.5 w-3.5 shrink-0 ${
          allNotificationsMuted ? "text-rose-300" : "text-emerald-400"
        }`
      )}
      {compact ? (
        <span className="text-[10px] font-semibold leading-none">
          {allNotificationsMuted ? "Off" : "On"}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`flex h-3.5 w-6 items-center rounded-full p-0.5 transition-colors ${
            allNotificationsMuted ? "bg-white/15" : "bg-emerald-400/90"
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full transition-transform ${
              allNotificationsMuted
                ? "translate-x-0 bg-rose-200"
                : "translate-x-2.5 bg-black"
            }`}
          />
        </span>
      )}
    </button>
  );

  const renderEffectsToggleButton = (compact = false) => (
    <button
      type="button"
      role="switch"
      aria-checked={!effectsDisabled}
      onClick={() => {
        triggerHaptic("light");
        notifyEffectsDisabledUpdated(!effectsDisabled);
      }}
      aria-label={
        effectsDisabled
          ? "Turn on all special effects"
          : "Turn off all special effects"
      }
      title={
        effectsDisabled
          ? "All special effects are off — click to turn back on"
          : "Turn off all special effects (profile, nameplates, music, GIFs & ambient)"
      }
      className={`flex shrink-0 items-center gap-1.5 rounded-full border transition ${
        compact ? "h-7 px-2" : "h-8 px-2"
      } ${
        effectsDisabled
          ? "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
          : "border-white/12 bg-white/[0.03] text-white/80 hover:border-white/25 hover:bg-white/[0.08] hover:text-white"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`h-3.5 w-3.5 shrink-0 ${
          effectsDisabled ? "text-rose-300" : "text-emerald-400"
        }`}
      >
        <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
        {effectsDisabled && <line x1="3" y1="3" x2="21" y2="21" strokeWidth="2.2" />}
      </svg>
      {compact ? (
        <span className="text-[10px] font-semibold leading-none">
          {effectsDisabled ? "FX Off" : "FX"}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`flex h-3.5 w-6 items-center rounded-full p-0.5 transition-colors ${
            effectsDisabled ? "bg-white/15" : "bg-emerald-400/90"
          }`}
        >
          <span
            className={`h-2.5 w-2.5 rounded-full transition-transform ${
              effectsDisabled
                ? "translate-x-0 bg-rose-200"
                : "translate-x-2.5 bg-black"
            }`}
          />
        </span>
      )}
    </button>
  );

  const isAmbientOn = ambientBg !== "off" && !effectsDisabled;

  const renderAmbientButton = () => (
    <button
      type="button"
      onClick={() => {
        setBellOpen(false);
        setAmbientOpen((prev) => !prev);
      }}
      aria-label="Toggle or choose soothing ambient background"
      aria-expanded={ambientOpen}
      title={
        isAmbientOn
          ? "Ambient backdrop is On — click to customize or turn off"
          : "Ambient backdrop is Off — click to turn on"
      }
      className={`relative flex h-7 w-7 items-center justify-center rounded-full border transition md:h-8 md:w-8 ${
        isAmbientOn
          ? "border-emerald-400/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20"
          : "border-white/[0.08] bg-white/[0.03] text-white/55 hover:bg-white/[0.08] hover:text-white"
      }`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="h-3.5 w-3.5 md:h-4 md:w-4"
      >
        <path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" />
      </svg>
      {isAmbientOn && (
        <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#09090b]" />
      )}
    </button>
  );

  const renderBellButton = () => (
    <button
      type="button"
      onClick={() => {
        setAmbientOpen(false);
        setBellOpen((prev) => {
          const next = !prev;
          if (next) {
            void refreshPendingFriendRequests();
          }
          return next;
        });
      }}
      aria-label="Notifications"
      className={`relative flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.03] transition hover:bg-white/[0.08] hover:text-white md:h-8 md:w-8 ${
        allNotificationsMuted ? "text-white/40" : "text-white/80"
      }`}
    >
      {renderBellIcon(allNotificationsMuted, "h-3.5 w-3.5 md:h-4 md:w-4")}

      {!allNotificationsMuted && unreadCount > 0 && (
        <span className="absolute -right-1 -top-1 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-emerald-400 px-1 text-[9px] font-bold text-black md:h-4 md:min-w-4 md:text-[10px]">
          {unreadCount > 9 ? "9+" : unreadCount}
        </span>
      )}
    </button>
  );

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.05] bg-[#09090b]/82 pt-[env(safe-area-inset-top)] backdrop-blur-2xl">
        <nav
          ref={bellContainerRef}
          className="relative mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-3.5 sm:px-6 md:h-16"
        >
          {/* Brand Logo */}
          <Link
            href={isNativeApp && isLoggedIn ? "/dashboard" : "/"}
            className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[15px] font-semibold tracking-tight md:text-lg md:font-bold"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30 md:h-7 md:w-7">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-3.5 w-3.5"
              >
                <circle cx="12" cy="13" r="8" />
                <path d="M12 9v4l2.5 2" />
                <path d="M10 2h4" />
              </svg>
            </span>
            <span>StudyTracker</span>
          </Link>

          {/* Desktop Center Pill Navigation */}
          <div className="hidden items-center gap-0.5 rounded-full border border-white/[0.08] bg-white/[0.03] p-1 md:flex lg:gap-1">
            {desktopLinks.map((link) => {
              const active = isActive(link.href);
              const isInviteLink = link.href === "/invite";
              const isAppLink = link.href === "/download";
              const shouldGlow = isAppLink && !active && showAppNavGlow;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={isAppLink ? markAppNavClicked : undefined}
                  className={`relative whitespace-nowrap rounded-full px-2 py-1.5 text-[11px] font-medium transition lg:text-xs xl:px-2.5 ${
                    active
                      ? "bg-white text-black shadow-sm"
                      : shouldGlow
                        ? "st-app-nav-glow inline-flex items-center gap-1.5 border border-emerald-400/70 bg-emerald-500/20 font-semibold text-emerald-100 hover:bg-emerald-500/30"
                        : isInviteLink
                          ? "text-amber-300 hover:bg-amber-400/10 hover:text-amber-200"
                          : "text-white/65 hover:text-white"
                  }`}
                >
                  {shouldGlow && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-300"
                    />
                  )}
                  <span>{isInviteLink ? "🎁 Invite" : link.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Desktop Right Actions */}
          <div className="hidden shrink-0 items-center gap-1.5 md:flex">
            {isLoggedIn && (
              <button
                type="button"
                onClick={() => setCommandOpen(true)}
                title="Quick Command Palette (Ctrl/Cmd + K)"
                className="hidden h-8 shrink-0 items-center rounded-full border border-white/12 bg-white/[0.03] px-2 text-[11px] font-medium text-white/65 transition hover:border-white/25 hover:text-white 2xl:inline-flex"
              >
                <kbd className="rounded border border-white/15 bg-black/50 px-1 py-0.5 font-mono text-[9px] text-white/55">
                  ⌘K
                </kbd>
              </button>
            )}
            {renderOfflineStatusPill(false)}
            {renderMuteToggleButton(false)}
            {renderEffectsToggleButton(false)}
            {renderAmbientButton()}
            {renderFeedbackButton()}
            {isLoggedIn ? (
              <>
                {renderBellButton()}

                <Link
                  href="/settings"
                  aria-label="Settings"
                  className={`flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-2 text-xs font-medium transition 2xl:px-2.5 ${
                    isActive("/settings")
                      ? "border-white/30 bg-white/10 text-white"
                      : "border-white/12 bg-white/[0.03] text-white/80 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <UserAvatar
                    avatarUrl={avatarUrl}
                    name={displayName}
                    size="xs"
                    effectId={effectId}
                    className="!h-5 !w-5 !text-[10px]"
                  />
                  <span className="hidden 2xl:inline">Settings</span>
                </Link>

                <button
                  onClick={handleLogout}
                  className="h-8 shrink-0 whitespace-nowrap rounded-full border border-white/12 px-2.5 text-xs font-medium text-white/70 transition hover:border-white/25 hover:text-white"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="flex h-8 items-center rounded-full border border-white/15 px-4 text-xs font-medium text-white/85 transition hover:bg-white/5"
                >
                  Login
                </Link>

                <Link
                  href="/register"
                  className="flex h-8 items-center rounded-full bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  Sign Up
                </Link>
              </>
            )}
          </div>

          {/* Mobile Top Right Actions (Clean & Uncluttered) */}
          <div className="flex items-center gap-1.5 md:hidden">
            {renderOfflineStatusPill(true)}
            {!isNativeApp && !isLoggedIn && (
              <>
                {renderAmbientButton()}
                <Link
                  href="/pricing"
                  className={`flex h-8 items-center rounded-full border px-3 text-xs font-medium transition ${
                    isActive("/pricing")
                      ? "border-white/35 bg-white/15 text-white"
                      : "border-white/15 bg-white/[0.03] text-white/80"
                  }`}
                >
                  Pricing
                </Link>
                <Link
                  href="/download"
                  onClick={markAppNavClicked}
                  className={`flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition ${
                    isActive("/download")
                      ? "border-white/35 bg-white/15 text-white"
                      : showAppNavGlow
                        ? "st-app-nav-glow border-emerald-400/70 bg-emerald-500/20 font-semibold text-emerald-100"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  }`}
                >
                  {showAppNavGlow && !isActive("/download") && (
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-emerald-300"
                    />
                  )}
                  <span>App</span>
                </Link>
              </>
            )}

            {isLoggedIn && (
              <>
                <Link
                  href="/invite"
                  className={`flex h-7 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition ${
                    isActive("/invite")
                      ? "border-white/35 bg-white text-black"
                      : "border-amber-300/20 bg-amber-400/[0.08] text-amber-200/90 hover:bg-amber-400/15"
                  }`}
                >
                  <span aria-hidden="true">🎁</span>
                  <span>Invite</span>
                </Link>

                {renderEffectsToggleButton(true)}
                {renderAmbientButton()}
                {renderBellButton()}

                <Link
                  href="/settings"
                  aria-label="Account Settings"
                  className={`rounded-full p-0.5 transition ${
                    isActive("/settings") ? "ring-2 ring-white" : ""
                  }`}
                >
                  <UserAvatar
                    avatarUrl={avatarUrl}
                    name={displayName}
                    size="xs"
                    effectId={effectId}
                    className="!h-6.5 !w-6.5"
                  />
                </Link>
              </>
            )}
          </div>

          {/* Notification Bell Dropdown */}
          {bellOpen && isLoggedIn && (
            <div className="absolute right-4 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl border border-white/12 bg-[#111113] shadow-2xl sm:right-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="text-xs font-semibold tracking-wide uppercase text-white/75">
                  Notifications
                </span>

                <div className="flex items-center gap-3 text-xs">
                  {notifications.some((n) => !n.read) && (
                    <button
                      type="button"
                      onClick={markAllAsRead}
                      className="text-emerald-400 hover:underline"
                    >
                      Mark all read
                    </button>
                  )}
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={clearNotifications}
                      className="text-white/45 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    All notifications
                  </p>
                  <p className="text-[11px] text-white/50">
                    {allNotificationsMuted
                      ? "All alerts, reminders & pop-ups are turned off"
                      : "Alerts, reminders & live friend pop-ups are active"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!allNotificationsMuted}
                  onClick={() => {
                    triggerHaptic("light");
                    toggleAllNotificationsMuted();
                  }}
                  className={`h-7 min-w-[48px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition ${
                    allNotificationsMuted
                      ? "border border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                      : "bg-emerald-400 text-black hover:bg-emerald-300"
                  }`}
                >
                  {allNotificationsMuted ? "Off" : "On"}
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-white/[0.02] px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-white">
                    Special effects
                  </p>
                  <p className="text-[11px] text-white/50">
                    {effectsDisabled
                      ? "Profile, nameplate, music, GIF & ambient effects are off"
                      : "Profile, nameplate, music, GIF & ambient effects are active"}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={!effectsDisabled}
                  onClick={() => {
                    triggerHaptic("light");
                    notifyEffectsDisabledUpdated(!effectsDisabled);
                  }}
                  className={`h-7 min-w-[48px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition ${
                    effectsDisabled
                      ? "border border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                      : "bg-emerald-400 text-black hover:bg-emerald-300"
                  }`}
                >
                  {effectsDisabled ? "Off" : "On"}
                </button>
              </div>

              <div className="max-h-80 overflow-y-auto">
                {pendingFriendRequests.length > 0 && (
                  <div className="border-b border-white/[0.08] bg-emerald-500/[0.03]">
                    <div className="flex items-center justify-between gap-2 px-4 pb-1.5 pt-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-300">
                          Friend requests
                        </span>
                        <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500/20 px-1 text-[10px] font-bold text-emerald-300">
                          {pendingFriendRequests.length}
                        </span>
                      </div>
                      <Link
                        href="/friends"
                        onClick={() => setBellOpen(false)}
                        className="text-[11px] font-medium text-white/55 transition hover:text-white"
                      >
                        View all →
                      </Link>
                    </div>

                    <div className="divide-y divide-white/[0.05]">
                      {pendingFriendRequests.map((req) => {
                        const busy = processingFriendRequestIds.includes(req.id);
                        const profileHref =
                          req.username !== "student"
                            ? `/u/${encodeURIComponent(req.username)}`
                            : "/friends";

                        return (
                          <div key={req.id} className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <UserAvatar
                                avatarUrl={req.avatarUrl}
                                name={req.username}
                                size="xs"
                              />
                              <div className="min-w-0 flex-1">
                                <Link
                                  href={profileHref}
                                  onClick={() => setBellOpen(false)}
                                  className="block truncate font-mono text-xs font-semibold text-white transition hover:text-emerald-300"
                                >
                                  @{req.username}
                                </Link>
                                <p className="text-[10px] text-white/50">
                                  wants to be friends · {formatRelativeTime(req.createdAt)}
                                </p>
                              </div>
                            </div>

                            <div className="mt-2 flex items-center gap-2 pl-8">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  triggerHaptic("success");
                                  void acceptFriendRequest(req.id);
                                }}
                                className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-50"
                              >
                                <svg
                                  viewBox="0 0 24 24"
                                  fill="none"
                                  stroke="currentColor"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                  className="h-3.5 w-3.5"
                                >
                                  <path d="M20 6 9 17l-5-5" />
                                </svg>
                                {busy ? "Accepting..." : "Accept"}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => {
                                  triggerHaptic("light");
                                  void rejectFriendRequest(req.id);
                                }}
                                className="flex-1 rounded-lg border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                              >
                                {busy ? "..." : "Reject"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {pendingFriendRequests.length === 0 && notifications.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-white/45">
                    No notifications right now.
                  </p>
                ) : (
                  notifications.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      onClick={() => {
                        markAsRead(item.id);
                        setBellOpen(false);
                      }}
                      className={`flex items-start gap-3 border-b border-white/[0.05] px-4 py-3 transition hover:bg-white/[0.04] last:border-b-0 ${
                        item.read ? "opacity-65" : "bg-white/[0.02]"
                      }`}
                    >
                      <span className="mt-0.5 text-base">{item.icon}</span>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-white">
                            {item.title}
                          </p>
                          {!item.read && (
                            <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-white/60">
                          {item.body}
                        </p>
                        <p className="mt-1 text-[10px] text-white/35">
                          {formatRelativeTime(item.createdAt)}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-black/40 px-4 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setBellOpen(false);
                    setFeedbackOpen(true);
                  }}
                  className="text-xs font-medium text-white/65 transition hover:text-white"
                >
                  💬 Send feedback
                </button>
                <Link
                  href="/settings"
                  onClick={() => setBellOpen(false)}
                  className="text-xs text-white/65 hover:text-white"
                >
                  Settings →
                </Link>
              </div>
            </div>
          )}

          {/* Ambient Background Quick Switcher */}
          {ambientOpen && (
            <div className="absolute right-4 top-full z-50 mt-2 w-[calc(100vw-2rem)] max-w-xs overflow-hidden rounded-2xl border border-white/12 bg-[#111113]/95 shadow-2xl backdrop-blur-xl sm:right-6">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <div>
                  <span className="text-xs font-semibold tracking-wide uppercase text-white/80">
                    Nature Backdrop
                  </span>
                  <p className="text-[10px] text-white/45">
                    Soothing natural effects behind every page
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAmbientOn}
                  onClick={() => {
                    triggerHaptic("light");
                    toggleAmbientBackground();
                  }}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    isAmbientOn
                      ? "bg-emerald-400 text-black hover:bg-emerald-300"
                      : "border border-white/15 bg-white/[0.04] text-white/65 hover:text-white"
                  }`}
                >
                  {isAmbientOn ? "On" : "Off"}
                </button>
              </div>

              <div className="space-y-1 p-2">
                {AMBIENT_BACKGROUNDS.map((preset) => {
                  const selected = ambientBg === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        saveAndApplyAmbientBackground(preset.id);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition ${
                        selected
                          ? "border-emerald-400/40 bg-white/[0.08]"
                          : "border-transparent hover:border-white/10 hover:bg-white/[0.04]"
                      }`}
                    >
                      <span
                        className="h-6 w-6 shrink-0 rounded-lg ring-1 ring-white/15"
                        style={{ background: preset.previewGradient }}
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-semibold text-white">
                          {preset.emoji} {preset.name}
                        </p>
                        <p className="truncate text-[10px] text-white/45">
                          {preset.description}
                        </p>
                      </div>
                      {selected && (
                        <span className="shrink-0 rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-black">
                          On
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {isLoggedIn && (
                <div className="flex items-center justify-between border-t border-white/[0.08] bg-black/40 px-4 py-2 text-[11px] text-white/50">
                  <span>{isAmbientOn ? "OLED Black paused" : "Pure Dark / OLED"}</span>
                  <Link
                    href="/settings"
                    onClick={() => setAmbientOpen(false)}
                    className="font-medium text-white/75 hover:text-white"
                  >
                    Appearance →
                  </Link>
                </div>
              )}
            </div>
          )}
        </nav>
      </header>

      {/* Equal-Grid Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.06] bg-[#09090b]/92 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-2xl md:hidden"
      >
        <div
          className={`mx-auto grid h-[52px] max-w-md items-center px-1 ${
            isLoggedIn ? "grid-cols-5" : "grid-cols-3"
          }`}
        >
          {mobileTabs.map((tab) => {
            const active = isActive(tab.href);

            return (
              <Link
                key={tab.href}
                href={tab.href}
                onClick={() => triggerHaptic("light")}
                className={`flex flex-col items-center justify-center gap-0.5 py-0.5 text-[10px] font-medium tracking-tight leading-none transition ${
                  active ? "text-white" : "text-white/40 active:text-white/75"
                }`}
              >
                <span
                  className={`flex h-6 w-9 items-center justify-center rounded-full transition ${
                    active
                      ? "bg-white/[0.09] text-white"
                      : ""
                  }`}
                >
                  {tab.icon}
                </span>
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {feedbackOpen && (
        <FeedbackModal
          open={feedbackOpen}
          onClose={() => setFeedbackOpen(false)}
        />
      )}

      {commandOpen && (
        <CommandPalette
          open={commandOpen}
          onClose={() => setCommandOpen(false)}
        />
      )}
    </>
  );
}
