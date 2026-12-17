export interface SessionTimestampInput {
  created_at: string;
  duration: number;
  started_at?: string | null;
}

export interface SessionTimeRange {
  startMs: number;
  endMs: number;
  startIso: string;
  endIso: string;
  count: number;
}

export function resolveSessionStartMs(
  session: SessionTimestampInput
): number | null {
  const endMs = Date.parse(session.created_at);
  if (!Number.isFinite(endMs)) return null;

  if (session.started_at) {
    const explicitStartMs = Date.parse(session.started_at);
    if (Number.isFinite(explicitStartMs) && explicitStartMs <= endMs) {
      return explicitStartMs;
    }
  }

  const safeDuration = Math.max(0, Math.floor(Number(session.duration) || 0));
  return endMs - safeDuration * 1000;
}

export function computeSessionTimeRange(
  sessions: readonly SessionTimestampInput[]
): SessionTimeRange | null {
  let minStartMs = Number.POSITIVE_INFINITY;
  let maxEndMs = Number.NEGATIVE_INFINITY;
  let count = 0;

  for (const session of sessions) {
    const endMs = Date.parse(session.created_at);
    if (!Number.isFinite(endMs)) continue;
    const startMs = resolveSessionStartMs(session);
    if (startMs === null || !Number.isFinite(startMs)) continue;

    if (startMs < minStartMs) minStartMs = startMs;
    if (endMs > maxEndMs) maxEndMs = endMs;
    count += 1;
  }

  if (count === 0 || !Number.isFinite(minStartMs) || !Number.isFinite(maxEndMs)) {
    return null;
  }

  return {
    startMs: minStartMs,
    endMs: maxEndMs,
    startIso: new Date(minStartMs).toISOString(),
    endIso: new Date(maxEndMs).toISOString(),
    count,
  };
}

export function computeSubjectTimeRanges<
  T extends SessionTimestampInput & { subject: string },
>(sessions: readonly T[]): Record<string, SessionTimeRange> {
  const grouped = new Map<string, T[]>();
  for (const session of sessions) {
    if (!session.subject) continue;
    const list = grouped.get(session.subject);
    if (list) list.push(session);
    else grouped.set(session.subject, [session]);
  }

  const result: Record<string, SessionTimeRange> = {};
  for (const [subject, list] of grouped.entries()) {
    const range = computeSessionTimeRange(list);
    if (range) {
      result[subject] = range;
    }
  }
  return result;
}

export function formatClockTime(
  msOrIso: number | string | null | undefined
): string {
  if (msOrIso === null || msOrIso === undefined || msOrIso === "") return "";
  const ms =
    typeof msOrIso === "number" ? msOrIso : Date.parse(String(msOrIso));
  if (!Number.isFinite(ms)) return "";

  return new Date(ms).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatTimeRange(
  startMsOrIso: number | string | null | undefined,
  endMsOrIso: number | string | null | undefined
): string | null {
  const startLabel = formatClockTime(startMsOrIso);
  const endLabel = formatClockTime(endMsOrIso);
  if (!startLabel || !endLabel) return null;
  return `${startLabel} → ${endLabel}`;
}
