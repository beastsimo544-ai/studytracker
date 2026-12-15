export type CachedStudySession = {
  id: number;
  subject: string;
  duration: number;
  created_at: string;
  note?: string | null;
};

export const DEFAULT_FULL_RESYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_DELTA_OVERLAP_MS = 60 * 1000;

function toTimeMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function compareSessionsDesc(
  a: CachedStudySession,
  b: CachedStudySession
): number {
  const diff = toTimeMs(b.created_at) - toTimeMs(a.created_at);
  if (diff !== 0) return diff;
  return (Number(b.id) || 0) - (Number(a.id) || 0);
}

export function mergeDeltaSessions(
  existing: ReadonlyArray<CachedStudySession>,
  delta: ReadonlyArray<CachedStudySession>,
  maxItems = 2500
): CachedStudySession[] {
  const cap = Math.max(1, Math.floor(maxItems));
  const byId = new Map<number, CachedStudySession>();

  for (const item of existing) {
    if (item && Number.isFinite(item.id)) {
      byId.set(item.id, item);
    }
  }
  for (const item of delta) {
    if (item && Number.isFinite(item.id)) {
      byId.set(item.id, item);
    }
  }

  return Array.from(byId.values()).sort(compareSessionsDesc).slice(0, cap);
}

export function getDeltaCursorIso(
  sessions: ReadonlyArray<{ created_at: string }>,
  overlapMs = DEFAULT_DELTA_OVERLAP_MS
): string | null {
  let maxMs = 0;
  for (const item of sessions) {
    if (!item || typeof item.created_at !== "string") continue;
    const ms = Date.parse(item.created_at);
    if (Number.isFinite(ms) && ms > maxMs) {
      maxMs = ms;
    }
  }
  if (maxMs <= 0) return null;
  const safeOverlap = Math.max(0, Number(overlapMs) || 0);
  return new Date(Math.max(0, maxMs - safeOverlap)).toISOString();
}

export function shouldRunFullResync(
  lastFullSyncAt: number | null | undefined,
  nowMs: number,
  intervalMs = DEFAULT_FULL_RESYNC_INTERVAL_MS
): boolean {
  if (!lastFullSyncAt || !Number.isFinite(lastFullSyncAt) || lastFullSyncAt <= 0) {
    return true;
  }
  return nowMs - lastFullSyncAt >= intervalMs;
}

export function applyLocalSessionUpsert(
  sessions: ReadonlyArray<CachedStudySession>,
  incoming: CachedStudySession,
  maxItems = 2500
): CachedStudySession[] {
  return mergeDeltaSessions(sessions, [incoming], maxItems);
}

export function applyLocalSessionDelete(
  sessions: ReadonlyArray<CachedStudySession>,
  sessionId: number
): CachedStudySession[] {
  return sessions.filter((s) => s.id !== sessionId);
}
