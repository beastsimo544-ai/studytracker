"use client";

import type { WeightedFocusScoreResult } from "@/lib/focus-score";
import { formatReportDuration } from "@/lib/session-report";

type TimerFocusStripProps = {
  studiedSecondsToday: number;
  breakSecondsToday: number;
  focusSummary: WeightedFocusScoreResult;
  deepFocusEnabled: boolean;
  isBreakPhase: boolean;
  compact?: boolean;
  onTakeBreak: () => void;
  onToggleDeepFocus: () => void;
};

function getScoreBadgeClasses(score: number): string {
  if (score >= 90) {
    return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200";
  }
  if (score >= 75) {
    return "border-teal-400/35 bg-teal-500/12 text-teal-200";
  }
  if (score >= 55) {
    return "border-sky-400/35 bg-sky-500/12 text-sky-200";
  }
  return "border-amber-400/35 bg-amber-500/12 text-amber-200";
}

export default function TimerFocusStrip({
  studiedSecondsToday,
  breakSecondsToday,
  focusSummary,
  deepFocusEnabled,
  isBreakPhase,
  compact = false,
  onTakeBreak,
  onToggleDeepFocus,
}: TimerFocusStripProps) {
  const hasAnyStudy = studiedSecondsToday > 0 || focusSummary.rawMinutes > 0;
  const focusScoreTooltip = hasAnyStudy
    ? `${focusSummary.label} (${focusSummary.score}%) · Block: ${focusSummary.currentBlockMinutes}m (${focusSummary.currentMultiplier}x) · Longest: ${focusSummary.longestBlockMinutes}m · Early switches: ${focusSummary.earlySwitches}`
    : "Ultradian Focus Score (0–100%): 1–20m (0.6x), 21–60m (1.0x), 61–90m+ (1.25x). Breaks after 60m have 0 penalty.";

  const containerClasses = compact
    ? "mx-auto mt-3 flex max-w-md flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b]/75 px-3 py-2 text-[11px] tabular-nums"
    : "mx-auto mt-3 flex max-w-lg flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#09090b]/60 px-3 py-2 sm:mt-3.5 sm:rounded-2xl sm:border-white/[0.08] sm:bg-[#09090b]/90 sm:px-3.5 sm:py-2.5";

  return (
    <div className={containerClasses}>
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] tabular-nums sm:gap-x-3 sm:text-xs">
        <span className="inline-flex items-center gap-1.5 text-white/70">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          Studied:{" "}
          <strong className="font-mono text-white">
            {formatReportDuration(studiedSecondsToday)}
          </strong>
        </span>

        <span className="inline-flex items-center gap-1.5 text-white/70">
          <span className="h-2 w-2 rounded-full bg-blue-400" />
          Break:{" "}
          <strong className="font-mono text-blue-300">
            {formatReportDuration(breakSecondsToday)}
          </strong>
        </span>

        <span
          title={focusScoreTooltip}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:text-[11px] ${
            hasAnyStudy
              ? getScoreBadgeClasses(focusSummary.score)
              : "border-white/10 bg-white/[0.04] text-white/55"
          }`}
        >
          <span aria-hidden="true">⚡</span>
          <span className="font-mono">
            {hasAnyStudy ? `${focusSummary.score}%` : "—"}
          </span>
          <span className="hidden sm:inline">focus</span>
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          aria-pressed={deepFocusEnabled}
          onClick={onToggleDeepFocus}
          title={
            deepFocusEnabled
              ? "Deep Focus Mode ON — blocks both Distracting and Neutral tabs (Study sites + StudyTracker stay open)"
              : "Enable Deep Focus Mode — strictly blocks Distracting and Neutral tabs across open and new tabs"
          }
          className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition sm:h-8 sm:rounded-xl sm:px-3 sm:text-xs ${
            deepFocusEnabled
              ? "border-violet-400/60 bg-violet-500/20 text-violet-200 shadow-[0_0_16px_rgba(139,92,246,0.35)] hover:bg-violet-500/30"
              : "border-white/15 bg-white/[0.04] text-white/75 hover:border-violet-400/40 hover:text-white"
          }`}
        >
          <span aria-hidden="true">{deepFocusEnabled ? "🔒" : "🛡️"}</span>
          <span>
            Deep<span className="hidden sm:inline"> Focus</span>
          </span>
          {deepFocusEnabled && (
            <span className="h-1.5 w-1.5 rounded-full bg-violet-300" />
          )}
        </button>

        {!isBreakPhase && (
          <button
            type="button"
            onClick={onTakeBreak}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 text-[11px] font-medium text-blue-200 transition hover:bg-blue-500/20 sm:h-8 sm:rounded-xl sm:border-blue-400/35 sm:px-3 sm:text-xs sm:font-semibold"
          >
            <span aria-hidden="true">☕</span>
            <span>
              <span className="hidden sm:inline">Take a </span>Break
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
