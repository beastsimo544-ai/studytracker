import { renameSubjectInTodayOverrides } from "@/lib/exam-planner";
import { renameSubjectInLocalCaches } from "@/lib/local-study-cache";
import { renameSubjectInManualGoals } from "@/lib/manual-subject-goals";
import { renameSubjectInMockScores } from "@/lib/mock-scores";
import { renameSubjectInOfflineQueue } from "@/lib/offline-session-queue";
import { escapePostgresIlikeExact, subjectsMatch } from "@/lib/subject-matching";
import { supabase } from "@/lib/supabase";

const LAST_SELECTED_SUBJECT_KEY = "studytracker_last_subject_v1";
const UPDATE_BATCH_SIZE = 200;

export function invalidateUserViewCaches(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    sessionStorage.removeItem(`studytracker_dash_cache_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_history_v1_${userId}`);
    sessionStorage.removeItem(`studytracker_friends_cache_v1_${userId}`);
  } catch {
    // Ignore storage quota errors
  }
}

export type CascadeRenameResult = {
  updatedSessionsCount: number;
  updatedExamsCount: number;
  sessionsError: string | null;
  examsError: string | null;
};

export async function cascadeRenameSubjectData(
  userId: string,
  oldName: string,
  newName: string
): Promise<CascadeRenameResult> {
  const cleanOld = oldName.trim();
  const cleanNew = newName.trim();
  if (!userId || !cleanOld || !cleanNew || cleanOld === cleanNew) {
    return {
      updatedSessionsCount: 0,
      updatedExamsCount: 0,
      sessionsError: null,
      examsError: null,
    };
  }

  let updatedSessionsCount = 0;
  let updatedExamsCount = 0;
  let sessionsError: string | null = null;
  let examsError: string | null = null;

  // 1. Update study_sessions by matching IDs via accent/whitespace/case-insensitive JS check
  const sessionsLookup = await supabase
    .from("study_sessions")
    .select("id, subject")
    .eq("user_id", userId);

  if (sessionsLookup.error) {
    sessionsError = sessionsLookup.error.message;
  } else {
    const matchedSessionIds = (sessionsLookup.data || [])
      .filter(
        (row) =>
          typeof row.subject === "string" &&
          subjectsMatch(row.subject, cleanOld) &&
          row.subject !== cleanNew
      )
      .map((row) => row.id);

    for (let i = 0; i < matchedSessionIds.length; i += UPDATE_BATCH_SIZE) {
      const chunk = matchedSessionIds.slice(i, i + UPDATE_BATCH_SIZE);
      const batchRes = await supabase
        .from("study_sessions")
        .update({ subject: cleanNew })
        .eq("user_id", userId)
        .in("id", chunk)
        .select("id");

      if (batchRes.error) {
        sessionsError = batchRes.error.message;
        break;
      }
      if (Array.isArray(batchRes.data)) {
        updatedSessionsCount += batchRes.data.length;
      }
    }

    if (matchedSessionIds.length > 0 && updatedSessionsCount === 0 && !sessionsError) {
      sessionsError =
        "0 past study sessions were updated in the database. Please verify the UPDATE policy on study_sessions.";
    }
  }

  // 2. Update exams by matching IDs via JS check
  const examsLookup = await supabase
    .from("exams")
    .select("id, subject")
    .eq("user_id", userId);

  if (examsLookup.error) {
    examsError = examsLookup.error.message;
  } else {
    const matchedExamIds = (examsLookup.data || [])
      .filter(
        (row) =>
          typeof row.subject === "string" &&
          subjectsMatch(row.subject, cleanOld) &&
          row.subject !== cleanNew
      )
      .map((row) => row.id);

    for (let i = 0; i < matchedExamIds.length; i += UPDATE_BATCH_SIZE) {
      const chunk = matchedExamIds.slice(i, i + UPDATE_BATCH_SIZE);
      const batchRes = await supabase
        .from("exams")
        .update({ subject: cleanNew })
        .eq("user_id", userId)
        .in("id", chunk)
        .select("id");

      if (batchRes.error) {
        examsError = batchRes.error.message;
        break;
      }
      if (Array.isArray(batchRes.data)) {
        updatedExamsCount += batchRes.data.length;
      }
    }
  }

  // 3. Keep live studying status & synced active timer state aligned
  const pattern = escapePostgresIlikeExact(cleanOld);
  await supabase
    .from("profiles")
    .update({ studying_subject: cleanNew })
    .eq("user_id", userId)
    .ilike("studying_subject", pattern);

  try {
    const profileTimerRes = await supabase
      .from("profiles")
      .select("active_timer_state")
      .eq("user_id", userId)
      .maybeSingle();

    const timerState = profileTimerRes.data?.active_timer_state as
      | Record<string, unknown>
      | null
      | undefined;

    if (
      !profileTimerRes.error &&
      timerState &&
      typeof timerState === "object" &&
      typeof timerState.selectedSubject === "string" &&
      subjectsMatch(timerState.selectedSubject, cleanOld) &&
      timerState.selectedSubject !== cleanNew
    ) {
      await supabase
        .from("profiles")
        .update({
          active_timer_state: {
            ...timerState,
            selectedSubject: cleanNew,
          },
        })
        .eq("user_id", userId);
    }
  } catch {
    // Ignore if active_timer_state column is missing
  }

  // 4. Update all local caches & preferences
  renameSubjectInLocalCaches(userId, cleanOld, cleanNew);
  renameSubjectInOfflineQueue(userId, cleanOld, cleanNew);
  renameSubjectInManualGoals(userId, cleanOld, cleanNew);
  renameSubjectInMockScores(userId, cleanOld, cleanNew);
  renameSubjectInTodayOverrides(userId, cleanOld, cleanNew);

  try {
    const savedTimer = localStorage.getItem("studyTimer");
    if (savedTimer) {
      const parsed = JSON.parse(savedTimer) as { selectedSubject?: string };
      if (subjectsMatch(parsed.selectedSubject, cleanOld)) {
        localStorage.setItem(
          "studyTimer",
          JSON.stringify({ ...parsed, selectedSubject: cleanNew })
        );
      }
    }
  } catch {
    // Ignore malformed timer state
  }

  try {
    for (const k of [
      LAST_SELECTED_SUBJECT_KEY,
      `${LAST_SELECTED_SUBJECT_KEY}_${userId}`,
    ]) {
      if (subjectsMatch(localStorage.getItem(k), cleanOld)) {
        localStorage.setItem(k, cleanNew);
      }
    }
  } catch {
    // Ignore storage errors
  }

  invalidateUserViewCaches(userId);

  return {
    updatedSessionsCount,
    updatedExamsCount,
    sessionsError,
    examsError,
  };
}
