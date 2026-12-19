import type { MockScoreEntry } from "./mock-scores";
import { lookupSubjectSeconds, subjectsMatch } from "./subject-matching.ts";

export type PriorityExamInput = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

export type StudyPriorityAdvice = {
  examId: number;
  examTitle: string;
  subject: string;
  daysLeft: number;
  remainingHours: number;
  latestMockPercent: number | null;
  reason: string;
};

export function computeStudyPriorityAdvice({
  exams,
  subjectTotals,
  mockScores,
  getDaysRemaining,
}: {
  exams: PriorityExamInput[];
  subjectTotals: Record<string, number>;
  mockScores: MockScoreEntry[];
  getDaysRemaining: (dateStr: string) => number;
}): StudyPriorityAdvice | null {
  const upcoming = exams.filter((e) => getDaysRemaining(e.exam_date) >= 0);
  if (upcoming.length === 0) return null;

  let best: { score: number; advice: StudyPriorityAdvice } | null = null;

  for (const exam of upcoming) {
    const daysLeft = getDaysRemaining(exam.exam_date);
    const subjectName = exam.subject || exam.title;
    const loggedHours = exam.subject
      ? lookupSubjectSeconds(subjectTotals, exam.subject) / 3600
      : 0;
    const targetHours =
      typeof exam.target_hours === "number" && exam.target_hours > 0
        ? exam.target_hours
        : 20;
    const remainingHours = Math.max(0, Math.round((targetHours - loggedHours) * 10) / 10);

    const matchingMocks = mockScores
      .filter(
        (m) =>
          m.examId === exam.id ||
          (exam.subject && subjectsMatch(m.subject, exam.subject))
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    const latestMockPercent =
      matchingMocks.length > 0
        ? matchingMocks[matchingMocks.length - 1].percent
        : null;

    // Higher score = higher urgency
    const urgencyDays = Math.max(1, 30 - Math.min(29, daysLeft)) * 2.4;
    const hoursWeight = Math.min(40, remainingHours);
    const mockPenalty =
      latestMockPercent !== null ? Math.max(0, 100 - latestMockPercent) * 0.6 : 0;

    const totalScore = urgencyDays + hoursWeight + mockPenalty;

    const reasonParts: string[] = [
      daysLeft === 0 ? "exam is today" : `${daysLeft}d left`,
    ];
    if (remainingHours > 0) {
      reasonParts.push(`${remainingHours}h remaining`);
    }
    if (latestMockPercent !== null) {
      reasonParts.push(`latest mock ${latestMockPercent}%`);
    }

    if (!best || totalScore > best.score) {
      best = {
        score: totalScore,
        advice: {
          examId: exam.id,
          examTitle: exam.title,
          subject: subjectName,
          daysLeft,
          remainingHours,
          latestMockPercent,
          reason: reasonParts.join(" · "),
        },
      };
    }
  }

  return best?.advice ?? null;
}
