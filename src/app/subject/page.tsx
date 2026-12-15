"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge, ProFeatureLockCard } from "@/components/pro-gate-badge";
import {
  BILLING_UPDATED_EVENT,
  FREE_MAX_SUBJECTS,
  loadUserBillingProfile,
} from "@/lib/billing";
import {
  SUBJECT_COLOR_OPTIONS,
  resolveSubjectColor,
} from "@/lib/subject-colors";
import {
  markSessionsCacheDirty,
  readCachedSubjects,
  writeCachedSubjects,
} from "@/lib/local-study-cache";
import { sanitizeText } from "@/lib/sanitize";
import { getFastSessionUser, supabase } from "@/lib/supabase";

type Subject = {
  id: number;
  name: string;
  color?: string | null;
};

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
      void refreshBilling(user.id);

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
        subject.id !== subjectId &&
        subject.name.toLowerCase() === trimmedName.toLowerCase()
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

    // Keep past study sessions and any active timer synced with the new subject name
    if (currentSubject && currentSubject.name !== trimmedName) {
      const { error: sessionsUpdateError } = await supabase
        .from("study_sessions")
        .update({ subject: trimmedName })
        .eq("user_id", user.id)
        .eq("subject", currentSubject.name);

      if (sessionsUpdateError) {
        console.error(
          "Could not update past study sessions for renamed subject:",
          sessionsUpdateError
        );
      } else {
        markSessionsCacheDirty(user.id);
      }

      const savedTimer = localStorage.getItem("studyTimer");
      if (savedTimer) {
        try {
          const parsed = JSON.parse(savedTimer);
          if (parsed.selectedSubject === currentSubject.name) {
            localStorage.setItem(
              "studyTimer",
              JSON.stringify({ ...parsed, selectedSubject: trimmedName })
            );
          }
        } catch {
          // Ignore malformed timer state
        }
      }
      try {
        for (const k of [
          LAST_SELECTED_SUBJECT_KEY,
          `${LAST_SELECTED_SUBJECT_KEY}_${user.id}`,
        ]) {
          if (localStorage.getItem(k) === currentSubject.name) {
            localStorage.setItem(k, trimmedName);
          }
        }
      } catch {
        // Ignore storage errors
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
    </main>
  );
}
