export const STUDY_DAY_RESET_HOUR = 4;

export function toCalendarDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Returns local calendar Date (at 00:00:00) representing the active study day
 * for `date`, where each study day resets at 4:00 AM local time.
 */
export function getStudyDayDate(date: Date = new Date()): Date {
  const d = new Date(date);
  if (d.getHours() < STUDY_DAY_RESET_HOUR) {
    d.setDate(d.getDate() - 1);
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

export function toStudyDayKey(date: Date = new Date()): string {
  return toCalendarDateKey(getStudyDayDate(date));
}

export function getStudyDayStartDate(date: Date = new Date()): Date {
  const sd = getStudyDayDate(date);
  return new Date(
    sd.getFullYear(),
    sd.getMonth(),
    sd.getDate(),
    STUDY_DAY_RESET_HOUR,
    0,
    0,
    0
  );
}

export function getStudyDayStartMs(date: Date = new Date()): number {
  return getStudyDayStartDate(date).getTime();
}

export function getNextStudyDayResetMs(date: Date = new Date()): number {
  const sd = getStudyDayDate(date);
  let next = new Date(
    sd.getFullYear(),
    sd.getMonth(),
    sd.getDate() + 1,
    STUDY_DAY_RESET_HOUR,
    0,
    0,
    0
  ).getTime();
  if (next <= date.getTime()) {
    next = date.getTime() + 86_400_000;
  }
  return next;
}

/**
 * Returns 03:59:59 local time of `day + 1`, the final second before the
 * 4:00 AM reset of study day `(year, month, day)`.
 */
export function getStudyDayLastSecondIso(
  year: number,
  month: number,
  day: number
): string {
  return new Date(
    year,
    month,
    day + 1,
    STUDY_DAY_RESET_HOUR - 1,
    59,
    59,
    0
  ).toISOString();
}

export function getStudyWeekStartDate(date: Date = new Date()): Date {
  const sd = getStudyDayDate(date);
  const day = sd.getDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  return new Date(
    sd.getFullYear(),
    sd.getMonth(),
    sd.getDate() - daysSinceMonday,
    STUDY_DAY_RESET_HOUR,
    0,
    0,
    0
  );
}

export function getStudyMonthInfo(
  date: Date = new Date()
): { year: number; month: number } {
  const sd = getStudyDayDate(date);
  return {
    year: sd.getFullYear(),
    month: sd.getMonth(),
  };
}
