"use client";

import { memo, useState } from "react";
import type { DeepWorkInsights } from "@/lib/deep-work-insights";

function formatShortHours(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${mins}m`;
}

const DeepWorkInsightsCard = memo(function DeepWorkInsightsCard({
  insights,
}: {
  insights: DeepWorkInsights;
}) {
  const [collapsed, setCollapsed] = useState(false);

  if (insights.sessionCount < 2) {
    return null;
  }

  const ratioToneClass =
    insights.studyBreakRatio?.status === "balanced"
      ? "border-emerald-500/25 bg-emerald-500/[0.06]"
      : insights.studyBreakRatio?.status === "heavy_breaks"
        ? "border-sky-500/25 bg-sky-500/[0.06]"
        : insights.studyBreakRatio
          ? "border-amber-500/25 bg-amber-500/[0.06]"
          : "border-white/[0.08] bg-[#09090b]";

  const ratioTextClass =
    insights.studyBreakRatio?.status === "balanced"
      ? "text-emerald-300"
      : insights.studyBreakRatio?.status === "heavy_breaks"
        ? "text-sky-200"
        : insights.studyBreakRatio
          ? "text-amber-200"
          : "text-white/60";

  return (
    <section className="st-cv-section st-glass-card mt-4 rounded-2xl border p-3.5 sm:mt-5 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className="text-sm">
            🧠
          </span>
          <div>
            <h2 className="text-sm font-semibold text-white sm:text-base">
              Deep Work Insights
            </h2>
            <p className="text-[11px] text-white/45 tabular-nums">
              Based on {insights.sessionCount} sessions · Overall focus{" "}
              <span className="text-white/75">{insights.overallAvgFocusScore}/100</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="rounded-lg border border-white/[0.08] bg-[#09090b]/80 px-2.5 py-1 text-[11px] font-medium text-white/60 transition hover:border-white/25 hover:text-white"
        >
          {collapsed ? "Show" : "Hide"}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-3 grid grid-cols-1 gap-2 sm:mt-3.5 sm:grid-cols-2 lg:grid-cols-4 sm:gap-2.5">
          {/* Peak Focus Window */}
          <div className="rounded-xl border border-white/[0.06] bg-[#09090b]/80 p-3 sm:p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
              ☀️ Peak Focus Window
            </p>
            {insights.peakWindow ? (
              <>
                <p className="mt-1 text-sm font-bold text-white tabular-nums">
                  {insights.peakWindow.label}{" "}
                  <span className="text-xs font-medium text-white/55">
                    ({insights.peakWindow.rangeLabel})
                  </span>
                </p>
                <p className="mt-1 text-[11px] text-emerald-300/90 tabular-nums">
                  Avg focus {insights.peakWindow.avgFocusScore}/100 ·{" "}
                  {formatShortHours(insights.peakWindow.totalSeconds)} logged
                  {insights.weakestWindow
                    ? ` (vs ${insights.weakestWindow.avgFocusScore}/100 ${insights.weakestWindow.label.toLowerCase()})`
                    : ""}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-white/45">
                Log a few more sessions to spot your peak window.
              </p>
            )}
          </div>

          {/* Ideal Session Length */}
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
              ⏱️ Ideal Session Block
            </p>
            {insights.idealLength ? (
              <>
                <p className="mt-1 text-sm font-bold text-white tabular-nums">
                  {insights.idealLength.label}
                </p>
                <p className="mt-1 text-[11px] text-sky-300/90 tabular-nums">
                  {insights.idealLength.avgFocusScore}/100 avg focus ·{" "}
                  {insights.idealLength.sessionCount}{" "}
                  {insights.idealLength.sessionCount === 1
                    ? "session"
                    : "sessions"}
                </p>
              </>
            ) : (
              <p className="mt-1 text-xs text-white/45">
                Complete sessions of varied lengths to compare.
              </p>
            )}
          </div>

          {/* Study : Break Ratio */}
          <div className={`rounded-xl border p-3.5 ${ratioToneClass}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
              ☕ 14-Day Study : Break Ratio
            </p>
            {insights.studyBreakRatio ? (
              <>
                <p className={`mt-1 text-sm font-bold tabular-nums ${ratioTextClass}`}>
                  {insights.studyBreakRatio.label}
                </p>
                <p className="mt-1 text-[11px] text-white/50 tabular-nums">
                  {formatShortHours(insights.studyBreakRatio.totalStudySeconds)}{" "}
                  study ·{" "}
                  {formatShortHours(insights.studyBreakRatio.totalBreakSeconds)}{" "}
                  breaks
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm font-semibold text-white/70">
                  No recent break ratio yet
                </p>
                <p className="mt-1 text-[11px] text-white/45">
                  Use &ldquo;Take a Break&rdquo; on Timer to track recovery balance.
                </p>
              </>
            )}
          </div>

          {/* Avg Timer Pauses */}
          <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-white/45">
              ⏸️ Avg Pauses / Session
            </p>
            {insights.pauseStats ? (
              <>
                <p
                  className={`mt-1 text-sm font-bold tabular-nums ${
                    insights.pauseStats.avgPausesPerSession <= 1
                      ? "text-emerald-300"
                      : insights.pauseStats.avgPausesPerSession <= 2.5
                        ? "text-white"
                        : "text-amber-300"
                  }`}
                >
                  {insights.pauseStats.avgPausesPerSession.toFixed(1)} / session
                </p>
                <p className="mt-1 text-[11px] text-white/50 tabular-nums">
                  {insights.pauseStats.zeroPausePercent}% uninterrupted ·{" "}
                  {insights.pauseStats.trackedSessions} tracked
                </p>
              </>
            ) : (
              <>
                <p className="mt-1 text-sm font-semibold text-white/70">
                  No pause data yet
                </p>
                <p className="mt-1 text-[11px] text-white/45">
                  Finish a timed session to track pause habits.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
});

export default DeepWorkInsightsCard;
