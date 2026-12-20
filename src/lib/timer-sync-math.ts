export type SyncedTimerMode = "stopwatch" | "pomodoro" | "target";
export type SyncedPomodoroPhase = "focus" | "break";
export type SyncedTimerStatus = "running" | "paused" | "idle";
export type SyncedIdleReason = "finished" | "reset" | null;
export type SyncedTimerPreset = "25-5" | "50-10" | "custom";

export type SyncedTimerSegment = {
  startMs: number;
  endMs: number;
};

export type SyncedTimerState = {
  v: 1;
  deviceId: string;
  updatedAtMs: number;
  status: SyncedTimerStatus;
  timerMode: SyncedTimerMode;
  pomodoroPhase: SyncedPomodoroPhase;
  focusMinutes: number;
  breakMinutes: number;
  targetMinutes: number;
  preset: SyncedTimerPreset;
  completedPomodoros: number;
  selectedSubject: string;
  sessionIntention: string;
  accumulatedMs: number;
  startedAt: number | null;
  sessionStartedAt: number | null;
  studySegments: SyncedTimerSegment[];
  pauseCount: number;
  activeBreakStartedAtMs: number | null;
  activeBreakAutoResume: boolean;
  idleReason: SyncedIdleReason;
  lastFinishedAtMs: number | null;
};

export type LocalStudyTimerPayload = {
  timerMode: SyncedTimerMode;
  pomodoroPhase: SyncedPomodoroPhase;
  focusMinutes: number;
  breakMinutes: number;
  targetMinutes: number;
  sessionIntention: string;
  preset: SyncedTimerPreset;
  completedPomodoros: number;
  accumulatedMs: number;
  startedAt: number | null;
  lastCheckInAt: number | null;
  sessionStartedAt: number | null;
  studySegments: SyncedTimerSegment[];
  pauseCount: number;
  isRunning: boolean;
  seconds: number;
  selectedSubject: string;
};

export const MAX_SYNCED_RUNNING_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_LEGACY_LIVE_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const MAX_SEGMENTS = 120;

function clampInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(num)));
}

function sanitizeNullableTimestamp(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
}

function sanitizeSegments(raw: unknown): SyncedTimerSegment[] {
  if (!Array.isArray(raw)) return [];
  const out: SyncedTimerSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const startMs = Number((item as { startMs?: unknown }).startMs);
    const endMs = Number((item as { endMs?: unknown }).endMs);
    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      startMs <= 0 ||
      endMs <= startMs
    ) {
      continue;
    }
    out.push({ startMs: Math.floor(startMs), endMs: Math.floor(endMs) });
  }
  return out.slice(-MAX_SEGMENTS);
}

export function parseSyncedTimerState(raw: unknown): SyncedTimerState | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const deviceId =
    typeof obj.deviceId === "string" ? obj.deviceId.trim().slice(0, 80) : "";
  const updatedAtMs = Number(obj.updatedAtMs);
  if (!deviceId || !Number.isFinite(updatedAtMs) || updatedAtMs <= 0) {
    return null;
  }

  const rawStatus = obj.status;
  const status: SyncedTimerStatus =
    rawStatus === "running" || rawStatus === "paused" || rawStatus === "idle"
      ? rawStatus
      : "idle";

  const rawMode = obj.timerMode;
  const timerMode: SyncedTimerMode =
    rawMode === "pomodoro" || rawMode === "stopwatch" || rawMode === "target"
      ? rawMode
      : "stopwatch";

  const pomodoroPhase: SyncedPomodoroPhase =
    obj.pomodoroPhase === "break" ? "break" : "focus";

  const preset: SyncedTimerPreset =
    obj.preset === "25-5" || obj.preset === "50-10" || obj.preset === "custom"
      ? obj.preset
      : "25-5";

  const idleReason: SyncedIdleReason =
    obj.idleReason === "finished" || obj.idleReason === "reset"
      ? obj.idleReason
      : null;

  const startedAt =
    status === "running" ? sanitizeNullableTimestamp(obj.startedAt) : null;
  const effectiveStatus: SyncedTimerStatus =
    status === "running" && startedAt === null ? "paused" : status;

  return {
    v: 1,
    deviceId,
    updatedAtMs: Math.floor(updatedAtMs),
    status: effectiveStatus,
    timerMode,
    pomodoroPhase,
    focusMinutes: clampInt(obj.focusMinutes, 1, 240, 25),
    breakMinutes: clampInt(obj.breakMinutes, 1, 120, 5),
    targetMinutes: clampInt(obj.targetMinutes, 5, 360, 60),
    preset,
    completedPomodoros: clampInt(obj.completedPomodoros, 0, 999, 0),
    selectedSubject:
      typeof obj.selectedSubject === "string"
        ? obj.selectedSubject.trim().slice(0, 80)
        : "",
    sessionIntention:
      typeof obj.sessionIntention === "string"
        ? obj.sessionIntention.slice(0, 120)
        : "",
    accumulatedMs: clampInt(obj.accumulatedMs, 0, 24 * 60 * 60 * 1000, 0),
    startedAt,
    sessionStartedAt: sanitizeNullableTimestamp(obj.sessionStartedAt),
    studySegments: sanitizeSegments(obj.studySegments),
    pauseCount: clampInt(obj.pauseCount, 0, 999, 0),
    activeBreakStartedAtMs: sanitizeNullableTimestamp(
      obj.activeBreakStartedAtMs
    ),
    activeBreakAutoResume: Boolean(obj.activeBreakAutoResume),
    idleReason,
    lastFinishedAtMs: sanitizeNullableTimestamp(obj.lastFinishedAtMs),
  };
}

export function shouldApplyRemoteTimerState(input: {
  remote: SyncedTimerState | null;
  localDeviceId: string;
  lastAppliedUpdatedAtMs: number;
  nowMs: number;
}): boolean {
  const { remote, localDeviceId, lastAppliedUpdatedAtMs, nowMs } = input;
  if (!remote) return false;
  if (remote.deviceId === localDeviceId) return false;
  if (remote.updatedAtMs <= lastAppliedUpdatedAtMs) return false;
  if (remote.status === "running") {
    if (remote.startedAt === null) return false;
    if (nowMs - remote.startedAt > MAX_SYNCED_RUNNING_AGE_MS) return false;
    if (remote.startedAt - nowMs > MAX_FUTURE_SKEW_MS) return false;
  }
  return true;
}

export function buildLocalStudyTimerPayloadFromSynced(
  state: SyncedTimerState,
  nowMs: number = Date.now()
): LocalStudyTimerPayload | null {
  if (state.status === "idle") return null;

  const isRunning = state.status === "running" && state.startedAt !== null;
  const elapsedMs =
    state.accumulatedMs +
    (isRunning && state.startedAt !== null
      ? Math.max(0, nowMs - state.startedAt)
      : 0);

  return {
    timerMode: state.timerMode,
    pomodoroPhase: state.pomodoroPhase,
    focusMinutes: state.focusMinutes,
    breakMinutes: state.breakMinutes,
    targetMinutes: state.targetMinutes,
    sessionIntention: state.sessionIntention,
    preset: state.preset,
    completedPomodoros: state.completedPomodoros,
    accumulatedMs: state.accumulatedMs,
    startedAt: isRunning ? state.startedAt : null,
    lastCheckInAt: isRunning ? state.startedAt : null,
    sessionStartedAt: state.sessionStartedAt,
    studySegments: state.studySegments,
    pauseCount: state.pauseCount,
    isRunning,
    seconds: Math.max(0, Math.floor(elapsedMs / 1000)),
    selectedSubject: state.selectedSubject,
  };
}

export function synthesizeSyncedTimerFromLegacyLiveStatus(input: {
  studyingSubject: string | null | undefined;
  studyingStartedAtIso: string | null | undefined;
  nowMs: number;
}): SyncedTimerState | null {
  const subject = (input.studyingSubject || "").trim();
  const startedIso = (input.studyingStartedAtIso || "").trim();
  if (!subject || !startedIso) return null;
  if (subject.toLowerCase().startsWith("__break__")) return null;

  const startedMs = new Date(startedIso).getTime();
  if (!Number.isFinite(startedMs)) return null;

  const ageMs = input.nowMs - startedMs;
  if (ageMs < -MAX_FUTURE_SKEW_MS || ageMs > MAX_LEGACY_LIVE_AGE_MS) {
    return null;
  }

  return {
    v: 1,
    deviceId: "legacy_live",
    updatedAtMs: Math.floor(startedMs),
    status: "running",
    timerMode: "stopwatch",
    pomodoroPhase: "focus",
    focusMinutes: 25,
    breakMinutes: 5,
    targetMinutes: 60,
    preset: "25-5",
    completedPomodoros: 0,
    selectedSubject: subject.slice(0, 80),
    sessionIntention: "",
    accumulatedMs: 0,
    startedAt: Math.floor(startedMs),
    sessionStartedAt: Math.floor(startedMs),
    studySegments: [],
    pauseCount: 0,
    activeBreakStartedAtMs: null,
    activeBreakAutoResume: false,
    idleReason: null,
    lastFinishedAtMs: null,
  };
}
