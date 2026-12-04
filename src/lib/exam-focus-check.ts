export type FocusCheckExam = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
};

export type FocusCheckSession = {
  subject: string;
  duration: number;
  created_at: string;
};

export type NeglectedExamAlert = {
  examId: number;
  title: string;
  subject: string;
  examDate: string;
  daysLeft: number;
  thisWeekSeconds: number;
  daysSinceLastStudied: number | null;
};

export type NeglectedSubjectAlert = {
  subject: string;
  thisWeekSeconds: number;
  daysSinceLastStudied: number | null;
};

export function formatFocusCheckDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  if (safe === 0) return "0m";
  if (safe < 60) return `${safe}s`;
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

export function analyzeExamFocusCheck({
  exams,
  sessions,
  subjects = [],
  now = new Date(),
}: {
  exams: FocusCheckExam[];
  sessions: FocusCheckSession[];
  subjects?: string[];
  now?: Date;
}): {
  examAlerts: NeglectedExamAlert[];
  generalNeglectedSubjects: NeglectedSubjectAlert[];
  hasAlerts: boolean;
} {
  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  const thisWeekStart = new Date(todayStart);
  const day = todayStart.getDay();
  const daysSinceMonday = day === 0 ? 6 : day - 1;
  thisWeekStart.setDate(todayStart.getDate() - daysSinceMonday);

  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);

  const thisWeekBySubject: Record<string, number> = {};
  const lastStudiedMsBySubject: Record<string, number> = {};
  let totalThisWeekSeconds = 0;

  for (const s of sessions) {
    const dur = Math.max(0, Number(s.duration) || 0);
    if (dur <= 0 || !s.subject) continue;

    const dt = new Date(s.created_at);
    const ms = dt.getTime();
    if (Number.isNaN(ms)) continue;

    if (
      !lastStudiedMsBySubject[s.subject] ||
      ms > lastStudiedMsBySubject[s.subject]
    ) {
      lastStudiedMsBySubject[s.subject] = ms;
    }

    if (dt >= thisWeekStart && dt <= endOfToday) {
      thisWeekBySubject[s.subject] = (thisWeekBySubject[s.subject] || 0) + dur;
      totalThisWeekSeconds += dur;
    }
  }

  const nowMs = now.getTime();
  const getDaysSince = (subject: string): number | null => {
    const lastMs = lastStudiedMsBySubject[subject];
    if (!lastMs) return null;
    return Math.max(0, Math.floor((nowMs - lastMs) / (24 * 60 * 60 * 1000)));
  };

  const upcomingWithSubject = exams
    .filter((ex) => Boolean(ex.subject && ex.subject.trim()))
    .map((ex) => {
      const [y, m, d] = ex.exam_date.split("-").map(Number);
      const target = new Date(y, (m || 1) - 1, d || 1);
      target.setHours(0, 0, 0, 0);
      const daysLeft = Math.round(
        (target.getTime() - todayStart.getTime()) / (24 * 60 * 60 * 1000)
      );
      return { ex, subject: (ex.subject as string).trim(), daysLeft };
    })
    .filter((entry) => entry.daysLeft >= 0)
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const seenSubjects = new Set<string>();
  const examAlerts: NeglectedExamAlert[] = [];

  for (const { ex, subject, daysLeft } of upcomingWithSubject) {
    const lowerKey = subject.toLowerCase();
    if (seenSubjects.has(lowerKey)) continue;

    const thisWeekSeconds = thisWeekBySubject[subject] || 0;
    const isNeglected =
      thisWeekSeconds < 30 * 60 ||
      (daysLeft <= 14 && thisWeekSeconds < 60 * 60);

    if (!isNeglected) continue;

    seenSubjects.add(lowerKey);
    examAlerts.push({
      examId: ex.id,
      title: ex.title,
      subject,
      examDate: ex.exam_date,
      daysLeft,
      thisWeekSeconds,
      daysSinceLastStudied: getDaysSince(subject),
    });
  }

  examAlerts.sort((a, b) => {
    if (a.thisWeekSeconds === 0 && b.thisWeekSeconds !== 0) return -1;
    if (a.thisWeekSeconds !== 0 && b.thisWeekSeconds === 0) return 1;
    if (a.daysLeft !== b.daysLeft) return a.daysLeft - b.daysLeft;
    return a.thisWeekSeconds - b.thisWeekSeconds;
  });

  const generalNeglectedSubjects: NeglectedSubjectAlert[] = [];
  for (const rawSubject of subjects) {
    const subject = rawSubject.trim();
    if (!subject) continue;
    const lowerKey = subject.toLowerCase();
    if (seenSubjects.has(lowerKey)) continue;

    const thisWeekSeconds = thisWeekBySubject[subject] || 0;
    const daysSinceLastStudied = getDaysSince(subject);
    if (
      thisWeekSeconds === 0 &&
      (totalThisWeekSeconds > 0 ||
        (daysSinceLastStudied !== null && daysSinceLastStudied >= 5))
    ) {
      seenSubjects.add(lowerKey);
      generalNeglectedSubjects.push({
        subject,
        thisWeekSeconds,
        daysSinceLastStudied,
      });
    }
  }

  generalNeglectedSubjects.sort((a, b) => {
    const aDays = a.daysSinceLastStudied ?? 9999;
    const bDays = b.daysSinceLastStudied ?? 9999;
    return bDays - aDays;
  });

  const cappedGeneral = generalNeglectedSubjects.slice(0, 3);

  return {
    examAlerts,
    generalNeglectedSubjects: cappedGeneral,
    hasAlerts: examAlerts.length > 0 || cappedGeneral.length > 0,
  };
}
