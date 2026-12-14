import {
  trimStudySegmentsTail,
  type StudyTimeSegment,
} from "./session-day-split.ts";

export const CHECK_IN_PROMPT_AFTER_MS = 150 * 60 * 1000; // 2h 30m
export const AUTO_PAUSE_UNATTENDED_MS = 180 * 60 * 1000; // 3h 00m
export const LONG_SESSION_CONFIRM_SECONDS = 4 * 60 * 60; // 4h
export const MAX_SINGLE_SESSION_SECONDS = 12 * 60 * 60; // 12h
export const MAX_TRACKED_BREAK_SECONDS = 2 * 60 * 60; // 2h

export type UnattendedTimerEval =
  | {
      status: "ok";
      unattendedSeconds: number;
    }
  | {
      status: "check_in";
      unattendedSeconds: number;
      secondsUntilAutoPause: number;
    }
  | {
      status: "auto_pause";
      unattendedSeconds: number;
      autoPausedAtMs: number;
    };

export function evaluateUnattendedTimer(params: {
  timerMode: "stopwatch" | "pomodoro" | "target";
  pomodoroPhase: "focus" | "break";
  startedAt: number | null;
  lastCheckInAt: number | null;
  nowMs: number;
}): UnattendedTimerEval {
  if (params.startedAt === null || params.timerMode === "pomodoro") {
    return { status: "ok", unattendedSeconds: 0 };
  }

  const safeStarted = params.startedAt;
  const anchorMs =
    params.lastCheckInAt !== null && Number.isFinite(params.lastCheckInAt)
      ? Math.max(safeStarted, params.lastCheckInAt)
      : safeStarted;

  const unattendedMs = Math.max(0, params.nowMs - anchorMs);
  const unattendedSeconds = Math.floor(unattendedMs / 1000);

  if (unattendedMs >= AUTO_PAUSE_UNATTENDED_MS) {
    return {
      status: "auto_pause",
      unattendedSeconds,
      autoPausedAtMs: anchorMs + AUTO_PAUSE_UNATTENDED_MS,
    };
  }

  if (unattendedMs >= CHECK_IN_PROMPT_AFTER_MS) {
    return {
      status: "check_in",
      unattendedSeconds,
      secondsUntilAutoPause: Math.max(
        0,
        Math.ceil((AUTO_PAUSE_UNATTENDED_MS - unattendedMs) / 1000)
      ),
    };
  }

  return { status: "ok", unattendedSeconds };
}

export function computeTrimmedSessionState(params: {
  accumulatedMs: number;
  startedAt: number | null;
  segments: StudyTimeSegment[];
  keepSeconds: number;
  nowMs: number;
}): {
  nextAccumulatedMs: number;
  nextSeconds: number;
  nextSegments: StudyTimeSegment[];
} {
  const safeAcc = Math.max(0, params.accumulatedMs);
  const currentTotalMs =
    safeAcc +
    (params.startedAt !== null
      ? Math.max(0, params.nowMs - params.startedAt)
      : 0);

  const workingSegments: StudyTimeSegment[] = [...params.segments];
  if (params.startedAt !== null && params.nowMs > params.startedAt) {
    workingSegments.push({ startMs: params.startedAt, endMs: params.nowMs });
  }

  const maxAllowedMs = MAX_SINGLE_SESSION_SECONDS * 1000;
  const requestedMs = Math.max(
    currentTotalMs < 60_000 ? 1000 : 60_000,
    Math.min(maxAllowedMs, Math.round(params.keepSeconds) * 1000)
  );
  const targetMs = Math.min(currentTotalMs, requestedMs, maxAllowedMs);

  const totalSegMs = workingSegments.reduce(
    (sum, seg) => sum + Math.max(0, seg.endMs - seg.startMs),
    0
  );
  const trimTailMs = Math.max(0, totalSegMs - targetMs);
  const nextSegments =
    trimTailMs > 0
      ? trimStudySegmentsTail(workingSegments, trimTailMs)
      : workingSegments;

  return {
    nextAccumulatedMs: targetMs,
    nextSeconds: Math.floor(targetMs / 1000),
    nextSegments,
  };
}

export function clampTrackedBreakSeconds(elapsedSeconds: number): {
  clampedSeconds: number;
  wasCapped: boolean;
} {
  const safe = Math.max(0, Math.floor(elapsedSeconds));
  return {
    clampedSeconds: Math.min(safe, MAX_TRACKED_BREAK_SECONDS),
    wasCapped: safe > MAX_TRACKED_BREAK_SECONDS,
  };
}
