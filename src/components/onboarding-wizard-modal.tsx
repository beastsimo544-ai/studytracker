"use client";

import { useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import {
  STUDY_FIELDS,
  dispatchCourseProfileUpdated,
  formatCourseLabel,
  getStudyFieldMeta,
  saveLocalCourseProfile,
  type StudyFieldId,
} from "@/lib/course-hub";
import {
  claimFreeTrial,
  dispatchBillingUpdated,
  loadUserBillingProfile,
} from "@/lib/billing";
import { saveDailyGoalMode, type DailyGoalMode } from "@/lib/exam-planner";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import { playSubtleCue, triggerHaptic } from "@/lib/haptics-audio";
import {
  getNotificationPermissionState,
  requestNotificationPermissions,
} from "@/lib/notifications";
import {
  clearOnboardingCompleted,
  isOnboardingCompleted,
  markOnboardingCompleted,
  recordFreeTrialModalDismissed,
  setOnboardingModalOpen,
} from "@/lib/onboarding-state";
import {
  REFERRAL_REQUIRED_DAYS,
  REFERRAL_REQUIRED_MINUTES,
  buildInviteUrl,
  dispatchReferralUpdated,
  loadReferralSummary,
  type ReferralSummary,
} from "@/lib/referrals";
import { sanitizeText } from "@/lib/sanitize";
import { SUBJECT_COLOR_OPTIONS } from "@/lib/subject-colors";
import { supabase } from "@/lib/supabase";

const USERNAME_REGEX = /^[a-zA-Z0-9_]{3,24}$/;

const PRESET_SUBJECTS = [
  "Mathematics",
  "Computer Science",
  "Physics",
  "Biology",
  "Medicine",
  "Economics",
  "Law",
  "Languages",
];

const MANUAL_GOAL_OPTIONS = [
  { minutes: 60, label: "1h / day", sub: "Light consistency" },
  { minutes: 120, label: "2h / day", sub: "Recommended" },
  { minutes: 240, label: "4h / day", sub: "Exam prep" },
  { minutes: 360, label: "6h / day", sub: "Intensive" },
];

const EXAM_HOURS_PRESETS = [20, 40, 60, 80];

export type OnboardingCreatedExam = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours: number | null;
};

export type OnboardingCompletePayload = {
  username?: string | null;
  profileQuote?: string | null;
  subjects: { name: string; color: string }[];
  dailyGoalMinutes: number;
  dailyGoalMode: DailyGoalMode;
  createdExam?: OnboardingCreatedExam | null;
  startTour?: boolean;
  openTimer?: boolean;
};

export { clearOnboardingCompleted, isOnboardingCompleted, markOnboardingCompleted };

function formatTrialExpiryDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function getDateInputOffset(daysFromToday: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysFromToday);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getCalendarDaysUntil(dateStr: string): number {
  if (!dateStr) return 0;
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return 0;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  target.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.max(1, Math.round((target.getTime() - today.getTime()) / 86400000));
}

function formatCompactMinutes(minutes: number): string {
  const safe = Math.max(1, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const rem = safe % 60;
  if (hrs > 0 && rem > 0) return `${hrs}h ${rem}m`;
  if (hrs > 0) return `${hrs}h 0m`;
  return `${rem}m`;
}

function saveLocalExamTarget(
  userId: string,
  examId: number,
  targetHours: number
): void {
  if (typeof window === "undefined" || !Number.isFinite(targetHours) || targetHours <= 0) {
    return;
  }
  try {
    const key = `studyExamTargets_${userId}`;
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    const next =
      parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? { ...parsed }
        : {};
    next[String(examId)] = targetHours;
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

export default function OnboardingWizardModal({
  open,
  userId,
  initialUsername,
  initialSubjects,
  onComplete,
  onDismiss,
}: {
  open: boolean;
  userId: string;
  initialUsername?: string | null;
  initialSubjects?: string[];
  onComplete: (payload: OnboardingCompletePayload) => void;
  onDismiss: () => void;
}) {
  if (!open) return null;
  return (
    <OnboardingWizardContent
      userId={userId}
      initialUsername={initialUsername}
      initialSubjects={initialSubjects}
      onComplete={onComplete}
      onDismiss={onDismiss}
    />
  );
}

function OnboardingWizardContent({
  userId,
  initialUsername,
  initialSubjects,
  onComplete,
  onDismiss,
}: {
  userId: string;
  initialUsername?: string | null;
  initialSubjects?: string[];
  onComplete: (payload: OnboardingCompletePayload) => void;
  onDismiss: () => void;
}) {
  const { toast, refreshSchedules } = useNotifications();
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);

  // Step 1: Account name + personal quote
  const [usernameInput, setUsernameInput] = useState(
    () => (initialUsername || "").trim().replace(/^@+/, "")
  );
  const [usernameStatus, setUsernameStatus] = useState<
    "idle" | "checking" | "available" | "taken" | "invalid"
  >(() =>
    USERNAME_REGEX.test((initialUsername || "").trim().replace(/^@+/, ""))
      ? "available"
      : "idle"
  );
  const [usernameError, setUsernameError] = useState("");
  const [studyField, setStudyField] = useState<StudyFieldId | null>(null);
  const [studyMajor, setStudyMajor] = useState("");
  const [personalQuote, setPersonalQuote] = useState("");

  // Step 2: Subjects with colors
  const [selectedSubjects, setSelectedSubjects] = useState<
    Array<{ name: string; color: string }>
  >(() => {
    if (initialSubjects && initialSubjects.length > 0) {
      return initialSubjects.slice(0, 8).map((name, idx) => ({
        name,
        color: SUBJECT_COLOR_OPTIONS[idx % SUBJECT_COLOR_OPTIONS.length].hex,
      }));
    }
    return [{ name: "Mathematics", color: SUBJECT_COLOR_OPTIONS[0].hex }];
  });
  const [customSubject, setCustomSubject] = useState("");
  const [activeColorHex, setActiveColorHex] = useState(
    SUBJECT_COLOR_OPTIONS[0].hex
  );

  // Step 3: Exam + target study hours + live goal sync
  const [goalSetupMode, setGoalSetupMode] = useState<"exam" | "manual">("exam");
  const [examSubject, setExamSubject] = useState("Mathematics");
  const [examTitle, setExamTitle] = useState("");
  const [examDate, setExamDate] = useState(() => getDateInputOffset(21));
  const [examTargetHours, setExamTargetHours] = useState(40);
  const [autoSyncExamGoal, setAutoSyncExamGoal] = useState(true);
  const [manualGoalMinutes, setManualGoalMinutes] = useState(120);

  // Step 4: Free Pro Month & Referral Month 2
  const [rewardsLoaded, setRewardsLoaded] = useState(false);
  const [isProActive, setIsProActive] = useState(false);
  const [freeTrialClaimed, setFreeTrialClaimed] = useState(false);
  const [premiumExpiresAt, setPremiumExpiresAt] = useState<string | null>(null);
  const [referralSummary, setReferralSummary] = useState<ReferralSummary | null>(
    null
  );
  const [isActivatingTrial, setIsActivatingTrial] = useState(false);
  const [trialError, setTrialError] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Step 5: Reminders
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setOnboardingModalOpen(true);
    return () => {
      setOnboardingModalOpen(false);
    };
  }, []);

  useEffect(() => {
    let active = true;

    const loadRewardsState = async () => {
      const [billing, summaryRes] = await Promise.all([
        loadUserBillingProfile(userId),
        loadReferralSummary(),
      ]);
      if (!active) return;
      setIsProActive(billing.isPro);
      setFreeTrialClaimed(billing.freeTrialClaimed);
      setPremiumExpiresAt(billing.premiumExpiresAt);
      setReferralSummary(summaryRes.data);
      setRewardsLoaded(true);
    };

    void loadRewardsState();

    return () => {
      active = false;
    };
  }, [userId]);

  const handleActivateTrial = async () => {
    if (isActivatingTrial) return;
    setIsActivatingTrial(true);
    setTrialError("");

    const res = await claimFreeTrial();
    setIsActivatingTrial(false);

    if (!res.ok) {
      setTrialError(
        res.schemaMissing
          ? "Free trial setup migration is still pending in Supabase."
          : res.error || "Could not activate your free Pro month right now."
      );
      return;
    }

    triggerHaptic("success");
    playSubtleCue("goal");
    setIsProActive(true);
    setFreeTrialClaimed(true);
    setPremiumExpiresAt(res.premiumExpiresAt ?? null);
    dispatchBillingUpdated();
    dispatchReferralUpdated();

    const expiryLabel = formatTrialExpiryDate(res.premiumExpiresAt);
    toast.achievement(
      "🎉 1-Month Free Pro Activated!",
      expiryLabel
        ? `StudyTracker Pro unlocked until ${expiryLabel} — no card required.`
        : "30 days of StudyTracker Pro unlocked — no card required."
    );
  };

  const handleCopyInviteLink = async () => {
    if (!referralSummary?.referral_code) return;
    const url = buildInviteUrl(referralSummary.referral_code);
    try {
      await navigator.clipboard.writeText(url);
      triggerHaptic("light");
      setCopiedInvite(true);
      toast.success("Invite link copied!", "Share it with a friend to unlock Month 2.");
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      toast.error("Copy failed", "You can always copy your link from the Invite page.");
    }
  };

  const cleanUsername = usernameInput.trim().replace(/^@+/, "");

  useEffect(() => {
    if (!cleanUsername) return;
    if (!USERNAME_REGEX.test(cleanUsername)) return;

    if (
      initialUsername &&
      cleanUsername.toLowerCase() === initialUsername.trim().toLowerCase()
    ) {
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      setUsernameStatus("checking");
      const { data, error } = await supabase
        .from("profiles")
        .select("user_id")
        .ilike("username", cleanUsername)
        .maybeSingle();

      if (!active) return;
      if (error) {
        setUsernameStatus("available");
        return;
      }
      if (data && data.user_id !== userId) {
        setUsernameStatus("taken");
        setUsernameError("That @username is already taken. Try another one.");
      } else {
        setUsernameStatus("available");
        setUsernameError("");
      }
    }, 320);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cleanUsername, initialUsername, userId]);

  const handleUsernameChange = (nextVal: string) => {
    setUsernameInput(nextVal);
    setUsernameError("");
    const cleaned = nextVal.trim().replace(/^@+/, "");
    if (!cleaned) {
      setUsernameStatus("idle");
    } else if (!USERNAME_REGEX.test(cleaned)) {
      setUsernameStatus("invalid");
    } else if (
      initialUsername &&
      cleaned.toLowerCase() === initialUsername.trim().toLowerCase()
    ) {
      setUsernameStatus("available");
    } else {
      setUsernameStatus("checking");
    }
  };

  const handleNextFromStep1 = () => {
    if (!USERNAME_REGEX.test(cleanUsername)) {
      setUsernameStatus("invalid");
      setUsernameError(
        "Use 3–24 characters: letters, numbers, or underscores."
      );
      return;
    }
    if (usernameStatus === "taken") {
      setUsernameError("Please pick a different @username.");
      return;
    }
    triggerHaptic("light");
    setStep(2);
  };

  const togglePresetSubject = (name: string) => {
    triggerHaptic("light");
    setSelectedSubjects((prev) => {
      const exists = prev.some((s) => s.name === name);
      if (exists) {
        return prev.filter((s) => s.name !== name);
      }
      const nextColor =
        SUBJECT_COLOR_OPTIONS[prev.length % SUBJECT_COLOR_OPTIONS.length].hex;
      return [...prev, { name, color: nextColor }];
    });
  };

  const addCustomSubject = () => {
    const cleaned = sanitizeText(customSubject, 60);
    if (!cleaned) return;
    triggerHaptic("light");
    setSelectedSubjects((prev) => {
      if (prev.some((s) => s.name.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return [...prev, { name: cleaned, color: activeColorHex }];
    });
    setExamSubject(cleaned);
    setCustomSubject("");
  };

  const effectiveExamSubject = useMemo(() => {
    if (selectedSubjects.some((s) => s.name === examSubject)) {
      return examSubject;
    }
    return selectedSubjects[0]?.name || "Study";
  }, [examSubject, selectedSubjects]);

  const daysUntilExam = useMemo(() => getCalendarDaysUntil(examDate), [examDate]);
  const safeTargetHours = Math.max(1, Math.min(500, Number(examTargetHours) || 1));
  const syncedDailyMinutes = useMemo(() => {
    if (daysUntilExam <= 0) return manualGoalMinutes;
    return Math.max(
      15,
      Math.min(720, Math.round((safeTargetHours * 60) / daysUntilExam))
    );
  }, [daysUntilExam, safeTargetHours, manualGoalMinutes]);

  const cleanExamTitleInput = sanitizeText(examTitle, 80);
  const willCreateExam =
    goalSetupMode === "exam" && Boolean(cleanExamTitleInput) && Boolean(examDate);
  const resolvedDailyGoalMode: DailyGoalMode =
    willCreateExam && autoSyncExamGoal ? "exam_plan" : "manual";
  const resolvedDailyGoalMinutes =
    resolvedDailyGoalMode === "exam_plan" ? syncedDailyMinutes : manualGoalMinutes;

  const handleFinish = async (options: {
    startTour?: boolean;
    openTimer?: boolean;
  }) => {
    if (isSaving) return;
    setIsSaving(true);

    const subjectsToSave =
      selectedSubjects.length > 0
        ? selectedSubjects.slice(0, 8)
        : [{ name: "Study", color: SUBJECT_COLOR_OPTIONS[0].hex }];

    const cleanQuote = sanitizeText(personalQuote, 140);
    const existingSet = new Set(
      (initialSubjects || []).map((s) => s.trim().toLowerCase())
    );
    const newSubjectsToInsert = subjectsToSave.filter(
      (s) => !existingSet.has(s.name.trim().toLowerCase())
    );

    try {
      const cleanStudyMajor = sanitizeText(studyMajor, 60) || null;
      const profilePayload: {
        user_id: string;
        username?: string;
        daily_goal_minutes: number;
        profile_quote?: string | null;
        study_field?: string | null;
        study_major?: string | null;
      } = {
        user_id: userId,
        daily_goal_minutes: resolvedDailyGoalMinutes,
      };
      if (USERNAME_REGEX.test(cleanUsername)) {
        profilePayload.username = cleanUsername;
      }
      if (cleanQuote) {
        profilePayload.profile_quote = cleanQuote;
      }
      if (studyField) {
        profilePayload.study_field = studyField;
      }
      if (cleanStudyMajor) {
        profilePayload.study_major = cleanStudyMajor;
      }

      const courseProfilePayload = {
        studyField,
        studyMajor: cleanStudyMajor,
        notionUrl: null,
      };
      saveLocalCourseProfile(userId, courseProfilePayload);
      dispatchCourseProfileUpdated(userId, courseProfilePayload);

      let profileRes = await supabase
        .from("profiles")
        .upsert(profilePayload, { onConflict: "user_id" });

      if (
        profileRes.error &&
        (profileRes.error.message.includes("profile_quote") ||
          profileRes.error.message.includes("study_field") ||
          profileRes.error.message.includes("study_major") ||
          profileRes.error.code === "42703")
      ) {
        const fallbackPayload: {
          user_id: string;
          daily_goal_minutes: number;
          username?: string;
          profile_quote?: string | null;
        } = {
          user_id: userId,
          daily_goal_minutes: resolvedDailyGoalMinutes,
          ...(USERNAME_REGEX.test(cleanUsername)
            ? { username: cleanUsername }
            : {}),
        };
        if (
          cleanQuote &&
          !profileRes.error.message.includes("profile_quote")
        ) {
          fallbackPayload.profile_quote = cleanQuote;
        }
        profileRes = await supabase
          .from("profiles")
          .upsert(fallbackPayload, { onConflict: "user_id" });
      }

      if (profileRes.error && profileRes.error.code === "23505") {
        setIsSaving(false);
        setStep(1);
        setUsernameStatus("taken");
        setUsernameError("That @username is already taken. Try another one.");
        return;
      }

      if (newSubjectsToInsert.length > 0) {
        const subRes = await supabase.from("subjects").insert(
          newSubjectsToInsert.map((s) => ({
            user_id: userId,
            name: s.name,
            color: s.color,
          }))
        );
        if (subRes.error && subRes.error.message.includes("color")) {
          await supabase.from("subjects").insert(
            newSubjectsToInsert.map((s) => ({
              user_id: userId,
              name: s.name,
            }))
          );
        }
      }

      let createdExam: OnboardingCreatedExam | null = null;
      if (willCreateExam) {
        const subjectForExam =
          subjectsToSave.find((s) => s.name === effectiveExamSubject)?.name ||
          subjectsToSave[0].name;

        const fullExamRes = await supabase
          .from("exams")
          .insert({
            user_id: userId,
            title: cleanExamTitleInput,
            subject: subjectForExam,
            exam_date: examDate,
            target_hours: safeTargetHours,
          })
          .select("id, title, subject, exam_date, target_hours")
          .single();

        if (!fullExamRes.error && fullExamRes.data) {
          createdExam = {
            id: Number(fullExamRes.data.id),
            title: String(fullExamRes.data.title),
            subject: fullExamRes.data.subject ? String(fullExamRes.data.subject) : null,
            exam_date: String(fullExamRes.data.exam_date),
            target_hours:
              typeof fullExamRes.data.target_hours === "number"
                ? fullExamRes.data.target_hours
                : safeTargetHours,
          };
          saveLocalExamTarget(userId, createdExam.id, safeTargetHours);
        } else if (
          fullExamRes.error &&
          fullExamRes.error.message.includes("target_hours")
        ) {
          const fallbackExamRes = await supabase
            .from("exams")
            .insert({
              user_id: userId,
              title: cleanExamTitleInput,
              subject: subjectForExam,
              exam_date: examDate,
            })
            .select("id, title, subject, exam_date")
            .single();

          if (!fallbackExamRes.error && fallbackExamRes.data) {
            createdExam = {
              id: Number(fallbackExamRes.data.id),
              title: String(fallbackExamRes.data.title),
              subject: fallbackExamRes.data.subject
                ? String(fallbackExamRes.data.subject)
                : null,
              exam_date: String(fallbackExamRes.data.exam_date),
              target_hours: safeTargetHours,
            };
            saveLocalExamTarget(userId, createdExam.id, safeTargetHours);
          }
        }
      }

      saveDailyGoalMode(userId, resolvedDailyGoalMode);
      markOnboardingCompleted(userId);
      trackFunnelEvent(userId, "onboarding_completed", {
        subjects: subjectsToSave.length,
        goalMinutes: resolvedDailyGoalMinutes,
        goalMode: resolvedDailyGoalMode,
        freeTrialActivated: isProActive || freeTrialClaimed,
      });
      refreshSchedules();
      triggerHaptic("success");
      toast.success(
        "Workspace ready!",
        `${formatCompactMinutes(resolvedDailyGoalMinutes)} daily goal synced.`
      );
      onComplete({
        username: USERNAME_REGEX.test(cleanUsername) ? cleanUsername : undefined,
        profileQuote: cleanQuote || null,
        subjects: subjectsToSave,
        dailyGoalMinutes: resolvedDailyGoalMinutes,
        dailyGoalMode: resolvedDailyGoalMode,
        createdExam,
        startTour: options.startTour,
        openTimer: options.openTimer,
      });
    } catch {
      toast.error(
        "Setup encountered an issue",
        "You can adjust everything anytime from Dashboard or Settings."
      );
      markOnboardingCompleted(userId);
      onDismiss();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[88] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to StudyTracker setup"
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/15 bg-[#111114] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Quick Setup · Step {step}/5
          </span>
          <button
            type="button"
            onClick={() => {
              markOnboardingCompleted(userId);
              onDismiss();
            }}
            className="text-xs text-white/45 transition hover:text-white"
          >
            Skip for now
          </button>
        </div>

        <div className="mt-3 flex h-1.5 w-full gap-1.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className={`h-full flex-1 rounded-full transition ${
                n <= step ? "bg-emerald-400" : "bg-white/10"
              }`}
            />
          ))}
        </div>

        {/* STEP 1: CLAIM ACCOUNT USERNAME */}
        {step === 1 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Claim your study name
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Friends find you by your <span className="text-white/80">@username</span> on leaderboards, Duo streaks, and Study Rooms.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-white/70">
                    Account Username
                  </label>
                  <span
                    className={`text-[11px] font-medium ${
                      usernameStatus === "available"
                        ? "text-emerald-300"
                        : usernameStatus === "taken" ||
                            usernameStatus === "invalid"
                          ? "text-rose-300"
                          : "text-white/45"
                    }`}
                  >
                    {usernameStatus === "checking" && "Checking availability..."}
                    {usernameStatus === "available" && "Available ✓"}
                    {usernameStatus === "taken" && "Already taken"}
                    {usernameStatus === "invalid" && "3–24 chars (a-z, 0-9, _)"}
                  </span>
                </div>
                <div className="mt-1.5 flex h-11 items-center rounded-xl border border-white/15 bg-[#09090b] px-3 focus-within:border-emerald-400/50">
                  <span className="mr-1.5 text-sm font-semibold text-white/40">
                    @
                  </span>
                  <input
                    type="text"
                    value={usernameInput}
                    onChange={(e) => handleUsernameChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleNextFromStep1();
                      }
                    }}
                    maxLength={24}
                    placeholder="e.g. alex_med"
                    className="h-full min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/30"
                  />
                </div>
                {usernameError && (
                  <p className="mt-1.5 text-[11px] text-rose-300">
                    {usernameError}
                  </p>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-medium text-white/70">
                    What are you studying? (optional)
                  </label>
                  {studyField && (
                    <span className="text-[10px] font-medium text-emerald-300">
                      Matches you with classmates &amp; notes
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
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
                            : "border-white/12 bg-[#09090b] text-white/65 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        <span aria-hidden="true">{field.emoji}</span>
                        <span>{field.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {studyField && (
                  <input
                    type="text"
                    value={studyMajor}
                    onChange={(e) => setStudyMajor(e.target.value)}
                    maxLength={60}
                    placeholder="Specific major or year (e.g. 2nd Year Medicine, Génie Info)"
                    className="mt-2 h-9 w-full rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-emerald-400/40"
                  />
                )}
              </div>

              <div>
                <label className="text-[11px] font-medium text-white/70">
                  Personal profile quote (optional)
                </label>
                <input
                  type="text"
                  value={personalQuote}
                  onChange={(e) => setPersonalQuote(e.target.value)}
                  maxLength={140}
                  placeholder="e.g. Consistency beats intensity."
                  className="mt-1.5 h-10 w-full rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none placeholder:text-white/30 focus:border-white/30"
                />
              </div>

              {cleanUsername && (
                <div className="flex items-center gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-xs font-bold uppercase text-emerald-200">
                    {cleanUsername[0]}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-xs font-semibold text-white">
                        @{cleanUsername}
                      </p>
                      {studyField && (() => {
                        const meta = getStudyFieldMeta(studyField);
                        const label = formatCourseLabel(studyField, studyMajor);
                        return meta ? (
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                          >
                            <span aria-hidden="true">{meta.emoji}</span>
                            <span className="truncate">{label}</span>
                          </span>
                        ) : null;
                      })()}
                    </div>
                    <p className="truncate text-[11px] text-white/45">
                      {personalQuote.trim() || "Ready to start tracking"}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={handleNextFromStep1}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Next: Subjects &rarr;
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: SUBJECTS & COLORS */}
        {step === 2 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Create your subjects
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Pick or add the courses you&apos;re studying. You can tie exams to them next.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {PRESET_SUBJECTS.map((name) => {
                const match = selectedSubjects.find((s) => s.name === name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => togglePresetSubject(name)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      match
                        ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                        : "border-white/12 bg-[#09090b] text-white/70 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {match && (
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: match.color }}
                      />
                    )}
                    <span>{match ? "✓" : "+"}</span>
                    <span>{name}</span>
                  </button>
                );
              })}
            </div>

            {selectedSubjects.some((s) => !PRESET_SUBJECTS.includes(s.name)) && (
              <div className="mt-2.5 flex flex-wrap gap-2">
                {selectedSubjects
                  .filter((s) => !PRESET_SUBJECTS.includes(s.name))
                  .map((custom) => (
                    <button
                      key={custom.name}
                      type="button"
                      onClick={() => togglePresetSubject(custom.name)}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/55 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-100"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: custom.color }}
                      />
                      <span>{custom.name}</span>
                      <span className="text-white/60">×</span>
                    </button>
                  ))}
              </div>
            )}

            <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customSubject}
                  onChange={(e) => setCustomSubject(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addCustomSubject();
                    }
                  }}
                  placeholder="Custom subject (e.g. Organic Chem)..."
                  className="h-9 min-w-0 flex-1 rounded-lg border border-white/12 bg-[#111113] px-3 text-xs text-white outline-none focus:border-white/30"
                />
                <button
                  type="button"
                  onClick={addCustomSubject}
                  className="h-9 shrink-0 rounded-lg border border-white/15 bg-white/[0.06] px-3 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Add
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[10px] text-white/45">Color:</span>
                {SUBJECT_COLOR_OPTIONS.map((opt) => (
                  <button
                    key={opt.hex}
                    type="button"
                    onClick={() => setActiveColorHex(opt.hex)}
                    aria-label={opt.label}
                    className={`h-5 w-5 rounded-full transition ${
                      activeColorHex === opt.hex
                        ? "ring-2 ring-white ring-offset-2 ring-offset-[#09090b]"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: opt.hex }}
                  />
                ))}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/75 hover:text-white"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selectedSubjects.length === 0) {
                    setSelectedSubjects([
                      { name: "Study", color: SUBJECT_COLOR_OPTIONS[0].hex },
                    ]);
                    setExamSubject("Study");
                  } else {
                    setExamSubject(selectedSubjects[0].name);
                  }
                  triggerHaptic("light");
                  setStep(3);
                }}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Next: Exam &amp; Goal Sync &rarr;
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: EXAM + STUDY HOURS + LIVE DAILY GOAL SYNC */}
        {step === 3 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Set exam &amp; sync your daily goal
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Tell us when your exam is and how many hours you want to put in — we&apos;ll pace your daily goal automatically.
            </p>

            <div className="mt-3 grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#09090b] p-1">
              <button
                type="button"
                onClick={() => setGoalSetupMode("exam")}
                className={`h-8 rounded-lg text-xs font-semibold transition ${
                  goalSetupMode === "exam"
                    ? "bg-emerald-400 text-black"
                    : "text-white/60 hover:text-white"
                }`}
              >
                Exam + Auto-Sync
              </button>
              <button
                type="button"
                onClick={() => setGoalSetupMode("manual")}
                className={`h-8 rounded-lg text-xs font-semibold transition ${
                  goalSetupMode === "manual"
                    ? "bg-white text-black"
                    : "text-white/60 hover:text-white"
                }`}
              >
                Manual Daily Goal
              </button>
            </div>

            {goalSetupMode === "exam" ? (
              <div className="mt-3 space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-medium text-white/65">
                      Subject
                    </label>
                    <select
                      value={effectiveExamSubject}
                      onChange={(e) => setExamSubject(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-white/12 bg-[#09090b] px-2.5 text-xs text-white outline-none"
                    >
                      {selectedSubjects.map((s) => (
                        <option key={s.name} value={s.name} className="bg-[#111114]">
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-white/65">
                      Exam Name
                    </label>
                    <input
                      type="text"
                      value={examTitle}
                      onChange={(e) => setExamTitle(e.target.value)}
                      placeholder="e.g. Midterm / Final"
                      maxLength={80}
                      className="mt-1 h-9 w-full rounded-lg border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/30"
                    />
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <label className="text-[11px] font-medium text-white/65">
                      Exam Date
                    </label>
                    <input
                      type="date"
                      min={getDateInputOffset(1)}
                      value={examDate}
                      onChange={(e) => setExamDate(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium text-white/65">
                      Total Target Study Hours
                    </label>
                    <div className="mt-1 flex items-center gap-1.5">
                      {EXAM_HOURS_PRESETS.map((hrs) => (
                        <button
                          key={hrs}
                          type="button"
                          onClick={() => setExamTargetHours(hrs)}
                          className={`h-9 flex-1 rounded-lg border text-xs font-semibold transition ${
                            examTargetHours === hrs
                              ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-200"
                              : "border-white/12 bg-[#09090b] text-white/65 hover:text-white"
                          }`}
                        >
                          {hrs}h
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={500}
                        value={examTargetHours}
                        onChange={(e) =>
                          setExamTargetHours(
                            Math.max(1, Math.min(500, Number(e.target.value) || 1))
                          )
                        }
                        aria-label="Custom exam study hours"
                        className="h-9 w-16 rounded-lg border border-white/12 bg-[#09090b] px-2 text-center text-xs font-semibold text-white outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-semibold text-emerald-200">
                        Live Goal Sync Preview
                      </p>
                      <p className="mt-0.5 text-xs text-white/85">
                        {daysUntilExam} {daysUntilExam === 1 ? "day" : "days"} left &middot;{" "}
                        {safeTargetHours}h target &rarr;{" "}
                        <span className="font-bold text-emerald-300">
                          {formatCompactMinutes(syncedDailyMinutes)} / day
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoSyncExamGoal}
                      onClick={() => setAutoSyncExamGoal((prev) => !prev)}
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                        autoSyncExamGoal
                          ? "border-emerald-400/50 bg-emerald-400 text-black"
                          : "border-white/15 bg-[#09090b] text-white/65"
                      }`}
                    >
                      {autoSyncExamGoal ? "Auto-Sync On ✓" : "Auto-Sync Off"}
                    </button>
                  </div>
                  {!cleanExamTitleInput && (
                    <p className="mt-1.5 text-[11px] text-amber-200/80">
                      Enter an exam name above to create &amp; sync this exam, or switch to Manual Daily Goal.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  {MANUAL_GOAL_OPTIONS.map((opt) => {
                    const active = manualGoalMinutes === opt.minutes;
                    return (
                      <button
                        key={opt.minutes}
                        type="button"
                        onClick={() => {
                          triggerHaptic("light");
                          setManualGoalMinutes(opt.minutes);
                        }}
                        className={`rounded-xl border p-3 text-left transition ${
                          active
                            ? "border-emerald-400/55 bg-emerald-500/15"
                            : "border-white/10 bg-[#09090b] hover:border-white/25"
                        }`}
                      >
                        <p className="text-sm font-bold text-white">{opt.label}</p>
                        <p className="mt-0.5 text-[11px] text-white/50">{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-6 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/75 hover:text-white"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  setStep(4);
                }}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Next: Free Pro Month &rarr;
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: FREE PRO MONTH + HOW TO UNLOCK MONTH 2 */}
        {step === 4 && (
          <div className="mt-5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              <span aria-hidden="true">🎁</span>
              <span>2 Months Free Pro</span>
            </div>
            <h2 className="mt-2 text-lg font-bold text-white sm:text-xl">
              Claim your free Pro month
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Start Month 1 right now with no card required, and see how to unlock Month 2 by studying with a friend.
            </p>

            {/* Month 1 Card */}
            <div
              className={`mt-4 rounded-2xl border p-4 ${
                isProActive || freeTrialClaimed
                  ? "border-emerald-400/40 bg-emerald-500/[0.08]"
                  : "border-emerald-400/30 bg-[#09090b]"
              }`}
            >
              {isProActive || freeTrialClaimed ? (
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/20 text-sm font-bold text-emerald-300">
                    ✓
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-200">
                      ✓ Month 1 Active — StudyTracker Pro
                    </p>
                    <p className="mt-0.5 text-[11px] text-white/75">
                      {formatTrialExpiryDate(premiumExpiresAt)
                        ? `Active until ${formatTrialExpiryDate(premiumExpiresAt)}. All Pro features are unlocked.`
                        : "All Pro features are unlocked on your account."}
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-bold text-white">
                      Month 1 · 30 Days Free Pro (No Card)
                    </p>
                    {!rewardsLoaded && (
                      <span className="text-[10px] text-white/40">Syncing...</span>
                    )}
                  </div>
                  <ul className="mt-2.5 space-y-1.5 text-[11px] text-white/75">
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-400">✓</span>
                      <span>Unlimited subjects &amp; smart exam daily pacing</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-400">✓</span>
                      <span>Deep Work Insights &amp; Screen Time Guard</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <span className="text-emerald-400">✓</span>
                      <span>Custom profile themes, badges &amp; focus soundscapes</span>
                    </li>
                  </ul>

                  {trialError && (
                    <p className="mt-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-200">
                      {trialError}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={isActivatingTrial}
                    onClick={() => void handleActivateTrial()}
                    className="mt-3.5 flex h-10 w-full items-center justify-center rounded-xl bg-emerald-400 px-4 text-xs font-bold text-black transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {isActivatingTrial
                      ? "Activating Free Month..."
                      : "Activate 1 Month Free Pro (No Card)"}
                  </button>
                </>
              )}
            </div>

            {/* Month 2 Card */}
            <div className="mt-3 rounded-2xl border border-white/10 bg-[#09090b] p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-white sm:text-sm">
                  How to Unlock Your 2nd Free Month
                </p>
                <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200">
                  +1 Extra Month
                </span>
              </div>

              <div className="mt-3 space-y-2.5 text-[11px]">
                <div className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-400/35 bg-sky-500/15 text-[10px] font-bold text-sky-200">
                    1
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-white/90">
                      Share your invite link
                    </p>
                    {referralSummary?.referral_code ? (
                      <div className="mt-1.5 space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            readOnly
                            value={buildInviteUrl(referralSummary.referral_code)}
                            aria-label="Your invite link"
                            className="h-8 min-w-0 flex-1 rounded-lg border border-white/12 bg-[#111114] px-2.5 text-[11px] text-white/80 outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleCopyInviteLink()}
                            className="h-8 shrink-0 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 text-[11px] font-semibold text-sky-200 transition hover:bg-sky-500/25"
                          >
                            {copiedInvite ? "Copied ✓" : "Copy Link"}
                          </button>
                        </div>
                        <p className="text-[10px] text-white/50">
                          Your code:{" "}
                          <span className="rounded border border-white/15 bg-white/[0.04] px-1.5 py-0.5 font-mono font-semibold text-white/85">
                            {referralSummary.referral_code}
                          </span>
                        </p>
                      </div>
                    ) : (
                      <p className="mt-0.5 text-white/55">
                        Your personal invite link is always ready in the{" "}
                        <span className="text-white/80">🎁 Invite</span> tab.
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-400/35 bg-sky-500/15 text-[10px] font-bold text-sky-200">
                    2
                  </span>
                  <p className="text-white/75">
                    <strong className="text-white">Your friend joins &amp; studies:</strong>{" "}
                    When they sign up with your link or code and log{" "}
                    <strong className="text-emerald-300">
                      {REFERRAL_REQUIRED_DAYS} active study days &amp;{" "}
                      {Math.round(REFERRAL_REQUIRED_MINUTES / 60)} total hours
                    </strong>
                    , <strong className="text-white">+1 extra free month (+30 days)</strong> is automatically added to your Pro.
                  </p>
                </div>

                <div className="flex items-start gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/[0.07] p-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-400/40 bg-amber-500/20 text-[10px] font-bold text-amber-200">
                    3
                  </span>
                  <p className="text-amber-100/85">
                    <strong className="text-amber-300">Bonus Golden Reward:</strong>{" "}
                    Inviting <strong className="text-white">5 friends</strong> who complete the {REFERRAL_REQUIRED_DAYS} days &amp; {Math.round(REFERRAL_REQUIRED_MINUTES / 60)} hours requirement unlocks a{" "}
                    <strong className="text-amber-300">hidden Golden $1/mo Pro coupon</strong> in the Invite tab.
                  </p>
                </div>

                {referralSummary?.invitee_referral && (
                  <p className="rounded-xl border border-sky-400/25 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-200">
                    ✓ Friend invite linked! Studying{" "}
                    {REFERRAL_REQUIRED_DAYS} days &amp;{" "}
                    {Math.round(REFERRAL_REQUIRED_MINUTES / 60)} hours will unlock a bonus month for you too.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/75 hover:text-white"
              >
                &larr; Back
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic("light");
                  if (!isProActive && !freeTrialClaimed) {
                    recordFreeTrialModalDismissed(userId);
                  }
                  setStep(5);
                }}
                className={
                  isProActive || freeTrialClaimed
                    ? "h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
                    : "h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/70 transition hover:border-white/30 hover:text-white"
                }
              >
                {isProActive || freeTrialClaimed
                  ? "Next: Reminders & Launch \u2192"
                  : "Skip for now \u2192"}
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: REMINDERS + LAUNCH TOUR */}
        {step === 5 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Almost ready — stay consistent!
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Turn on daily reminders so you never miss your study target or exam countdown.
            </p>

            <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#09090b] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Daily Study &amp; Exam Alerts
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/50">
                    Customize or turn off anytime in Settings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const granted = await requestNotificationPermissions({
                      userInitiated: true,
                    });
                    setRemindersEnabled(granted);
                    if (granted) {
                      triggerHaptic("success");
                      toast.success("Notifications enabled!");
                    } else if (
                      (await getNotificationPermissionState()) ===
                      "requires_ios_install"
                    ) {
                      toast.info(
                        "iPhone Alerts Need Home Screen Install",
                        "In Safari, tap Share → Add to Home Screen, then enable alerts in Settings."
                      );
                    }
                  }}
                  className={`h-9 shrink-0 rounded-xl border px-3.5 text-xs font-semibold transition ${
                    remindersEnabled
                      ? "border-emerald-400/45 bg-emerald-500/20 text-emerald-200"
                      : "border-white/20 bg-white/10 text-white hover:bg-white/15"
                  }`}
                >
                  {remindersEnabled ? "Enabled ✓" : "Enable Alerts"}
                </button>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
              {cleanUsername && (
                <span className="rounded-full border border-white/12 bg-[#09090b] px-2.5 py-1 text-white/80">
                  @{cleanUsername}
                </span>
              )}
              <span className="rounded-full border border-white/12 bg-[#09090b] px-2.5 py-1 text-white/80">
                {selectedSubjects.length}{" "}
                {selectedSubjects.length === 1 ? "subject" : "subjects"}
              </span>
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 font-semibold text-emerald-200">
                Goal: {formatCompactMinutes(resolvedDailyGoalMinutes)}/day{" "}
                {resolvedDailyGoalMode === "exam_plan" ? "(Exam Synced)" : ""}
              </span>
              {isProActive && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/20 px-2.5 py-1 font-semibold text-emerald-200">
                  ✨ Pro Active
                </span>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="h-10 rounded-xl border border-white/15 px-4 text-xs font-medium text-white/75 hover:text-white"
              >
                &larr; Back
              </button>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleFinish({ startTour: false, openTimer: true })}
                  className="h-10 rounded-xl border border-white/15 px-3.5 text-xs font-semibold text-white/85 transition hover:border-white/30 hover:text-white disabled:opacity-50"
                >
                  Start Studying
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleFinish({ startTour: true })}
                  className="h-10 rounded-xl bg-emerald-400 px-4 text-xs font-bold text-black transition hover:bg-emerald-300 disabled:opacity-50"
                >
                  {isSaving ? "Saving..." : "Take 30s App Tour →"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
