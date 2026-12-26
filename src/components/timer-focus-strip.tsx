"use client";

import { memo, useEffect, useRef, useState } from "react";
import {
  EARLY_SWITCH_PENALTY_POINTS,
  MAX_EARLY_SWITCH_PENALTY_POINTS,
  type WeightedFocusScoreResult,
} from "@/lib/focus-score";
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
    return "border-emerald-400/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25";
  }
  if (score >= 75) {
    return "border-teal-400/35 bg-teal-500/12 text-teal-200 hover:bg-teal-500/22";
  }
  if (score >= 55) {
    return "border-sky-400/35 bg-sky-500/12 text-sky-200 hover:bg-sky-500/22";
  }
  return "border-amber-400/35 bg-amber-500/12 text-amber-200 hover:bg-amber-500/22";
}

function TimerFocusStrip({
  studiedSecondsToday,
  breakSecondsToday,
  focusSummary,
  deepFocusEnabled,
  isBreakPhase,
  compact = false,
  onTakeBreak,
  onToggleDeepFocus,
}: TimerFocusStripProps) {
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!breakdownOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node)
      ) {
        setBreakdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setBreakdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [breakdownOpen]);

  const hasAnyStudy = studiedSecondsToday > 0 || focusSummary.rawMinutes > 0;
  const blockProgressPct = Math.min(
    100,
    Math.round((focusSummary.currentBlockMinutes / 90) * 100)
  );
  const minutesToDeepFlow = Math.max(0, 60 - focusSummary.currentBlockMinutes);
  const minutesToActive = Math.max(0, 20 - focusSummary.currentBlockMinutes);
  const penaltyCapped =
    focusSummary.earlySwitches * EARLY_SWITCH_PENALTY_POINTS >
    MAX_EARLY_SWITCH_PENALTY_POINTS;

  const tipText = !hasAnyStudy
    ? "Start studying to build your 90-minute ultradian block (0.6× → 1.0× → 1.25×)."
    : focusSummary.currentBlockMinutes >= 60
      ? "You're in 1.25× Deep Flow! Breaks taken now carry 0% switch penalty."
      : focusSummary.currentBlockMinutes >= 20
        ? `Stay uninterrupted for ${minutesToDeepFlow}m more to reach 1.25× Deep Flow.`
        : `Stay uninterrupted for ${minutesToActive}m more to unlock 1.0× Active Focus.`;

  const containerClasses = compact
    ? "relative mx-auto mt-3 flex max-w-md flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#09090b]/75 px-3 py-2 text-[11px] tabular-nums"
    : "relative mx-auto mt-3 flex max-w-lg flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#09090b]/60 px-3 py-2 sm:mt-3.5 sm:rounded-2xl sm:border-white/[0.08] sm:bg-[#09090b]/90 sm:px-3.5 sm:py-2.5";

  return (
    <div ref={popoverRef} className={containerClasses}>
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

        <button
          type="button"
          onClick={() => setBreakdownOpen((prev) => !prev)}
          aria-expanded={breakdownOpen}
          title="Click to inspect Focus Score breakdown"
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold transition sm:text-[11px] ${
            hasAnyStudy
              ? getScoreBadgeClasses(focusSummary.score)
              : "border-white/10 bg-white/[0.04] text-white/55 hover:border-white/20 hover:text-white/80"
          }`}
        >
          <span aria-hidden="true">⚡</span>
          <span className="font-mono">
            {hasAnyStudy ? `${focusSummary.score}%` : "—"}
          </span>
          <span className="hidden sm:inline">focus</span>
          <span
            aria-hidden="true"
            className={`text-[9px] leading-none opacity-70 transition-transform ${
              breakdownOpen ? "rotate-180" : ""
            }`}
          >
            ▾
          </span>
        </button>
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

      {breakdownOpen && (
        <div
          role="dialog"
          aria-label="Focus Score breakdown"
          className="absolute bottom-full left-1/2 z-40 mb-2 w-[min(320px,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-white/15 bg-[#111114]/98 p-4 text-left text-xs text-white shadow-2xl backdrop-blur-md sm:left-0 sm:translate-x-0"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
                Focus Score Breakdown
              </p>
              <p className="mt-0.5 flex items-baseline gap-1.5">
                <span className="font-mono text-xl font-bold text-white tabular-nums">
                  {hasAnyStudy ? `${focusSummary.score}%` : "—"}
                </span>
                <span className="text-xs font-semibold text-emerald-300">
                  {focusSummary.label}
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBreakdownOpen(false)}
              aria-label="Close focus breakdown"
              className="flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-white/50 hover:text-white"
            >
              ×
            </button>
          </div>

          <div className="mt-3">
            <div className="flex items-center justify-between text-[10px] text-white/55">
              <span>
                Block: <strong className="text-white">{focusSummary.currentBlockMinutes}m</strong> / 90m
              </span>
              <span className="font-semibold text-violet-200">
                {focusSummary.currentMultiplier}× multiplier
              </span>
            </div>
            <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-sky-400 to-emerald-400 transition-all duration-300"
                style={{ width: `${blockProgressPct}%` }}
              />
              <span
                className="absolute top-0 h-full w-px bg-black/60"
                style={{ left: "22.2%" }}
                title="20m — Active Focus (1.0x)"
              />
              <span
                className="absolute top-0 h-full w-px bg-black/60"
                style={{ left: "66.6%" }}
                title="60m — Deep Flow (1.25x)"
              />
            </div>
            <div className="mt-1 flex justify-between text-[9px] text-white/40">
              <span>0–20m (0.6×)</span>
              <span>21–60m (1.0×)</span>
              <span>61–90m+ (1.25×)</span>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5">
              <p className="text-[10px] text-white/45">Longest block</p>
              <p className="font-mono font-semibold text-white">
                {focusSummary.longestBlockMinutes}m
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5">
              <p className="text-[10px] text-white/45">Weighted / raw</p>
              <p className="font-mono font-semibold text-white">
                {focusSummary.weightedMinutes}m / {focusSummary.rawMinutes}m
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5">
              <p className="text-[10px] text-white/45">Early switches</p>
              <p
                className={`font-mono font-semibold ${
                  focusSummary.earlySwitches > 0
                    ? "text-amber-300"
                    : "text-emerald-300"
                }`}
              >
                {focusSummary.earlySwitches} (-{focusSummary.penaltyPoints}%
                {penaltyCapped ? " cap" : ""})
              </p>
            </div>
            <div className="rounded-lg border border-white/[0.07] bg-white/[0.03] px-2.5 py-1.5">
              <p className="text-[10px] text-white/45">Planned breaks</p>
              <p className="font-mono font-semibold text-teal-300">
                {focusSummary.plannedBreaks} (0% pen.)
              </p>
            </div>
          </div>

          <p className="mt-2.5 rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] leading-snug text-emerald-100/90">
            💡 {tipText}
          </p>
          {focusSummary.earlySwitches > 0 && (
            <p className="mt-1.5 text-[10px] leading-snug text-white/45">
              Penalty capped at -{MAX_EARLY_SWITCH_PENALTY_POINTS}%. Toggle{" "}
              <strong className="text-white/75">Allow Music Tabs</strong> in the
              extension so Spotify/YouTube Music don&apos;t count as switches.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default memo(TimerFocusStrip);
