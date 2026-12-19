import { lookupSubjectSeconds, subjectsMatch } from "./subject-matching.ts";

export const FREE_MAX_PLANNED_EXAMS = 1;

export type DailyGoalMode = "manual" | "exam_plan";
export type MaxSubjectsPerDay = "all" | 1 | 2 | 3;

export type ExamPlannerPrefs = {
  bufferDays: number;
  studyDaysPerWeek: 5 | 6 | 7;
  maxSubjectsPerDay?: MaxSubjectsPerDay;
};

export const DEFAULT_EXAM_PLANNER_PREFS: ExamPlannerPrefs = {
  bufferDays: 0,
  studyDaysPerWeek: 7,
  maxSubjectsPerDay: "all",
};

export type TodayFocusOverrides = {
  dayKey: string;
  pinnedSubjects: string[];
  forcedExamIds: number[];
  skippedExamIds: number[];
};

export type ExamPlanInput = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

export type ExamDailyPlanItem = {
  exam: ExamPlanInput;
  daysLeft: number;
  effectiveStudyDays: number;
  targetHours: number;
  loggedTotalHours: number;
  loggedTodaySeconds: number;
  hoursRemainingNow: number;
  todayTargetMinutes: number;
  todayProgressPercent: number;
  isDoneToday: boolean;
  isGoalMet: boolean;
  includedInPlan: boolean;
  lockedByFreePlan: boolean;
  isScheduledToday: boolean;
  isOffDay: boolean;
};

export function getStudyDayKeyForPlanner(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() - 4 * 60 * 60 * 1000);
  const y = shifted.getFullYear();
  const m = String(shifted.getMonth() + 1).padStart(2, "0");
  const d = String(shifted.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseUtcDayNumber(dayKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dayKey.trim());
  if (!match) {
    return Math.floor(Date.now() / 86_400_000);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export const DAILY_GOAL_MODE_UPDATED_EVENT =
  "studytracker-daily-goal-mode-updated";

export function loadDailyGoalMode(userId: string): DailyGoalMode {
  if (typeof window === "undefined" || !userId) return "manual";
  try {
    const raw = localStorage.getItem(`studyDailyGoalMode_${userId}`);
    return raw === "exam_plan" ? "exam_plan" : "manual";
  } catch {
    return "manual";
  }
}

export function saveDailyGoalMode(userId: string, mode: DailyGoalMode): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(`studyDailyGoalMode_${userId}`, mode);
    window.dispatchEvent(
      new CustomEvent(DAILY_GOAL_MODE_UPDATED_EVENT, {
        detail: { userId, mode },
      })
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadExamPlannerPrefs(userId: string): ExamPlannerPrefs {
  if (typeof window === "undefined" || !userId) {
    return { ...DEFAULT_EXAM_PLANNER_PREFS };
  }
  try {
    const raw = localStorage.getItem(`studyExamPlannerPrefs_${userId}`);
    if (!raw) return { ...DEFAULT_EXAM_PLANNER_PREFS };
    const parsed = JSON.parse(raw) as Partial<ExamPlannerPrefs>;
    const bufferDays =
      typeof parsed.bufferDays === "number" && Number.isFinite(parsed.bufferDays)
        ? Math.max(0, Math.min(3, Math.round(parsed.bufferDays)))
        : 0;
    const studyDaysPerWeek =
      parsed.studyDaysPerWeek === 5 ||
      parsed.studyDaysPerWeek === 6 ||
      parsed.studyDaysPerWeek === 7
        ? parsed.studyDaysPerWeek
        : 7;
    const maxSubjectsPerDay: MaxSubjectsPerDay =
      parsed.maxSubjectsPerDay === 1 ||
      parsed.maxSubjectsPerDay === 2 ||
      parsed.maxSubjectsPerDay === 3
        ? parsed.maxSubjectsPerDay
        : "all";
    return { bufferDays, studyDaysPerWeek, maxSubjectsPerDay };
  } catch {
    return { ...DEFAULT_EXAM_PLANNER_PREFS };
  }
}

export function saveExamPlannerPrefs(
  userId: string,
  prefs: ExamPlannerPrefs
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(
      `studyExamPlannerPrefs_${userId}`,
      JSON.stringify(prefs)
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function createEmptyTodayFocusOverrides(
  dayKey: string = getStudyDayKeyForPlanner()
): TodayFocusOverrides {
  return {
    dayKey,
    pinnedSubjects: [],
    forcedExamIds: [],
    skippedExamIds: [],
  };
}

export function loadTodayFocusOverrides(
  userId: string,
  dayKey: string = getStudyDayKeyForPlanner()
): TodayFocusOverrides {
  if (typeof window === "undefined" || !userId) {
    return createEmptyTodayFocusOverrides(dayKey);
  }
  try {
    const raw = localStorage.getItem(`studytracker_today_focus_v1_${userId}`);
    if (!raw) return createEmptyTodayFocusOverrides(dayKey);
    const parsed = JSON.parse(raw) as Partial<TodayFocusOverrides>;
    if (!parsed || parsed.dayKey !== dayKey) {
      return createEmptyTodayFocusOverrides(dayKey);
    }
    const pinnedSubjects = Array.isArray(parsed.pinnedSubjects)
      ? Array.from(
          new Set(
            parsed.pinnedSubjects.filter(
              (item): item is string =>
                typeof item === "string" && item.trim().length > 0
            )
          )
        ).slice(0, 3)
      : [];
    const forcedExamIds = Array.isArray(parsed.forcedExamIds)
      ? Array.from(
          new Set(
            parsed.forcedExamIds.filter(
              (id): id is number => typeof id === "number" && Number.isFinite(id)
            )
          )
        )
      : [];
    const skippedExamIds = Array.isArray(parsed.skippedExamIds)
      ? Array.from(
          new Set(
            parsed.skippedExamIds.filter(
              (id): id is number => typeof id === "number" && Number.isFinite(id)
            )
          )
        )
      : [];
    return { dayKey, pinnedSubjects, forcedExamIds, skippedExamIds };
  } catch {
    return createEmptyTodayFocusOverrides(dayKey);
  }
}

export function saveTodayFocusOverrides(
  userId: string,
  overrides: TodayFocusOverrides
): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    localStorage.setItem(
      `studytracker_today_focus_v1_${userId}`,
      JSON.stringify(overrides)
    );
    window.dispatchEvent(
      new CustomEvent("studytracker-local-pref-changed", {
        detail: { userId },
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function toggleTodayExamFocus(
  userId: string,
  examId: number,
  scheduledNow: boolean,
  dayKey: string = getStudyDayKeyForPlanner()
): TodayFocusOverrides {
  const current = loadTodayFocusOverrides(userId, dayKey);
  const next: TodayFocusOverrides = scheduledNow
    ? {
        ...current,
        forcedExamIds: current.forcedExamIds.filter((id) => id !== examId),
        skippedExamIds: Array.from(new Set([...current.skippedExamIds, examId])),
      }
    : {
        ...current,
        skippedExamIds: current.skippedExamIds.filter((id) => id !== examId),
        forcedExamIds: Array.from(new Set([...current.forcedExamIds, examId])),
      };
  saveTodayFocusOverrides(userId, next);
  return next;
}

export function toggleTodayPinnedSubject(
  userId: string,
  subjectName: string,
  dayKey: string = getStudyDayKeyForPlanner()
): TodayFocusOverrides {
  const current = loadTodayFocusOverrides(userId, dayKey);
  const exists = current.pinnedSubjects.includes(subjectName);
  const nextPinned = exists
    ? current.pinnedSubjects.filter((item) => item !== subjectName)
    : current.pinnedSubjects.length >= 3
      ? [...current.pinnedSubjects.slice(-2), subjectName]
      : [...current.pinnedSubjects, subjectName];
  const next: TodayFocusOverrides = {
    ...current,
    pinnedSubjects: nextPinned,
  };
  saveTodayFocusOverrides(userId, next);
  return next;
}

export function renameSubjectInTodayOverrides(
  userId: string,
  oldName: string,
  newName: string,
  dayKey: string = getStudyDayKeyForPlanner()
): void {
  const cleanNew = newName.trim();
  if (!userId || !cleanNew) return;
  const current = loadTodayFocusOverrides(userId, dayKey);
  let changed = false;
  const nextPinned = Array.from(
    new Set(
      current.pinnedSubjects.map((item) => {
        if (subjectsMatch(item, oldName) && item !== cleanNew) {
          changed = true;
          return cleanNew;
        }
        return item;
      })
    )
  );
  if (changed) {
    saveTodayFocusOverrides(userId, {
      ...current,
      pinnedSubjects: nextPinned,
    });
  }
}

export function computeExamDailyPlan({
  exams,
  subjectTotals,
  todaySubjectTotals,
  isPro,
  prefs,
  getDaysRemaining,
  todayKey,
  forcedExamIds,
  skippedExamIds,
}: {
  exams: ExamPlanInput[];
  subjectTotals: Record<string, number>;
  todaySubjectTotals: Record<string, number>;
  isPro: boolean;
  prefs: ExamPlannerPrefs;
  getDaysRemaining: (examDate: string) => number;
  todayKey?: string;
  forcedExamIds?: number[];
  skippedExamIds?: number[];
}): {
  items: ExamDailyPlanItem[];
  includedItems: ExamDailyPlanItem[];
  todayItems: ExamDailyPlanItem[];
  offDayItems: ExamDailyPlanItem[];
  lockedItems: ExamDailyPlanItem[];
  byExamId: Record<number, ExamDailyPlanItem>;
  totalTodayTargetMinutes: number;
  totalTodayLoggedForPlanSeconds: number;
  activePlannedCount: number;
} {
  const effectiveBufferDays = isPro
    ? Math.max(0, Math.min(3, prefs.bufferDays))
    : 0;
  const effectiveStudyDaysPerWeek = isPro ? prefs.studyDaysPerWeek : 7;
  const limit =
    prefs.maxSubjectsPerDay === 1 ||
    prefs.maxSubjectsPerDay === 2 ||
    prefs.maxSubjectsPerDay === 3
      ? prefs.maxSubjectsPerDay
      : null;

  const upcomingWithTargets = exams
    .map((exam) => ({
      exam,
      daysLeft: getDaysRemaining(exam.exam_date),
      targetHours:
        typeof exam.target_hours === "number" && exam.target_hours > 0
          ? exam.target_hours
          : 0,
    }))
    .filter((entry) => entry.daysLeft >= 0 && entry.targetHours > 0)
    .sort((a, b) => a.daysLeft - b.daysLeft || a.exam.id - b.exam.id);

  const precomputed = upcomingWithTargets.map((entry, index) => {
    const { exam, daysLeft, targetHours } = entry;
    const rawDays = daysLeft === 0 ? 1 : daysLeft;
    const daysAfterBuffer = Math.max(1, rawDays - effectiveBufferDays);
    const baseEffectiveStudyDays = Math.max(
      1,
      Math.round(daysAfterBuffer * (effectiveStudyDaysPerWeek / 7))
    );

    const loggedTotalSeconds = exam.subject
      ? lookupSubjectSeconds(subjectTotals, exam.subject)
      : 0;
    const loggedTodaySeconds = exam.subject
      ? lookupSubjectSeconds(todaySubjectTotals, exam.subject)
      : 0;

    const loggedTotalHours = loggedTotalSeconds / 3600;
    const loggedBeforeTodayHours = Math.max(
      0,
      (loggedTotalSeconds - loggedTodaySeconds) / 3600
    );
    const remainingAtStartOfTodayHours = Math.max(
      0,
      targetHours - loggedBeforeTodayHours
    );
    const hoursRemainingNow = Math.max(0, targetHours - loggedTotalHours);
    const isGoalMet = hoursRemainingNow <= 0.05;
    const includedInPlan = isPro || index < FREE_MAX_PLANNED_EXAMS;

    return {
      exam,
      daysLeft,
      targetHours,
      baseEffectiveStudyDays,
      loggedTotalHours,
      loggedTodaySeconds,
      remainingAtStartOfTodayHours,
      hoursRemainingNow,
      isGoalMet,
      includedInPlan,
    };
  });

  const unfinishedIncluded = precomputed.filter(
    (item) => item.includedInPlan && !item.isGoalMet
  );
  const unfinishedCount = unfinishedIncluded.length;
  const scheduledIds = new Set<number>();

  if (limit === null || unfinishedCount <= limit) {
    for (const item of precomputed) {
      if (item.includedInPlan) {
        scheduledIds.add(item.exam.id);
      }
    }
  } else {
    const forcedSet = new Set(forcedExamIds ?? []);
    const skippedSet = new Set(skippedExamIds ?? []);

    // 1. User-forced exams always appear today
    for (const item of unfinishedIncluded) {
      if (forcedSet.has(item.exam.id)) {
        scheduledIds.add(item.exam.id);
      }
    }

    // 2. Keep already-studied-today & imminent (<= 1d left) non-skipped exams
    for (const item of unfinishedIncluded) {
      if (skippedSet.has(item.exam.id) || scheduledIds.has(item.exam.id)) {
        continue;
      }
      if (item.loggedTodaySeconds > 0 || item.daysLeft <= 1) {
        scheduledIds.add(item.exam.id);
      }
    }

    // 3. Deterministic daily round-robin over remaining non-skipped exams
    const remainingPool = unfinishedIncluded.filter(
      (item) => !skippedSet.has(item.exam.id) && !scheduledIds.has(item.exam.id)
    );
    const slotsNeeded = Math.max(0, limit - scheduledIds.size);
    if (remainingPool.length > 0 && slotsNeeded > 0) {
      const dayNum = parseUtcDayNumber(todayKey || getStudyDayKeyForPlanner());
      const offset = (dayNum * limit) % remainingPool.length;
      for (let i = 0; i < Math.min(slotsNeeded, remainingPool.length); i += 1) {
        const picked = remainingPool[(offset + i) % remainingPool.length];
        scheduledIds.add(picked.exam.id);
      }
    }
  }

  const rotationActive = limit !== null && unfinishedCount > limit;

  const items: ExamDailyPlanItem[] = precomputed.map((entry) => {
    const isScheduledToday = entry.includedInPlan && scheduledIds.has(entry.exam.id);
    const isOffDay = entry.includedInPlan && !entry.isGoalMet && !isScheduledToday;

    const effectiveStudyDays =
      isScheduledToday && rotationActive && !entry.isGoalMet
        ? entry.daysLeft <= 1
          ? 1
          : Math.max(
              1,
              Math.round(
                entry.baseEffectiveStudyDays * Math.min(1, limit / unfinishedCount)
              )
            )
        : entry.baseEffectiveStudyDays;

    let todayTargetMinutes = 0;
    if (isScheduledToday || !entry.includedInPlan) {
      const rawTodayMins =
        entry.remainingAtStartOfTodayHours <= 0.01
          ? 0
          : (entry.remainingAtStartOfTodayHours / effectiveStudyDays) * 60;

      todayTargetMinutes =
        rawTodayMins <= 0
          ? 0
          : Math.min(
              Math.ceil(entry.remainingAtStartOfTodayHours * 60),
              Math.max(10, Math.round(rawTodayMins / 5) * 5)
            );
    }

    const isDoneToday =
      entry.isGoalMet ||
      (isScheduledToday &&
        (todayTargetMinutes === 0 ||
          entry.loggedTodaySeconds >= todayTargetMinutes * 60));
    const todayProgressPercent =
      todayTargetMinutes > 0
        ? Math.min(
            100,
            Math.round(
              (entry.loggedTodaySeconds / (todayTargetMinutes * 60)) * 100
            )
          )
        : 100;

    return {
      exam: entry.exam,
      daysLeft: entry.daysLeft,
      effectiveStudyDays,
      targetHours: entry.targetHours,
      loggedTotalHours: entry.loggedTotalHours,
      loggedTodaySeconds: entry.loggedTodaySeconds,
      hoursRemainingNow: entry.hoursRemainingNow,
      todayTargetMinutes,
      todayProgressPercent,
      isDoneToday,
      isGoalMet: entry.isGoalMet,
      includedInPlan: entry.includedInPlan,
      lockedByFreePlan: !entry.includedInPlan,
      isScheduledToday,
      isOffDay,
    };
  });

  const includedItems = items.filter((item) => item.includedInPlan);
  const todayItems = includedItems.filter((item) => item.isScheduledToday);
  const offDayItems = includedItems.filter((item) => item.isOffDay);
  const lockedItems = items.filter((item) => item.lockedByFreePlan);
  const byExamId: Record<number, ExamDailyPlanItem> = {};
  for (const item of items) {
    byExamId[item.exam.id] = item;
  }

  const totalTodayTargetMinutes = Math.min(
    1440,
    todayItems.reduce((sum, item) => sum + item.todayTargetMinutes, 0)
  );
  const totalTodayLoggedForPlanSeconds = todayItems.reduce(
    (sum, item) => sum + item.loggedTodaySeconds,
    0
  );

  return {
    items,
    includedItems,
    todayItems,
    offDayItems,
    lockedItems,
    byExamId,
    totalTodayTargetMinutes,
    totalTodayLoggedForPlanSeconds,
    activePlannedCount: upcomingWithTargets.length,
  };
}
