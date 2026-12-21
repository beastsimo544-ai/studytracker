export type OrphanedSubjectSummary = {
  subject: string;
  totalSeconds: number;
  sessionCount: number;
};

export function normalizeSubjectKey(
  subject: string | null | undefined
): string {
  if (!subject || typeof subject !== "string") return "";
  return subject
    .trim()
    .replace(/\s+/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export function subjectsMatch(
  a: string | null | undefined,
  b: string | null | undefined
): boolean {
  const keyA = normalizeSubjectKey(a);
  if (!keyA) return false;
  return keyA === normalizeSubjectKey(b);
}

export function escapePostgresIlikeExact(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export function lookupSubjectSeconds(
  totals: Record<string, number>,
  subject: string | null | undefined
): number {
  const targetKey = normalizeSubjectKey(subject);
  if (!targetKey) return 0;

  let sum = 0;
  for (const [key, rawValue] of Object.entries(totals)) {
    if (normalizeSubjectKey(key) !== targetKey) continue;
    const value = Number(rawValue);
    if (Number.isFinite(value) && value > 0) {
      sum += value;
    }
  }
  return sum;
}

export function findOrphanedSessionSubjects(
  sessions: ReadonlyArray<{ subject: string; duration: number }>,
  activeSubjects: ReadonlyArray<{ name: string }>
): OrphanedSubjectSummary[] {
  const activeKeys = new Set<string>();
  for (const sub of activeSubjects) {
    const k = normalizeSubjectKey(sub.name);
    if (k) activeKeys.add(k);
  }

  const buckets = new Map<string, OrphanedSubjectSummary>();
  for (const session of sessions) {
    const rawName = (session.subject || "").trim();
    const key = normalizeSubjectKey(rawName);
    if (!rawName || !key || activeKeys.has(key)) continue;

    const dur = Number(session.duration);
    const safeSeconds = Number.isFinite(dur) && dur > 0 ? dur : 0;

    const existing = buckets.get(rawName);
    if (existing) {
      existing.totalSeconds += safeSeconds;
      existing.sessionCount += 1;
    } else {
      buckets.set(rawName, {
        subject: rawName,
        totalSeconds: safeSeconds,
        sessionCount: 1,
      });
    }
  }

  return Array.from(buckets.values()).sort(
    (a, b) =>
      b.totalSeconds - a.totalSeconds || a.subject.localeCompare(b.subject)
  );
}

export function renameSubjectInRecord<T>(
  map: Record<string, T>,
  oldName: string,
  newName: string,
  merge?: (existing: T, incoming: T) => T
): Record<string, T> {
  const cleanNew = newName.trim();
  const targetOldKey = normalizeSubjectKey(oldName);
  if (!targetOldKey || !cleanNew) return { ...map };

  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(map)) {
    if (normalizeSubjectKey(key) === targetOldKey) {
      if (Object.prototype.hasOwnProperty.call(out, cleanNew)) {
        out[cleanNew] = merge ? merge(out[cleanNew], value) : value;
      } else {
        out[cleanNew] = value;
      }
    } else if (Object.prototype.hasOwnProperty.call(out, key)) {
      out[key] = merge ? merge(out[key], value) : value;
    } else {
      out[key] = value;
    }
  }
  return out;
}

function tokenizeSubjectKey(normalizedKey: string): string[] {
  return normalizedKey
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3);
}

export function suggestRenamedSubjectMatch(
  orphanName: string,
  activeSubjects: ReadonlyArray<{ name: string }>,
  exams?: ReadonlyArray<{ title?: string | null; subject?: string | null }>
): string | null {
  if (activeSubjects.length === 0) return null;

  const orphanKey = normalizeSubjectKey(orphanName);
  if (!orphanKey) return activeSubjects[0]?.name ?? null;

  // 1. Exact exam-title match whose linked exam subject exists in activeSubjects
  if (exams && exams.length > 0) {
    for (const exam of exams) {
      if (!exam?.title || !exam?.subject) continue;
      if (!subjectsMatch(exam.title, orphanName)) continue;
      const matched = activeSubjects.find((s) =>
        subjectsMatch(s.name, exam.subject)
      );
      if (matched) return matched.name;
    }
  }

  // 2. Longest substring match (e.g. "Embedded Systems/RTOS" -> "Embedded Systems")
  let bestSubstringMatch: { name: string; score: number } | null = null;
  for (const sub of activeSubjects) {
    const sk = normalizeSubjectKey(sub.name);
    if (!sk) continue;
    if (sk.includes(orphanKey) || orphanKey.includes(sk)) {
      const overlapLen = Math.min(sk.length, orphanKey.length);
      if (!bestSubstringMatch || overlapLen > bestSubstringMatch.score) {
        bestSubstringMatch = { name: sub.name, score: overlapLen };
      }
    }
  }
  if (bestSubstringMatch) return bestSubstringMatch.name;

  // 3. Significant word overlap (tokens with length >= 3)
  const orphanTokens = new Set(tokenizeSubjectKey(orphanKey));
  if (orphanTokens.size > 0) {
    let bestTokenMatch: { name: string; overlap: number } | null = null;
    for (const sub of activeSubjects) {
      const sk = normalizeSubjectKey(sub.name);
      const subTokens = new Set(tokenizeSubjectKey(sk));
      let overlap = 0;
      for (const t of orphanTokens) {
        if (subTokens.has(t)) overlap += 1;
      }
      if (overlap >= 1 && (!bestTokenMatch || overlap > bestTokenMatch.overlap)) {
        bestTokenMatch = { name: sub.name, overlap };
      }
    }
    if (bestTokenMatch) return bestTokenMatch.name;
  }

  // 4. Fallback to first active subject
  return activeSubjects[0]?.name ?? null;
}
