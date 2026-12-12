export type StudyTimeSegment = {
  startMs: number;
  endMs: number;
};

export type DaySessionSlice = {
  dayKey: string;
  dayLabel: string;
  durationSeconds: number;
  createdAtIso: string;
  isFinishDay: boolean;
};

export function toLocalDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function sanitizeStudySegments(raw: unknown): StudyTimeSegment[] {
  if (!Array.isArray(raw)) return [];
  const clean: StudyTimeSegment[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const startMs = Number((item as { startMs?: unknown }).startMs);
    const endMs = Number((item as { endMs?: unknown }).endMs);
    if (
      Number.isFinite(startMs) &&
      Number.isFinite(endMs) &&
      startMs > 0 &&
      endMs > startMs
    ) {
      clean.push({ startMs, endMs });
    }
  }
  return clean;
}

export function trimStudySegmentsTail(
  segments: StudyTimeSegment[],
  trimMs: number
): StudyTimeSegment[] {
  const clean = sanitizeStudySegments(segments);
  let remainingTrim = Math.max(0, Math.round(trimMs));
  if (remainingTrim <= 0 || clean.length === 0) return clean;

  const result = clean.map((seg) => ({ ...seg }));
  for (let i = result.length - 1; i >= 0 && remainingTrim > 0; i -= 1) {
    const seg = result[i];
    const segLen = seg.endMs - seg.startMs;
    if (segLen <= remainingTrim) {
      remainingTrim -= segLen;
      result.pop();
    } else {
      seg.endMs -= remainingTrim;
      remainingTrim = 0;
    }
  }
  return result;
}

type DayMsBucket = {
  dayKey: string;
  year: number;
  month: number;
  day: number;
  ms: number;
};

function allocateSegmentsByLocalDay(segments: StudyTimeSegment[]): DayMsBucket[] {
  const buckets = new Map<string, DayMsBucket>();

  for (const seg of segments) {
    let cursor = seg.startMs;
    const end = seg.endMs;
    if (!Number.isFinite(cursor) || !Number.isFinite(end) || end <= cursor) {
      continue;
    }

    while (cursor < end) {
      const curDate = new Date(cursor);
      const year = curDate.getFullYear();
      const month = curDate.getMonth();
      const day = curDate.getDate();
      let nextMidnight = new Date(year, month, day + 1, 0, 0, 0, 0).getTime();
      if (nextMidnight <= cursor) {
        nextMidnight = cursor + 86_400_000;
      }

      const sliceEnd = Math.min(end, nextMidnight);
      const sliceMs = sliceEnd - cursor;
      const dayKey = toLocalDayKey(curDate);

      if (sliceMs > 0) {
        const existing = buckets.get(dayKey);
        if (existing) {
          existing.ms += sliceMs;
        } else {
          buckets.set(dayKey, { dayKey, year, month, day, ms: sliceMs });
        }
      }

      cursor = sliceEnd;
    }
  }

  return Array.from(buckets.values()).sort((a, b) =>
    a.dayKey.localeCompare(b.dayKey)
  );
}

export function splitSessionByLocalDay(params: {
  segments?: StudyTimeSegment[];
  totalSeconds: number;
  fallbackStartMs: number;
  finishMs: number;
}): DaySessionSlice[] {
  const safeTotalSeconds = Math.max(0, Math.round(params.totalSeconds));
  if (safeTotalSeconds === 0) return [];

  const finishMs = Number.isFinite(params.finishMs)
    ? params.finishMs
    : Date.now();
  const finishDate = new Date(finishMs);
  const finishDayKey = toLocalDayKey(finishDate);

  let working = sanitizeStudySegments(params.segments);
  if (working.length === 0) {
    const safeStart = Math.min(
      finishMs,
      Number.isFinite(params.fallbackStartMs)
        ? params.fallbackStartMs
        : finishMs - safeTotalSeconds * 1000
    );
    const syntheticEnd = Math.min(
      finishMs,
      safeStart + safeTotalSeconds * 1000
    );
    working =
      syntheticEnd > safeStart
        ? [{ startMs: safeStart, endMs: syntheticEnd }]
        : [{ startMs: finishMs - safeTotalSeconds * 1000, endMs: finishMs }];
  } else {
    const totalSegmentMs = working.reduce(
      (sum, seg) => sum + (seg.endMs - seg.startMs),
      0
    );
    const targetMs = safeTotalSeconds * 1000;
    if (totalSegmentMs > targetMs) {
      working = trimStudySegmentsTail(working, totalSegmentMs - targetMs);
    }
  }

  const buckets = allocateSegmentsByLocalDay(working);
  const totalBucketMs = buckets.reduce((sum, b) => sum + b.ms, 0);

  if (buckets.length === 0 || totalBucketMs <= 0) {
    return [
      {
        dayKey: finishDayKey,
        dayLabel: finishDate.toLocaleDateString(undefined, {
          month: "short",
          day: "numeric",
        }),
        durationSeconds: safeTotalSeconds,
        createdAtIso: finishDate.toISOString(),
        isFinishDay: true,
      },
    ];
  }

  // Largest Remainder allocation guarantees slice durations sum exactly to safeTotalSeconds
  const allocations = buckets.map((bucket, idx) => {
    const exact = (bucket.ms / totalBucketMs) * safeTotalSeconds;
    const floorSecs = Math.floor(exact);
    return {
      idx,
      bucket,
      secs: floorSecs,
      remainder: exact - floorSecs,
    };
  });

  const allocatedSum = allocations.reduce((sum, item) => sum + item.secs, 0);
  let remaining = safeTotalSeconds - allocatedSum;

  const byRemainder = [...allocations].sort(
    (a, b) => b.remainder - a.remainder || b.idx - a.idx
  );
  for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
    byRemainder[i].secs += 1;
    remaining -= 1;
  }

  const slices: DaySessionSlice[] = [];
  for (const item of allocations) {
    if (item.secs <= 0) continue;
    const { bucket } = item;
    const isFinishDay = bucket.dayKey === finishDayKey;
    const localDate = new Date(bucket.year, bucket.month, bucket.day, 12, 0, 0);
    const createdAtIso = isFinishDay
      ? finishDate.toISOString()
      : new Date(bucket.year, bucket.month, bucket.day, 23, 59, 59, 0).toISOString();

    slices.push({
      dayKey: bucket.dayKey,
      dayLabel: localDate.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      }),
      durationSeconds: item.secs,
      createdAtIso,
      isFinishDay,
    });
  }

  return slices;
}

export function computeTodayActiveSeconds(params: {
  segments?: StudyTimeSegment[];
  activeStartMs: number | null;
  nowMs: number;
  totalSeconds: number;
  fallbackStartMs: number | null;
  todayDayKey: string;
}): number {
  const safeTotal = Math.max(0, Math.round(params.totalSeconds));
  if (safeTotal === 0) return 0;

  const combined = sanitizeStudySegments(params.segments);
  if (
    params.activeStartMs !== null &&
    Number.isFinite(params.activeStartMs) &&
    Number.isFinite(params.nowMs) &&
    params.nowMs > params.activeStartMs
  ) {
    combined.push({ startMs: params.activeStartMs, endMs: params.nowMs });
  }

  const finishMs =
    params.activeStartMs !== null && Number.isFinite(params.nowMs)
      ? params.nowMs
      : combined[combined.length - 1]?.endMs ?? params.nowMs;

  const slices = splitSessionByLocalDay({
    segments: combined,
    totalSeconds: safeTotal,
    fallbackStartMs:
      params.fallbackStartMs ?? Math.max(0, finishMs - safeTotal * 1000),
    finishMs,
  });

  return slices
    .filter((slice) => slice.dayKey === params.todayDayKey)
    .reduce((sum, slice) => sum + slice.durationSeconds, 0);
}
