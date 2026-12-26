"use client";

import { Capacitor } from "@capacitor/core";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { openFeedbackModal } from "@/components/feedback-modal";
import { ProBadge } from "@/components/pro-gate-badge";

const BillingSettingsCard = dynamic(
  () => import("@/components/billing-settings-card"),
  { ssr: false }
);
const DistractionSitesManager = dynamic(
  () => import("@/components/distraction-sites-manager"),
  { ssr: false }
);
const OwnerGiftPanel = dynamic(
  () => import("@/components/owner-gift-panel"),
  { ssr: false }
);
const ProfileEffectPicker = dynamic(
  () => import("@/components/profile-effect-picker"),
  { ssr: false }
);
const ReferralHubCard = dynamic(
  () => import("@/components/referral-hub-card"),
  { ssr: false }
);
import {
  BILLING_UPDATED_EVENT,
  loadUserBillingProfile,
} from "@/lib/billing";
import {
  exportStudyCalendarIcs,
  type CalendarExamItem,
} from "@/lib/calendar-export";
import { useAmbientBackground } from "@/components/ambient-background";
import {
  AMBIENT_BACKGROUNDS,
  AMBIENT_BACKGROUND_UPDATED_EVENT,
  saveAndApplyAmbientBackground,
  toggleAmbientBackground,
} from "@/lib/ambient-background";
import {
  COLOR_MODE_UPDATED_EVENT,
  loadColorModePreference,
  saveAndApplyColorMode,
  type ColorModePreference,
} from "@/lib/color-mode";
import { useResolvedColorMode } from "@/components/color-mode-sync";
import {
  PRO_ACCENT_THEMES,
  loadOledMode,
  loadSavedProTheme,
  saveAndApplyOledMode,
  saveAndApplyProTheme,
  type ProAccentThemeId,
} from "@/lib/pro-theme";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import { useEffectsDisabled } from "@/components/use-effects-disabled";
import UserAvatar from "@/components/user-avatar";
import {
  evaluateAchievements,
  type Achievement,
  type SessionForAchievements,
} from "@/lib/achievements";
import { notifyAvatarUpdated, resizeAvatarFile } from "@/lib/avatar";
import { uploadImageDataUrlToStorage } from "@/lib/media-storage";
import { fetchUnlockedChallengeEffectsForUsers } from "@/lib/challenges";
import {
  encodeProfileEffectBundle,
  loadLocalProfileEffectBundle,
  loadLocalProfileQuote,
  loadUnlockedChallengeEffects,
  MAX_PROFILE_QUOTE_CHARS,
  mergeUnlockKeys,
  notifyEffectsDisabledUpdated,
  notifyProfileQuoteUpdated,
  parseProfileEffectBundle,
  PROFILE_QUOTE_UPDATED_EVENT,
  resolveActiveProfileEffect,
  resolveProfileQuote,
  sanitizeProfileQuote,
  saveLocalProfileQuote,
  saveResolvedActiveEffectId,
  saveUnlockedChallengeEffects,
  type ProfileEffectId,
  type ProfileEffectPreference,
} from "@/lib/profile-effects";
import { exportSessionsToCsv, type CsvSessionRow } from "@/lib/csv-export";
import {
  exportLocalStudyBackup,
  importLocalStudyBackup,
} from "@/lib/local-backup";
import {
  CLOUD_PREFS_HYDRATED_EVENT,
  pushCloudPreferencesNow,
} from "@/lib/cloud-prefs-sync";
import {
  loadLocalNameplatePref,
  loadLocalResolvedNameplate,
  notifyNameplateEffectUpdated,
  resolveActiveNameplateEffect,
  resolveDisplayNameplateFromProfileEffect,
} from "@/lib/nameplate-effects";
import {
  DEFAULT_PRIVACY_PREFS,
  loadPrivacyPrefs,
  PRIVACY_PREFS_UPDATED_EVENT,
  savePrivacyPrefs,
  syncGhostModeSetting,
  type PrivacyPrefs,
} from "@/lib/privacy-prefs";
import {
  COURSE_PROFILE_UPDATED_EVENT,
  STUDY_FIELDS,
  getResourcePlatformMeta,
  loadUserCourseProfile,
  saveUserCourseProfile,
  validateAndNormalizeResourceUrl,
  type StudyFieldId,
} from "@/lib/course-hub";
import { clearUserCountry, syncUserCountryFromIp } from "@/lib/country-sync";
import {
  loadLocalShareListening,
  NOW_PLAYING_UPDATED_EVENT,
  saveLocalShareListening,
  saveShareListeningSetting,
} from "@/lib/now-playing";
import {
  DEFAULT_WEEKDAY_GOAL_SCHEDULE,
  loadWeekdayGoalSchedule,
  saveWeekdayGoalSchedule,
  type WeekdayGoalSchedule,
} from "@/lib/weekday-goals";
import {
  loadHapticsEnabled,
  loadSoundCuesEnabled,
  playCompletionChime,
  playSubtleCue,
  primeAudioEngine,
  saveHapticsEnabled,
  saveSoundCuesEnabled,
  triggerHaptic,
} from "@/lib/haptics-audio";
import {
  DEFAULT_NOTIFICATION_PREFS,
  getExactAlarmPermissionState,
  getLocalDateKey,
  getNotificationPermissionState,
  loadNotificationPrefs,
  openExactAlarmSettings,
  requestNotificationPermissions,
  saveNotificationPrefs,
  sendInstantSystemNotification,
  type NotificationPermissionState,
  type NotificationPrefs,
} from "@/lib/notifications";
import { openIosInstallPrompt } from "@/lib/ios-pwa";
import {
  formatPhilosopherQuote,
  getPhilosopherQuoteForSlot,
} from "@/lib/philosopher-quotes";
import { CURRENT_APP_VERSION } from "@/lib/app-version";
import { startAppGuideTour } from "@/lib/app-guide";
import { openWhatsNewModal } from "@/lib/changelog";
import {
  readCachedSessions,
  syncUserSessionsDelta,
} from "@/lib/local-study-cache";
import {
  flushOfflineSessionQueue,
  getOfflineQueueCount,
} from "@/lib/offline-session-queue";
import {
  loadSmartRemindersEnabled,
  saveSmartRemindersEnabled,
} from "@/lib/smart-reminders";
import { SITE_URL } from "@/lib/site-config";
import { supabase } from "@/lib/supabase";

export default function SettingsPage() {
  const router = useRouter();
  const {
    toast,
    setAllNotificationsMuted,
    availableUpdate,
    checkForAppUpdate,
    refreshSchedules,
  } = useNotifications();
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const effectsDisabled = useEffectsDisabled();
  const avatarInputId = useId();

  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [hasProfileRow, setHasProfileRow] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState("");
  const [isSavingAvatar, setIsSavingAvatar] = useState(false);
  const [achievements, setAchievements] = useState<Achievement[]>(() =>
    evaluateAchievements([])
  );
  const [effectPref, setEffectPref] = useState<ProfileEffectPreference>("auto");
  const [customGifUrl, setCustomGifUrl] = useState<string | null>(null);
  const [profileQuote, setProfileQuote] = useState<string | null>(null);
  const [isEditingQuote, setIsEditingQuote] = useState(false);
  const [quoteDraft, setQuoteDraft] = useState("");
  const [isSavingQuote, setIsSavingQuote] = useState(false);
  const [unlockedChallengeEffects, setUnlockedChallengeEffects] = useState<
    ProfileEffectId[]
  >([]);
  const [isLoading, setIsLoading] = useState(true);

  // Notification preferences
  const [notifPermission, setNotifPermission] =
    useState<NotificationPermissionState>("prompt");
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(
    DEFAULT_NOTIFICATION_PREFS
  );
  const [exactAlarmPerm, setExactAlarmPerm] = useState<
    "granted" | "denied" | "prompt" | "unsupported"
  >("unsupported");
  const [smartRemindersOn, setSmartRemindersOn] = useState(() =>
    loadSmartRemindersEnabled()
  );

  const [isEditingEmail, setIsEditingEmail] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [confirmNewEmail, setConfirmNewEmail] = useState("");
  const [pendingNewEmail, setPendingNewEmail] = useState<string | null>(null);
  const [emailMessage, setEmailMessage] = useState("");
  const [emailMessageTone, setEmailMessageTone] = useState<
    "neutral" | "success" | "error"
  >("neutral");
  const [isSavingEmail, setIsSavingEmail] = useState(false);
  const [isRefreshingEmailStatus, setIsRefreshingEmailStatus] = useState(false);
  const [isResendingEmail, setIsResendingEmail] = useState(false);

  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordMessage, setPasswordMessage] = useState("");
  const [isSavingPassword, setIsSavingPassword] = useState(false);

  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isExportingFullJson, setIsExportingFullJson] = useState(false);
  const [isExportingIcs, setIsExportingIcs] = useState(false);
  const [privacyPrefs, setPrivacyPrefs] = useState<PrivacyPrefs>(
    DEFAULT_PRIVACY_PREFS
  );
  const [showAdvancedPrivacy, setShowAdvancedPrivacy] = useState(false);
  const [isSavingGhostMode, setIsSavingGhostMode] = useState(false);
  const [isSyncingCloudPrefs, setIsSyncingCloudPrefs] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [isPro, setIsPro] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const ambientBg = useAmbientBackground();
  const [accentTheme, setAccentTheme] = useState<ProAccentThemeId>("emerald");
  const [oledMode, setOledMode] = useState(false);
  const [colorModePref, setColorModePref] =
    useState<ColorModePreference>("system");
  const resolvedColorMode = useResolvedColorMode();
  const [syncMeta, setSyncMeta] = useState<{
    cachedCount: number;
    pendingQueueCount: number;
    lastDeltaSyncAt: number | null;
  }>({
    cachedCount: 0,
    pendingQueueCount: 0,
    lastDeltaSyncAt: null,
  });
  const [isForcingSync, setIsForcingSync] = useState(false);

  const refreshSyncMeta = useCallback((uid: string) => {
    const payload = readCachedSessions(uid);
    setSyncMeta({
      cachedCount: payload?.sessions.length ?? 0,
      pendingQueueCount: getOfflineQueueCount(uid),
      lastDeltaSyncAt: payload?.lastDeltaSyncAt ?? null,
    });
  }, []);
  const [isPublicProfile, setIsPublicProfile] = useState(false);
  const [isSavingPublicProfile, setIsSavingPublicProfile] = useState(false);
  const [weekdaySchedule, setWeekdaySchedule] = useState<WeekdayGoalSchedule>(
    DEFAULT_WEEKDAY_GOAL_SCHEDULE
  );
  const [hapticsEnabled, setHapticsEnabled] = useState(true);
  const [soundCuesEnabled, setSoundCuesEnabled] = useState(true);
  const [shareListening, setShareListening] = useState(true);
  const [isSavingShareListening, setIsSavingShareListening] = useState(false);
  const [studyField, setStudyField] = useState<StudyFieldId | null>(null);
  const [studyMajor, setStudyMajor] = useState("");
  const [notionUrl, setNotionUrl] = useState("");
  const [isSavingCourseProfile, setIsSavingCourseProfile] = useState(false);

  const handleSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  const getEmailRedirectUrl = useCallback(() => {
    if (
      typeof window !== "undefined" &&
      !Capacitor.isNativePlatform() &&
      window.location.protocol.startsWith("http")
    ) {
      return `${window.location.origin}/settings`;
    }
    return `${SITE_URL}/settings`;
  }, []);

  const refreshEmailStatus = useCallback(
    async (silent = false) => {
      if (!silent) {
        setIsRefreshingEmailStatus(true);
      }

      try {
        await supabase.auth.refreshSession().catch(() => null);
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) return;

        const nextEmail = user.email ?? "";
        const nextPending = user.new_email ?? null;
        const hadPending = Boolean(pendingNewEmail);

        setEmail(nextEmail);
        setPendingNewEmail(nextPending);

        if (!nextPending) {
          if (hadPending || !silent) {
            setEmailMessageTone("success");
            setEmailMessage(`Email confirmed & updated to ${nextEmail}.`);
            toast.success("Email updated!", nextEmail);
          }
        } else if (!silent) {
          setEmailMessageTone("neutral");
          setEmailMessage(
            `Still waiting for confirmation for ${nextPending}. Check Spam — or if double confirmation is enabled in Supabase, also click the link sent to ${nextEmail}.`
          );
        }
      } finally {
        if (!silent) {
          setIsRefreshingEmailStatus(false);
        }
      }
    },
    [pendingNewEmail, toast]
  );

  useEffect(() => {
    if (!pendingNewEmail) return;

    const handleReturn = () => {
      void refreshEmailStatus(true);
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        void refreshEmailStatus(true);
      }
    };

    window.addEventListener("focus", handleReturn);
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.removeEventListener("focus", handleReturn);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [pendingNewEmail, refreshEmailStatus]);

  useEffect(() => {
    const loadAccount = async () => {
      let redirectMsg = "";
      let redirectErr = "";
      let redirectType = "";

      if (typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(
          window.location.hash.replace(/^#/, "")
        );
        const code = searchParams.get("code");
        const accessToken = hashParams.get("access_token");
        const refreshToken = hashParams.get("refresh_token");

        redirectMsg =
          hashParams.get("message") || searchParams.get("message") || "";
        redirectErr =
          hashParams.get("error_description") ||
          searchParams.get("error_description") ||
          hashParams.get("error") ||
          searchParams.get("error") ||
          "";
        redirectType = hashParams.get("type") || searchParams.get("type") || "";

        if (code) {
          await supabase.auth.exchangeCodeForSession(code).catch(() => null);
        } else if (accessToken && refreshToken) {
          await supabase.auth
            .setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            })
            .catch(() => null);
        }

        const handledCallback = Boolean(
          code ||
            accessToken ||
            redirectMsg ||
            redirectErr ||
            redirectType === "email_change"
        );
        if (handledCallback) {
          await supabase.auth.refreshSession().catch(() => null);
          window.history.replaceState({}, "", "/settings");
        }
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }

      setUserId(user.id);
      setEmail(user.email ?? "");
      setPendingNewEmail(user.new_email ?? null);
      const localPrivacy = loadPrivacyPrefs(user.id);
      setPrivacyPrefs(localPrivacy);
      if (localPrivacy.ghostMode) {
        setShowAdvancedPrivacy(true);
      }

      if (redirectErr) {
        setEmailMessageTone("error");
        setEmailMessage(redirectErr);
        toast.error("Email confirmation issue", redirectErr);
      } else if (redirectMsg) {
        if (redirectMsg.toLowerCase().includes("other email")) {
          setEmailMessageTone("neutral");
          setEmailMessage(
            `Step 1 of 2 confirmed! Check your other email (${user.email || "current email"}) and click its confirmation link too to finish updating.`
          );
          toast.info(
            "1 of 2 emails confirmed",
            "Click the confirmation link in your other inbox to finish."
          );
        } else {
          setEmailMessageTone("success");
          setEmailMessage(redirectMsg);
          toast.info("Email confirmation", redirectMsg);
        }
      } else if (redirectType === "email_change" && !user.new_email) {
        setEmailMessageTone("success");
        setEmailMessage(`Email confirmed and updated to ${user.email}.`);
        toast.success("Email updated!", user.email ?? "");
      }
      setNotifPrefs(loadNotificationPrefs());
      setWeekdaySchedule(loadWeekdayGoalSchedule(user.id));
      setHapticsEnabled(loadHapticsEnabled());
      setSoundCuesEnabled(loadSoundCuesEnabled());
      setNotifPermission(await getNotificationPermissionState());
      setExactAlarmPerm(await getExactAlarmPermissionState());
      void loadUserBillingProfile(user.id).then((billing) => {
        setIsPro(billing.isPro);
        setIsAdmin(billing.isAdmin);
      });

      const [initialProfileRes, sessionsSyncRes] = await Promise.all([
        supabase
          .from("profiles")
          .select(
            "username, avatar_url, profile_effect, profile_quote, is_public_profile, share_listening, ghost_mode"
          )
          .eq("user_id", user.id)
          .maybeSingle(),
        syncUserSessionsDelta(user.id, { includeNote: false }),
      ]);

      let fullRes: {
        data: {
          username?: string | null;
          avatar_url?: string | null;
          profile_effect?: string | null;
          profile_quote?: string | null;
          is_public_profile?: boolean | null;
          share_listening?: boolean | null;
          ghost_mode?: boolean | null;
        } | null;
        error: { message: string } | null;
      } = initialProfileRes as {
        data: {
          username?: string | null;
          avatar_url?: string | null;
          profile_effect?: string | null;
          profile_quote?: string | null;
          is_public_profile?: boolean | null;
          share_listening?: boolean | null;
          ghost_mode?: boolean | null;
        } | null;
        error: { message: string } | null;
      };

      if (
        fullRes.error &&
        fullRes.error.message.includes("ghost_mode")
      ) {
        fullRes = (await supabase
          .from("profiles")
          .select(
            "username, avatar_url, profile_effect, profile_quote, is_public_profile, share_listening"
          )
          .eq("user_id", user.id)
          .maybeSingle()) as typeof fullRes;
      }

      if (
        fullRes.error &&
        fullRes.error.message.includes("share_listening")
      ) {
        fullRes = (await supabase
          .from("profiles")
          .select("username, avatar_url, profile_effect, profile_quote, is_public_profile")
          .eq("user_id", user.id)
          .maybeSingle()) as typeof fullRes;
      }

      if (
        fullRes.error &&
        fullRes.error.message.includes("is_public_profile")
      ) {
        fullRes = (await supabase
          .from("profiles")
          .select("username, avatar_url, profile_effect, profile_quote")
          .eq("user_id", user.id)
          .maybeSingle()) as typeof fullRes;
      }

      if (
        fullRes.error &&
        fullRes.error.message.includes("profile_quote")
      ) {
        fullRes = (await supabase
          .from("profiles")
          .select("username, avatar_url, profile_effect")
          .eq("user_id", user.id)
          .maybeSingle()) as typeof fullRes;
      }

      const evaluated = evaluateAchievements(
        (sessionsSyncRes.sessions || []) as SessionForAchievements[]
      );
      setAchievements(evaluated);
      refreshSyncMeta(user.id);

      let profileUsername: string | null = null;
      let profileAvatar: string | null = null;
      let profileEffectRaw: string | null = null;
      let profileQuoteRaw: string | null = null;
      let foundProfile = false;

      if (fullRes.error) {
        if (fullRes.error.message.includes("profile_effect")) {
          const avatarRes = await supabase
            .from("profiles")
            .select("username, avatar_url")
            .eq("user_id", user.id)
            .maybeSingle();

          if (
            avatarRes.error &&
            avatarRes.error.message.includes("avatar_url")
          ) {
            const fallbackRes = await supabase
              .from("profiles")
              .select("username")
              .eq("user_id", user.id)
              .maybeSingle();

            if (fallbackRes.data) {
              foundProfile = true;
              profileUsername = fallbackRes.data.username ?? null;
            }
          } else if (avatarRes.data) {
            foundProfile = true;
            profileUsername = avatarRes.data.username ?? null;
            profileAvatar = avatarRes.data.avatar_url ?? null;
          }
        } else if (fullRes.error.message.includes("avatar_url")) {
          const fallbackRes = await supabase
            .from("profiles")
            .select("username")
            .eq("user_id", user.id)
            .maybeSingle();

          if (fallbackRes.data) {
            foundProfile = true;
            profileUsername = fallbackRes.data.username ?? null;
          }
        }
      } else if (fullRes.data) {
        foundProfile = true;
        profileUsername = fullRes.data.username ?? null;
        profileAvatar = fullRes.data.avatar_url ?? null;
        profileEffectRaw = fullRes.data.profile_effect ?? null;
        profileQuoteRaw = fullRes.data.profile_quote ?? null;
        setIsPublicProfile(Boolean(fullRes.data.is_public_profile));
        const resolvedShareListening =
          typeof fullRes.data.share_listening === "boolean"
            ? fullRes.data.share_listening
            : loadLocalShareListening(user.id);
        setShareListening(resolvedShareListening);
        saveLocalShareListening(user.id, resolvedShareListening);
        if (typeof fullRes.data.ghost_mode === "boolean") {
          const syncedPrivacy = {
            ...loadPrivacyPrefs(user.id),
            ghostMode: fullRes.data.ghost_mode,
          };
          setPrivacyPrefs(syncedPrivacy);
          savePrivacyPrefs(user.id, syncedPrivacy);
          if (fullRes.data.ghost_mode) {
            setShowAdvancedPrivacy(true);
          }
        }
      } else {
        setShareListening(loadLocalShareListening(user.id));
      }

      void loadUserCourseProfile(user.id).then((course) => {
        setStudyField(course.studyField);
        setStudyMajor(course.studyMajor || "");
        setNotionUrl(course.notionUrl || "");
      });

      if (foundProfile) {
        setHasProfileRow(true);
        setUsername(profileUsername);
        setAvatarUrl(profileAvatar);
      }

      const resolvedBundle = profileEffectRaw
        ? parseProfileEffectBundle(profileEffectRaw)
        : loadLocalProfileEffectBundle();
      setEffectPref(resolvedBundle.effectPref);
      setCustomGifUrl(resolvedBundle.customGifUrl);

      const resolvedQuote =
        resolveProfileQuote({
          profile_quote: profileQuoteRaw,
          profile_effect: profileEffectRaw,
        }) ?? loadLocalProfileQuote();
      setProfileQuote(resolvedQuote);
      saveLocalProfileQuote(resolvedQuote);

      const dbUnlockedMap = await fetchUnlockedChallengeEffectsForUsers([
        user.id,
      ]);
      const localUnlocked = loadUnlockedChallengeEffects(user.id);
      const mergedChallengeEffects = Array.from(
        new Set([...(dbUnlockedMap[user.id] ?? []), ...localUnlocked])
      );
      setUnlockedChallengeEffects(mergedChallengeEffects);
      if ((dbUnlockedMap[user.id] ?? []).length > 0) {
        saveUnlockedChallengeEffects(user.id, mergedChallengeEffects);
      }

      const unlockedAchievementIds = evaluated
        .filter((a) => a.unlocked)
        .map((a) => a.id);
      const resolvedEffect = resolveActiveProfileEffect(
        resolvedBundle.effectPref,
        mergeUnlockKeys(unlockedAchievementIds, mergedChallengeEffects)
      );
      saveResolvedActiveEffectId(resolvedEffect?.id ?? null);

      const npPref = resolvedBundle.nameplatePref ?? loadLocalNameplatePref();
      if (npPref === "auto") {
        const highestNp =
          resolveActiveNameplateEffect("auto", unlockedAchievementIds)?.id ??
          null;
        const remoteNp =
          resolveDisplayNameplateFromProfileEffect(profileEffectRaw);
        if (highestNp && remoteNp !== highestNp) {
          notifyNameplateEffectUpdated("auto", highestNp);
          const encodedNp = encodeProfileEffectBundle(
            resolvedBundle.effectPref,
            resolvedBundle.customGifUrl,
            resolvedQuote,
            { pref: "auto", resolvedId: highestNp }
          );
          void supabase
            .from("profiles")
            .update({ profile_effect: encodedNp })
            .eq("user_id", user.id);
        }
      }

      setIsLoading(false);
    };

    loadAccount();
    void Promise.resolve().then(() => {
      setAccentTheme(loadSavedProTheme());
      setOledMode(loadOledMode());
      setColorModePref(loadColorModePreference());
    });

    const handleBillingUpdated = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const billing = await loadUserBillingProfile(user.id);
        setIsPro(billing.isPro);
        setIsAdmin(billing.isAdmin);
      }
    };

    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);

    const handleChallengeEffectsUpdate = (event: Event) => {
      const custom = event as CustomEvent<{ effects?: ProfileEffectId[] }>;
      if (Array.isArray(custom.detail?.effects)) {
        setUnlockedChallengeEffects(custom.detail.effects);
      }
    };

    window.addEventListener(
      "challenge-effects-updated",
      handleChallengeEffectsUpdate
    );

    const handleQuoteUpdated = (event: Event) => {
      const custom = event as CustomEvent<{ profileQuote?: string | null }>;
      if (custom.detail && "profileQuote" in custom.detail) {
        setProfileQuote(custom.detail.profileQuote ?? null);
      }
    };
    window.addEventListener(PROFILE_QUOTE_UPDATED_EVENT, handleQuoteUpdated);

    const handlePrivacySync = () => {
      setPrivacyPrefs((prev) => (userId ? loadPrivacyPrefs(userId) : prev));
    };
    const handleAppearanceSync = () => {
      setAccentTheme(loadSavedProTheme());
      setOledMode(loadOledMode());
      setColorModePref(loadColorModePreference());
    };
    window.addEventListener(PRIVACY_PREFS_UPDATED_EVENT, handlePrivacySync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handlePrivacySync);
    window.addEventListener(CLOUD_PREFS_HYDRATED_EVENT, handleAppearanceSync);
    window.addEventListener(COLOR_MODE_UPDATED_EVENT, handleAppearanceSync);
    window.addEventListener(
      AMBIENT_BACKGROUND_UPDATED_EVENT,
      handleAppearanceSync
    );

    const handleNowPlayingSync = (event: Event) => {
      const custom = event as CustomEvent<{ shareListening?: boolean }>;
      if (typeof custom.detail?.shareListening === "boolean") {
        setShareListening(custom.detail.shareListening);
      }
    };
    window.addEventListener(NOW_PLAYING_UPDATED_EVENT, handleNowPlayingSync);

    const handleCourseProfileSync = (event: Event) => {
      const custom = event as CustomEvent<{
        studyField?: StudyFieldId | null;
        studyMajor?: string | null;
        notionUrl?: string | null;
      }>;
      if (!custom.detail) return;
      if ("studyField" in custom.detail) {
        setStudyField(custom.detail.studyField ?? null);
      }
      if ("studyMajor" in custom.detail) {
        setStudyMajor(custom.detail.studyMajor || "");
      }
      if ("notionUrl" in custom.detail) {
        setNotionUrl(custom.detail.notionUrl || "");
      }
    };
    window.addEventListener(COURSE_PROFILE_UPDATED_EVENT, handleCourseProfileSync);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const updatedUser = session?.user;
      if (!updatedUser) return;
      if (updatedUser.email) {
        setEmail(updatedUser.email);
      }
      setPendingNewEmail(updatedUser.new_email ?? null);
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener(
        "challenge-effects-updated",
        handleChallengeEffectsUpdate
      );
      window.removeEventListener(
        PROFILE_QUOTE_UPDATED_EVENT,
        handleQuoteUpdated
      );
      window.removeEventListener(PRIVACY_PREFS_UPDATED_EVENT, handlePrivacySync);
      window.removeEventListener(CLOUD_PREFS_HYDRATED_EVENT, handlePrivacySync);
      window.removeEventListener(
        CLOUD_PREFS_HYDRATED_EVENT,
        handleAppearanceSync
      );
      window.removeEventListener(
        COLOR_MODE_UPDATED_EVENT,
        handleAppearanceSync
      );
      window.removeEventListener(
        AMBIENT_BACKGROUND_UPDATED_EVENT,
        handleAppearanceSync
      );
      window.removeEventListener(NOW_PLAYING_UPDATED_EVENT, handleNowPlayingSync);
      window.removeEventListener(
        COURSE_PROFILE_UPDATED_EVENT,
        handleCourseProfileSync
      );
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    };
  }, [router, toast, userId, refreshSyncMeta]);

  useEffect(() => {
    const syncNotifPrefs = () => {
      setNotifPrefs(loadNotificationPrefs());
    };
    window.addEventListener("study-notification-prefs-changed", syncNotifPrefs);
    return () =>
      window.removeEventListener(
        "study-notification-prefs-changed",
        syncNotifPrefs
      );
  }, []);

  const updatePref = async (patch: Partial<NotificationPrefs>) => {
    const next = { ...notifPrefs, ...patch };
    setNotifPrefs(next);
    saveNotificationPrefs(next);

    if (
      (patch.hourlyStartReminderEnabled ||
        patch.motivationQuotesEnabled ||
        patch.dailyReminderEnabled ||
        patch.streakSaverEnabled ||
        patch.examRemindersEnabled) &&
      notifPermission !== "granted"
    ) {
      if (notifPermission === "requires_ios_install") {
        toast.info(
          "Add to Home Screen for iPhone alerts",
          "In Safari, tap Share → Add to Home Screen, then open StudyTracker from your Home Screen."
        );
        return;
      }
      if (notifPermission !== "unsupported") {
        const granted = await requestNotificationPermissions({
          userInitiated: true,
        });
        setNotifPermission(await getNotificationPermissionState());
        if (!granted) {
          toast.info(
            "Enable system notifications",
            "Allow notifications on your device so background reminders can appear."
          );
        }
      }
    }
  };

  const handleEnableNotifications = async () => {
    const currentState = await getNotificationPermissionState();
    if (currentState === "requires_ios_install") {
      setNotifPermission("requires_ios_install");
      toast.info(
        "Add to Home Screen required on iPhone",
        "In Safari, tap Share → Add to Home Screen first, then open StudyTracker from your Home Screen to enable alerts."
      );
      openIosInstallPrompt();
      return;
    }

    const granted = await requestNotificationPermissions({ userInitiated: true });
    const updatedState = await getNotificationPermissionState();
    setNotifPermission(updatedState);

    if (granted) {
      void refreshSchedules();
      toast.success(
        "Notifications enabled!",
        "You'll receive timer alerts and study reminders."
      );
      await sendInstantSystemNotification({
        title: "StudyTracker Notifications Enabled 🔔",
        body: "Pomodoro alerts, streak-savers, and friend updates are active!",
      });
    } else {
      toast.error(
        "Notifications blocked",
        "Check your browser or phone app settings to allow notifications."
      );
    }
  };

  const handleOpenExactAlarmSettings = async () => {
    const updated = await openExactAlarmSettings();
    setExactAlarmPerm(updated);
    if (updated === "granted") {
      void refreshSchedules();
      toast.success(
        "Exact timing allowed!",
        "Background reminders and exam countdowns will fire right on schedule."
      );
    }
  };

  const handleTestNotification = async () => {
    if (notifPrefs.allNotificationsMuted) {
      toast.error(
        "All notifications are turned off",
        "Turn All Notifications back on first to send a test alert."
      );
      return;
    }

    if (notifPermission !== "granted") {
      await handleEnableNotifications();
      return;
    }

    const now = new Date();
    const quote = getPhilosopherQuoteForSlot(
      getLocalDateKey(now),
      now.getHours()
    );
    const quoteBody = formatPhilosopherQuote(quote);

    toast.success("Test notification sent!", quoteBody);
    await sendInstantSystemNotification({
      title: "Time to Start Studying 📚",
      body: quoteBody,
    });
  };

  const saveAvatarToDb = async (nextAvatarUrl: string | null) => {
    if (!userId) return;
    setIsSavingAvatar(true);
    setAvatarMessage("");

    const result = hasProfileRow
      ? await supabase
          .from("profiles")
          .update({ avatar_url: nextAvatarUrl })
          .eq("user_id", userId)
      : await supabase.from("profiles").insert({
          user_id: userId,
          avatar_url: nextAvatarUrl,
          daily_goal_minutes: 120,
        });

    setIsSavingAvatar(false);

    if (result.error) {
      if (result.error.message.includes("avatar_url")) {
        setAvatarMessage(
          "Run `ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS avatar_url text;` in Supabase SQL Editor first."
        );
      } else {
        setAvatarMessage(`Could not save photo: ${result.error.message}`);
      }
      return;
    }

    setHasProfileRow(true);
    setAvatarUrl(nextAvatarUrl);
    notifyAvatarUpdated(nextAvatarUrl);
    toast.success(
      nextAvatarUrl ? "Profile picture updated!" : "Profile picture removed."
    );
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;

    try {
      setIsSavingAvatar(true);
      setAvatarMessage("Uploading image...");
      const dataUrl = await resizeAvatarFile(file);
      const storedUrl = userId
        ? await uploadImageDataUrlToStorage(userId, "avatar", dataUrl)
        : dataUrl;
      await saveAvatarToDb(storedUrl);
      setAvatarMessage("");
    } catch (err) {
      setIsSavingAvatar(false);
      setAvatarMessage(
        err instanceof Error ? err.message : "Could not process image."
      );
    } finally {
      input.value = "";
    }
  };

  const handleChangeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingEmail) return;

    const normalizedEmail = newEmail.trim().toLowerCase();
    const normalizedConfirm = confirmNewEmail.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setEmailMessageTone("error");
      setEmailMessage("Please enter a valid email address.");
      return;
    }

    if (normalizedEmail === email.trim().toLowerCase()) {
      setEmailMessageTone("error");
      setEmailMessage("That is already your current account email.");
      return;
    }

    if (normalizedEmail !== normalizedConfirm) {
      setEmailMessageTone("error");
      setEmailMessage("Email addresses do not match.");
      return;
    }

    setIsSavingEmail(true);
    setEmailMessageTone("neutral");
    setEmailMessage("Sending confirmation link...");

    const emailRedirectTo = getEmailRedirectUrl();

    const { data, error } = await supabase.auth.updateUser(
      { email: normalizedEmail },
      { emailRedirectTo }
    );

    setIsSavingEmail(false);

    if (error) {
      setEmailMessageTone("error");
      setEmailMessage(error.message);
      return;
    }

    if (data.user?.email?.toLowerCase() === normalizedEmail) {
      setEmail(data.user.email);
      setPendingNewEmail(null);
      setNewEmail("");
      setConfirmNewEmail("");
      setIsEditingEmail(false);
      setEmailMessageTone("success");
      setEmailMessage(`Email updated to ${data.user.email}.`);
      toast.success("Email updated!", data.user.email);
      return;
    }

    const nextPending = data.user?.new_email ?? normalizedEmail;
    setPendingNewEmail(nextPending);
    setNewEmail("");
    setConfirmNewEmail("");
    setIsEditingEmail(false);
    setEmailMessageTone("success");
    setEmailMessage(
      `Confirmation link sent to ${nextPending}. Click the link in your inbox (check Spam too) to finish.`
    );
    toast.success("Confirmation link sent!", nextPending);
  };

  const handleSaveProfileQuote = async (rawText: string) => {
    if (!userId || isSavingQuote) return;
    const cleaned = sanitizeProfileQuote(rawText);
    const encodedBundle = encodeProfileEffectBundle(
      effectPref,
      customGifUrl,
      cleaned,
      {
        pref: loadLocalNameplatePref(),
        resolvedId: loadLocalResolvedNameplate(),
      }
    );

    setIsSavingQuote(true);
    let error: { code?: string; message: string } | null = null;

    if (hasProfileRow) {
      const res = await supabase
        .from("profiles")
        .update({
          profile_quote: cleaned,
          profile_effect: encodedBundle,
        })
        .eq("user_id", userId);
      error = res.error;

      if (
        error &&
        (error.code === "42703" || error.message.includes("profile_quote"))
      ) {
        const fallback = await supabase
          .from("profiles")
          .update({ profile_effect: encodedBundle })
          .eq("user_id", userId);
        error = fallback.error;
      }
    } else {
      const res = await supabase.from("profiles").insert({
        user_id: userId,
        profile_quote: cleaned,
        profile_effect: encodedBundle,
      });
      error = res.error;

      if (
        error &&
        (error.code === "42703" || error.message.includes("profile_quote"))
      ) {
        const fallback = await supabase.from("profiles").insert({
          user_id: userId,
          profile_effect: encodedBundle,
        });
        error = fallback.error;
      }

      if (!error) {
        setHasProfileRow(true);
      }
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

  const handleResendEmailConfirmation = async () => {
    if (!pendingNewEmail || isResendingEmail) return;
    setIsResendingEmail(true);
    setEmailMessageTone("neutral");
    setEmailMessage(`Re-sending confirmation link to ${pendingNewEmail}...`);

    const { data, error } = await supabase.auth.updateUser(
      { email: pendingNewEmail },
      { emailRedirectTo: getEmailRedirectUrl() }
    );

    setIsResendingEmail(false);

    if (error) {
      const lower = error.message.toLowerCase();
      setEmailMessageTone("error");
      setEmailMessage(
        lower.includes("rate") || lower.includes("seconds")
          ? `Please wait a moment before requesting another confirmation email (${error.message}).`
          : error.message
      );
      return;
    }

    const confirmedEmail = data.user?.email;
    if (confirmedEmail?.toLowerCase() === pendingNewEmail.toLowerCase()) {
      setEmail(confirmedEmail);
      setPendingNewEmail(null);
      setEmailMessageTone("success");
      setEmailMessage(`Email updated to ${confirmedEmail}.`);
      toast.success("Email updated!", confirmedEmail);
      return;
    }

    setEmailMessageTone("success");
    setEmailMessage(
      `Confirmation link re-sent to ${pendingNewEmail}. Check your inbox & Spam folder.`
    );
    toast.success("Confirmation link re-sent!", pendingNewEmail);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingPassword) return;

    if (newPassword.length < 6) {
      setPasswordMessage("Password must be at least 6 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordMessage("Passwords do not match.");
      return;
    }

    setIsSavingPassword(true);
    setPasswordMessage("Updating password...");

    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    setIsSavingPassword(false);

    if (error) {
      setPasswordMessage(error.message);
      return;
    }

    setNewPassword("");
    setConfirmPassword("");
    setPasswordMessage("");
    toast.success("Password updated successfully!");
  };

  const handleExportAllDataCsv = async () => {
    if (!userId || isExportingCsv) return;
    if (!isPro) {
      toast.info(
        "CSV Export is a StudyTracker Pro feature",
        "Upgrade to Pro or activate your 1-month free trial to export CSV files.",
        "/pricing"
      );
      router.push("/pricing");
      return;
    }
    setIsExportingCsv(true);

    const fullRes = await supabase
      .from("study_sessions")
      .select("subject, duration, created_at, note")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    let rows: CsvSessionRow[] = [];

    if (fullRes.error && fullRes.error.message.includes("note")) {
      const fallbackRes = await supabase
        .from("study_sessions")
        .select("subject, duration, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });

      if (fallbackRes.error) {
        setIsExportingCsv(false);
        toast.error("Could not load sessions for export");
        return;
      }
      rows = (fallbackRes.data || []) as CsvSessionRow[];
    } else if (fullRes.error) {
      setIsExportingCsv(false);
      toast.error("Could not load sessions for export");
      return;
    } else {
      rows = (fullRes.data || []) as CsvSessionRow[];
    }

    setIsExportingCsv(false);

    if (rows.length === 0) {
      toast.info("No study sessions to export yet");
      return;
    }

    const res = await exportSessionsToCsv(rows, "studytracker-all-sessions");
    if (res !== "cancelled") {
      toast.success("CSV exported!", `${rows.length} session(s) exported.`);
    }
  };

  const handleToggleGhostMode = async () => {
    if (!userId || isSavingGhostMode) return;
    triggerHaptic("light");
    const nextEnabled = !privacyPrefs.ghostMode;
    setIsSavingGhostMode(true);
    setPrivacyPrefs((prev) => ({ ...prev, ghostMode: nextEnabled }));
    if (nextEnabled) {
      setShowAdvancedPrivacy(true);
    }

    const res = await syncGhostModeSetting(userId, nextEnabled);
    setIsSavingGhostMode(false);

    if (res.schemaMissing) {
      toast.info(
        nextEnabled ? "Ghost Mode enabled locally" : "Ghost Mode disabled",
        "Run supabase/migrations/20261219_ghost_mode.sql in Supabase SQL Editor to hide hours server-side too."
      );
      return;
    }

    if (!res.ok) {
      toast.error("Could not sync Ghost Mode", res.error || "Please try again.");
      return;
    }

    toast.success(
      nextEnabled ? "Ghost Mode enabled" : "Ghost Mode disabled",
      nextEnabled
        ? "You are hidden from live studying and your study hours are only visible to you."
        : "Your live status and study hours are visible again."
    );
  };

  const handleTogglePrivacyPref = (key: keyof PrivacyPrefs) => {
    if (!userId) return;
    if (key === "ghostMode") {
      void handleToggleGhostMode();
      return;
    }
    triggerHaptic("light");
    const next: PrivacyPrefs = {
      ...privacyPrefs,
      [key]: !privacyPrefs[key],
    };
    setPrivacyPrefs(next);
    savePrivacyPrefs(userId, next);
    if (key === "showCountryOnProfile") {
      if (next.showCountryOnProfile) {
        void syncUserCountryFromIp(userId, { force: true });
      } else {
        void clearUserCountry(userId);
      }
    }
  };

  const handleDownloadFullDataJson = async () => {
    if (!userId || isExportingFullJson) return;
    setIsExportingFullJson(true);
    try {
      const [profileRes, subjectsRes, sessionsRes, examsRes, friendsRes] =
        await Promise.all([
          supabase
            .from("profiles")
            .select("user_id, username, daily_goal_minutes, plan, is_public_profile")
            .eq("user_id", userId)
            .maybeSingle(),
          supabase
            .from("subjects")
            .select("id, name, color, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: true }),
          supabase
            .from("study_sessions")
            .select("id, subject, duration, note, created_at")
            .eq("user_id", userId)
            .order("created_at", { ascending: false }),
          supabase
            .from("exams")
            .select("id, title, subject, exam_date, created_at")
            .eq("user_id", userId)
            .order("exam_date", { ascending: true }),
          supabase
            .from("friendships")
            .select("id, requester_id, addressee_id, status, created_at")
            .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`),
        ]);

      const payload = {
        exportedAt: new Date().toISOString(),
        accountId: userId,
        email,
        profile: profileRes.data ?? null,
        subjects: subjectsRes.data ?? [],
        studySessions: sessionsRes.data ?? [],
        exams: examsRes.data ?? [],
        friendships: friendsRes.data ?? [],
        localPreferencesBackup: exportLocalStudyBackup(userId),
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `studytracker-my-data-${getLocalDateKey()}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Full account data exported (JSON)!");
    } catch {
      toast.error("Could not export account data");
    } finally {
      setIsExportingFullJson(false);
    }
  };

  const handleExportCalendarIcs = async () => {
    if (!userId || isExportingIcs) return;
    if (!isPro) {
      toast.info(
        "Calendar Sync (.ics) is a StudyTracker Pro feature",
        "Upgrade to Pro or activate your 1-month free trial to sync sessions & exams.",
        "/pricing"
      );
      router.push("/pricing");
      return;
    }
    setIsExportingIcs(true);

    const [sessionsRes, examsRes] = await Promise.all([
      supabase
        .from("study_sessions")
        .select("id, subject, duration, created_at, note")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase
        .from("exams")
        .select("id, title, subject, exam_date")
        .eq("user_id", userId)
        .order("exam_date", { ascending: true }),
    ]);

    setIsExportingIcs(false);

    let sessionRows: Array<{
      id?: number;
      subject: string;
      duration: number;
      created_at: string;
      note?: string | null;
    }> = [];

    if (sessionsRes.error && sessionsRes.error.message.includes("note")) {
      const fb = await supabase
        .from("study_sessions")
        .select("id, subject, duration, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      sessionRows = (fb.data || []) as typeof sessionRows;
    } else if (!sessionsRes.error) {
      sessionRows = (sessionsRes.data || []) as typeof sessionRows;
    }

    const examRows: CalendarExamItem[] = !examsRes.error
      ? ((examsRes.data || []) as CalendarExamItem[])
      : [];

    if (sessionRows.length === 0 && examRows.length === 0) {
      toast.info("No study sessions or exams to export yet");
      return;
    }

    const res = await exportStudyCalendarIcs(sessionRows, examRows);
    if (res !== "cancelled") {
      toast.success(
        "Calendar (.ics) exported!",
        `${sessionRows.length} session(s) & ${examRows.length} exam(s) exported.`
      );
    }
  };

  const handleDeleteAccount = async () => {
    if (!userId || isDeletingAccount) return;
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE") return;

    const confirmed = window.confirm(
      "Are you sure? This permanently deletes your StudyTracker account, study history, subjects, and friend connections."
    );
    if (!confirmed) return;

    setIsDeletingAccount(true);

    try {
      await supabase.from("study_sessions").delete().eq("user_id", userId);
      await supabase.from("exams").delete().eq("user_id", userId);
      await supabase.from("subjects").delete().eq("user_id", userId);
      await supabase
        .from("friendships")
        .delete()
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
      await supabase.from("profiles").delete().eq("user_id", userId);

      const { error: rpcError } = await supabase.rpc("delete_my_account");
      if (rpcError) {
        console.warn("delete_my_account RPC note:", rpcError.message);
      }

      localStorage.removeItem("studyTimer");
      notifyAvatarUpdated(null);
      await supabase.auth.signOut();

      toast.info("Account deleted", "Your account and study data were erased.");
      router.push("/");
      router.refresh();
    } catch (error) {
      console.error("Account deletion error:", error);
      toast.error("Could not delete account.");
      setIsDeletingAccount(false);
    }
  };

  if (isLoading) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-10">
        <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 text-center">
          <p className="text-sm text-white/55">Loading account settings...</p>
        </div>
      </main>
    );
  }

  const activeProfileEffect = resolveActiveProfileEffect(
    effectPref,
    mergeUnlockKeys(
      achievements.filter((a) => a.unlocked).map((a) => a.id),
      unlockedChallengeEffects
    )
  );

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6 sm:py-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Settings
          </h1>
          <p className="mt-1 text-xs text-white/55 sm:text-sm">
            Profile, study reminders, data export, and account security.
          </p>
        </div>

        <button
          type="button"
          disabled={isSigningOut}
          onClick={handleSignOut}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-white/15 bg-[#111113] px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
            <polyline points="16 17 21 12 16 7" />
            <line x1="21" y1="12" x2="9" y2="12" />
          </svg>
          <span>{isSigningOut ? "Signing out..." : "Sign Out"}</span>
        </button>
      </div>

      {/* PROFILE PICTURE & ACCOUNT SUMMARY */}
      <section className="mt-5 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold">Profile</h2>
          <Link
            href="/profile"
            className="inline-flex h-8 items-center rounded-lg border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white"
          >
            View Profile →
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-4 border-b border-white/[0.08] pb-4">
          <UserAvatar
            avatarUrl={avatarUrl}
            name={username || email}
            size="lg"
            effectId={activeProfileEffect?.id ?? null}
            className="!h-14 !w-14 !text-lg"
          />

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={avatarInputId}
                type="file"
                accept="image/*"
                disabled={isSavingAvatar}
                onChange={handleFileChange}
                className="sr-only"
              />

              <label
                htmlFor={avatarInputId}
                className={`inline-flex h-9 cursor-pointer items-center rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 ${
                  isSavingAvatar ? "pointer-events-none opacity-50" : ""
                }`}
              >
                {isSavingAvatar
                  ? "Saving..."
                  : avatarUrl
                    ? "Change Photo"
                    : "Upload Photo"}
              </label>

              {avatarUrl && (
                <button
                  type="button"
                  disabled={isSavingAvatar}
                  onClick={() => saveAvatarToDb(null)}
                  className="h-9 rounded-xl border border-white/15 px-3.5 text-xs text-white/70 transition hover:text-white disabled:opacity-50"
                >
                  Remove
                </button>
              )}
            </div>

            <p className="text-[11px] text-white/45">
              PNG, JPG, WebP, or animated GIF (up to 1.5 MB)
            </p>

            {avatarMessage && (
              <p className="text-xs text-white/75">{avatarMessage}</p>
            )}
          </div>
        </div>

        <div className="mt-3.5 space-y-2.5 text-sm">
          <div className="border-b border-white/[0.08] pb-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="shrink-0 text-xs text-white/50">Email</span>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="truncate text-xs font-medium sm:text-sm">
                  {email || "—"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingEmail((prev) => !prev);
                    setEmailMessage("");
                  }}
                  className="shrink-0 text-xs text-emerald-400 hover:underline"
                >
                  {isEditingEmail ? "Cancel" : "Edit"}
                </button>
              </div>
            </div>

            {pendingNewEmail && (
              <div className="mt-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                <p>
                  Pending verification for{" "}
                  <span className="font-semibold text-white">
                    {pendingNewEmail}
                  </span>{" "}
                  &mdash; open the link in your new inbox (and Spam) to
                  confirm.
                </p>
                <p className="mt-1 text-[11px] text-amber-100/75">
                  Already clicked it? Tap Refresh below. If Supabase double
                  confirmation is on, check your old email ({email}) too.
                </p>

                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isRefreshingEmailStatus}
                    onClick={() => void refreshEmailStatus(false)}
                    className="h-7 rounded-lg bg-amber-300 px-2.5 text-[11px] font-semibold text-black transition hover:bg-amber-200 disabled:opacity-50"
                  >
                    {isRefreshingEmailStatus ? "Checking..." : "Refresh Status"}
                  </button>
                  <button
                    type="button"
                    disabled={isResendingEmail}
                    onClick={() => void handleResendEmailConfirmation()}
                    className="h-7 rounded-lg border border-amber-400/35 bg-[#09090b]/70 px-2.5 text-[11px] font-medium text-amber-100 transition hover:border-amber-300 disabled:opacity-50"
                  >
                    {isResendingEmail ? "Sending..." : "Resend Link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingEmail(true);
                      setNewEmail("");
                      setConfirmNewEmail("");
                      setEmailMessage("");
                    }}
                    className="h-7 rounded-lg border border-white/15 bg-[#09090b]/70 px-2.5 text-[11px] font-medium text-white/75 transition hover:text-white"
                  >
                    Change Email
                  </button>
                </div>
              </div>
            )}

            {isEditingEmail && (
              <form
                onSubmit={handleChangeEmail}
                className="mt-3 space-y-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
              >
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="settings-new-email"
                      className="text-[11px] text-white/60"
                    >
                      New email
                    </label>
                    <input
                      id="settings-new-email"
                      type="email"
                      autoComplete="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      required
                      placeholder="new@example.com"
                      className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs outline-none focus:border-white/25 sm:text-sm"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="settings-confirm-email"
                      className="text-[11px] text-white/60"
                    >
                      Confirm new email
                    </label>
                    <input
                      id="settings-confirm-email"
                      type="email"
                      autoComplete="email"
                      value={confirmNewEmail}
                      onChange={(e) => setConfirmNewEmail(e.target.value)}
                      required
                      placeholder="Repeat new email"
                      className="mt-1 h-9 w-full rounded-lg border border-white/10 bg-[#111113] px-3 text-xs outline-none focus:border-white/25 sm:text-sm"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={isSavingEmail}
                    className="h-9 rounded-lg bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                  >
                    {isSavingEmail ? "Updating..." : "Update Email"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditingEmail(false);
                      setNewEmail("");
                      setConfirmNewEmail("");
                      setEmailMessage("");
                    }}
                    className="h-9 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/70 transition hover:text-white"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {emailMessage && (
              <p
                className={`mt-2 text-xs ${
                  emailMessageTone === "error"
                    ? "text-rose-300"
                    : emailMessageTone === "success"
                      ? "text-emerald-300"
                      : "text-white/70"
                }`}
              >
                {emailMessage}
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-2.5 pt-0.5">
            <span className="shrink-0 text-xs text-white/50">Username</span>
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs font-medium sm:text-sm">
                {username ? `@${username}` : "Not set"}
              </span>
              <Link
                href="/friends"
                className="text-xs text-emerald-400 hover:underline"
              >
                {username ? "Edit" : "Set"}
              </Link>
            </div>
          </div>

          <div className="pt-0.5">
            <div className="flex items-start justify-between gap-3">
              <span className="shrink-0 pt-0.5 text-xs text-white/50">
                Profile Quote
              </span>
              <div className="flex min-w-0 flex-1 items-start justify-end gap-2.5">
                <span className="min-w-0 break-words text-right text-xs text-white/85 sm:text-sm">
                  {profileQuote ? (
                    <span className="italic">&ldquo;{profileQuote}&rdquo;</span>
                  ) : (
                    <span className="text-white/40">Not set</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setQuoteDraft(profileQuote ?? "");
                    setIsEditingQuote((prev) => !prev);
                  }}
                  className="shrink-0 text-xs text-emerald-400 hover:underline"
                >
                  {isEditingQuote ? "Cancel" : profileQuote ? "Edit" : "Add"}
                </button>
              </div>
            </div>

            {isEditingQuote && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSaveProfileQuote(quoteDraft);
                }}
                className="mt-3 space-y-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5"
              >
                <textarea
                  rows={2}
                  maxLength={MAX_PROFILE_QUOTE_CHARS}
                  value={quoteDraft}
                  onChange={(e) => setQuoteDraft(e.target.value)}
                  placeholder="Write a personal quote or motto shown on your profile..."
                  aria-label="Profile quote"
                  className="w-full resize-none rounded-lg border border-white/10 bg-[#111113] px-3 py-2 text-xs text-white outline-none placeholder:text-white/35 focus:border-white/25 sm:text-sm"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-white/45 tabular-nums">
                    {quoteDraft.trim().length}/{MAX_PROFILE_QUOTE_CHARS} characters
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {profileQuote && (
                      <button
                        type="button"
                        disabled={isSavingQuote}
                        onClick={() => void handleSaveProfileQuote("")}
                        className="h-8 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/65 transition hover:text-rose-300 disabled:opacity-50"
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
                      className="h-8 rounded-lg border border-white/15 px-3 text-xs font-medium text-white/70 transition hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSavingQuote}
                      className="h-8 rounded-lg bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
                    >
                      {isSavingQuote ? "Saving..." : "Save Quote"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      </section>

      {userId && <BillingSettingsCard userId={userId} />}

      {userId && isAdmin && <OwnerGiftPanel userId={userId} />}

      {userId && <ReferralHubCard userId={userId} id="referrals" />}

      {/* PROFILE EFFECTS (UNLOCKED BY ACHIEVEMENTS) */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Profile Effects</h2>
            <p className="mt-0.5 text-xs text-white/50">
              Discord-style banner GIF and animated effects unlocked from your
              study achievements, shown on your Profile and Friends leaderboards.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={effectsDisabled}
            onClick={() => notifyEffectsDisabledUpdated(!effectsDisabled)}
            className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
              effectsDisabled
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-white/15 bg-[#09090b] text-white/75 hover:border-white/30 hover:text-white"
            }`}
          >
            <span>{effectsDisabled ? "All Effects Off ✓" : "Disable All"}</span>
          </button>
        </div>

        <ProfileEffectPicker
          mode="inline"
          userId={userId}
          username={username || email.split("@")[0] || "student"}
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
      </section>

      {/* APP THEME (SYSTEM / LIGHT / DARK) */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">App Theme</h2>
            <p className="mt-0.5 text-xs text-white/50">
              {colorModePref === "system"
                ? `Following your device (currently ${
                    resolvedColorMode === "light" ? "Light" : "Dark"
                  })`
                : `Always using ${
                    colorModePref === "light" ? "Light" : "Dark"
                  } theme`}
            </p>
          </div>
        </div>

        <div className="mt-3.5 grid grid-cols-3 gap-2.5">
          {(
            [
              {
                id: "system" as const,
                icon: "📱",
                label: "System",
                desc: "Matches phone theme",
              },
              {
                id: "light" as const,
                icon: "☀️",
                label: "Light",
                desc: "White theme",
              },
              {
                id: "dark" as const,
                icon: "🌙",
                label: "Dark",
                desc: "Black theme",
              },
            ] as const
          ).map((option) => {
            const active = colorModePref === option.id;
            return (
              <button
                key={option.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setColorModePref(option.id);
                  const nextResolved = saveAndApplyColorMode(option.id);
                  if (option.id === "light") {
                    setOledMode(false);
                  }
                  triggerHaptic("light");
                  toast.success(
                    option.id === "system"
                      ? "Following device theme"
                      : `${option.label} theme enabled`,
                    option.id === "system"
                      ? `Using ${nextResolved === "light" ? "Light" : "Dark"} mode to match your device.`
                      : undefined
                  );
                }}
                className={`flex flex-col items-start gap-1 rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-emerald-400/55 bg-emerald-500/12 text-white ring-1 ring-emerald-400/30"
                    : "border-white/10 bg-[#09090b] text-white/75 hover:border-white/25 hover:text-white"
                }`}
              >
                <span className="text-base" aria-hidden="true">
                  {option.icon}
                </span>
                <span className="text-xs font-semibold sm:text-sm">
                  {option.label}
                </span>
                <span className="hidden text-[11px] text-white/45 sm:block">
                  {option.desc}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* PRO ACCENT THEMES */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-semibold">Accent Theme</h2>
              {!isPro && <ProBadge size="xs" />}
            </div>
            <p className="mt-0.5 text-xs text-white/50">
              Customize the ambient lighting and accent palette across the app.
            </p>
          </div>
          {!isPro && (
            <Link
              href="/pricing"
              className="text-xs font-semibold text-amber-200 hover:underline"
            >
              Unlock 4 Pro Themes &rarr;
            </Link>
          )}
        </div>

        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          {PRO_ACCENT_THEMES.map((theme) => {
            const isSelected = accentTheme === theme.id;
            const locked = theme.proOnly && !isPro;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => {
                  if (locked) {
                    toast.info(
                      `${theme.name} is a StudyTracker Pro theme`,
                      "Upgrade to Pro or claim your 1-month free trial to unlock all themes.",
                      "/pricing"
                    );
                    return;
                  }
                  setAccentTheme(theme.id);
                  saveAndApplyProTheme(theme.id);
                  toast.success(`${theme.name} theme applied!`);
                }}
                className={`flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border p-2.5 text-left transition sm:flex-col sm:items-start ${
                  isSelected
                    ? "border-white/45 bg-white/[0.08]"
                    : "border-white/10 bg-[#09090b] hover:border-white/25"
                } ${locked ? "opacity-75" : ""}`}
              >
                <div className="flex w-full items-center justify-between gap-1.5">
                  <span
                    className="h-5 w-5 shrink-0 rounded-full ring-2 ring-white/15"
                    style={{ backgroundColor: theme.swatch }}
                  />
                  {isSelected ? (
                    <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold text-black">
                      Active
                    </span>
                  ) : locked ? (
                    <ProBadge size="xs" />
                  ) : null}
                </div>
                <div className="w-full min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {theme.name}
                  </p>
                  <p className="mt-0.5 line-clamp-2 whitespace-normal text-[10px] leading-snug text-white/45">
                    {theme.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* SOOTHING ANIMATED PAGE BACKGROUND */}
        <div className="mt-5 border-t border-white/[0.07] pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Soothing Nature Background
              </h3>
              <p className="mt-0.5 text-xs text-white/50">
                Calm animated snow, rain, storm, wind &amp; fireflies behind every page — free for everyone.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={ambientBg !== "off"}
              onClick={() => {
                const next = toggleAmbientBackground();
                setOledMode(loadOledMode());
                triggerHaptic("light");
                toast.success(
                  next === "off"
                    ? "Ambient background turned off"
                    : "Ambient background enabled"
                );
              }}
              className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${
                ambientBg !== "off"
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-[#111113] text-white/60 hover:text-white"
              }`}
            >
              <span>{ambientBg !== "off" ? "On" : "Off"}</span>
            </button>
          </div>

          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            {AMBIENT_BACKGROUNDS.map((preset) => {
              const isSelected = ambientBg === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    saveAndApplyAmbientBackground(preset.id);
                    setOledMode(false);
                    triggerHaptic("light");
                    toast.success(`${preset.name} background applied`);
                  }}
                  className={`flex min-w-0 items-center gap-2.5 overflow-hidden rounded-xl border p-2.5 text-left transition sm:flex-col sm:items-start ${
                    isSelected
                      ? "border-emerald-400/50 bg-white/[0.08]"
                      : "border-white/10 bg-[#09090b] hover:border-white/25"
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5">
                    <span
                      className="h-5 w-10 shrink-0 rounded-full ring-1 ring-white/20"
                      style={{ background: preset.previewGradient }}
                    />
                    {isSelected && (
                      <span className="rounded-full bg-emerald-400 px-1.5 py-0.5 text-[9px] font-bold text-black">
                        Active
                      </span>
                    )}
                  </div>
                  <div className="w-full min-w-0">
                    <p className="truncate text-xs font-semibold text-white">
                      {preset.emoji} {preset.name}
                    </p>
                    <p className="mt-0.5 line-clamp-2 whitespace-normal text-[10px] leading-snug text-white/50">
                      {preset.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* PURE OLED BLACK & PUBLIC PROFILE SHARING */}
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] p-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Pure OLED Black Mode</p>
              <p className="mt-0.5 text-[11px] text-white/45">
                True #000000 AMOLED canvas to save battery at night
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={oledMode}
              onClick={() => {
                const next = !oledMode;
                setOledMode(next);
                saveAndApplyOledMode(next);
                triggerHaptic("light");
                toast.success(
                  next ? "Pure OLED Mode enabled" : "Classic Dark restored"
                );
              }}
              className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition ${
                oledMode
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-[#111113] text-white/60 hover:text-white"
              }`}
            >
              {oledMode ? "On" : "Off"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] p-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">
                Public Shareable Profile
              </p>
              <p className="mt-0.5 truncate text-[11px] text-white/45">
                {username
                  ? `/u/${username} bio & exam card`
                  : "Set a @username to enable your public link"}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              {isPublicProfile && username && (
                <button
                  type="button"
                  onClick={() => {
                    const url = `${SITE_URL}/u/${encodeURIComponent(username)}`;
                    if (typeof window !== "undefined" && navigator.clipboard) {
                      void navigator.clipboard.writeText(url);
                      toast.success("Public profile link copied!", url);
                    }
                  }}
                  className="h-8 rounded-xl border border-white/15 px-2.5 text-[11px] font-medium text-white/80 hover:border-white/30 hover:text-white"
                >
                  Copy
                </button>
              )}
              <button
                type="button"
                role="switch"
                disabled={isSavingPublicProfile || !userId || !username}
                aria-checked={isPublicProfile}
                onClick={async () => {
                  if (!userId || !username || isSavingPublicProfile) return;
                  const next = !isPublicProfile;
                  setIsSavingPublicProfile(true);
                  const { error } = await supabase
                    .from("profiles")
                    .update({ is_public_profile: next })
                    .eq("user_id", userId);
                  setIsSavingPublicProfile(false);
                  if (error) {
                    toast.error(
                      "Could not update public profile",
                      error.message.includes("is_public_profile")
                        ? "Run the latest SQL migration in Supabase SQL Editor first."
                        : error.message
                    );
                    return;
                  }
                  setIsPublicProfile(next);
                  if (next) {
                    trackFunnelEvent(userId, "public_profile_enabled");
                  }
                  toast.success(
                    next ? "Public profile enabled!" : "Profile set to private"
                  );
                }}
                className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition disabled:opacity-45 ${
                  isPublicProfile
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 bg-[#111113] text-white/60 hover:text-white"
                }`}
              >
                {isPublicProfile ? "Public" : "Private"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* WEEKDAY VS WEEKEND GOALS & LOCAL BACKUP */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              Weekday vs. Weekend Study Goals
            </h2>
            <p className="mt-0.5 text-xs text-white/50">
              Set lighter weekday study goals and heavier weekend blocks without breaking your streak.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={weekdaySchedule.enabled}
            onClick={() => {
              const next = {
                ...weekdaySchedule,
                enabled: !weekdaySchedule.enabled,
              };
              setWeekdaySchedule(next);
              saveWeekdayGoalSchedule(userId, next);
              toast.success(
                next.enabled
                  ? "Weekday/Weekend goal schedule enabled!"
                  : "Using single daily goal"
              );
            }}
            className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition ${
              weekdaySchedule.enabled
                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                : "border-white/15 bg-[#09090b] text-white/60 hover:text-white"
            }`}
          >
            {weekdaySchedule.enabled ? "Enabled" : "Off"}
          </button>
        </div>

        {weekdaySchedule.enabled && (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <label className="block text-xs font-medium text-white/75">
                Mon–Fri Target (hours / day)
              </label>
              <input
                type="number"
                min={0.5}
                max={16}
                step={0.5}
                value={Number((weekdaySchedule.weekdayMinutes / 60).toFixed(1))}
                onChange={(e) => {
                  const hrs = Math.max(0.5, Math.min(16, Number(e.target.value) || 1));
                  const next = {
                    ...weekdaySchedule,
                    weekdayMinutes: Math.round(hrs * 60),
                  };
                  setWeekdaySchedule(next);
                  saveWeekdayGoalSchedule(userId, next);
                }}
                className="mt-1.5 h-9 w-full rounded-lg border border-white/12 bg-[#111113] px-3 text-xs text-white outline-none"
              />
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#09090b] p-3">
              <label className="block text-xs font-medium text-white/75">
                Sat–Sun Target (hours / day)
              </label>
              <input
                type="number"
                min={0.5}
                max={16}
                step={0.5}
                value={Number((weekdaySchedule.weekendMinutes / 60).toFixed(1))}
                onChange={(e) => {
                  const hrs = Math.max(0.5, Math.min(16, Number(e.target.value) || 1));
                  const next = {
                    ...weekdaySchedule,
                    weekendMinutes: Math.round(hrs * 60),
                  };
                  setWeekdaySchedule(next);
                  saveWeekdayGoalSchedule(userId, next);
                }}
                className="mt-1.5 h-9 w-full rounded-lg border border-white/12 bg-[#111113] px-3 text-xs text-white outline-none"
              />
            </div>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <div>
            <p className="text-sm font-medium text-white">
              Cloud &amp; Local Study Data Backup
            </p>
            <p className="text-xs text-white/50">
              Your syllabi, goals, archive, pledge &amp; theme sync across Web &amp; Android automatically — or sync/backup anytime.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!userId || isSyncingCloudPrefs}
              onClick={async () => {
                if (!userId) return;
                setIsSyncingCloudPrefs(true);
                const res = await pushCloudPreferencesNow(userId);
                setIsSyncingCloudPrefs(false);
                if (res.schemaMissing) {
                  toast.info(
                    "Cloud sync column not added yet",
                    "Run the latest Supabase migration to sync local settings across devices."
                  );
                } else if (!res.ok) {
                  toast.error("Cloud sync failed", res.error || "Try again.");
                } else {
                  toast.success(
                    "Synced to cloud!",
                    `${res.count} local study settings backed up for Web & Android.`
                  );
                }
              }}
              className="h-9 rounded-xl border border-sky-400/35 bg-sky-500/12 px-3 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/20 disabled:opacity-50"
            >
              {isSyncingCloudPrefs ? "Syncing..." : "☁️ Sync to Cloud Now"}
            </button>
            <button
              type="button"
              onClick={() => {
                const backup = exportLocalStudyBackup(userId);
                const blob = new Blob([JSON.stringify(backup, null, 2)], {
                  type: "application/json",
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `studytracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
                toast.success(
                  "Backup downloaded!",
                  `${Object.keys(backup.entries).length} local items saved.`
                );
              }}
              className="h-9 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-semibold text-white/85 transition hover:border-white/30"
            >
              Export Backup
            </button>
            <label className="inline-flex h-9 cursor-pointer items-center rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/20">
              Restore Backup
              <input
                type="file"
                accept="application/json,.json"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (!file) return;
                  const text = await file.text();
                  const res = importLocalStudyBackup(text, userId);
                  if (!res.ok) {
                    toast.error("Restore failed", res.error);
                    return;
                  }
                  toast.success(
                    "Backup restored!",
                    `Restored ${res.restoredCount} study settings/items.`
                  );
                }}
              />
            </label>
          </div>
        </div>
      </section>

      {/* TOUCH & SOUND FEEDBACK */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <h2 className="text-base font-semibold">Touch &amp; Sound Feedback</h2>
        <p className="mt-0.5 text-xs text-white/50">
          Subtle haptics on Android/mobile and crisp synthesized tones when starting or finishing sessions.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] p-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">Haptic Touch</p>
              <p className="mt-0.5 text-[11px] text-white/45">
                Tactile tap feedback on timer &amp; tabs
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hapticsEnabled}
              onClick={() => {
                const next = !hapticsEnabled;
                setHapticsEnabled(next);
                saveHapticsEnabled(next);
                if (next) triggerHaptic("medium");
              }}
              className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition ${
                hapticsEnabled
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-[#111113] text-white/60 hover:text-white"
              }`}
            >
              {hapticsEnabled ? "On" : "Off"}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] p-3.5">
            <div className="min-w-0">
              <p className="text-sm font-medium text-white">UI Sound Cues</p>
              <p className="mt-0.5 text-[11px] text-white/45">
                Start, pause, stop, break &amp; finish chimes
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                disabled={!soundCuesEnabled}
                onClick={() => {
                  primeAudioEngine();
                  triggerHaptic("success");
                  playCompletionChime();
                }}
                title={
                  soundCuesEnabled
                    ? "Play a sample finish chime"
                    : "Turn UI Sound Cues On to test"
                }
                className="inline-flex h-8 items-center rounded-xl border border-white/15 bg-[#111113] px-2.5 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                Test Sound
              </button>
              <button
                type="button"
                role="switch"
                aria-checked={soundCuesEnabled}
                onClick={() => {
                  const next = !soundCuesEnabled;
                  setSoundCuesEnabled(next);
                  saveSoundCuesEnabled(next);
                  if (next) {
                    primeAudioEngine();
                    playSubtleCue("start");
                  }
                }}
                className={`inline-flex h-8 shrink-0 items-center rounded-xl border px-3 text-xs font-semibold transition ${
                  soundCuesEnabled
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 bg-[#111113] text-white/60 hover:text-white"
                }`}
              >
                {soundCuesEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* NOTIFICATIONS & REMINDERS */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div>
            <h2 className="text-base font-semibold">
              Notifications &amp; Reminders
            </h2>
            <p className="mt-0.5 text-xs text-white/50">
              Device status:{" "}
              <span
                className={
                  notifPermission === "granted"
                    ? "font-semibold text-emerald-400"
                    : "font-semibold text-amber-300"
                }
              >
                {notifPermission === "granted"
                  ? "Enabled ✓"
                  : notifPermission === "denied"
                    ? "Blocked in settings"
                    : notifPermission === "requires_ios_install"
                      ? "Add to Home Screen first"
                      : notifPermission === "unsupported"
                        ? "In-app alerts only"
                        : "Not enabled yet"}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            {notifPermission !== "granted" &&
              notifPermission !== "unsupported" &&
              notifPermission !== "requires_ios_install" && (
                <button
                  type="button"
                  onClick={handleEnableNotifications}
                  className="h-9 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90"
                >
                  Enable
                </button>
              )}

            <button
              type="button"
              onClick={handleTestNotification}
              className="h-9 rounded-xl border border-white/15 px-3.5 text-xs font-medium transition hover:bg-white/5"
            >
              Send Test
            </button>
          </div>
        </div>

        {notifPermission === "requires_ios_install" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/30 bg-sky-500/10 px-3.5 py-2.5 text-xs">
            <p className="min-w-0 flex-1 text-sky-100/90">
              On iPhone &amp; iPad (iOS 16.4+), push notifications only work when
              you open StudyTracker from your Home Screen. Tap{" "}
              <strong className="text-white">Share → Add to Home Screen</strong>{" "}
              in Safari first.
            </p>
            <button
              type="button"
              onClick={openIosInstallPrompt}
              className="h-8 shrink-0 rounded-lg bg-sky-300 px-3 text-xs font-semibold text-black transition hover:bg-sky-200"
            >
              Show iPhone Install Steps
            </button>
          </div>
        )}

        {(exactAlarmPerm === "prompt" || exactAlarmPerm === "denied") && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-xs">
            <p className="min-w-0 flex-1 text-amber-200/90">
              Android may delay background reminders unless{" "}
              <span className="font-semibold text-amber-100">
                Alarms &amp; reminders
              </span>{" "}
              is enabled for StudyTracker.
            </p>
            <button
              type="button"
              onClick={handleOpenExactAlarmSettings}
              className="h-8 shrink-0 rounded-lg bg-amber-300 px-3 text-xs font-semibold text-black transition hover:bg-amber-200"
            >
              Allow Exact Timing
            </button>
          </div>
        )}

        <div className="mt-4 space-y-3.5 text-sm">
          {/* Master All-Notifications Switch */}
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#09090b] p-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white">
                All Notifications
              </p>
              <p className="text-xs text-white/55">
                Master switch to turn off all reminders, friend alerts, pop-ups,
                and system notifications everywhere.
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={!notifPrefs.allNotificationsMuted}
              onClick={() =>
                setAllNotificationsMuted(!notifPrefs.allNotificationsMuted)
              }
              className={`h-8 min-w-[60px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.allNotificationsMuted
                  ? "border border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  : "bg-emerald-400 text-black hover:bg-emerald-300"
              }`}
            >
              {notifPrefs.allNotificationsMuted ? "Off" : "On"}
            </button>
          </div>

          {notifPrefs.allNotificationsMuted && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              All notifications are currently turned off. Your individual
              settings below are saved for when you turn notifications back on.
            </div>
          )}

          <div
            className={`space-y-3.5 transition-opacity ${
              notifPrefs.allNotificationsMuted ? "opacity-50" : ""
            }`}
          >
          {/* Smart On-Device Exam Pace & Streak Reminders */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Smart Exam Pace &amp; Streak Reminders
              </p>
              <p className="text-xs text-white/50">
                100% local Android alerts at 5 PM when an exam is behind pace and 9 PM if your streak is at risk.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const next = !smartRemindersOn;
                saveSmartRemindersEnabled(next);
                setSmartRemindersOn(next);
                toast.success(
                  next
                    ? "Smart reminders enabled"
                    : "Smart reminders disabled"
                );
              }}
              className={`h-8 min-w-[60px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                smartRemindersOn
                  ? "bg-emerald-400 text-black hover:bg-emerald-300"
                  : "border border-white/15 bg-white/[0.04] text-white/65 hover:text-white"
              }`}
            >
              {smartRemindersOn ? "On" : "Off"}
            </button>
          </div>

          {/* Hourly Start-Studying Reminder */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Hourly Start-Studying Reminder
              </p>
              <p className="text-xs text-white/50">
                Starts in the morning (your local time) and repeats every 1h
                with a philosopher quote until you start studying.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="time"
                aria-label="Morning start-studying reminder time"
                value={notifPrefs.hourlyStartMorningTime}
                onChange={(e) =>
                  updatePref({ hourlyStartMorningTime: e.target.value })
                }
                className="h-8 rounded-lg border border-white/12 bg-[#09090b] px-2.5 text-xs tabular-nums outline-none"
              />

              <button
                type="button"
                onClick={() =>
                  updatePref({
                    hourlyStartReminderEnabled:
                      !notifPrefs.hourlyStartReminderEnabled,
                  })
                }
                className={`h-8 min-w-[52px] rounded-full px-3 text-xs font-semibold transition ${
                  notifPrefs.hourlyStartReminderEnabled
                    ? "bg-emerald-400 text-black"
                    : "border border-white/15 bg-[#09090b] text-white/60"
                }`}
              >
                {notifPrefs.hourlyStartReminderEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>

          {/* Daily Philosopher Quotes */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Daily Philosopher Quotes</p>
              <p className="text-xs text-white/50">
                Daily motivating quotes from Marcus Aurelius, Seneca, Epictetus,
                Aristotle &amp; more.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                updatePref({
                  motivationQuotesEnabled: !notifPrefs.motivationQuotesEnabled,
                })
              }
              className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.motivationQuotesEnabled
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#09090b] text-white/60"
              }`}
            >
              {notifPrefs.motivationQuotesEnabled ? "On" : "Off"}
            </button>
          </div>

          {/* Daily Reminder */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Daily Study Reminder</p>
              <p className="text-xs text-white/50">
                Daily nudge at your preferred study time.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="time"
                value={notifPrefs.dailyReminderTime}
                onChange={(e) =>
                  updatePref({ dailyReminderTime: e.target.value })
                }
                className="h-8 rounded-lg border border-white/12 bg-[#09090b] px-2.5 text-xs tabular-nums outline-none"
              />

              <button
                type="button"
                onClick={() =>
                  updatePref({
                    dailyReminderEnabled: !notifPrefs.dailyReminderEnabled,
                  })
                }
                className={`h-8 min-w-[52px] rounded-full px-3 text-xs font-semibold transition ${
                  notifPrefs.dailyReminderEnabled
                    ? "bg-emerald-400 text-black"
                    : "border border-white/15 bg-[#09090b] text-white/60"
                }`}
              >
                {notifPrefs.dailyReminderEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>

          {/* Streak-Saver */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Streak-Saver Alert (20:30)</p>
              <p className="text-xs text-white/50">
                Evening heads-up if your active streak isn&apos;t extended yet.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                updatePref({
                  streakSaverEnabled: !notifPrefs.streakSaverEnabled,
                })
              }
              className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.streakSaverEnabled
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#09090b] text-white/60"
              }`}
            >
              {notifPrefs.streakSaverEnabled ? "On" : "Off"}
            </button>
          </div>

          {/* Exam Reminders */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Daily Exam Countdown</p>
              <p className="text-xs text-white/50">
                Daily morning notification showing how many days are left until
                your exams.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                updatePref({
                  examRemindersEnabled: !notifPrefs.examRemindersEnabled,
                })
              }
              className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.examRemindersEnabled
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#09090b] text-white/60"
              }`}
            >
              {notifPrefs.examRemindersEnabled ? "On" : "Off"}
            </button>
          </div>

          {/* Live Friend Activity */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Friend Activity &amp; Leaderboard Alerts
              </p>
              <p className="text-xs text-white/50">
                Notify when a friend starts or finishes a session, surpasses
                your study time, or posts the #1 champion quote &amp; pic.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                updatePref({
                  friendLiveAlertsEnabled: !notifPrefs.friendLiveAlertsEnabled,
                })
              }
              className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.friendLiveAlertsEnabled
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#09090b] text-white/60"
              }`}
            >
              {notifPrefs.friendLiveAlertsEnabled ? "On" : "Off"}
            </button>
          </div>

          {/* Weekly Sunday Recap */}
          <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-3.5">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                Sunday Weekly Study Recap
              </p>
              <p className="text-xs text-white/50">
                Receive a weekly Sunday evening reminder to review your study hours and upcoming exams.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                updatePref({
                  weeklyRecapEnabled: !notifPrefs.weeklyRecapEnabled,
                })
              }
              className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                notifPrefs.weeklyRecapEnabled
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#09090b] text-white/60"
              }`}
            >
              {notifPrefs.weeklyRecapEnabled ? "On" : "Off"}
            </button>
          </div>

          {/* App Update Reminders */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">App Update Reminders</p>
              <p className="text-xs text-white/50">
                Remind via notification whenever a newer version of StudyTracker
                is released. Current version:{" "}
                <span className="font-mono text-white/80">
                  v{CURRENT_APP_VERSION}
                </span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => startAppGuideTour(0)}
                className="h-8 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-3 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/22"
              >
                Replay App Guide 🧭
              </button>
              <button
                type="button"
                onClick={openWhatsNewModal}
                className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/75 transition hover:border-white/30 hover:text-white"
              >
                What&apos;s New ✨
              </button>
              {availableUpdate ? (
                <Link
                  href="/download"
                  className="inline-flex h-8 items-center rounded-xl border border-sky-400/40 bg-sky-400/15 px-3 text-xs font-semibold text-sky-200 transition hover:bg-sky-400/25"
                >
                  Update to v{availableUpdate.version} &rarr;
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={isCheckingUpdate}
                  onClick={async () => {
                    if (isCheckingUpdate) return;
                    setIsCheckingUpdate(true);
                    await checkForAppUpdate({ manual: true });
                    setIsCheckingUpdate(false);
                  }}
                  className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/75 transition hover:border-white/30 hover:text-white disabled:opacity-50"
                >
                  {isCheckingUpdate ? "Checking..." : "Check for Updates"}
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  updatePref({
                    appUpdateAlertsEnabled: !notifPrefs.appUpdateAlertsEnabled,
                  })
                }
                className={`h-8 min-w-[52px] shrink-0 rounded-full px-3 text-xs font-semibold transition ${
                  notifPrefs.appUpdateAlertsEnabled
                    ? "bg-emerald-400 text-black"
                    : "border border-white/15 bg-[#09090b] text-white/60"
                }`}
              >
                {notifPrefs.appUpdateAlertsEnabled ? "On" : "Off"}
              </button>
            </div>
          </div>
          </div>
        </div>
      </section>

      {/* DISTRACTING & STUDY SITES */}
      <section
        id="distraction-sites"
        className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">
              Distracting &amp; Study Sites
            </h2>
            <p className="mt-0.5 text-xs text-white/50">
              Choose which websites and apps count as distracting or allowed for
              studying across Web, Chrome Extension, PC Guard, and Android.
            </p>
          </div>
        </div>

        <div className="mt-4">
          <DistractionSitesManager />
        </div>
      </section>

      {/* CHANGE PASSWORD */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <h2 className="text-base font-semibold">Change Password</h2>
        <p className="mt-0.5 text-xs text-white/50">
          Update the password you use to sign in.
        </p>

        <form onSubmit={handleChangePassword} className="mt-3.5 space-y-3.5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-white/60">New password</label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={6}
                required
                placeholder="At least 6 characters"
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
              />
            </div>

            <div>
              <label className="text-xs text-white/60">
                Confirm new password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={6}
                required
                placeholder="Repeat new password"
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingPassword}
            className="h-10 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50 sm:text-sm"
          >
            {isSavingPassword ? "Updating..." : "Update Password"}
          </button>

          {passwordMessage && (
            <p className="text-xs text-white/70">{passwordMessage}</p>
          )}
        </form>
      </section>

      {/* BUG REPORTS & BETA FEEDBACK */}
      <section className="mt-4 rounded-2xl border border-emerald-500/20 bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Report a Bug / Give Feedback</h2>
            <p className="mt-0.5 text-xs text-white/50">
              Spotted a bug or have an idea? Send feedback directly in seconds.
            </p>
          </div>

          <button
            type="button"
            onClick={openFeedbackModal}
            className="h-9 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            Send Feedback
          </button>
        </div>
      </section>

      {/* PRIVACY POLICY & CSV EXPORT */}
      <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Privacy &amp; Data Export</h2>
            <p className="mt-0.5 text-xs text-white/50">
              Manage your social visibility or export all StudyTracker data anytime.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExportingFullJson}
              onClick={handleDownloadFullDataJson}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <span>
                {isExportingFullJson ? "Preparing..." : "Download My Data (JSON)"}
              </span>
            </button>

            <button
              type="button"
              disabled={isExportingCsv}
              onClick={handleExportAllDataCsv}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
            >
              <span>{isExportingCsv ? "Exporting..." : "Export CSV"}</span>
              {!isPro && (
                <span className="rounded bg-black/15 px-1 py-0.5 text-[9px] font-bold uppercase">
                  PRO
                </span>
              )}
            </button>

            <button
              type="button"
              disabled={isExportingIcs}
              onClick={handleExportCalendarIcs}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/15 bg-[#09090b] px-3.5 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
            >
              <span>
                {isExportingIcs ? "Exporting..." : "📅 Export Calendar (.ics)"}
              </span>
              {!isPro && <ProBadge size="xs" />}
            </button>

            <Link
              href="/privacy"
              className="inline-flex h-9 items-center rounded-xl border border-white/15 px-3.5 text-xs font-medium transition hover:bg-white/5"
            >
              Privacy Policy
            </Link>
          </div>
        </div>

        {/* Offline Cache & Cloud Sync Status */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-white">
                Offline Cache &amp; Sync
              </p>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 tabular-nums">
                {syncMeta.cachedCount} cached
              </span>
              {syncMeta.pendingQueueCount > 0 && (
                <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200 tabular-nums">
                  {syncMeta.pendingQueueCount} pending upload
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-white/45">
              {syncMeta.lastDeltaSyncAt
                ? `Last synced: ${new Date(syncMeta.lastDeltaSyncAt).toLocaleString()}`
                : "Delta sync keeps your sessions & subjects available offline with minimal data."}
            </p>
          </div>

          <button
            type="button"
            disabled={isForcingSync || !userId}
            onClick={async () => {
              if (!userId || isForcingSync) return;
              setIsForcingSync(true);
              try {
                const flushRes = await flushOfflineSessionQueue(userId);
                const syncRes = await syncUserSessionsDelta(userId, {
                  includeNote: false,
                  forceFull: true,
                });
                refreshSyncMeta(userId);
                if (syncRes.error) {
                  toast.info(
                    "Offline mode",
                    "Showing cached study data. Sync will retry once back online."
                  );
                } else {
                  const flushedNote =
                    flushRes.syncedCount > 0
                      ? ` Uploaded ${flushRes.syncedCount} queued session${flushRes.syncedCount === 1 ? "" : "s"}.`
                      : "";
                  toast.success(
                    "Study cache synced",
                    `${syncRes.sessions.length} sessions verified with cloud.${flushedNote}`
                  );
                }
              } finally {
                setIsForcingSync(false);
              }
            }}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-white/15 bg-[#111113] px-3 text-xs font-medium text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
          >
            {isForcingSync ? "Syncing..." : "Force Sync Now"}
          </button>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {(
            [
              {
                key: "showOnGlobalLive",
                title: "Global Live Studying",
                desc: "Show your live session on the Global Studying list",
              },
              {
                key: "showOnGlobalLeaderboard",
                title: "Global Leaderboard",
                desc: "Appear in public daily global rankings",
              },
              {
                key: "allowFriendRequests",
                title: "Friend Requests",
                desc: "Let other students send you friend requests",
              },
              {
                key: "showCountryOnProfile",
                title: "Country on Profile",
                desc: "Auto-detect & show your country flag on your profile",
              },
            ] as const
          ).map((item) => {
            const enabled = privacyPrefs[item.key];
            return (
              <div
                key={item.key}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#09090b] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    {item.title}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-white/45">
                    {item.desc}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  onClick={() => handleTogglePrivacyPref(item.key)}
                  className={`h-7 min-w-[46px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition ${
                    enabled
                      ? "bg-emerald-400 text-black"
                      : "border border-white/15 bg-[#111113] text-white/55"
                  }`}
                >
                  {enabled ? "On" : "Off"}
                </button>
              </div>
            );
          })}
        </div>

        {/* ADVANCED PRIVACY (collapsed by default to keep Ghost Mode discreet) */}
        <div className="mt-2.5">
          <button
            type="button"
            onClick={() => setShowAdvancedPrivacy((prev) => !prev)}
            aria-expanded={showAdvancedPrivacy}
            className="inline-flex items-center gap-1.5 px-1 py-1 text-[11px] font-medium text-white/35 transition hover:text-white/65"
          >
            <span>{showAdvancedPrivacy ? "▾" : "▸"}</span>
            <span>Advanced Privacy</span>
          </button>

          {showAdvancedPrivacy && (
            <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] px-3.5 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  👻 Ghost Mode
                </p>
                <p className="mt-0.5 text-[11px] leading-snug text-white/45">
                  Hide your live studying status and keep your study hours visible only to you.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={privacyPrefs.ghostMode}
                disabled={isSavingGhostMode}
                onClick={() => void handleToggleGhostMode()}
                className={`h-7 min-w-[46px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition disabled:opacity-60 ${
                  privacyPrefs.ghostMode
                    ? "bg-emerald-400 text-black"
                    : "border border-white/15 bg-[#111113] text-white/55"
                }`}
              >
                {privacyPrefs.ghostMode ? "On" : "Off"}
              </button>
            </div>
          )}
        </div>

        {/* COURSE & PINNED NOTION STUDY HUB */}
        <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                🎓 Course &amp; Study Notes Link (Notion / Drive)
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-white/45">
                Pick your field of study to match classmates &amp; shared summaries, and optionally pin your Notion/Drive notes on your Profile.
              </p>
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {STUDY_FIELDS.map((field) => {
              const active = studyField === field.id;
              return (
                <button
                  key={field.id}
                  type="button"
                  onClick={() =>
                    setStudyField((prev) =>
                      prev === field.id ? null : field.id
                    )
                  }
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                    active
                      ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                      : "border-white/12 bg-[#111113] text-white/65 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span aria-hidden="true">{field.emoji}</span>
                  <span>{field.shortLabel}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={studyMajor}
              onChange={(e) => setStudyMajor(e.target.value)}
              maxLength={60}
              placeholder="Major / Year (e.g. 2nd Year Medicine)"
              aria-label="Specific major or year"
              className="h-9 rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
            />
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={notionUrl}
                onChange={(e) => setNotionUrl(e.target.value)}
                maxLength={500}
                placeholder="https://notion.site/your-notes (optional)"
                aria-label="Pinned Notion or study resources URL"
                className="h-9 min-w-0 flex-1 rounded-lg border border-white/10 bg-[#111113] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/25"
              />
              {(() => {
                const trimmed = notionUrl.trim();
                if (!trimmed) return null;
                const check = validateAndNormalizeResourceUrl(trimmed);
                if (!check.ok) return null;
                const pMeta = getResourcePlatformMeta(check.platform);
                return (
                  <span
                    className={`hidden shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${pMeta.badgeClass}`}
                  >
                    {pMeta.emoji} {pMeta.label}
                  </span>
                );
              })()}
            </div>
          </div>

          <div className="mt-2.5 flex justify-end">
            <button
              type="button"
              disabled={isSavingCourseProfile || !userId}
              onClick={async () => {
                if (!userId || isSavingCourseProfile) return;
                setIsSavingCourseProfile(true);
                const res = await saveUserCourseProfile(userId, {
                  studyField,
                  studyMajor,
                  notionUrl,
                });
                setIsSavingCourseProfile(false);
                if (!res.ok) {
                  if (res.schemaMissing) {
                    toast.info("Saved locally", res.error);
                  } else {
                    toast.error("Could not save course", res.error || "");
                  }
                } else {
                  setNotionUrl(res.profile.notionUrl || "");
                  setStudyMajor(res.profile.studyMajor || "");
                  toast.success(
                    "Course & notes saved!",
                    "Your profile and Courses tab are updated."
                  );
                }
              }}
              className="inline-flex h-8 items-center rounded-lg bg-white px-3.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
            >
              {isSavingCourseProfile ? "Saving..." : "Save Course & Notes"}
            </button>
          </div>
        </div>

        {/* LISTENING STATUS (NOW PLAYING — SPOTIFY / YOUTUBE MUSIC / SOUNDCLOUD) */}
        <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white">
                🎵 Share what I&apos;m listening to
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-white/45">
                Automatically show your live Spotify, YouTube Music, or SoundCloud track on your Profile card &amp; Friends leaderboard (auto-hides when paused or idle &gt;5 min).
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={shareListening}
              disabled={isSavingShareListening || !userId}
              onClick={async () => {
                if (!userId || isSavingShareListening) return;
                triggerHaptic("light");
                const next = !shareListening;
                setShareListening(next);
                setIsSavingShareListening(true);
                const res = await saveShareListeningSetting(userId, next);
                setIsSavingShareListening(false);
                if (!res.ok && res.error) {
                  toast.info("Saved locally", res.error);
                } else {
                  toast.success(
                    next
                      ? "Listening status enabled"
                      : "Listening status turned off"
                  );
                }
              }}
              className={`h-7 min-w-[46px] shrink-0 rounded-full px-2.5 text-[11px] font-semibold transition disabled:opacity-50 ${
                shareListening
                  ? "bg-emerald-400 text-black"
                  : "border border-white/15 bg-[#111113] text-white/55"
              }`}
            >
              {shareListening ? "On" : "Off"}
            </button>
          </div>

          <p className="mt-2 border-t border-white/[0.06] pt-2 text-[10px] text-white/40">
            Automatic detection runs via the StudyTracker Chrome Extension on Spotify, YouTube Music &amp; SoundCloud — and syncs live to both Web &amp; Android.
          </p>
        </div>
      </section>

      {/* DANGER ZONE — DELETE ACCOUNT */}
      <section className="mt-4 rounded-2xl border border-rose-500/25 bg-rose-500/[0.04] p-4 sm:p-6">
        <h2 className="text-base font-semibold text-rose-400">Delete Account</h2>
        <p className="mt-1 text-xs leading-relaxed text-white/65">
          Permanently delete your account and erase all saved study sessions,
          subjects, daily goals, and friendships. This action cannot be undone.
        </p>

        <div className="mt-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder='Type "DELETE" to confirm'
            className="h-10 flex-1 rounded-xl border border-rose-500/25 bg-[#09090b] px-3.5 text-sm outline-none focus:border-rose-500/50"
          />

          <button
            type="button"
            onClick={handleDeleteAccount}
            disabled={
              deleteConfirmText.trim().toUpperCase() !== "DELETE" ||
              isDeletingAccount
            }
            className="h-10 rounded-xl border border-rose-500/35 bg-rose-500/15 px-4 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
          >
            {isDeletingAccount ? "Deleting..." : "Delete My Account"}
          </button>
        </div>
      </section>
    </main>
  );
}
