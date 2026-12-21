"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { HistorySkeleton } from "@/components/page-skeletons";
import { ProBadge } from "@/components/pro-gate-badge";
import {
  BILLING_UPDATED_EVENT,
  loadUserBillingProfile,
} from "@/lib/billing";
import {
  buildGoogleCalendarSessionUrl,
  exportStudyCalendarIcs,
} from "@/lib/calendar-export";
import { exportSessionsToCsv } from "@/lib/csv-export";
import {
  markSessionsCacheDirty,
  readCachedSessions,
  readCachedSubjects,
  removeCachedSession,
  syncUserSessionsDelta,
  upsertCachedSession,
  writeCachedSubjects,
} from "@/lib/local-study-cache";
import {
  enqueueOfflineSession,
  isLikelyNetworkError,
} from "@/lib/offline-session-queue";
import { sanitizeMultilineText, sanitizeText } from "@/lib/sanitize";
import { computeSessionFocusScore } from "@/lib/session-report";
import { fetchUserStudySessionsPage } from "@/lib/sessions-loader";
import {
  encodeSessionNoteWithTags,
  getReflectionTagMeta,
  parseSessionNoteAndTags,
  SESSION_REFLECTION_TAGS,
  type SessionReflectionTagId,
} from "@/lib/session-tags";
import {
  getStudyMonthInfo,
  getStudyWeekStartDate,
  toStudyDayKey,
} from "@/lib/study-day";
import { resolveSubjectColor } from "@/lib/subject-colors";
import { findOrphanedSessionSubjects } from "@/lib/subject-matching";
import { getFastSessionUser, supabase } from "@/lib/supabase";

type StudySession = {
  id: number;
  subject: string;
  duration: number;
  created_at: string;
  note?: string | null;
};

function getCurrentLocalDateTimeInput() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function invalidateUserViewCaches(userId: string) {
  if (typeof window === "undefined" || !userId) return;
  try {
    sessionStorage.removeItem(`studytracker_dash_cache_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_history_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_friends_cache_v1_${userId}`);
  } catch {
    // Ignore storage errors
  }
}

export default function HistoryPage() {
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [availableSubjects, setAvailableSubjects] = useState<string[]>([]);
  const [colorBySubject, setColorBySubject] = useState<
    Record<string, string | null>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [hasMoreSessions, setHasMoreSessions] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isPro, setIsPro] = useState(false);

  const [editingSessionId, setEditingSessionId] = useState<number | null>(null);
  const [editSubject, setEditSubject] = useState("");
  const [editHours, setEditHours] = useState(0);
  const [editMinutes, setEditMinutes] = useState(30);
  const [editNote, setEditNote] = useState("");
  const [editTags, setEditTags] = useState<SessionReflectionTagId[]>([]);

  const [selectedSubject, setSelectedSubject] = useState("All");
  const [selectedPeriod, setSelectedPeriod] = useState("All");
  const [selectedTag, setSelectedTag] = useState<SessionReflectionTagId | "All">(
    "All"
  );
  const [searchQuery, setSearchQuery] = useState("");

  // Manual past session logging
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualSubject, setManualSubject] = useState("");
  const [manualHours, setManualHours] = useState(0);
  const [manualMinutes, setManualMinutes] = useState(30);
  const [manualDateTime, setManualDateTime] = useState(() =>
    getCurrentLocalDateTimeInput()
  );
  const [manualNote, setManualNote] = useState("");
  const [manualTags, setManualTags] = useState<SessionReflectionTagId[]>([]);
  const [isSavingManual, setIsSavingManual] = useState(false);

  const router = useRouter();
  const { toast, checkNewAchievements } = useNotifications();

  useEffect(() => {
    let active = true;
    let currentUid: string | null = null;

    const refreshBilling = async (uid: string) => {
      const profile = await loadUserBillingProfile(uid);
      if (active) setIsPro(profile.isPro);
    };

    const handleBillingUpdated = () => {
      if (currentUid) {
        void refreshBilling(currentUid);
      }
    };

    window.addEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);

    const fetchSessions = async () => {
      const user = await getFastSessionUser();

      if (!user) {
        router.push("/login");
        return;
      }

      currentUid = user.id;
      setCurrentUserId(user.id);
      void refreshBilling(user.id);

      let hydratedLocal = false;
      const persistedSessions = readCachedSessions(user.id);
      if (persistedSessions && persistedSessions.sessions.length > 0) {
        setSessions(persistedSessions.sessions as StudySession[]);
        hydratedLocal = true;
        setIsLoading(false);
      }

      const persistedSubjects = readCachedSubjects(user.id);
      if (persistedSubjects && persistedSubjects.length > 0) {
        const subNames = persistedSubjects.map((s) => s.name);
        const subColors: Record<string, string | null> = {};
        persistedSubjects.forEach((s) => {
          subColors[s.name] = s.color ?? null;
        });
        setAvailableSubjects(subNames);
        setColorBySubject(subColors);
        if (subNames.length > 0) {
          setManualSubject((prev) => prev || subNames[0]);
        }
      }

      const historyCacheKey = `studytracker_history_v1_${user.id}`;
      try {
        const cachedRaw = sessionStorage.getItem(historyCacheKey);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as {
            subjectNames?: string[];
            colorBySubject?: Record<string, string | null>;
            sessions?: StudySession[];
          };
          if (!persistedSubjects) {
            setAvailableSubjects(cached.subjectNames ?? []);
            setColorBySubject(cached.colorBySubject ?? {});
            if (cached.subjectNames && cached.subjectNames.length > 0) {
              setManualSubject(cached.subjectNames[0]);
            }
          }
          if (!hydratedLocal && Array.isArray(cached.sessions)) {
            setSessions(cached.sessions);
            setIsLoading(false);
          }
        }
      } catch {
        // Ignore malformed cache
      }

      const fetchSubjectsForHistory = async () => {
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          return persistedSubjects ?? [];
        }
        const fullSubjectRes = await supabase
          .from("subjects")
          .select("name, color")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (fullSubjectRes.error && fullSubjectRes.error.message.includes("color")) {
          const fallbackSubjectRes = await supabase
            .from("subjects")
            .select("name")
            .eq("user_id", user.id)
            .order("created_at", { ascending: true });
          return (fallbackSubjectRes.data || []) as { name: string; color?: string | null }[];
        }
        if (!fullSubjectRes.error) {
          return (fullSubjectRes.data || []) as { name: string; color?: string | null }[];
        }
        return persistedSubjects ?? [];
      };

      const [subjectRows, initialDeltaResult] = await Promise.all([
        fetchSubjectsForHistory(),
        syncUserSessionsDelta(user.id, {
          includeNote: true,
          maxRows: 5000,
        }),
      ]);

      let deltaResult = initialDeltaResult;
      if (
        deltaResult.usedDelta &&
        subjectRows.length > 0 &&
        findOrphanedSessionSubjects(deltaResult.sessions, subjectRows).length > 0
      ) {
        deltaResult = await syncUserSessionsDelta(user.id, {
          includeNote: true,
          forceFull: true,
          maxRows: 5000,
        });
      }

      const subjectNames = subjectRows.map((s) => s.name);
      const colors: Record<string, string | null> = {};
      subjectRows.forEach((s) => {
        colors[s.name] = s.color ?? null;
      });

      const isOfflineNow =
        typeof navigator !== "undefined" && navigator.onLine === false;
      if (subjectRows.length > 0 || !isOfflineNow) {
        setAvailableSubjects(subjectNames);
        setColorBySubject(colors);
        if (subjectNames.length > 0) {
          setManualSubject((prev) => prev || subjectNames[0]);
        }
        writeCachedSubjects(user.id, subjectRows);
      }

      if (!deltaResult.error || deltaResult.sessions.length > 0) {
        setSessions(deltaResult.sessions as StudySession[]);
        setHasMoreSessions(deltaResult.sessions.length >= 1500);
        try {
          sessionStorage.setItem(
            historyCacheKey,
            JSON.stringify({
              subjectNames,
              colorBySubject: colors,
              sessions: deltaResult.sessions.slice(0, 300),
            })
          );
        } catch {
          // Ignore storage quota errors
        }
      }

      setIsLoading(false);
    };

    void fetchSessions();
    return () => {
      active = false;
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    };
  }, [router]);

  const formatDuration = (totalSeconds: number) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    return [hours, minutes, seconds]
      .map((value) => value.toString().padStart(2, "0"))
      .join(":");
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleString();
  };

  const handleLoadOlderSessions = async () => {
    if (!currentUserId || isLoadingMore || !hasMoreSessions) return;
    setIsLoadingMore(true);
    const res = await fetchUserStudySessionsPage(currentUserId, {
      offset: sessions.length,
      limit: 300,
      includeNote: true,
    });
    setIsLoadingMore(false);
    if (res.error) {
      toast.error("Could not load older sessions", res.error);
      return;
    }
    setSessions((prev) => {
      const seen = new Set(prev.map((item) => item.id));
      const appended = res.sessions.filter((item) => !seen.has(item.id));
      return [...prev, ...appended];
    });
    setHasMoreSessions(res.hasMore);
  };

  const handleAddManualSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSavingManual) return;

    const cleanedSubject = sanitizeText(manualSubject, 80);
    if (!cleanedSubject) {
      toast.error("Please choose or enter a subject.");
      return;
    }

    const totalSeconds =
      Math.max(0, Number(manualHours) || 0) * 3600 +
      Math.max(0, Number(manualMinutes) || 0) * 60;

    if (totalSeconds <= 0) {
      toast.error("Duration must be at least 1 minute.");
      return;
    }

    const parsedDate = manualDateTime ? new Date(manualDateTime) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      toast.error("Please enter a valid date and time.");
      return;
    }

    setIsSavingManual(true);

    const user = await getFastSessionUser();

    if (!user) {
      setIsSavingManual(false);
      router.push("/login");
      return;
    }

    const cleanedNoteText = sanitizeMultilineText(manualNote, 420) || null;
    const cleanedNote = encodeSessionNoteWithTags(cleanedNoteText, manualTags);
    const createdAtIso = parsedDate.toISOString();

    const saveOfflineFallback = () => {
      enqueueOfflineSession({
        user_id: user.id,
        subject: cleanedSubject,
        duration: totalSeconds,
        note: cleanedNote,
        created_at: createdAtIso,
      });
      const localPlaceholder: StudySession = {
        id: -Date.now(),
        subject: cleanedSubject,
        duration: totalSeconds,
        created_at: createdAtIso,
        note: cleanedNote,
      };
      setSessions((prev) =>
        [localPlaceholder, ...prev].sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
      );
      setIsSavingManual(false);
      setManualNote("");
      setManualTags([]);
      setShowManualForm(false);
      toast.info(
        "Saved offline",
        `${cleanedSubject} queued and will sync automatically when you're online.`
      );
    };

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      saveOfflineFallback();
      return;
    }

    const fullInsert = await supabase
      .from("study_sessions")
      .insert({
        user_id: user.id,
        subject: cleanedSubject,
        duration: totalSeconds,
        created_at: createdAtIso,
        note: cleanedNote,
      })
      .select("id, subject, duration, created_at, note")
      .single();

    let createdSession: StudySession | null = null;

    if (fullInsert.error && fullInsert.error.message.includes("note")) {
      const fallbackInsert = await supabase
        .from("study_sessions")
        .insert({
          user_id: user.id,
          subject: cleanedSubject,
          duration: totalSeconds,
          created_at: createdAtIso,
        })
        .select("id, subject, duration, created_at")
        .single();

      if (fallbackInsert.error) {
        if (isLikelyNetworkError(fallbackInsert.error)) {
          saveOfflineFallback();
          return;
        }
        setIsSavingManual(false);
        toast.error("Could not log session", fallbackInsert.error.message);
        return;
      }

      createdSession = {
        ...(fallbackInsert.data as StudySession),
        note: cleanedNote,
      };
    } else if (fullInsert.error) {
      if (isLikelyNetworkError(fullInsert.error)) {
        saveOfflineFallback();
        return;
      }
      setIsSavingManual(false);
      toast.error("Could not log session", fullInsert.error.message);
      return;
    } else {
      createdSession = fullInsert.data as StudySession;
    }

    setIsSavingManual(false);

    if (createdSession) {
      setSessions((prev) =>
        [createdSession!, ...prev].sort(
          (a, b) =>
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        )
      );
      upsertCachedSession(user.id, createdSession);
      invalidateUserViewCaches(user.id);
    }

    setManualNote("");
    setManualTags([]);
    setShowManualForm(false);
    toast.success("Past study session logged!", cleanedSubject);
    await checkNewAchievements();
  };

  const deleteSession = async (id: number) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this study session?"
    );

    if (!confirmed) return;

    if (id < 0) {
      setSessions((currentSessions) =>
        currentSessions.filter((session) => session.id !== id)
      );
      return;
    }

    const { data: deletedRows, error } = await supabase
      .from("study_sessions")
      .delete()
      .eq("id", id)
      .select("id");

    if (error) {
      console.error("Delete error:", error);
      alert("Could not delete the session.");
      return;
    }

    if (!deletedRows || deletedRows.length === 0) {
      alert(
        "The database did not delete the session. Check that a DELETE RLS policy exists on study_sessions."
      );
      return;
    }

    setSessions((currentSessions) =>
      currentSessions.filter((session) => session.id !== id)
    );
    const user = await getFastSessionUser();
    if (user) {
      removeCachedSession(user.id, id);
      invalidateUserViewCaches(user.id);
    }
  };

  const saveEdit = async (id: number) => {
    const cleanedSubject = editSubject.trim();
    const existingSession = sessions.find((s) => s.id === id);
    const existingPauseCount = existingSession
      ? parseSessionNoteAndTags(existingSession.note).pauseCount
      : null;
    const cleanedNote = encodeSessionNoteWithTags(
      editNote,
      editTags,
      existingPauseCount
    );
    const nextDuration = Math.min(
      24 * 3600,
      Math.max(
        60,
        Math.max(0, Math.floor(Number(editHours) || 0)) * 3600 +
          Math.max(0, Math.floor(Number(editMinutes) || 0)) * 60
      )
    );

    if (!cleanedSubject) {
      alert("Subject cannot be empty.");
      return;
    }

    const fullUpdate = await supabase
      .from("study_sessions")
      .update({
        subject: cleanedSubject,
        duration: nextDuration,
        note: cleanedNote,
      })
      .eq("id", id)
      .select();

    if (fullUpdate.error && fullUpdate.error.message.includes("note")) {
      const fallbackUpdate = await supabase
        .from("study_sessions")
        .update({
          subject: cleanedSubject,
          duration: nextDuration,
        })
        .eq("id", id)
        .select();

      if (fallbackUpdate.error) {
        alert(`Could not update session: ${fallbackUpdate.error.message}`);
        return;
      }

      if (!fallbackUpdate.data || fallbackUpdate.data.length === 0) {
        alert(
          "The database did not update the session. Check the UPDATE RLS policy."
        );
        return;
      }
    } else if (fullUpdate.error) {
      console.error("Edit error:", fullUpdate.error);
      alert(`Could not update session: ${fullUpdate.error.message}`);
      return;
    } else if (!fullUpdate.data || fullUpdate.data.length === 0) {
      alert(
        "The database did not update the session. Check the UPDATE RLS policy."
      );
      return;
    }

    const existingCreatedAt =
      sessions.find((session) => session.id === id)?.created_at ??
      new Date().toISOString();
    setSessions((currentSessions) =>
      currentSessions.map((session) =>
        session.id === id
          ? {
              ...session,
              subject: cleanedSubject,
              duration: nextDuration,
              note: cleanedNote,
            }
          : session
      )
    );
    const user = await getFastSessionUser();
    if (user) {
      upsertCachedSession(user.id, {
        id,
        subject: cleanedSubject,
        duration: nextDuration,
        note: cleanedNote,
        created_at: existingCreatedAt,
      });
      markSessionsCacheDirty(user.id);
      invalidateUserViewCaches(user.id);
    }

    setEditingSessionId(null);
    setEditSubject("");
    setEditNote("");
    setEditTags([]);
    toast.success("Session updated!", cleanedSubject);
  };

  const subjects = Array.from(
    new Set(sessions.map((session) => session.subject))
  );

  const today = new Date();
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSessions = sessions.filter((session) => {
    const matchesSubject =
      selectedSubject === "All" || session.subject === selectedSubject;

    if (!matchesSubject) {
      return false;
    }

    const parsed = parseSessionNoteAndTags(session.note);
    if (selectedTag !== "All" && !parsed.tags.includes(selectedTag)) {
      return false;
    }

    if (normalizedQuery) {
      const hay = `${session.subject} ${parsed.cleanNote}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) {
        return false;
      }
    }

    if (selectedPeriod === "All") {
      return true;
    }

    const sessionDate = new Date(session.created_at);

    if (selectedPeriod === "Today") {
      return toStudyDayKey(sessionDate) === toStudyDayKey(today);
    }

    if (selectedPeriod === "Week") {
      return sessionDate >= getStudyWeekStartDate(today);
    }

    if (selectedPeriod === "Month") {
      const sMonth = getStudyMonthInfo(sessionDate);
      const tMonth = getStudyMonthInfo(today);
      return sMonth.year === tMonth.year && sMonth.month === tMonth.month;
    }

    return true;
  });

  const filteredTotalSeconds = filteredSessions.reduce(
    (total, session) => total + session.duration,
    0
  );
  const deepWorkCount = filteredSessions.filter(
    (s) => s.duration >= 25 * 60
  ).length;
  const deepWorkRatioPct =
    filteredSessions.length > 0
      ? Math.round((deepWorkCount / filteredSessions.length) * 100)
      : 0;
  const avgFocusScore =
    filteredSessions.length > 0
      ? Math.round(
          filteredSessions.reduce(
            (sum, s) =>
              sum + computeSessionFocusScore({ durationSeconds: s.duration }).score,
            0
          ) / filteredSessions.length
        )
      : 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-3.5 py-3.5 sm:px-6 sm:py-10">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold tracking-tight sm:text-3xl sm:font-bold">
              Study History
            </h1>
            <p className="mt-1 hidden text-xs text-white/55 sm:block sm:text-sm">
              Review, edit, export, or log past study sessions.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setManualDateTime(getCurrentLocalDateTimeInput());
              setShowManualForm((prev) => !prev);
            }}
            className="h-8 rounded-full bg-white px-3.5 text-[11px] font-semibold text-black transition hover:bg-white/90 sm:hidden"
          >
            {showManualForm ? "Cancel" : "+ Log"}
          </button>
        </div>

        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pb-0">
          <Link
            href="/dashboard?wrapped=month"
            className="no-print inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 text-[11px] font-medium text-emerald-200 transition hover:bg-emerald-500/20 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:border-emerald-500/35 sm:bg-emerald-500/12 sm:px-4 sm:text-sm sm:font-semibold"
          >
            <span aria-hidden="true">✨</span>
            <span>Study Wrapped</span>
          </Link>

          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined") window.print();
            }}
            className="no-print inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-white/[0.1] bg-[#111114] px-2.5 text-[11px] font-medium text-white/80 transition hover:bg-white/5 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:border-white/15 sm:bg-[#111113] sm:px-4 sm:text-sm"
          >
            <span>🖨️ Print PDF</span>
          </button>

          <button
            type="button"
            disabled={isPro && filteredSessions.length === 0}
            onClick={async () => {
              if (!isPro) {
                toast.info(
                  "CSV Export is a StudyTracker Pro feature",
                  "Upgrade to Pro or activate your 1-month free trial to export CSV files.",
                  "/pricing"
                );
                router.push("/pricing");
                return;
              }
              const res = await exportSessionsToCsv(filteredSessions);
              if (res !== "cancelled") {
                toast.success(
                  "CSV exported!",
                  `${filteredSessions.length} session(s) exported.`
                );
              }
            }}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-white/[0.1] bg-[#111114] px-2.5 text-[11px] font-medium transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:border-white/15 sm:bg-[#111113] sm:px-4 sm:text-sm"
          >
            <span>Export CSV</span>
            {!isPro && <ProBadge size="xs" />}
          </button>

          <button
            type="button"
            disabled={isPro && filteredSessions.length === 0}
            onClick={async () => {
              if (!isPro) {
                toast.info(
                  "Calendar Sync (.ics) is a Pro feature",
                  "Upgrade to Pro or activate your 1-month free trial to sync with Google/Apple Calendar.",
                  "/pricing"
                );
                router.push("/pricing");
                return;
              }
              const res = await exportStudyCalendarIcs(filteredSessions, []);
              if (res !== "cancelled") {
                toast.success(
                  "Calendar (.ics) exported!",
                  `${filteredSessions.length} session(s) ready for Google or Apple Calendar.`
                );
              }
            }}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-white/[0.1] bg-[#111114] px-2.5 text-[11px] font-medium transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-40 sm:h-10 sm:gap-1.5 sm:rounded-xl sm:border-white/15 sm:bg-[#111113] sm:px-4 sm:text-sm"
          >
            <span>📅 Export .ics</span>
            {!isPro && <ProBadge size="xs" />}
          </button>

          <button
            type="button"
            onClick={() => {
              setManualDateTime(getCurrentLocalDateTimeInput());
              setShowManualForm((prev) => !prev);
            }}
            className="hidden h-10 shrink-0 rounded-xl bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/90 sm:inline-flex sm:items-center"
          >
            {showManualForm ? "Cancel" : "+ Log Session"}
          </button>
        </div>
      </div>

      {/* MANUAL SESSION FORM */}
      {showManualForm && (
        <form
          onSubmit={handleAddManualSession}
          className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-6"
        >
          <h2 className="text-base font-semibold">Log a Past Study Session</h2>
          <p className="mt-0.5 text-xs text-white/50">
            Forgot to start the timer? Add your study time manually here.
          </p>

          <div className="mt-3.5 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs text-white/60">Subject</label>
              {availableSubjects.length > 0 ? (
                <select
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none"
                >
                  {availableSubjects.map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={manualSubject}
                  onChange={(e) => setManualSubject(e.target.value)}
                  placeholder="e.g. Mathematics"
                  required
                  className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none"
                />
              )}
            </div>

            <div>
              <label className="text-xs text-white/60">Date &amp; Time</label>
              <input
                type="datetime-local"
                value={manualDateTime}
                onChange={(e) => setManualDateTime(e.target.value)}
                required
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs text-white/60">Hours</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={manualHours}
                  onChange={(e) =>
                    setManualHours(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm tabular-nums outline-none"
                />
              </div>

              <div>
                <label className="text-xs text-white/60">Minutes</label>
                <input
                  type="number"
                  min={0}
                  max={59}
                  value={manualMinutes}
                  onChange={(e) =>
                    setManualMinutes(
                      Math.min(59, Math.max(0, Number(e.target.value) || 0))
                    )
                  }
                  className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm tabular-nums outline-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-white/60">Note (optional)</label>
              <input
                type="text"
                value={manualNote}
                onChange={(e) => setManualNote(e.target.value)}
                maxLength={140}
                placeholder="e.g. TD 3 — Exercices"
                className="mt-1 h-10 w-full rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <p className="text-xs text-white/60">Reflection tags</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {SESSION_REFLECTION_TAGS.map((tag) => {
                  const active = manualTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        setManualTags((prev) =>
                          prev.includes(tag.id)
                            ? prev.filter((id) => id !== tag.id)
                            : [...prev, tag.id]
                        )
                      }
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? tag.activeClass
                          : "border-white/10 bg-[#09090b] text-white/60 hover:text-white"
                      }`}
                    >
                      <span aria-hidden="true">{tag.emoji}</span>
                      <span>{tag.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="mt-4 flex justify-end">
            <button
              type="submit"
              disabled={isSavingManual}
              className="h-10 rounded-xl bg-white px-5 text-sm font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
            >
              {isSavingManual ? "Saving..." : "Save Session"}
            </button>
          </div>
        </form>
      )}

      {/* FILTERS & SUMMARY BAR */}
      <div className="mt-5 grid gap-3 sm:grid-cols-[auto_auto_auto_1fr_auto] sm:items-center">
        <div className="grid grid-cols-3 gap-2 sm:contents">
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="h-10 rounded-xl border border-white/[0.08] bg-[#111113] px-3 text-xs font-medium text-white outline-none sm:min-w-[145px] sm:text-sm"
          >
            <option value="All">All subjects</option>

            {subjects.map((subject) => (
              <option key={subject} value={subject}>
                {subject}
              </option>
            ))}
          </select>

          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="h-10 rounded-xl border border-white/[0.08] bg-[#111113] px-3 text-xs font-medium text-white outline-none sm:min-w-[125px] sm:text-sm"
          >
            <option value="All">All time</option>
            <option value="Today">Today</option>
            <option value="Week">This week</option>
            <option value="Month">This month</option>
          </select>

          <select
            value={selectedTag}
            onChange={(e) =>
              setSelectedTag(e.target.value as SessionReflectionTagId | "All")
            }
            className="h-10 rounded-xl border border-white/[0.08] bg-[#111113] px-3 text-xs font-medium text-white outline-none sm:min-w-[130px] sm:text-sm"
          >
            <option value="All">All tags</option>
            {SESSION_REFLECTION_TAGS.map((tag) => (
              <option key={tag.id} value={tag.id}>
                {tag.emoji} {tag.label}
              </option>
            ))}
          </select>
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search notes..."
          className="h-10 w-full rounded-xl border border-white/[0.08] bg-[#111113] px-3.5 text-xs text-white placeholder-white/40 outline-none focus:border-white/25 sm:text-sm"
        />

        <div className="flex h-10 items-center justify-between rounded-xl border border-white/[0.08] bg-[#111113] px-3.5 sm:justify-self-end sm:gap-3 sm:px-4">
          <div className="flex items-center gap-2 text-xs text-white/55">
            <span>Total ({filteredSessions.length})</span>
            {filteredSessions.length > 0 && (
              <>
                <span className="hidden text-white/25 sm:inline">&middot;</span>
                <span className="hidden text-emerald-300/90 sm:inline">
                  ⚡ {avgFocusScore}/100 ({deepWorkRatioPct}% Deep)
                </span>
              </>
            )}
          </div>
          <span className="font-mono text-sm font-bold tabular-nums text-white sm:text-base">
            {formatDuration(filteredTotalSeconds)}
          </span>
        </div>
      </div>

      {/* HISTORY LIST */}
      <div className="mt-4">
        {isLoading ? (
          <HistorySkeleton />
        ) : filteredSessions.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 text-center">
            <p className="text-sm text-white/55">
              No study sessions match these filters.
            </p>
          </div>
        ) : (
          <div className="st-glass-card overflow-hidden rounded-2xl border">
            {filteredSessions.map((session) => {
              const dotColor = resolveSubjectColor(
                session.subject,
                colorBySubject
              );

              return (
                <div
                  key={session.id}
                  className="border-b border-white/[0.05] px-3.5 py-3 last:border-b-0 sm:px-5 sm:py-4"
                >
                  {editingSessionId === session.id ? (
                    <div className="space-y-3">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-1 flex-col gap-2 sm:flex-row">
                          <select
                            value={editSubject}
                            onChange={(e) => setEditSubject(e.target.value)}
                            className="h-9 rounded-lg border border-white/12 bg-[#09090b] px-3 text-xs text-white sm:text-sm"
                          >
                            {Array.from(
                              new Set([session.subject, ...availableSubjects])
                            ).map((subject) => (
                              <option key={subject} value={subject}>
                                {subject}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={23}
                              value={editHours}
                              onChange={(e) =>
                                setEditHours(
                                  Math.min(23, Math.max(0, Number(e.target.value) || 0))
                                )
                              }
                              aria-label="Edit hours"
                              className="h-9 w-14 rounded-lg border border-white/12 bg-[#09090b] px-2 text-center text-xs tabular-nums text-white outline-none"
                            />
                            <span className="text-[11px] text-white/45">h</span>
                            <input
                              type="number"
                              min={0}
                              max={59}
                              value={editMinutes}
                              onChange={(e) =>
                                setEditMinutes(
                                  Math.min(59, Math.max(0, Number(e.target.value) || 0))
                                )
                              }
                              aria-label="Edit minutes"
                              className="h-9 w-14 rounded-lg border border-white/12 bg-[#09090b] px-2 text-center text-xs tabular-nums text-white outline-none"
                            />
                            <span className="text-[11px] text-white/45">m</span>
                          </div>

                          <input
                            type="text"
                            value={editNote}
                            onChange={(e) => setEditNote(e.target.value)}
                            maxLength={140}
                            placeholder="Session note (optional)"
                            className="h-9 flex-1 rounded-lg border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none sm:max-w-sm sm:text-sm"
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2">
                          <button
                            onClick={() => saveEdit(session.id)}
                            className="h-8 rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/25"
                          >
                            Save
                          </button>

                          <button
                            onClick={() => {
                              setEditingSessionId(null);
                              setEditSubject("");
                              setEditNote("");
                              setEditTags([]);
                            }}
                            className="h-8 rounded-lg border border-white/12 px-3 text-xs text-white/65 transition hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {SESSION_REFLECTION_TAGS.map((tag) => {
                          const active = editTags.includes(tag.id);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              onClick={() =>
                                setEditTags((prev) =>
                                  prev.includes(tag.id)
                                    ? prev.filter((id) => id !== tag.id)
                                    : [...prev, tag.id]
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${
                                active
                                  ? tag.activeClass
                                  : "border-white/10 bg-[#09090b] text-white/55 hover:text-white"
                              }`}
                            >
                              <span aria-hidden="true">{tag.emoji}</span>
                              <span>{tag.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (() => {
                    const parsedRow = parseSessionNoteAndTags(session.note);
                    return (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2.5">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <p className="truncate text-sm font-semibold text-white sm:text-base">
                              {session.subject}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-lg border border-white/[0.07] bg-white/[0.04] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-white sm:hidden">
                            {formatDuration(session.duration)}
                          </span>
                        </div>

                        {(parsedRow.tags.length > 0 ||
                          (parsedRow.pauseCount !== null &&
                            parsedRow.pauseCount > 0)) && (
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            {parsedRow.tags.map((tagId) => {
                              const meta = getReflectionTagMeta(tagId);
                              if (!meta) return null;
                              return (
                                <span
                                  key={tagId}
                                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badgeClass}`}
                                >
                                  <span aria-hidden="true">{meta.emoji}</span>
                                  <span>{meta.label}</span>
                                </span>
                              );
                            })}
                            {parsedRow.pauseCount !== null &&
                              parsedRow.pauseCount > 0 && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white/75 tabular-nums">
                                  <span aria-hidden="true">⏸️</span>
                                  <span>
                                    {parsedRow.pauseCount}{" "}
                                    {parsedRow.pauseCount === 1
                                      ? "pause"
                                      : "pauses"}
                                  </span>
                                </span>
                              )}
                          </div>
                        )}

                        {parsedRow.cleanNote && (
                          <p className="mt-1 truncate text-xs text-white/65">
                            {parsedRow.cleanNote}
                          </p>
                        )}

                        <p className="mt-0.5 hidden text-[11px] text-white/40 tabular-nums sm:block">
                          {formatDate(session.created_at)}
                        </p>
                      </div>

                      {/* Mobile clean bottom bar: timestamp + compact pill actions */}
                      <div className="flex items-center justify-between gap-2 pt-0.5 sm:hidden">
                        <span className="min-w-0 truncate text-[11px] text-white/40 tabular-nums">
                          {formatDate(session.created_at)}
                        </span>

                        <div className="flex shrink-0 items-center gap-1.5">
                          {isPro ? (
                            <a
                              href={buildGoogleCalendarSessionUrl(session)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Add session to Google Calendar"
                              className="inline-flex h-6.5 items-center rounded-full border border-emerald-500/25 bg-emerald-500/[0.08] px-2.5 text-[10px] font-medium text-emerald-200 transition hover:bg-emerald-500/20"
                            >
                              + GCal
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                toast.info(
                                  "Google Calendar Sync is a Pro feature",
                                  "Unlock 1-click Google Calendar sync with Pro or your 1-month free trial.",
                                  "/pricing"
                                );
                                router.push("/pricing");
                              }}
                              className="inline-flex h-6.5 items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] px-2 text-[10px] font-medium text-white/70"
                            >
                              <span>GCal</span>
                              <ProBadge size="xs" />
                            </button>
                          )}

                          <button
                            onClick={() => {
                              const parsed = parseSessionNoteAndTags(session.note);
                              const totalMins = Math.max(
                                1,
                                Math.round(session.duration / 60)
                              );
                              setEditingSessionId(session.id);
                              setEditSubject(session.subject);
                              setEditHours(Math.min(23, Math.floor(totalMins / 60)));
                              setEditMinutes(totalMins % 60);
                              setEditNote(parsed.cleanNote);
                              setEditTags(parsed.tags);
                            }}
                            className="inline-flex h-6.5 items-center rounded-full border border-white/[0.1] bg-white/[0.04] px-2.5 text-[10px] font-medium text-white/80"
                          >
                            Edit
                          </button>

                          <button
                            onClick={() => deleteSession(session.id)}
                            className="inline-flex h-6.5 items-center rounded-full border border-rose-500/20 bg-rose-500/[0.08] px-2.5 text-[10px] font-medium text-rose-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {/* Desktop preserved layout */}
                      <div className="hidden shrink-0 items-center justify-end gap-2.5 sm:flex">
                        <p className="font-mono text-base font-semibold tabular-nums">
                          {formatDuration(session.duration)}
                        </p>

                        {isPro ? (
                          <a
                            href={buildGoogleCalendarSessionUrl(session)}
                            target="_blank"
                            rel="noopener noreferrer"
                            title="Add session to Google Calendar"
                            className="inline-flex h-8 items-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20"
                          >
                            + GCal
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              toast.info(
                                "Google Calendar Sync is a Pro feature",
                                "Unlock 1-click Google Calendar sync with Pro or your 1-month free trial.",
                                "/pricing"
                              );
                              router.push("/pricing");
                            }}
                            className="inline-flex h-8 items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2 text-[11px] text-white/60 transition hover:border-white/25 hover:text-white"
                          >
                            <span>GCal</span>
                            <ProBadge size="xs" />
                          </button>
                        )}

                        <button
                          onClick={() => {
                            const parsed = parseSessionNoteAndTags(session.note);
                            const totalMins = Math.max(
                              1,
                              Math.round(session.duration / 60)
                            );
                            setEditingSessionId(session.id);
                            setEditSubject(session.subject);
                            setEditHours(Math.min(23, Math.floor(totalMins / 60)));
                            setEditMinutes(totalMins % 60);
                            setEditNote(parsed.cleanNote);
                            setEditTags(parsed.tags);
                          }}
                          className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 text-xs text-white/75 transition hover:border-white/20 hover:text-white"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => deleteSession(session.id)}
                          className="h-8 rounded-lg border border-rose-500/20 bg-rose-500/10 px-2.5 text-xs text-rose-300 transition hover:bg-rose-500/20"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
        )}

        {!isLoading && hasMoreSessions && (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              disabled={isLoadingMore}
              onClick={() => void handleLoadOlderSessions()}
              className="h-9 rounded-xl border border-white/15 bg-[#111113] px-4 text-xs font-medium text-white/80 transition hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isLoadingMore ? "Loading..." : "Load older sessions"}
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
