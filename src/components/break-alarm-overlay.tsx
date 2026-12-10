"use client";

import { useEffect, useState } from "react";
import { formatBreakDurationLabel } from "@/lib/notifications";

export type BreakAlarmState = {
  id: string;
  subject: string;
  subjectColor: string;
  durationMinutes: number;
  startedAtMs: number;
  endTimestampMs: number;
  status: "counting" | "ringing";
};

function formatCountdown(totalSeconds: number) {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;

  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function BreakCountdownPill({
  alarm,
  remainingSeconds,
  onCancel,
}: {
  alarm: BreakAlarmState;
  remainingSeconds?: number;
  onCancel: () => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const sync = () => setNowMs(Date.now());
    const interval = window.setInterval(sync, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        sync();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [alarm.endTimestampMs]);

  const effectiveRemainingSeconds =
    typeof remainingSeconds === "number"
      ? remainingSeconds
      : Math.max(0, Math.ceil((alarm.endTimestampMs - nowMs) / 1000));

  return (
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] left-4 z-[55] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-teal-400/25 bg-[#111114]/95 py-1.5 pr-2 pl-3 shadow-[0_14px_40px_-10px_rgba(0,0,0,0.85)] backdrop-blur-md md:bottom-6 md:left-6">
      <span className="relative flex h-2 w-2 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-teal-400" />
      </span>

      <div className="flex min-w-0 items-center gap-1.5 text-xs">
        <span className="font-medium text-teal-200/90">Break</span>
        <span aria-hidden="true" className="text-white/30">
          &middot;
        </span>
        <span className="font-mono font-semibold text-white tabular-nums">
          {formatCountdown(effectiveRemainingSeconds)}
        </span>
        {alarm.subject && (
          <>
            <span aria-hidden="true" className="hidden text-white/30 sm:inline">
              &middot;
            </span>
            <span className="hidden max-w-[130px] truncate text-white/60 sm:inline">
              {alarm.subject}
            </span>
          </>
        )}
      </div>

      <button
        type="button"
        onClick={onCancel}
        aria-label="Cancel break alarm"
        title="Cancel break alarm"
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-[11px] text-white/60 transition hover:bg-white/15 hover:text-white"
      >
        &times;
      </button>
    </div>
  );
}

export function BreakAlarmOverlay({
  alarm,
  audioBlocked,
  onUnlockAudio,
  onBackToTimer,
  onSnooze,
  onDismiss,
}: {
  alarm: BreakAlarmState;
  audioBlocked: boolean;
  onUnlockAudio: () => void;
  onBackToTimer: () => void;
  onSnooze: (minutes: number) => void;
  onDismiss: () => void;
}) {
  return (
    <div
      style={{ animation: "st-backdrop-in 220ms ease-out forwards" }}
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/85 p-4 backdrop-blur-lg"
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="break-alarm-title"
        style={{ animation: "st-report-in 280ms cubic-bezier(0.16, 1, 0.3, 1) forwards" }}
        className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-teal-400/20 bg-[#0d0f12] p-6 shadow-[0_32px_100px_-20px_rgba(0,0,0,0.95)]"
      >
        {/* Soft ambient teal & indigo top glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44 opacity-30"
          style={{
            background:
              "radial-gradient(ellipse at 50% 0%, rgba(45, 212, 191, 0.45), rgba(99, 102, 241, 0.2) 55%, transparent 78%)",
          }}
        />

        <div className="relative flex flex-col items-center text-center">
          {/* Calm breathing aura medallion */}
          <div className="relative mt-2 flex h-24 w-24 items-center justify-center">
            <span
              aria-hidden="true"
              style={{ animation: "st-calm-breathe 3.6s ease-in-out infinite" }}
              className="absolute inset-0 rounded-full border border-teal-400/30 bg-teal-400/10"
            />
            <span
              aria-hidden="true"
              style={{
                animation: "st-calm-breathe 3.6s ease-in-out 1.1s infinite",
              }}
              className="absolute inset-2.5 rounded-full border border-indigo-400/25 bg-indigo-400/10"
            />
            <div className="relative flex h-14 w-14 items-center justify-center rounded-full border border-teal-300/35 bg-[#121820] text-teal-200 shadow-[0_0_24px_rgba(45,212,191,0.28)]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-6 w-6"
              >
                <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
            </div>
          </div>

          <p className="mt-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-teal-300/90">
            Break Complete
          </p>

          <h2
            id="break-alarm-title"
            className="mt-1.5 text-2xl font-bold tracking-tight text-white"
          >
            Time to return to focus
          </h2>

          <p className="mt-1.5 text-xs text-white/60">
            Your {formatBreakDurationLabel(alarm.durationMinutes)} break has ended.
          </p>

          {alarm.subject && (
            <div className="mt-3 inline-flex max-w-full items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/85">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: alarm.subjectColor || "#2dd4bf",
                  boxShadow: `0 0 8px ${alarm.subjectColor || "#2dd4bf"}`,
                }}
              />
              <span className="truncate">Next up: {alarm.subject}</span>
            </div>
          )}

          {/* Calm audio status pill */}
          <div className="mt-4">
            {audioBlocked ? (
              <button
                type="button"
                onClick={onUnlockAudio}
                className="inline-flex items-center gap-2 rounded-full border border-teal-400/35 bg-teal-400/15 px-3 py-1.5 text-[11px] font-medium text-teal-200 transition hover:bg-teal-400/25"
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
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                <span>Tap to play calm alarm sound</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] text-white/55">
                <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                  <span
                    style={{ animation: "st-calm-bar 1.3s ease-in-out infinite" }}
                    className="h-2.5 w-0.5 origin-bottom rounded-full bg-teal-300/80"
                  />
                  <span
                    style={{
                      animation: "st-calm-bar 1.3s ease-in-out 0.25s infinite",
                    }}
                    className="h-3 w-0.5 origin-bottom rounded-full bg-teal-300/80"
                  />
                  <span
                    style={{
                      animation: "st-calm-bar 1.3s ease-in-out 0.5s infinite",
                    }}
                    className="h-2 w-0.5 origin-bottom rounded-full bg-teal-300/80"
                  />
                </span>
                <span>Calm alarm playing</span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="mt-6 flex w-full flex-col gap-2.5">
            <button
              type="button"
              onClick={onBackToTimer}
              className="flex h-11 w-full items-center justify-center rounded-xl bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/90"
            >
              Back to Timer
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onSnooze(5)}
                className="flex h-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-3 text-xs font-semibold text-white/85 transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                Snooze +5m
              </button>
              <button
                type="button"
                onClick={onDismiss}
                className="flex h-10 items-center justify-center rounded-xl border border-white/12 bg-transparent px-3 text-xs font-semibold text-white/65 transition hover:border-white/25 hover:bg-white/[0.04] hover:text-white"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
