import {
  applyLocalSessionDelete,
  applyLocalSessionUpsert,
  getDeltaCursorIso,
  mergeDeltaSessions,
  shouldRunFullResync,
  type CachedStudySession,
} from "@/lib/session-cache-math";
import { fetchAllUserStudySessions } from "@/lib/sessions-loader";
import { subjectsMatch } from "@/lib/subject-matching";
import { supabase } from "@/lib/supabase";

const SESSIONS_STORE_PREFIX = "studytracker_sessions_store_v1_";
const SUBJECTS_STORE_PREFIX = "studytracker_subjects_store_v1_";
const DASHBOARD_META_PREFIX = "studytracker_dashboard_meta_v1_";
const MAX_LOCAL_STORED_SESSIONS = 1500;

export type StoredSessionsPayload = {
  sessions: CachedStudySession[];
  lastDeltaSyncAt: number;
  lastFullSyncAt: number;
};

export type CachedSubjectItem = {
  name: string;
  color?: string | null;
};

export type CachedExamItem = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

export type CachedDashboardMeta = {
  dailyGoalMinutes?: number;
  username?: string | null;
  exams?: CachedExamItem[];
  syncedAt: number;
};

function sessionsKey(userId: string): string {
  return `${SESSIONS_STORE_PREFIX}${userId}`;
}

function subjectsKey(userId: string): string {
  return `${SUBJECTS_STORE_PREFIX}${userId}`;
}

function dashboardMetaKey(userId: string): string {
  return `${DASHBOARD_META_PREFIX}${userId}`;
}

export function readCachedSessions(
  userId: string
): StoredSessionsPayload | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(sessionsKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSessionsPayload> | null;
    if (!parsed || !Array.isArray(parsed.sessions)) return null;
    return {
      sessions: parsed.sessions.filter(
        (s): s is CachedStudySession =>
          Boolean(s) &&
          typeof s === "object" &&
          typeof s.id === "number" &&
          typeof s.subject === "string" &&
          typeof s.duration === "number" &&
          typeof s.created_at === "string"
      ),
      lastDeltaSyncAt:
        typeof parsed.lastDeltaSyncAt === "number"
          ? parsed.lastDeltaSyncAt
          : 0,
      lastFullSyncAt:
        typeof parsed.lastFullSyncAt === "number" ? parsed.lastFullSyncAt : 0,
    };
  } catch {
    return null;
  }
}

export function writeCachedSessions(
  userId: string,
  payload: StoredSessionsPayload
): void {
  if (typeof window === "undefined" || !userId) return;
  const trimmed: StoredSessionsPayload = {
    sessions: payload.sessions.slice(0, MAX_LOCAL_STORED_SESSIONS),
    lastDeltaSyncAt: payload.lastDeltaSyncAt,
    lastFullSyncAt: payload.lastFullSyncAt,
  };
  try {
    window.localStorage.setItem(sessionsKey(userId), JSON.stringify(trimmed));
  } catch {
    try {
      window.localStorage.setItem(
        sessionsKey(userId),
        JSON.stringify({
          ...trimmed,
          sessions: payload.sessions.slice(0, 400),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }
}

export function upsertCachedSession(
  userId: string,
  session: CachedStudySession
): void {
  const existing = readCachedSessions(userId);
  const now = Date.now();
  const next = applyLocalSessionUpsert(
    existing?.sessions ?? [],
    session,
    MAX_LOCAL_STORED_SESSIONS
  );
  writeCachedSessions(userId, {
    sessions: next,
    lastDeltaSyncAt: now,
    lastFullSyncAt: existing?.lastFullSyncAt ?? now,
  });
}

export function removeCachedSession(userId: string, sessionId: number): void {
  const existing = readCachedSessions(userId);
  if (!existing) return;
  writeCachedSessions(userId, {
    sessions: applyLocalSessionDelete(existing.sessions, sessionId),
    lastDeltaSyncAt: Date.now(),
    lastFullSyncAt: existing.lastFullSyncAt,
  });
}

export function markSessionsCacheDirty(userId: string): void {
  const existing = readCachedSessions(userId);
  if (!existing) return;
  writeCachedSessions(userId, {
    sessions: existing.sessions,
    lastDeltaSyncAt: existing.lastDeltaSyncAt,
    lastFullSyncAt: 0,
  });
}

export function renameSubjectInLocalCaches(
  userId: string,
  oldName: string,
  newName: string
): void {
  if (typeof window === "undefined" || !userId) return;
  const cleanNew = newName.trim();
  if (!cleanNew) return;

  const existing = readCachedSessions(userId);
  if (existing) {
    let changed = false;
    const nextSessions = existing.sessions.map((session) => {
      if (subjectsMatch(session.subject, oldName) && session.subject !== cleanNew) {
        changed = true;
        return { ...session, subject: cleanNew };
      }
      return session;
    });
    writeCachedSessions(userId, {
      sessions: changed ? nextSessions : existing.sessions,
      lastDeltaSyncAt: existing.lastDeltaSyncAt,
      lastFullSyncAt: 0,
    });
  }

  const meta = readCachedDashboardMeta(userId);
  if (meta && Array.isArray(meta.exams)) {
    let examsChanged = false;
    const nextExams = meta.exams.map((exam) => {
      if (
        exam.subject &&
        subjectsMatch(exam.subject, oldName) &&
        exam.subject !== cleanNew
      ) {
        examsChanged = true;
        return { ...exam, subject: cleanNew };
      }
      return exam;
    });
    if (examsChanged) {
      writeCachedDashboardMeta(userId, {
        dailyGoalMinutes: meta.dailyGoalMinutes,
        username: meta.username,
        exams: nextExams,
      });
    }
  }

  try {
    const localExamsKey = `studyExams_${userId}`;
    const rawLocalExams = window.localStorage.getItem(localExamsKey);
    if (rawLocalExams) {
      const parsed = JSON.parse(rawLocalExams) as unknown;
      if (Array.isArray(parsed)) {
        let localChanged = false;
        const nextLocalExams = parsed.map((item) => {
          if (
            item &&
            typeof item === "object" &&
            typeof (item as { subject?: unknown }).subject === "string" &&
            subjectsMatch((item as { subject: string }).subject, oldName) &&
            (item as { subject: string }).subject !== cleanNew
          ) {
            localChanged = true;
            return { ...item, subject: cleanNew };
          }
          return item;
        });
        if (localChanged) {
          window.localStorage.setItem(
            localExamsKey,
            JSON.stringify(nextLocalExams)
          );
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export function readCachedSubjects(userId: string): CachedSubjectItem[] | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(subjectsKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      subjects?: unknown;
    } | null;
    if (!parsed || !Array.isArray(parsed.subjects)) return null;
    return parsed.subjects.filter(
      (s): s is CachedSubjectItem =>
        Boolean(s) &&
        typeof s === "object" &&
        typeof (s as CachedSubjectItem).name === "string"
    );
  } catch {
    return null;
  }
}

export function writeCachedSubjects(
  userId: string,
  subjects: CachedSubjectItem[]
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      subjectsKey(userId),
      JSON.stringify({ subjects, syncedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function readCachedDashboardMeta(
  userId: string
): CachedDashboardMeta | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    const raw = window.localStorage.getItem(dashboardMetaKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedDashboardMeta> | null;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      dailyGoalMinutes:
        typeof parsed.dailyGoalMinutes === "number"
          ? parsed.dailyGoalMinutes
          : undefined,
      username: "username" in parsed ? (parsed.username ?? null) : undefined,
      exams: Array.isArray(parsed.exams) ? parsed.exams : undefined,
      syncedAt: typeof parsed.syncedAt === "number" ? parsed.syncedAt : 0,
    };
  } catch {
    return null;
  }
}

export function writeCachedDashboardMeta(
  userId: string,
  meta: Omit<CachedDashboardMeta, "syncedAt">
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.setItem(
      dashboardMetaKey(userId),
      JSON.stringify({ ...meta, syncedAt: Date.now() })
    );
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchDeltaSessionsSince(
  userId: string,
  cursorIso: string,
  includeNote: boolean
): Promise<{ rows: CachedStudySession[]; error: string | null }> {
  if (includeNote) {
    const withNote = await supabase
      .from("study_sessions")
      .select("id, subject, duration, created_at, note")
      .eq("user_id", userId)
      .gt("created_at", cursorIso)
      .order("created_at", { ascending: false })
      .limit(500);

    if (!withNote.error) {
      return {
        rows: (withNote.data || []) as CachedStudySession[],
        error: null,
      };
    }

    if (!withNote.error.message.includes("note")) {
      return { rows: [], error: withNote.error.message };
    }
  }

  const withoutNote = await supabase
    .from("study_sessions")
    .select("id, subject, duration, created_at")
    .eq("user_id", userId)
    .gt("created_at", cursorIso)
    .order("created_at", { ascending: false })
    .limit(500);

  if (withoutNote.error) {
    return { rows: [], error: withoutNote.error.message };
  }

  return {
    rows: (withoutNote.data || []) as CachedStudySession[],
    error: null,
  };
}

export async function syncUserSessionsDelta(
  userId: string,
  options?: {
    includeNote?: boolean;
    forceFull?: boolean;
    maxRows?: number;
  }
): Promise<{
  sessions: CachedStudySession[];
  fromCache: boolean;
  usedDelta: boolean;
  error: string | null;
}> {
  const cached = readCachedSessions(userId);
  const includeNote = options?.includeNote ?? true;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return {
      sessions: cached?.sessions ?? [],
      fromCache: true,
      usedDelta: false,
      error: null,
    };
  }

  const now = Date.now();
  if (
    cached &&
    cached.sessions.length > 0 &&
    !options?.forceFull &&
    !shouldRunFullResync(cached.lastFullSyncAt, now)
  ) {
    const cursorIso = getDeltaCursorIso(cached.sessions);
    if (cursorIso) {
      const deltaRes = await fetchDeltaSessionsSince(
        userId,
        cursorIso,
        includeNote
      );
      if (!deltaRes.error) {
        const merged = mergeDeltaSessions(
          cached.sessions,
          deltaRes.rows,
          MAX_LOCAL_STORED_SESSIONS
        );
        writeCachedSessions(userId, {
          sessions: merged,
          lastDeltaSyncAt: now,
          lastFullSyncAt: cached.lastFullSyncAt,
        });
        return {
          sessions: merged,
          fromCache: false,
          usedDelta: true,
          error: null,
        };
      }

      return {
        sessions: cached.sessions,
        fromCache: true,
        usedDelta: false,
        error: deltaRes.error,
      };
    }
  }

  const fullRes = await fetchAllUserStudySessions(userId, {
    includeNote,
    maxRows: options?.maxRows ?? 5000,
  });

  if (fullRes.error) {
    return {
      sessions: cached?.sessions ?? [],
      fromCache: true,
      usedDelta: false,
      error: fullRes.error,
    };
  }

  writeCachedSessions(userId, {
    sessions: fullRes.sessions,
    lastDeltaSyncAt: now,
    lastFullSyncAt: now,
  });

  return {
    sessions: fullRes.sessions,
    fromCache: false,
    usedDelta: false,
    error: null,
  };
}
