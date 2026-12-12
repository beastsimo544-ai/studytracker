"use client";

import { useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { triggerHaptic } from "@/lib/haptics-audio";
import { requestNotificationPermissions } from "@/lib/notifications";
import { sanitizeText } from "@/lib/sanitize";
import { SUBJECT_COLOR_OPTIONS } from "@/lib/subject-colors";
import { supabase } from "@/lib/supabase";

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

const DAILY_GOAL_OPTIONS = [
  { minutes: 60, label: "1h / day", sub: "Light consistency" },
  { minutes: 120, label: "2h / day", sub: "Recommended" },
  { minutes: 240, label: "4h / day", sub: "Exam prep" },
  { minutes: 360, label: "6h / day", sub: "Intensive" },
];

export function markOnboardingCompleted(userId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`studytracker_onboarding_done_v1_${userId}`, "1");
  } catch {
    // Ignore storage errors
  }
}

export function isOnboardingCompleted(userId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(`studytracker_onboarding_done_v1_${userId}`) ===
      "1"
    );
  } catch {
    return false;
  }
}

export default function OnboardingWizardModal({
  open,
  userId,
  onComplete,
  onDismiss,
}: {
  open: boolean;
  userId: string;
  onComplete: (payload: {
    subjects: string[];
    dailyGoalMinutes: number;
    createdExam?: boolean;
  }) => void;
  onDismiss: () => void;
}) {
  if (!open) return null;
  return (
    <OnboardingWizardContent
      userId={userId}
      onComplete={onComplete}
      onDismiss={onDismiss}
    />
  );
}

function OnboardingWizardContent({
  userId,
  onComplete,
  onDismiss,
}: {
  userId: string;
  onComplete: (payload: {
    subjects: string[];
    dailyGoalMinutes: number;
    createdExam?: boolean;
  }) => void;
  onDismiss: () => void;
}) {
  const { toast, refreshSchedules } = useNotifications();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>([
    "Mathematics",
  ]);
  const [customSubject, setCustomSubject] = useState("");
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(120);
  const [examTitle, setExamTitle] = useState("");
  const [examDate, setExamDate] = useState("");
  const [remindersEnabled, setRemindersEnabled] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const togglePresetSubject = (name: string) => {
    triggerHaptic("light");
    setSelectedSubjects((prev) =>
      prev.includes(name) ? prev.filter((s) => s !== name) : [...prev, name]
    );
  };

  const addCustomSubject = () => {
    const cleaned = sanitizeText(customSubject, 60);
    if (!cleaned) return;
    if (!selectedSubjects.includes(cleaned)) {
      setSelectedSubjects((prev) => [...prev, cleaned]);
    }
    setCustomSubject("");
  };

  const handleFinish = async () => {
    if (isSaving) return;
    setIsSaving(true);

    const subjectsToCreate =
      selectedSubjects.length > 0 ? selectedSubjects.slice(0, 8) : ["Study"];

    try {
      const subjectRows = subjectsToCreate.map((name, idx) => ({
        user_id: userId,
        name,
        color: SUBJECT_COLOR_OPTIONS[idx % SUBJECT_COLOR_OPTIONS.length].hex,
      }));
      const subRes = await supabase.from("subjects").insert(subjectRows);
      if (subRes.error && subRes.error.message.includes("color")) {
        await supabase
          .from("subjects")
          .insert(subjectsToCreate.map((name) => ({ user_id: userId, name })));
      }

      await supabase.from("profiles").upsert(
        {
          user_id: userId,
          daily_goal_minutes: dailyGoalMinutes,
        },
        { onConflict: "user_id" }
      );

      let createdExam = false;
      const cleanExamTitle = sanitizeText(examTitle, 80);
      if (cleanExamTitle && examDate) {
        const examRes = await supabase.from("exams").insert({
          user_id: userId,
          title: cleanExamTitle,
          subject: subjectsToCreate[0] ?? null,
          exam_date: examDate,
        });
        if (!examRes.error) {
          createdExam = true;
        }
      }

      markOnboardingCompleted(userId);
      refreshSchedules();
      triggerHaptic("success");
      toast.success(
        "You're all set!",
        `${subjectsToCreate.length} ${subjectsToCreate.length === 1 ? "subject" : "subjects"} & daily goal ready.`
      );
      onComplete({
        subjects: subjectsToCreate,
        dailyGoalMinutes,
        createdExam,
      });
    } catch {
      toast.error("Setup encountered an issue", "You can customize everything anytime.");
      markOnboardingCompleted(userId);
      onDismiss();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[88] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to StudyTracker setup"
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/15 bg-[#111114] p-5 shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              Quick Setup · Step {step}/3
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              markOnboardingCompleted(userId);
              onDismiss();
            }}
            className="text-xs text-white/45 hover:text-white"
          >
            Skip for now
          </button>
        </div>

        <div className="mt-3 flex h-1.5 w-full gap-1.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`h-full flex-1 rounded-full transition ${
                n <= step ? "bg-emerald-400" : "bg-white/10"
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              What are you studying?
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Pick 1 or more subjects to track and color-code your hours.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {PRESET_SUBJECTS.map((name) => {
                const selected = selectedSubjects.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    onClick={() => togglePresetSubject(name)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      selected
                        ? "border-emerald-400/55 bg-emerald-500/20 text-emerald-100"
                        : "border-white/12 bg-[#09090b] text-white/70 hover:border-white/25 hover:text-white"
                    }`}
                  >
                    {selected ? "✓ " : "+ "}
                    {name}
                  </button>
                );
              })}
            </div>

            {selectedSubjects
              .filter((s) => !PRESET_SUBJECTS.includes(s))
              .map((custom) => (
                <button
                  key={custom}
                  type="button"
                  onClick={() => togglePresetSubject(custom)}
                  className="mr-2 mt-2 inline-flex rounded-xl border border-emerald-400/55 bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-100"
                >
                  ✓ {custom}
                </button>
              ))}

            <div className="mt-3 flex gap-2">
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
                placeholder="Or type a custom course (e.g. Organic Chem)..."
                className="h-9 flex-1 rounded-xl border border-white/12 bg-[#09090b] px-3 text-xs text-white outline-none focus:border-white/30"
              />
              <button
                type="button"
                onClick={addCustomSubject}
                className="h-9 rounded-xl border border-white/15 bg-white/[0.05] px-3 text-xs font-semibold text-white hover:bg-white/10"
              >
                Add
              </button>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Next: Goal &amp; Exam &rarr;
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Daily goal &amp; next exam
            </h2>
            <p className="mt-1 text-xs text-white/55">
              We&apos;ll pace your daily target automatically if you add an exam.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2">
              {DAILY_GOAL_OPTIONS.map((opt) => {
                const active = dailyGoalMinutes === opt.minutes;
                return (
                  <button
                    key={opt.minutes}
                    type="button"
                    onClick={() => {
                      triggerHaptic("light");
                      setDailyGoalMinutes(opt.minutes);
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

            <div className="mt-4 rounded-xl border border-white/[0.08] bg-[#09090b] p-3">
              <p className="text-xs font-semibold text-white/80">
                Pin your next exam (optional)
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={examTitle}
                  onChange={(e) => setExamTitle(e.target.value)}
                  placeholder="e.g. Midterm Exam"
                  maxLength={80}
                  className="h-9 rounded-lg border border-white/12 bg-[#111113] px-3 text-xs text-white outline-none"
                />
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="h-9 rounded-lg border border-white/12 bg-[#111113] px-3 text-xs text-white outline-none"
                />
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
                onClick={() => setStep(3)}
                className="h-10 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Next: Reminders &rarr;
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-5">
            <h2 className="text-lg font-bold text-white sm:text-xl">
              Stay consistent every day
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Enable study reminders to keep your streak alive and count down to exam day.
            </p>

            <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#09090b] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Daily Study &amp; Exam Alerts
                  </p>
                  <p className="mt-0.5 text-[11px] text-white/50">
                    Can be customized or turned off anytime in Settings.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const granted = await requestNotificationPermissions();
                    setRemindersEnabled(granted);
                    if (granted) {
                      triggerHaptic("success");
                      toast.success("Notifications enabled!");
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
                disabled={isSaving}
                onClick={() => void handleFinish()}
                className="h-10 rounded-xl bg-emerald-400 px-5 text-xs font-bold text-black transition hover:bg-emerald-300 disabled:opacity-50"
              >
                {isSaving ? "Saving..." : "Start Studying →"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
