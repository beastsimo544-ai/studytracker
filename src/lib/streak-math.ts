import {
  getStudyDayDate,
  toCalendarDateKey,
  toStudyDayKey,
} from "./study-day.ts";

export function toLocalIsoDateKey(date: Date): string {
  return toCalendarDateKey(date);
}

export function fromIsoDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function computeStreaksWithFreezes(
  sessionDates: string[],
  freezeDateKeys: string[],
  referenceNow: Date = new Date()
): {
  currentStreak: number;
  longestStreak: number;
  studiedToday: boolean;
  studiedYesterday: boolean;
  isTodayFrozen: boolean;
  isYesterdayFrozen: boolean;
  todayKey: string;
  yesterdayKey: string;
  canFreezeYesterday: boolean;
  canFreezeToday: boolean;
  frozenSet: Set<string>;
} {
  const studiedKeys = new Set<string>(
    sessionDates.map((iso) => toStudyDayKey(new Date(iso)))
  );
  const frozenSet = new Set<string>(freezeDateKeys);
  const activeKeySet = new Set<string>([...studiedKeys, ...frozenSet]);

  const sortedTimestamps = Array.from(activeKeySet)
    .map((key) => fromIsoDateKey(key).getTime())
    .sort((a, b) => a - b);

  let longestStreak = 0;
  let runningStreak = 0;
  let prevTs: number | null = null;

  for (const ts of sortedTimestamps) {
    if (
      prevTs !== null &&
      Math.round((ts - prevTs) / (24 * 60 * 60 * 1000)) === 1
    ) {
      runningStreak += 1;
    } else {
      runningStreak = 1;
    }
    longestStreak = Math.max(longestStreak, runningStreak);
    prevTs = ts;
  }

  const today = getStudyDayDate(referenceNow);
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const twoDaysAgo = new Date(today);
  twoDaysAgo.setDate(today.getDate() - 2);

  const todayKey = toCalendarDateKey(today);
  const yesterdayKey = toCalendarDateKey(yesterday);
  const twoDaysAgoKey = toCalendarDateKey(twoDaysAgo);

  const studiedToday = studiedKeys.has(todayKey);
  const studiedYesterday = studiedKeys.has(yesterdayKey);
  const isTodayFrozen = frozenSet.has(todayKey);
  const isYesterdayFrozen = frozenSet.has(yesterdayKey);

  const cursor = new Date(
    activeKeySet.has(todayKey) ? today.getTime() : yesterday.getTime()
  );
  let currentStreak = 0;
  while (activeKeySet.has(toLocalIsoDateKey(cursor))) {
    currentStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }

  const canFreezeYesterday =
    !studiedYesterday &&
    !isYesterdayFrozen &&
    activeKeySet.has(twoDaysAgoKey);

  const canFreezeToday =
    !studiedToday &&
    !isTodayFrozen &&
    (studiedYesterday || isYesterdayFrozen) &&
    currentStreak > 0;

  return {
    currentStreak,
    longestStreak,
    studiedToday,
    studiedYesterday,
    isTodayFrozen,
    isYesterdayFrozen,
    todayKey,
    yesterdayKey,
    canFreezeYesterday,
    canFreezeToday,
    frozenSet,
  };
}
