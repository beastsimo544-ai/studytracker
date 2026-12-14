import { supabase } from "@/lib/supabase";

export type LoadedStudySession = {
  id: number;
  subject: string;
  duration: number;
  created_at: string;
  note?: string | null;
};

export async function fetchUserStudySessionsPage(
  userId: string,
  options?: {
    offset?: number;
    limit?: number;
    includeNote?: boolean;
  }
): Promise<{
  sessions: LoadedStudySession[];
  hasMore: boolean;
  error: string | null;
}> {
  const offset = Math.max(0, Math.floor(options?.offset ?? 0));
  const limit = Math.max(1, Math.min(1000, Math.floor(options?.limit ?? 300)));
  const includeNote = options?.includeNote ?? true;

  if (includeNote) {
    const withNote = await supabase
      .from("study_sessions")
      .select("id, subject, duration, created_at, note")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (!withNote.error) {
      const rows = (withNote.data || []) as LoadedStudySession[];
      return {
        sessions: rows,
        hasMore: rows.length === limit,
        error: null,
      };
    }

    if (!withNote.error.message.includes("note")) {
      return {
        sessions: [],
        hasMore: false,
        error: withNote.error.message,
      };
    }
  }

  const withoutNote = await supabase
    .from("study_sessions")
    .select("id, subject, duration, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .range(offset, offset + limit - 1);

  if (withoutNote.error) {
    return {
      sessions: [],
      hasMore: false,
      error: withoutNote.error.message,
    };
  }

  const rows = (withoutNote.data || []) as LoadedStudySession[];
  return {
    sessions: rows,
    hasMore: rows.length === limit,
    error: null,
  };
}

export async function fetchAllUserStudySessions(
  userId: string,
  options?: {
    includeNote?: boolean;
    maxRows?: number;
  }
): Promise<{
  sessions: LoadedStudySession[];
  truncated: boolean;
  error: string | null;
}> {
  const includeNote = options?.includeNote ?? true;
  const maxRows = Math.max(1000, Math.floor(options?.maxRows ?? 5000));
  const pageSize = 1000;
  const allRows: LoadedStudySession[] = [];
  const seenIds = new Set<number>();
  let offset = 0;
  let truncated = false;

  while (allRows.length < maxRows) {
    const remaining = maxRows - allRows.length;
    const limit = Math.min(pageSize, remaining);
    const page = await fetchUserStudySessionsPage(userId, {
      offset,
      limit,
      includeNote,
    });

    if (page.error) {
      return {
        sessions: allRows,
        truncated: false,
        error: page.error,
      };
    }

    for (const row of page.sessions) {
      if (!seenIds.has(row.id)) {
        seenIds.add(row.id);
        allRows.push(row);
      }
    }

    if (!page.hasMore) {
      return {
        sessions: allRows,
        truncated: false,
        error: null,
      };
    }

    offset += page.sessions.length;
    if (allRows.length >= maxRows) {
      truncated = true;
      break;
    }
  }

  return {
    sessions: allRows,
    truncated,
    error: null,
  };
}
