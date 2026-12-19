"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge, ProFeatureLockCard } from "@/components/pro-gate-badge";
import {
  BILLING_UPDATED_EVENT,
  FREE_MAX_SUBJECTS,
  loadUserBillingProfile,
} from "@/lib/billing";
import { renameSubjectInTodayOverrides } from "@/lib/exam-planner";
import { renameSubjectInManualGoals } from "@/lib/manual-subject-goals";
import { renameSubjectInMockScores } from "@/lib/mock-scores";
import { renameSubjectInOfflineQueue } from "@/lib/offline-session-queue";
import {
  SUBJECT_COLOR_OPTIONS,
  resolveSubjectColor,
} from "@/lib/subject-colors";
import {
  escapePostgresIlikeExact,
  findOrphanedSessionSubjects,
  normalizeSubjectKey,
  subjectsMatch,
} from "@/lib/subject-matching";
import {
  readCachedSubjects,
  renameSubjectInLocalCaches,
  syncUserSessionsDelta,
  writeCachedSubjects,
} from "@/lib/local-study-cache";
import { sanitizeText } from "@/lib/sanitize";
import { getFastSessionUser, supabase } from "@/lib/supabase";

type Subject = {
  id: number;
  name: string;
  color?: string | null;
};

type LocalSessionLite = {
  id: number;
  subject: string;
  duration: number;
};

function formatOrphanDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  if (mins > 0) return `${mins}m`;
  return `${safe}s`;
}

async function cascadeRenameSubjectData(
  userId: string,
  oldName: string,
  newName: string
): Promise<{
  updatedSessionsCount: number;
  updatedExamsCount: number;
  sessionsError: string | null;
  examsError: string | null;
}> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  if (!userId || !cleanOld || !cleanNew || cleanOld === cleanNew) {
    return {
      updatedSessionsCount: 0,
      updatedExamsCount: 0,
      sessionsError: null,
      examsError: null,
    };
  }

  const pattern = escapePostgresIlikeExact(cleanOld);

  const [sessionsRes, examsRes] = await Promise.all([
    supabase
      .from("study_sessions")
      .update({ subject: cleanNew })
      .eq("user_id", userId)
      .ilike("subject", pattern)
      .select("id"),
    supabase
      .from("exams")
      .update({ subject: cleanNew })
      .eq("user_id", userId)
      .ilike("subject", pattern)
      .select("id"),
  ]);

  // Also keep live studying status synced if user is currently studying the old name
  await supabase
    .from("profiles")
    .update({ studying_subject: cleanNew })
    .eq("user_id", userId)
    .ilike("studying_subject", pattern);

  renameSubjectInLocalCaches(userId, cleanOld, cleanNew);
  renameSubjectInOfflineQueue(userId, cleanOld, cleanNew);
  renameSubjectInManualGoals(userId, cleanOld, cleanNew);
  renameSubjectInMockScores(userId, cleanOld, cleanNew);
  renameSubjectInTodayOverrides(userId, cleanOld, cleanNew);

  try {
    const savedTimer = localStorage.getItem("studyTimer");
    if (savedTimer) {
      const parsed = JSON.parse(savedTimer) as { selectedSubject?: string };
      if (subjectsMatch(parsed.selectedSubject, cleanOld)) {
        localStorage.setItem(
          "studyTimer",
          JSON.stringify({ ...parsed, selectedSubject: cleanNew })
        );
      }
    }
  } catch {
    // Ignore malformed timer state
  }

  try {
    for (const k of [
      LAST_SELECTED_SUBJECT_KEY,
      `${LAST_SELECTED_SUBJECT_KEY}_${userId}`,
    ]) {
      if (subjectsMatch(localStorage.getItem(k), cleanOld)) {
        localStorage.setItem(k, cleanNew);
      }
    }
  } catch {
    // Ignore storage errors
  }

  invalidateUserViewCaches(userId);

  return {
    updatedSessionsCount: Array.isArray(sessionsRes.data)
      ? sessionsRes.data.length
      : 0,
    updatedExamsCount: Array.isArray(examsRes.data) ? examsRes.data.length : 0,
    sessionsError: sessionsRes.error?.message ?? null,
    examsError: examsRes.error?.message ?? null,
  };
}

const LAST_SELECTED_SUBJECT_KEY = "studytracker_last_subject_v1";

function invalidateUserViewCaches(userId: string) {
  if (typeof window === "undefined" || !userId) return;
  try {
    sessionStorage.removeItem(`studytracker_dash_cache_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_history_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_friends_cache_v1_${userId}`);
  } catch {
    // Ignore storage quota errors
  }
}

export default function SubjectPage() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<LocalSessionLite[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [orphanTargets, setOrphanTargets] = useState<Record<string, string>>(
    {}
  );
  const [linkingOrphan, setLinkingOrphan] = useState<string | null>(null);
  const [newSubject, setNewSubject] = useState("");
  const [newColor, setNewColor] = useState(SUBJECT_COLOR_OPTIONS[0].hex);
  const [editingSubjectId, setEditingSubjectId] = useState<number | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingColor, setEditingColor] = useState(
    SUBJECT_COLOR_OPTIONS[0].hex
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isPro, setIsPro] = useState(false);

  const router = useRouter();
  const { toast } = useNotifications();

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

    const fetchSubjects = async () => {
      const user = await getFastSessionUser();

      if (!user) {
        router.push("/login");
        return;
      }

      currentUid = user.id;
      setCurrentUserId(user.id);
      void refreshBilling(user.id);
      void syncUserSessionsDelta(user.id, { includeNote: false }).then(
        (res) => {
          if (active && Array.isArray(res.sessions)) {
            setSessions(
              res.sessions.map((s) => ({
                id: s.id,
                subject: s.subject,
                duration: s.duration,
              }))
            );
          }
        }
      );

      const cachedSubjects = readCachedSubjects(user.id);
      if (cachedSubjects && cachedSubjects.length > 0 && active) {
        setSubjects(cachedSubjects as Subject[]);
        setIsLoading(false);
      }

      const fullRes = await supabase
        .from("subjects")
        .select("id, name, color")
        .eq("user_id", user.id)
        .order("created_at", { ascending: true });

      if (fullRes.error && fullRes.error.message.includes("color")) {
        const fallbackRes = await supabase
          .from("subjects")
          .select("id, name")
          .eq("user_id", user.id)
          .order("created_at", { ascending: true });

        if (fallbackRes.error) {
          console.error("Fetch subjects failed:", fallbackRes.error);
          setIsLoading(false);
          return;
        }

        const fallbackSubjects = (fallbackRes.data || []) as Subject[];
        writeCachedSubjects(user.id, fallbackSubjects);
        setSubjects(fallbackSubjects);
        setIsLoading(false);
        return;
      }

      if (fullRes.error) {
        console.error("Fetch subjects failed:", fullRes.error);
        setIsLoading(false);
        return;
      }

      const freshSubjects = (fullRes.data || []) as Subject[];
      writeCachedSubjects(user.id, freshSubjects);
      setSubjects(freshSubjects);
      setIsLoading(false);
    };

    void fetchSubjects();
    return () => {
      active = false;
      window.removeEventListener(BILLING_UPDATED_EVENT, handleBillingUpdated);
    };
  }, [router]);

  const isAtFreeLimit = !isPro && subjects.length >= FREE_MAX_SUBJECTS;

  const addSubject = async () => {
    if (isAtFreeLimit) {
      toast.info(
        `Free plan limit reached (${FREE_MAX_SUBJECTS} subjects)`,
        "Upgrade to StudyTracker Pro or activate your 1-month free trial for unlimited subjects.",
        "/pricing"
      );
      return;
    }

    const trimmedSubject = sanitizeText(newSubject, 60);

    if (!trimmedSubject) return;

    const alreadyExists = subjects.some(
      (subject) => subject.name.toLowerCase() === trimmedSubject.toLowerCase()
    );

    if (alreadyExists) {
      toast.info("Subject already exists", `"${trimmedSubject}" is already in your list.`);
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      alert("You must be logged in to add a subject.");
      return;
    }

    const fullInsert = await supabase
      .from("subjects")
      .insert({
        name: trimmedSubject,
        color: newColor,
        user_id: user.id,
      })
      .select("id, name, color")
      .single();

    if (fullInsert.error && fullInsert.error.message.includes("color")) {
      const fallbackInsert = await supabase
        .from("subjects")
        .insert({
          name: trimmedSubject,
          user_id: user.id,
        })
        .select("id, name")
        .single();

      if (fallbackInsert.error) {
        console.error("Add subject failed:", fallbackInsert.error);
        toast.error("Could not add subject", fallbackInsert.error.message);
        return;
      }

      setSubjects((previous) => {
        const nextList = [
          ...previous,
          { ...(fallbackInsert.data as Subject), color: newColor },
        ];
        writeCachedSubjects(user.id, nextList);
        return nextList;
      });
      invalidateUserViewCaches(user.id);
      setNewSubject("");
      return;
    }

    if (fullInsert.error) {
      console.error("Add subject failed:", fullInsert.error);
      toast.error("Could not add subject", fullInsert.error.message);
      return;
    }

    setSubjects((previous) => {
      const nextList = [...previous, fullInsert.data as Subject];
      writeCachedSubjects(user.id, nextList);
      return nextList;
    });
    invalidateUserViewCaches(user.id);
    setNewSubject("");
    toast.success("Subject added!", trimmedSubject);
  };

  const deleteSubject = async (subjectId: number) => {
    const targetSubject = subjects.find((s) => s.id === subjectId);
    if (!targetSubject) return;

    const confirmed = window.confirm(
      `Are you sure you want to delete "${targetSubject.name}"?`
    );
    if (!confirmed) return;

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      alert("You must be logged in to delete subjects.");
      return;
    }

    const { data: deletedRows, error } = await supabase
      .from("subjects")
      .delete()
      .eq("id", subjectId)
      .eq("user_id", user.id)
      .select("id");

    if (error) {
      console.error("Delete failed:", error);

      if (error.message.includes("FOREIGN KEY")) {
        alert(
          "Could not delete subject because study sessions still reference it."
        );
      } else {
        alert(`Could not delete subject: ${error.message}`);
      }

      return;
    }

    if (!deletedRows || deletedRows.length === 0) {
      alert(
        "The database did not delete this subject. Check that a DELETE RLS policy is enabled on the subjects table."
      );
      return;
    }

    setSubjects((previous) => {
      const nextList = previous.filter((subject) => subject.id !== subjectId);
      writeCachedSubjects(user.id, nextList);
      return nextList;
    });
    invalidateUserViewCaches(user.id);
    try {
      for (const k of [
        LAST_SELECTED_SUBJECT_KEY,
        `${LAST_SELECTED_SUBJECT_KEY}_${user.id}`,
      ]) {
        if (localStorage.getItem(k) === targetSubject.name) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // Ignore storage errors
    }
  };

  const saveSubjectEdit = async (subjectId: number) => {
    const trimmedName = sanitizeText(editingName, 60);

    if (!trimmedName) {
      toast.error("Subject name cannot be empty.");
      return;
    }

    const currentSubject = subjects.find((s) => s.id === subjectId);

    const duplicateExists = subjects.some(
      (subject) =>
        subject.id !== subjectId && subjectsMatch(subject.name, trimmedName)
    );

    if (duplicateExists) {
      alert("That subject already exists.");
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      alert("You must be logged in to rename subjects.");
      return;
    }

    let updatedSubject: Subject | null = null;

    const fullUpdate = await supabase
      .from("subjects")
      .update({
        name: trimmedName,
        color: editingColor,
      })
      .eq("id", subjectId)
      .eq("user_id", user.id)
      .select("id, name, color");

    if (fullUpdate.error && fullUpdate.error.message.includes("color")) {
      const fallbackUpdate = await supabase
        .from("subjects")
        .update({
          name: trimmedName,
        })
        .eq("id", subjectId)
        .eq("user_id", user.id)
        .select("id, name");

      if (fallbackUpdate.error) {
        console.error(fallbackUpdate.error);
        alert("Could not update subject.");
        return;
      }

      if (!fallbackUpdate.data || fallbackUpdate.data.length === 0) {
        alert(
          "The database did not update this subject. Check that an UPDATE RLS policy is enabled on the subjects table."
        );
        return;
      }

      updatedSubject = {
        ...(fallbackUpdate.data[0] as Subject),
        color: editingColor,
      };
    } else if (fullUpdate.error) {
      console.error(fullUpdate.error);
      alert("Could not update subject.");
      return;
    } else if (!fullUpdate.data || fullUpdate.data.length === 0) {
      alert(
        "The database did not update this subject. Check that an UPDATE RLS policy is enabled on the subjects table."
      );
      return;
    } else {
      updatedSubject = fullUpdate.data[0] as Subject;
    }

    // Keep past study sessions, exams, goals, and caches synced with the new subject name
    if (currentSubject && currentSubject.name !== trimmedName) {
      const cascade = await cascadeRenameSubjectData(
        user.id,
        currentSubject.name,
        trimmedName
      );

      setSessions((prev) =>
        prev.map((s) =>
          subjectsMatch(s.subject, currentSubject.name)
            ? { ...s, subject: trimmedName }
            : s
        )
      );

      if (cascade.sessionsError || cascade.examsError) {
        console.error("Subject rename cascade error:", cascade);
        toast.error(
          "Renamed subject with partial sync",
          cascade.sessionsError ||
            cascade.examsError ||
            "Some past records could not be updated."
        );
      } else {
        const parts: string[] = [];
        if (cascade.updatedSessionsCount > 0) {
          parts.push(
            `${cascade.updatedSessionsCount} session${cascade.updatedSessionsCount === 1 ? "" : "s"}`
          );
        }
        if (cascade.updatedExamsCount > 0) {
          parts.push(
            `${cascade.updatedExamsCount} exam${cascade.updatedExamsCount === 1 ? "" : "s"}`
          );
        }
        toast.success(
          "Subject renamed!",
          parts.length > 0
            ? `Synced ${parts.join(" and ")} to "${trimmedName}".`
            : `Updated to "${trimmedName}".`
        );
      }
    }

    setSubjects((previous) => {
      const nextList = previous.map((subject) =>
        subject.id === subjectId && updatedSubject ? updatedSubject : subject
      );
      writeCachedSubjects(user.id, nextList);
      return nextList;
    });
    invalidateUserViewCaches(user.id);

    setEditingSubjectId(null);
    setEditingName("");
  };

  const orphanedSubjects = useMemo(
    () => findOrphanedSessionSubjects(sessions, subjects),
    [sessions, subjects]
  );

  const suggestTargetSubject = (orphanName: string): string => {
    const chosen = orphanTargets[orphanName];
    if (chosen && subjects.some((s) => s.name === chosen)) {
      return chosen;
    }
    const orphanKey = normalizeSubjectKey(orphanName);
    const fuzzy = subjects.find((s) => {
      const sk = normalizeSubjectKey(s.name);
      return sk && orphanKey && (sk.includes(orphanKey) || orphanKey.includes(sk));
    });
    return fuzzy?.name ?? subjects[0]?.name ?? "";
  };

  const handleLinkOrphan = async (orphanName: string) => {
    if (!currentUserId || linkingOrphan) return;
    const targetName = suggestTargetSubject(orphanName);
    if (!targetName) return;

    setLinkingOrphan(orphanName);
    const cascade = await cascadeRenameSubjectData(
      currentUserId,
      orphanName,
      targetName
    );
    setLinkingOrphan(null);

    if (cascade.sessionsError) {
      toast.error("Could not move study sessions", cascade.sessionsError);
      return;
    }

    setSessions((prev) =>
      prev.map((s) =>
        subjectsMatch(s.subject, orphanName)
          ? { ...s, subject: targetName }
          : s
      )
    );
    setOrphanTargets((prev) => {
      const next = { ...prev };
      delete next[orphanName];
      return next;
    });

    toast.success(
      "Study data linked!",
      `Moved "${orphanName}" into "${targetName}".`
    );
  };

  return (
    <main className="mx-auto w-full max-w-4xl px-3.5 py-3.5 sm:px-6 sm:py-10">
      <div>
        <h1 className="text-lg font-semibold tracking-tight sm:text-3xl sm:font-bold">
          Subjects
        </h1>
        <p className="mt-1 hidden text-xs text-white/55 sm:block sm:text-sm">
          Create and color-code the subjects you study.
        </p>
      </div>

      {/* ADD SUBJECT CARD */}
      <div className="st-glass-card mt-3.5 rounded-2xl border p-3.5 sm:mt-5 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-white/55">
            {isPro ? (
              <span className="inline-flex items-center gap-1.5">
                <ProBadge size="xs" />
                <span>Unlimited subjects unlocked ({subjects.length})</span>
              </span>
            ) : (
              <span className="tabular-nums">
                {subjects.length} / {FREE_MAX_SUBJECTS} free subjects used
              </span>
            )}
          </span>
          {!isPro && (
            <Link
              href="/pricing"
              className="text-[11px] font-semibold text-emerald-300 hover:underline"
            >
              Get unlimited with Pro &rarr;
            </Link>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          <input
            type="text"
            value={newSubject}
            disabled={isAtFreeLimit}
            onChange={(e) => setNewSubject(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                addSubject();
              }
            }}
            placeholder={
              isAtFreeLimit
                ? "Free limit of 5 subjects reached..."
                : "Add a new subject..."
            }
            className="h-10 min-w-0 flex-1 rounded-xl border border-white/10 bg-[#09090b] px-3.5 text-sm outline-none focus:border-white/25 disabled:opacity-50"
          />

          <button
            onClick={addSubject}
            className="h-10 shrink-0 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 sm:px-5 sm:text-sm"
          >
            {isAtFreeLimit ? "Unlock Pro" : "Add Subject"}
          </button>
        </div>

        {isAtFreeLimit && (
          <div className="mt-3.5">
            <ProFeatureLockCard
              compact
              title="Unlimited Subjects on StudyTracker Pro"
              description={`You've reached the Free limit of ${FREE_MAX_SUBJECTS} subjects. Activate your 1-month free Pro trial or upgrade for unlimited subjects.`}
            />
          </div>
        )}

        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-white/50">Color:</span>
          {SUBJECT_COLOR_OPTIONS.map((opt) => {
            const selected = newColor.toLowerCase() === opt.hex.toLowerCase();
            return (
              <button
                key={opt.hex}
                type="button"
                title={opt.label}
                aria-label={`Select ${opt.label} color`}
                onClick={() => setNewColor(opt.hex)}
                className={`h-6 w-6 rounded-full transition ${
                  selected
                    ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#111113]"
                    : "opacity-75 hover:opacity-100"
                }`}
                style={{ backgroundColor: opt.hex }}
              />
            );
          })}
        </div>
      </div>

      {/* SUBJECT LIST */}
      <div className="mt-5">
        {isLoading ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 text-center">
            <p className="text-sm text-white/55">Loading subjects...</p>
          </div>
        ) : subjects.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#111113] p-6 text-center">
            <p className="text-sm text-white/55">No subjects yet.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#111113]">
            {subjects.map((subject) => {
              const activeColor = resolveSubjectColor(subject.name, {
                [subject.name]: subject.color,
              });

              return (
                <div
                  key={subject.id}
                  className="border-b border-white/[0.06] px-4 py-3.5 last:border-b-0 sm:px-5"
                >
                  {editingSubjectId === subject.id ? (
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-1 flex-col gap-2.5">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              saveSubjectEdit(subject.id);
                            } else if (e.key === "Escape") {
                              setEditingSubjectId(null);
                              setEditingName("");
                            }
                          }}
                          className="h-9 w-full rounded-lg border border-white/12 bg-[#09090b] px-3 text-sm outline-none"
                        />

                        <div className="flex flex-wrap items-center gap-2">
                          {SUBJECT_COLOR_OPTIONS.map((opt) => {
                            const selected =
                              editingColor.toLowerCase() ===
                              opt.hex.toLowerCase();
                            return (
                              <button
                                key={opt.hex}
                                type="button"
                                title={opt.label}
                                onClick={() => setEditingColor(opt.hex)}
                                className={`h-5 w-5 rounded-full transition ${
                                  selected
                                    ? "scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#111113]"
                                    : "opacity-70 hover:opacity-100"
                                }`}
                                style={{ backgroundColor: opt.hex }}
                              />
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => saveSubjectEdit(subject.id)}
                          className="h-8 rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-3 text-xs font-medium text-emerald-300"
                        >
                          Save
                        </button>

                        <button
                          onClick={() => {
                            setEditingSubjectId(null);
                            setEditingName("");
                          }}
                          className="h-8 rounded-lg border border-white/12 px-3 text-xs text-white/65 hover:text-white"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className="h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: activeColor }}
                        />
                        <span className="truncate text-sm font-medium sm:text-base">
                          {subject.name}
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          onClick={() => {
                            setEditingSubjectId(subject.id);
                            setEditingName(subject.name);
                            setEditingColor(activeColor);
                          }}
                          className="h-8 rounded-lg border border-white/10 bg-white/[0.03] px-3 text-xs text-white/75 transition hover:border-white/20 hover:text-white"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() => deleteSubject(subject.id)}
                          className="h-8 rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 text-xs text-rose-300 transition hover:bg-rose-500/20"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* UNLINKED / ORPHANED STUDY DATA RECOVERY */}
      {orphanedSubjects.length > 0 && subjects.length > 0 && (
        <div className="mt-6 rounded-2xl border border-amber-500/25 bg-amber-500/[0.06] p-4 sm:p-5">
          <div className="mb-3">
            <h2 className="text-sm font-semibold text-amber-200">
              Unlinked study data found
            </h2>
            <p className="mt-0.5 text-xs text-white/55">
              These past study sessions belong to old or renamed subject names. Link them to a current subject to count their hours toward your exams and goals.
            </p>
          </div>

          <div className="flex flex-col gap-2.5">
            {orphanedSubjects.map((orphan) => {
              const target = suggestTargetSubject(orphan.subject);
              const isLinking = linkingOrphan === orphan.subject;
              return (
                <div
                  key={orphan.subject}
                  className="flex flex-col gap-2.5 rounded-xl border border-white/[0.08] bg-[#09090b] p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-white">
                      {orphan.subject}
                    </p>
                    <p className="mt-0.5 text-xs text-white/50 tabular-nums">
                      {formatOrphanDuration(orphan.totalSeconds)} &middot;{" "}
                      {orphan.sessionCount} session
                      {orphan.sessionCount === 1 ? "" : "s"}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <select
                      value={target}
                      onChange={(e) =>
                        setOrphanTargets((prev) => ({
                          ...prev,
                          [orphan.subject]: e.target.value,
                        }))
                      }
                      aria-label={`Link ${orphan.subject} to subject`}
                      className="h-8 max-w-[180px] rounded-lg border border-white/15 bg-[#111113] px-2.5 text-xs text-white outline-none"
                    >
                      {subjects.map((sub) => (
                        <option key={sub.id} value={sub.name}>
                          {sub.name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={!target || isLinking}
                      onClick={() => void handleLinkOrphan(orphan.subject)}
                      className="h-8 shrink-0 rounded-lg bg-amber-300 px-3 text-xs font-semibold text-black transition hover:bg-amber-200 disabled:opacity-50"
                    >
                      {isLinking ? "Linking..." : "Move & Link"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </main>
  );
}
