"use client";

import { Capacitor } from "@capacitor/core";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { ProBadge } from "@/components/pro-gate-badge";
import { formatBreakDurationLabel } from "@/lib/notifications";
import {
  computeSessionFocusScore,
  formatCompactTime,
  formatReportDuration,
  type SessionReportData,
} from "@/lib/session-report";
import { formatTimeRange } from "@/lib/session-time-range";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  findSyllabusForSubject,
  getExamSyllabusStats,
  setExamChapterConfidence,
  type ChapterConfidence,
} from "@/lib/exam-syllabus";
import { scheduleReviewItem } from "@/lib/review-queue";
import {
  markSessionsCacheDirty,
  upsertCachedSession,
} from "@/lib/local-study-cache";
import { updateOfflineQueuedSessionNote } from "@/lib/offline-session-queue";
import { shareOrDownloadStoryCard } from "@/lib/story-card-generator";
import {
  encodeSessionNoteWithTags,
  parseSessionNoteAndTags,
  SESSION_REFLECTION_TAGS,
  STUDY_LOCATIONS,
  type SessionReflectionTagId,
  type StudyLocationId,
} from "@/lib/session-tags";
import { supabase } from "@/lib/supabase";

const BREAK_PRESET_MINUTES = [5, 10, 15, 30, 60];

export default function SessionReportModal({
  report,
  isPro = false,
  userId = null,
  onClose,
}: {
  report: SessionReportData | null;
  isPro?: boolean;
  userId?: string | null;
  onClose: () => void;
}) {
  if (!report) return null;

  return (
    <SessionReportModalContent
      key={report.completedAtIso}
      report={report}
      isPro={isPro}
      userId={userId}
      onClose={onClose}
    />
  );
}

function SessionReportModalContent({
  report,
  isPro = false,
  userId = null,
  onClose,
}: {
  report: SessionReportData;
  isPro?: boolean;
  userId?: string | null;
  onClose: () => void;
}) {
  const { startBreakAlarm, toast } = useNotifications();
  const initialBreakMinutes = Math.max(
    1,
    Math.min(
      1440,
      report.isPomodoroBreakNext && report.breakMinutes ? report.breakMinutes : 10
    )
  );
  const [isNativeApp, setIsNativeApp] = useState(false);
  const [takingBreak, setTakingBreak] = useState<"no" | "yes">(
    report.isPomodoroBreakNext ? "yes" : "no"
  );
  const [breakHoursInput, setBreakHoursInput] = useState<string>(
    String(Math.floor(initialBreakMinutes / 60))
  );
  const [breakMinutesInput, setBreakMinutesInput] = useState<string>(
    String(initialBreakMinutes % 60)
  );
  const parsedNote = parseSessionNoteAndTags(report.note);
  const [selectedTags, setSelectedTags] = useState<SessionReflectionTagId[]>(
    () => parsedNote.tags
  );
  const [selectedLocation, setSelectedLocation] =
    useState<StudyLocationId | null>(() => parsedNote.location);
  const [isSavingTag, setIsSavingTag] = useState(false);
  const [isSavingLocation, setIsSavingLocation] = useState(false);
  const [isSharingStory, setIsSharingStory] = useState(false);
  const [scheduledReviewDays, setScheduledReviewDays] = useState<number | null>(
    null
  );
  const [chapterMatch, setChapterMatch] = useState(() => {
    const found = findSyllabusForSubject(userId, report.subject);
    if (!found) return null;
    const stats = getExamSyllabusStats(found.chapters);
    return stats.nextChapter
      ? { examId: found.examId, chapter: stats.nextChapter }
      : null;
  });
  const [ratedConfidence, setRatedConfidence] =
    useState<ChapterConfidence | null>(null);

  const persistSessionNoteMeta = async (
    nextTags: SessionReflectionTagId[],
    nextLocation: StudyLocationId | null
  ) => {
    const encoded = encodeSessionNoteWithTags(
      parsedNote.cleanNote,
      nextTags,
      parsedNote.pauseCount,
      nextLocation
    );

    if (report.sessionId) {
      const { error: updateError } = await supabase
        .from("study_sessions")
        .update({ note: encoded })
        .eq("id", report.sessionId);
      if (!updateError && userId) {
        upsertCachedSession(userId, {
          id: report.sessionId,
          subject: report.subject,
          duration: report.durationSeconds,
          created_at: report.completedAtIso,
          note: encoded,
        });
        markSessionsCacheDirty(userId);
      }
      return;
    }

    if (userId) {
      updateOfflineQueuedSessionNote(
        userId,
        report.completedAtIso,
        report.subject,
        encoded
      );
    }
  };

  const handleSelectLocation = async (locationId: StudyLocationId) => {
    if ((!report.sessionId && !userId) || isSavingLocation) return;
    triggerHaptic("light");
    const nextLocation: StudyLocationId | null =
      selectedLocation === locationId ? null : locationId;
    setSelectedLocation(nextLocation);
    setIsSavingLocation(true);
    await persistSessionNoteMeta(selectedTags, nextLocation);
    setIsSavingLocation(false);
  };

  const handleToggleReflectionTag = async (tagId: SessionReflectionTagId) => {
    if (!report.sessionId || isSavingTag) return;
    triggerHaptic("light");
    const nextTags = selectedTags.includes(tagId)
      ? selectedTags.filter((t) => t !== tagId)
      : [...selectedTags, tagId];
    setSelectedTags(nextTags);
    setIsSavingTag(true);
    await persistSessionNoteMeta(nextTags, selectedLocation);
    setIsSavingTag(false);
  };

  useEffect(() => {
    let active = true;
    const detectPlatform = async () => {
      await Promise.resolve();
      if (active) {
        setIsNativeApp(Capacitor.isNativePlatform());
      }
    };
    void detectPlatform();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const parsedHours = breakHoursInput.trim() === "" ? 0 : Number(breakHoursInput);
  const parsedMinutes =
    breakMinutesInput.trim() === "" ? 0 : Number(breakMinutesInput);
  const isHoursValid =
    Number.isInteger(parsedHours) && parsedHours >= 0 && parsedHours <= 24;
  const isMinutesValid =
    Number.isInteger(parsedMinutes) && parsedMinutes >= 0 && parsedMinutes <= 59;
  const totalBreakMinutes =
    isHoursValid && isMinutesValid ? parsedHours * 60 + parsedMinutes : 0;
  const isValidBreakTime =
    isHoursValid &&
    isMinutesValid &&
    totalBreakMinutes >= 1 &&
    totalBreakMinutes <= 1440;
  const formattedBreakLabel = isValidBreakTime
    ? formatBreakDurationLabel(totalBreakMinutes)
    : "";

  const handleSelectBreakPreset = (totalMinutes: number) => {
    setBreakHoursInput(String(Math.floor(totalMinutes / 60)));
    setBreakMinutesInput(String(totalMinutes % 60));
  };

  const handlePrimaryAction = () => {
    if (takingBreak === "yes") {
      if (!isValidBreakTime) return;
      startBreakAlarm({
        durationMinutes: totalBreakMinutes,
        subject: report.subject,
        subjectColor: report.subjectColor,
      });
    }
    onClose();
  };

  const ringRadius = 21;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference * (1 - Math.max(0, Math.min(100, report.focusPurityPercent)) / 100);

  const modeLabel =
    report.mode === "pomodoro"
      ? `Pomodoro${report.pomodoroMinutes ? ` · ${report.pomodoroMinutes}m` : ""}`
      : report.mode === "focus"
        ? "Focus Mode"
        : "Stopwatch";

  const beforeWidth = Math.max(0, Math.min(100, report.goalPercentBefore));
  const deltaWidth = Math.max(
    0,
    Math.min(100 - beforeWidth, report.goalPercentAfter - beforeWidth)
  );

  const completedMs = Date.parse(report.completedAtIso);
  const resolvedStartIso =
    report.startedAtIso ??
    (Number.isFinite(completedMs)
      ? new Date(
          completedMs - Math.max(0, report.durationSeconds) * 1000
        ).toISOString()
      : undefined);
  const sessionRangeLabel = formatTimeRange(
    resolvedStartIso,
    report.completedAtIso
  );
  const dayRangeLabel = formatTimeRange(
    report.dayFirstStartIso,
    report.dayLastFinishIso
  );

  return (
    <div
      onClick={onClose}
      style={{ animation: "st-backdrop-in 180ms ease-out forwards" }}
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-md sm:p-5"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-rapport-title"
        onClick={(e) => e.stopPropagation()}
        style={{ animation: "st-report-in 240ms cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
        className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/[0.12] bg-[#0e0e11] pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_28px_90px_-20px_rgba(0,0,0,0.95)]"
      >
        {/* Top subject-tinted ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-36 opacity-25"
          style={{
            background: `radial-gradient(ellipse at 50% 0%, ${report.subjectColor}, transparent 72%)`,
          }}
        />
        {/* Crisp 2px top accent line */}
        <div
          aria-hidden="true"
          className="h-[2px] w-full"
          style={{
            background: `linear-gradient(90deg, transparent, ${report.subjectColor}, ${report.grade.accentColor}, transparent)`,
          }}
        />

        <div className="relative p-5 sm:p-6">
          {/* Eyebrow + Close */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-white/50">
              <span className="text-emerald-300">Session Rapport</span>
              <span aria-hidden="true">&middot;</span>
              <span>{sessionRangeLabel || formatCompactTime(report.completedAtIso)}</span>
              <span aria-hidden="true">&middot;</span>
              <span>Session #{report.sessionsTodayCount} today</span>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close session report"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm text-white/60 transition hover:border-white/25 hover:text-white"
            >
              &times;
            </button>
          </div>

          {/* Subject Header & Grade Badge */}
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{
                    backgroundColor: report.subjectColor,
                    boxShadow: `0 0 12px ${report.subjectColor}`,
                  }}
                />
                <h2
                  id="session-rapport-title"
                  className="truncate text-xl font-bold tracking-tight text-white sm:text-2xl"
                >
                  {report.subject}
                </h2>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-white/65">
                  {modeLabel}
                </span>
                <span className="rounded-md border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 tabular-nums">
                  ⚡ Focus{" "}
                  {typeof report.focusScore === "number"
                    ? report.focusScore
                    : computeSessionFocusScore({
                        durationSeconds: report.durationSeconds,
                        distractingSeconds: report.sessionDistractingSeconds,
                        distractionTracked: report.distractionTracked,
                      }).score}
                  %
                </span>
                {typeof report.longestBlockMinutes === "number" &&
                  report.longestBlockMinutes >= 1 && (
                    <span className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] font-medium text-white/70 tabular-nums">
                      Longest block {report.longestBlockMinutes}m
                    </span>
                  )}
                {typeof report.earlySwitches === "number" &&
                  report.earlySwitches > 0 && (
                    <span className="rounded-md border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-200 tabular-nums">
                      Early switches: {report.earlySwitches}
                    </span>
                  )}
                {(!report.earlySwitches || report.earlySwitches === 0) &&
                  typeof report.plannedBreaks === "number" &&
                  report.plannedBreaks > 0 && (
                    <span className="rounded-md border border-teal-400/35 bg-teal-500/12 px-2 py-0.5 text-[11px] font-medium text-teal-200">
                      Planned break · 0 penalty
                    </span>
                  )}
                {report.queuedOffline && (
                  <span className="rounded-md border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                    Offline Queue · Will Auto-Sync
                  </span>
                )}
                {parsedNote.cleanNote && (
                  <span className="max-w-[230px] truncate rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[11px] text-white/55">
                    Task: {parsedNote.cleanNote}
                  </span>
                )}
              </div>
            </div>

            <div
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${report.grade.badgeClass}`}
            >
              <span className="font-mono font-bold">{report.grade.code}</span>
              <span aria-hidden="true">&middot;</span>
              <span>{report.grade.label}</span>
            </div>
          </div>

          {/* Visual Focus Block Timeline */}
          {(() => {
            const blocks = (report.blockDurationsSeconds ?? []).filter(
              (sec) => Number.isFinite(sec) && sec > 0
            );
            if (blocks.length === 0) return null;
            const totalBlockSecs = blocks.reduce((sum, s) => sum + s, 0);
            return (
              <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#141418] p-3.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold uppercase tracking-wider text-white/50">
                    Focus Block Timeline
                  </span>
                  <span className="text-[10px] text-white/45 tabular-nums">
                    {blocks.length} {blocks.length === 1 ? "block" : "blocks"} · Ultradian curve
                  </span>
                </div>
                <div className="mt-2.5 flex h-3 w-full gap-1 overflow-hidden rounded-full bg-white/[0.06] p-0.5">
                  {blocks.map((sec, idx) => {
                    const mins = sec / 60;
                    const widthPct =
                      totalBlockSecs > 0
                        ? Math.max(4, Math.round((sec / totalBlockSecs) * 100))
                        : 100;
                    const barClass =
                      mins >= 60
                        ? "bg-emerald-400"
                        : mins >= 20
                          ? "bg-sky-400"
                          : "bg-amber-400";
                    return (
                      <div
                        key={idx}
                        title={`Block ${idx + 1}: ${formatReportDuration(sec)}`}
                        className={`h-full rounded-full transition-all ${barClass}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    );
                  })}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px] text-white/45">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    &lt;20m Warm-Up
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                    20–59m Active
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    60m+ Deep Flow
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Next Nameplate Unlock Hint */}
          {report.nextNameplateHint && (
            <Link
              href="/profile?effects=nameplates"
              className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#141418] px-3.5 py-2.5 transition hover:border-white/20 hover:bg-[#19191f]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border text-base"
                  style={{
                    borderColor: `${report.nextNameplateHint.accentHex}55`,
                    backgroundColor: `${report.nextNameplateHint.accentHex}1A`,
                  }}
                >
                  {report.nextNameplateHint.icon}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-white">
                    Next Nameplate: {report.nextNameplateHint.name}
                  </p>
                  <p className="truncate text-[10px] text-white/50">
                    {report.nextNameplateHint.achievementTitle} · {report.nextNameplateHint.progressText}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-[11px] font-semibold text-emerald-300">
                View →
              </span>
            </Link>
          )}

          {/* 2-Column Bento Stats: Studied vs Distracted */}
          <div className="mt-5 grid grid-cols-2 gap-3">
            {/* Studied Card */}
            <div className="rounded-2xl border border-white/[0.08] bg-[#141418] p-3.5 sm:p-4">
              <p className="text-[11px] font-medium uppercase tracking-wider text-white/45">
                Studied
              </p>
              <p className="mt-1 font-mono text-2xl font-bold tracking-tight text-white tabular-nums sm:text-3xl">
                {formatReportDuration(report.durationSeconds)}
              </p>
              {sessionRangeLabel && (
                <p className="mt-1 font-mono text-[11px] font-medium text-emerald-300/90 tabular-nums">
                  🕒 {sessionRangeLabel}
                </p>
              )}
              <p className="mt-1 text-[11px] text-white/55">
                {report.distractionTracked ? (
                  <>
                    Pure focus:{" "}
                    <span className="font-semibold text-emerald-300 tabular-nums">
                      {formatReportDuration(report.pureFocusSeconds)}
                    </span>
                  </>
                ) : (
                  "Saved to study log"
                )}
              </p>
            </div>

            {/* Distracted Card with Purity Ring */}
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#141418] p-3.5 sm:p-4">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-white/45">
                    Distracted
                  </p>
                  {!isPro && <ProBadge size="xs" />}
                </div>
                {!isPro ? (
                  <>
                    <p
                      aria-hidden="true"
                      className="mt-1 select-none font-mono text-2xl font-bold tracking-tight text-amber-200/75 blur-[4px] tabular-nums sm:text-3xl"
                    >
                      12m
                    </p>
                    <p className="mt-1.5 truncate text-[11px] text-amber-200/80">
                      Pro feature
                    </p>
                  </>
                ) : (
                  <>
                    <p
                      className={`mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums sm:text-3xl ${
                        !report.distractionTracked
                          ? "text-white/55"
                          : report.sessionDistractingSeconds === 0
                            ? "text-emerald-300"
                            : "text-rose-300"
                      }`}
                    >
                      {report.distractionTracked
                        ? formatReportDuration(report.sessionDistractingSeconds)
                        : "--"}
                    </p>
                    <p className="mt-1.5 truncate text-[11px] text-white/50">
                      {report.distractionTracked
                        ? report.sessionDistractingSeconds === 0
                          ? "Zero drift"
                          : "During timer"
                        : "Guard inactive"}
                    </p>
                  </>
                )}
              </div>

              {isPro && report.distractionTracked && (
                <div
                  className="relative flex h-13 w-13 shrink-0 items-center justify-center"
                  title={`Focus purity: ${report.focusPurityPercent}%`}
                >
                  <svg viewBox="0 0 52 52" className="h-13 w-13 -rotate-90">
                    <circle
                      cx="26"
                      cy="26"
                      r={ringRadius}
                      fill="none"
                      stroke="rgba(255,255,255,0.08)"
                      strokeWidth="4.5"
                    />
                    <circle
                      cx="26"
                      cy="26"
                      r={ringRadius}
                      fill="none"
                      stroke={report.grade.ringColor}
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={ringCircumference}
                      strokeDashoffset={ringDashOffset}
                      className="transition-all duration-700"
                    />
                  </svg>
                  <span className="absolute font-mono text-[11px] font-bold text-white tabular-nums">
                    {report.focusPurityPercent}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {(() => {
            const resolvedPauseCount =
              typeof report.pauseCount === "number"
                ? report.pauseCount
                : parsedNote.pauseCount;
            if (resolvedPauseCount === null) return null;
            const avgPauses =
              typeof report.avgPausesPerSession === "number"
                ? report.avgPausesPerSession
                : null;
            const isBetterOrEqualAvg =
              avgPauses === null
                ? resolvedPauseCount === 0
                : resolvedPauseCount <= avgPauses;
            return (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#141418] px-3.5 py-2.5 sm:px-4">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="text-sm">
                    ⏸️
                  </span>
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-wider text-white/45">
                      Timer Pauses
                    </p>
                    <p className="font-mono text-sm font-bold text-white tabular-nums">
                      {resolvedPauseCount}{" "}
                      <span className="font-sans text-xs font-normal text-white/55">
                        {resolvedPauseCount === 0
                          ? "· Uninterrupted flow"
                          : resolvedPauseCount === 1
                            ? "pause"
                            : "pauses"}
                      </span>
                    </p>
                  </div>
                </div>
                {avgPauses !== null && (
                  <span
                    className={`rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums ${
                      isBetterOrEqualAvg
                        ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-200"
                        : "border-amber-500/30 bg-amber-500/12 text-amber-200"
                    }`}
                  >
                    Avg {avgPauses.toFixed(1)} / session
                  </span>
                )}
              </div>
            );
          })()}

          {/* Daily Goal Progress Card */}
          <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#141418] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <p className="text-xs font-semibold text-white">Daily Goal</p>
                {report.goalDeltaPercent > 0 && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 tabular-nums">
                    +{report.goalDeltaPercent}% this block
                  </span>
                )}
              </div>

              <p className="font-mono text-xs text-white/75 tabular-nums">
                <span className="font-semibold text-white">
                  {formatReportDuration(report.todayStudySeconds)}
                </span>{" "}
                <span className="text-white/40">
                  / {formatReportDuration(report.dailyGoalSeconds)}
                </span>{" "}
                <span className="ml-1 font-bold text-emerald-300">
                  ({report.goalPercentAfter}%)
                </span>
              </p>
            </div>

            {/* Dual-segment bar: prior progress + session gain */}
            <div className="mt-3 flex h-2.5 w-full overflow-hidden rounded-full bg-white/[0.07]">
              {beforeWidth > 0 && (
                <div
                  className="h-full bg-white/30 transition-all duration-500"
                  style={{ width: `${beforeWidth}%` }}
                />
              )}
              {deltaWidth > 0 && (
                <div
                  className="h-full transition-all duration-700"
                  style={{
                    width: `${deltaWidth}%`,
                    backgroundColor: report.subjectColor,
                    boxShadow: `0 0 12px ${report.subjectColor}`,
                  }}
                />
              )}
            </div>

            <p className="mt-2.5 text-[11px] text-white/55">
              {report.remainingGoalSeconds === 0 ? (
                report.overGoalSeconds > 0 ? (
                  <span className="font-medium text-emerald-300">
                    Daily goal complete — +{formatReportDuration(report.overGoalSeconds)} above target today.
                  </span>
                ) : (
                  <span className="font-medium text-emerald-300">
                    Daily goal complete for today.
                  </span>
                )
              ) : (
                <>
                  <span className="font-semibold text-white/85 tabular-nums">
                    {formatReportDuration(report.remainingGoalSeconds)}
                  </span>{" "}
                  left to reach today&apos;s goal
                </>
              )}
            </p>
            {dayRangeLabel && (
              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px]">
                <span className="text-white/45">Whole Day Span</span>
                <span className="font-mono font-medium text-white/80 tabular-nums">
                  🕒 {dayRangeLabel}
                </span>
              </div>
            )}
          </div>

          {/* Distractions Breakdown / Screen Time Guard Strip */}
          <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#141418] p-3.5 sm:p-4">
            {!isPro ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <ProBadge size="xs" />
                  <p className="text-[11px] leading-relaxed text-white/65">
                    Distraction tracking &amp; Strict Blocker are available with
                    StudyTracker Pro.
                  </p>
                </div>
                <Link
                  href="/pricing"
                  onClick={onClose}
                  className="shrink-0 text-[11px] font-semibold text-amber-300 hover:text-amber-200 hover:underline"
                >
                  Unlock Pro &rarr;
                </Link>
              </div>
            ) : report.distractionTracked ? (
              report.topDistractions.length > 0 ? (
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-white/50">
                      Session Distractions
                    </p>
                    {report.todayDistractingSeconds >
                      report.sessionDistractingSeconds && (
                      <p className="text-[11px] text-white/40 tabular-nums">
                        Today total:{" "}
                        {formatReportDuration(report.todayDistractingSeconds)}
                      </p>
                    )}
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {report.topDistractions.map((item) => (
                      <span
                        key={`${item.source}-${item.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2.5 py-1 text-[11px] text-rose-200"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                        <span className="max-w-[150px] truncate font-medium">
                          {item.name}
                        </span>
                        <span className="font-mono text-rose-300/90 tabular-nums">
                          {formatReportDuration(item.seconds)}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 rounded-full bg-emerald-400" />
                    <p className="text-xs font-medium text-emerald-200">
                      Zero distractions detected while your timer ran.
                    </p>
                  </div>
                </div>
              )
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] leading-relaxed text-white/55">
                  Screen Time Guard isn&apos;t active on this device yet.
                </p>
                <Link
                  href={isNativeApp ? "/dashboard" : "/download#extension"}
                  onClick={onClose}
                  className="text-[11px] font-semibold text-emerald-300 hover:text-emerald-200 hover:underline"
                >
                  {isNativeApp ? "Enable in Dashboard" : "Get Guard"} &rarr;
                </Link>
              </div>
            )}
          </div>

          {/* Grade Coaching Line */}
          <p className="mt-3.5 text-center text-xs leading-relaxed text-white/55">
            {report.grade.summaryLine}
          </p>

          {/* Personal Records & Subject Milestones */}
          {report.personalRecords && report.personalRecords.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {report.personalRecords.map((rec, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2.5 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2 text-left"
                >
                  <span className="text-base" aria-hidden="true">
                    {rec.icon}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-amber-200">
                      {rec.title}
                    </p>
                    <p className="truncate text-[11px] text-amber-100/70">
                      {rec.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Study Place Selector (Colors Exam Calendar Glow) */}
          {(report.sessionId || userId) && (
            <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#141418] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  Where did you study?
                </p>
                <span className="text-[10px] text-white/40">
                  {isSavingLocation ? "Saving..." : "Colors calendar glow"}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {STUDY_LOCATIONS.map((loc) => {
                  const active = selectedLocation === loc.id;
                  return (
                    <button
                      key={loc.id}
                      type="button"
                      onClick={() => void handleSelectLocation(loc.id)}
                      className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold transition ${
                        active
                          ? loc.activeClass
                          : "border-white/10 bg-white/[0.03] text-white/70 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{
                          backgroundColor: loc.glowHex,
                          boxShadow: active
                            ? `0 0 8px rgba(${loc.glowRgb}, 0.9)`
                            : undefined,
                        }}
                      />
                      <span aria-hidden="true">{loc.emoji}</span>
                      <span>{loc.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 1-Tap Focus Reflection Tags */}
          {report.sessionId && (
            <div className="mt-3 rounded-2xl border border-white/[0.08] bg-[#141418] p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/55">
                  Session Tag
                </p>
                <span className="text-[10px] text-white/40">
                  {isSavingTag ? "Saving..." : "1-tap journal"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {SESSION_REFLECTION_TAGS.map((tag) => {
                  const active = selectedTags.includes(tag.id);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => void handleToggleReflectionTag(tag.id)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                        active
                          ? tag.activeClass
                          : "border-white/10 bg-white/[0.03] text-white/60 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      <span aria-hidden="true">{tag.emoji}</span>
                      <span>{tag.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Chapter Confidence Check-in (prioritizes weak chapters in syllabus) */}
          {chapterMatch && (
            <div className="mt-3 rounded-2xl border border-violet-400/20 bg-violet-500/[0.06] p-3 sm:px-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-200/90">
                    🧠 Chapter Confidence Check-in
                  </p>
                  <p className="mt-0.5 truncate text-[11px] text-white/65">
                    {ratedConfidence
                      ? `✓ Rated "${chapterMatch.chapter.title}" as ${ratedConfidence} · review queued`
                      : chapterMatch.chapter.title}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: "hard", label: "Hard · 1d", days: 1, cls: "border-rose-400/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25" },
                      { id: "good", label: "Good · 3d", days: 3, cls: "border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25" },
                      { id: "easy", label: "Easy · 7d", days: 7, cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25" },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        triggerHaptic("success");
                        const updated = setExamChapterConfidence(
                          userId,
                          chapterMatch.examId,
                          chapterMatch.chapter.id,
                          opt.id
                        );
                        scheduleReviewItem(userId, {
                          subject: report.subject,
                          topic: chapterMatch.chapter.title,
                          intervalDays: opt.days,
                        });
                        setRatedConfidence(opt.id);
                        setScheduledReviewDays(opt.days);
                        const nextStats = getExamSyllabusStats(
                          updated[String(chapterMatch.examId)]
                        );
                        if (opt.id === "easy" && nextStats.nextChapter) {
                          setChapterMatch({
                            examId: chapterMatch.examId,
                            chapter: nextStats.nextChapter,
                          });
                        }
                      }}
                      className={`h-7 rounded-lg border px-2 text-[10px] font-semibold transition ${opt.cls} ${
                        ratedConfidence === opt.id ? "ring-1 ring-white/50" : ""
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Lightweight Spaced-Repetition Scheduler */}
          <div
            className={`mt-3 rounded-2xl border p-3 transition ${
              selectedTags.includes("tough_topic") ||
              selectedTags.includes("light_review")
                ? "border-violet-400/35 bg-violet-500/10"
                : "border-white/[0.08] bg-[#141418]"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
                  🔁 Schedule Spaced Review
                </p>
                <p className="mt-0.5 truncate text-[10px] text-white/45">
                  {scheduledReviewDays
                    ? `✓ Scheduled for ${parsedNote.cleanNote || report.subject} in ${scheduledReviewDays}d`
                    : "Bring this topic back before you forget it"}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 3, 7].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => {
                      triggerHaptic("success");
                      scheduleReviewItem(userId, {
                        subject: report.subject,
                        topic: parsedNote.cleanNote || report.subject,
                        intervalDays: days,
                      });
                      setScheduledReviewDays(days);
                    }}
                    className={`h-7 rounded-lg border px-2.5 text-[11px] font-semibold transition ${
                      scheduledReviewDays === days
                        ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                        : "border-white/12 bg-[#09090b] text-white/75 hover:border-white/30 hover:text-white"
                    }`}
                  >
                    {days}d
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Taking a Break Question & Duration Selector */}
          <div className="mt-4 rounded-2xl border border-teal-400/15 bg-[#121519] p-3.5 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-white">Taking a break?</p>
                <p className="mt-0.5 text-[11px] text-white/45">
                  Optional calm alarm reminder
                </p>
              </div>

              <div className="inline-flex rounded-xl border border-white/10 bg-black/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setTakingBreak("no")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    takingBreak === "no"
                      ? "bg-white/15 text-white"
                      : "text-white/50 hover:text-white/80"
                  }`}
                >
                  No
                </button>
                <button
                  type="button"
                  onClick={() => setTakingBreak("yes")}
                  className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                    takingBreak === "yes"
                      ? "bg-teal-400/20 text-teal-200 ring-1 ring-teal-400/40"
                      : "text-white/50 hover:text-white/80"
                  }`}
                >
                  Yes
                </button>
              </div>
            </div>

            {takingBreak === "yes" && (
              <div className="mt-3 space-y-2.5 border-t border-white/[0.07] pt-3">
                <div className="flex flex-wrap gap-1.5">
                  {BREAK_PRESET_MINUTES.map((mins) => {
                    const selected = isValidBreakTime && totalBreakMinutes === mins;
                    return (
                      <button
                        key={mins}
                        type="button"
                        onClick={() => handleSelectBreakPreset(mins)}
                        className={`rounded-lg border px-2.5 py-1 font-mono text-[11px] font-semibold transition ${
                          selected
                            ? "border-teal-400/45 bg-teal-400/20 text-teal-200"
                            : "border-white/10 bg-white/[0.03] text-white/65 hover:border-white/25 hover:text-white"
                        }`}
                      >
                        {formatBreakDurationLabel(mins)}
                      </button>
                    );
                  })}
                </div>

                <div className="rounded-xl border border-white/10 bg-black/35 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-white/70">
                      Custom time
                    </span>
                    {isValidBreakTime && (
                      <span className="rounded-full border border-teal-400/30 bg-teal-400/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-teal-200">
                        {formattedBreakLabel}
                      </span>
                    )}
                  </div>

                  <div className="mt-2.5 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/12 bg-[#16191e] px-2.5 py-1.5 focus-within:border-teal-400/60">
                      <input
                        id="break-duration-hours"
                        aria-label="Break hours"
                        type="number"
                        min={0}
                        max={24}
                        step={1}
                        inputMode="numeric"
                        placeholder="0"
                        value={breakHoursInput}
                        onChange={(e) => setBreakHoursInput(e.target.value)}
                        className="w-full bg-transparent text-center font-mono text-sm font-semibold text-white outline-none tabular-nums"
                      />
                      <label
                        htmlFor="break-duration-hours"
                        className="shrink-0 text-[11px] font-medium text-white/45"
                      >
                        hrs
                      </label>
                    </div>

                    <span
                      aria-hidden="true"
                      className="font-mono text-sm font-bold text-white/35"
                    >
                      :
                    </span>

                    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/12 bg-[#16191e] px-2.5 py-1.5 focus-within:border-teal-400/60">
                      <input
                        id="break-duration-minutes"
                        aria-label="Break minutes"
                        type="number"
                        min={0}
                        max={59}
                        step={1}
                        inputMode="numeric"
                        placeholder="0"
                        value={breakMinutesInput}
                        onChange={(e) => setBreakMinutesInput(e.target.value)}
                        className="w-full bg-transparent text-center font-mono text-sm font-semibold text-white outline-none tabular-nums"
                      />
                      <label
                        htmlFor="break-duration-minutes"
                        className="shrink-0 text-[11px] font-medium text-white/45"
                      >
                        mins
                      </label>
                    </div>
                  </div>
                </div>

                {!isValidBreakTime ? (
                  <p className="text-[11px] text-rose-300">
                    Enter at least 1 minute (0&ndash;24 hrs, 0&ndash;59 mins, max 24h).
                  </p>
                ) : (
                  <p className="text-[11px] text-teal-200/75">
                    A calm alarm will ring on the site &amp; your phone when time is up.
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Vertical 9:16 Story Share Card */}
          <button
            type="button"
            disabled={isSharingStory}
            onClick={async () => {
              if (isSharingStory) return;
              triggerHaptic("light");
              setIsSharingStory(true);
              try {
                const outcome = await shareOrDownloadStoryCard({
                  subject: report.subject,
                  subjectColor: report.subjectColor,
                  durationSeconds: report.durationSeconds,
                  modeLabel,
                  gradeCode: report.grade.code,
                  gradeLabel: report.grade.label,
                  gradeAccentColor: report.grade.accentColor,
                  focusPurityPercent: report.focusPurityPercent,
                  focusScore: report.focusScore,
                  todayStudySeconds: report.todayStudySeconds,
                  goalPercentAfter: report.goalPercentAfter,
                  sessionsTodayCount: report.sessionsTodayCount,
                  completedAtIso: report.completedAtIso,
                  startedAtIso: resolvedStartIso,
                  dayFirstStartIso: report.dayFirstStartIso,
                  dayLastFinishIso: report.dayLastFinishIso,
                  reflectionTags: selectedTags,
                  pauseCount:
                    typeof report.pauseCount === "number"
                      ? report.pauseCount
                      : parsedNote.pauseCount,
                });
                toast.success(
                  outcome === "shared"
                    ? "Story card ready!"
                    : "Story card downloaded",
                  "9:16 card saved — share it on Instagram Stories, WhatsApp, or TikTok."
                );
              } catch (err) {
                if (!(err instanceof Error && err.name === "AbortError")) {
                  toast.info(
                    "Could not create story card",
                    "Try again once the session finishes saving."
                  );
                }
              } finally {
                setIsSharingStory(false);
              }
            }}
            className="mt-3 flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-200 transition hover:border-emerald-400/50 hover:bg-emerald-500/15 disabled:opacity-50"
          >
            <span>{isSharingStory ? "Rendering 9:16 Card..." : "📸 Share Story Card (9:16)"}</span>
          </button>

          {/* Action Buttons */}
          <div className="mt-2.5 grid grid-cols-2 gap-2.5">
            <Link
              href="/dashboard"
              onClick={onClose}
              className="flex h-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] px-4 text-xs font-semibold text-white/85 transition hover:border-white/25 hover:bg-white/[0.06] sm:text-sm"
            >
              View Dashboard
            </Link>

            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={takingBreak === "yes" && !isValidBreakTime}
              className="flex h-10 items-center justify-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40 sm:text-sm"
            >
              {takingBreak === "yes"
                ? isValidBreakTime
                  ? `Start ${formattedBreakLabel} Alarm`
                  : "Set Break Time"
                : "Continue"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
