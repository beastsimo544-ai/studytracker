"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  formatTabClock,
  setLiveTabFavicon,
} from "@/lib/live-tab-indicator";

type StoredTimerPayload = {
  timerMode?: "stopwatch" | "pomodoro" | "target";
  pomodoroPhase?: "focus" | "break";
  focusMinutes?: number;
  breakMinutes?: number;
  targetMinutes?: number;
  accumulatedMs?: number;
  startedAt?: number | null;
  selectedSubject?: string | null;
};

import { STUDY_TIMER_UPDATED_EVENT } from "@/lib/ui-events";

export { STUDY_TIMER_UPDATED_EVENT };

function readTargetDirection(): "count_up" | "count_down" {
  if (typeof window === "undefined") return "count_down";
  try {
    const raw = window.localStorage.getItem("studytracker_timer_direction_v1");
    if (!raw) return "count_down";
    const parsed = JSON.parse(raw) as { target?: string };
    return parsed?.target === "count_up" ? "count_up" : "count_down";
  } catch {
    return "count_down";
  }
}

function readStoredTimer(): StoredTimerPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem("studyTimer");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTimerPayload;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export default function FloatingMiniTimer() {
  const pathname = usePathname();
  const normalizedPath =
    pathname && pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  const isOnTimerPage = normalizedPath === "/timer";

  const [timerState, setTimerState] = useState<StoredTimerPayload | null>(() =>
    readStoredTimer()
  );
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const sync = () => {
      setTimerState(readStoredTimer());
      setNowMs(Date.now());
    };

    const handleStorage = (event: StorageEvent) => {
      if (!event.key || event.key === "studyTimer") {
        sync();
      }
    };

    window.addEventListener(STUDY_TIMER_UPDATED_EVENT, sync);
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener(STUDY_TIMER_UPDATED_EVENT, sync);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const hasProgress = Boolean(
    timerState &&
      (timerState.startedAt !== null && timerState.startedAt !== undefined
        ? true
        : (timerState.accumulatedMs || 0) > 0)
  );
  const isRunning = Boolean(
    timerState && timerState.startedAt !== null && timerState.startedAt !== undefined
  );
  const showWidget = !isOnTimerPage && hasProgress;

  useEffect(() => {
    if (!showWidget || !isRunning) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        setNowMs(Date.now());
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [showWidget, isRunning]);

  const elapsedSeconds = timerState
    ? Math.floor(
        ((timerState.accumulatedMs || 0) +
          (typeof timerState.startedAt === "number"
            ? Math.max(0, nowMs - timerState.startedAt)
            : 0)) /
          1000
      )
    : 0;

  const isBreakPhase =
    timerState?.timerMode === "pomodoro" && timerState?.pomodoroPhase === "break";
  const targetDirection = readTargetDirection();
  const targetSeconds =
    timerState?.timerMode === "pomodoro"
      ? (isBreakPhase
          ? timerState.breakMinutes || 5
          : timerState.focusMinutes || 25) * 60
      : timerState?.timerMode === "target"
        ? (timerState.targetMinutes || 60) * 60
        : 0;
  const isPomodoroOvertime =
    timerState?.timerMode === "pomodoro" &&
    !isBreakPhase &&
    targetSeconds > 0 &&
    elapsedSeconds >= targetSeconds;
  const pomodoroOvertimeSeconds = isPomodoroOvertime
    ? elapsedSeconds - targetSeconds
    : 0;
  const displaySeconds =
    timerState?.timerMode === "pomodoro"
      ? isBreakPhase
        ? Math.max(0, targetSeconds - elapsedSeconds)
        : isPomodoroOvertime
          ? pomodoroOvertimeSeconds
          : Math.max(0, targetSeconds - elapsedSeconds)
      : timerState?.timerMode === "target"
        ? targetDirection === "count_up"
          ? elapsedSeconds
          : Math.max(0, targetSeconds - elapsedSeconds)
        : elapsedSeconds;

  const subjectLabel = isBreakPhase
    ? "Break"
    : timerState?.selectedSubject || "Study";

  useEffect(() => {
    if (isOnTimerPage) return;
    if (!hasProgress) {
      document.title = "StudyTracker";
      setLiveTabFavicon("idle");
      return;
    }

    const clock = isPomodoroOvertime
      ? `+${formatTabClock(displaySeconds)}`
      : formatTabClock(displaySeconds);
    if (isRunning) {
      document.title = `${clock} - ${subjectLabel}`;
      setLiveTabFavicon(isBreakPhase ? "break" : "studying");
    } else {
      document.title = `${clock} - Paused`;
      setLiveTabFavicon("paused");
    }
  }, [
    isOnTimerPage,
    hasProgress,
    isRunning,
    isBreakPhase,
    isPomodoroOvertime,
    displaySeconds,
    subjectLabel,
  ]);

  if (!showWidget) return null;

  return (
    <Link
      href="/timer"
      className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-[54] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-full border border-emerald-400/25 bg-[#111114]/95 py-1.5 pl-3 pr-3.5 shadow-[0_14px_40px_-10px_rgba(0,0,0,0.85)] backdrop-blur-md transition hover:border-emerald-400/45 md:bottom-6 md:right-6"
    >
      <span className="relative flex h-2 w-2 shrink-0">
        {isRunning && (
          <span
            className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${
              isBreakPhase ? "bg-teal-400" : "bg-emerald-400"
            }`}
          />
        )}
        <span
          className={`relative inline-flex h-2 w-2 rounded-full ${
            !isRunning
              ? "bg-amber-400"
              : isBreakPhase
                ? "bg-teal-400"
                : "bg-emerald-400"
          }`}
        />
      </span>

      <span className="max-w-[110px] truncate text-xs font-medium text-white/80">
        {subjectLabel}
      </span>

      <span
        className={`font-mono text-xs font-semibold tabular-nums ${
          isPomodoroOvertime ? "text-emerald-300" : "text-white"
        }`}
      >
        {isPomodoroOvertime
          ? `+${formatTabClock(displaySeconds)}`
          : formatTabClock(displaySeconds)}
      </span>

      <span className="text-[11px] font-semibold text-emerald-300">
        {isRunning ? "→" : "Paused"}
      </span>
    </Link>
  );
}
