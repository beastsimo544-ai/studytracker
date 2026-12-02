import { Capacitor } from "@capacitor/core";

export type CalendarSessionItem = {
  id?: number;
  subject: string;
  duration: number;
  created_at: string;
  note?: string | null;
};

export type CalendarExamItem = {
  id?: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

function formatUtcIcsDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getUTCFullYear() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    "T" +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z"
  );
}

function formatIcsDateOnly(dateKey: string, addDays = 0): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + addDays));
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    dt.getUTCFullYear() +
    pad(dt.getUTCMonth() + 1) +
    pad(dt.getUTCDate())
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatDurationLabel(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${Math.max(1, mins)}m`;
}

export function buildGoogleCalendarSessionUrl(
  session: CalendarSessionItem
): string {
  const end = new Date(session.created_at);
  const safeEnd = Number.isNaN(end.getTime()) ? new Date() : end;
  const durationMs = Math.max(60, Number(session.duration) || 60) * 1000;
  const start = new Date(safeEnd.getTime() - durationMs);

  const title = `Study: ${session.subject} (${formatDurationLabel(session.duration)})`;
  const detailsParts = [
    `Logged on StudyTracker`,
    `Subject: ${session.subject}`,
    `Duration: ${formatDurationLabel(session.duration)}`,
  ];
  if (session.note) {
    detailsParts.push(`Note: ${session.note}`);
  }

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${formatUtcIcsDateTime(start)}/${formatUtcIcsDateTime(safeEnd)}`,
    details: detailsParts.join("\n"),
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildGoogleCalendarExamUrl(exam: CalendarExamItem): string {
  const startKey = formatIcsDateOnly(exam.exam_date, 0);
  const endKey = formatIcsDateOnly(exam.exam_date, 1);
  const title = exam.subject
    ? `Exam: ${exam.title} (${exam.subject})`
    : `Exam: ${exam.title}`;
  const details = [
    `StudyTracker Exam Countdown`,
    exam.subject ? `Subject: ${exam.subject}` : null,
    exam.target_hours ? `Study Target: ${exam.target_hours}h` : null,
  ]
    .filter(Boolean)
    .join("\n");

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${startKey}/${endKey}`,
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildStudyCalendarIcs(
  sessions: CalendarSessionItem[],
  exams: CalendarExamItem[] = []
): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//StudyTracker//Study Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:StudyTracker Study Log & Exams",
  ];

  const stamp = formatUtcIcsDateTime(new Date());

  sessions.forEach((session, index) => {
    const end = new Date(session.created_at);
    if (Number.isNaN(end.getTime())) return;
    const durationMs = Math.max(60, Number(session.duration) || 60) * 1000;
    const start = new Date(end.getTime() - durationMs);
    const uid = `st-session-${session.id ?? index}-${end.getTime()}@studyingtracker.com`;
    const summary = `Study: ${session.subject} (${formatDurationLabel(session.duration)})`;
    const desc = session.note
      ? `${session.note} — StudyTracker session`
      : `StudyTracker session (${formatDurationLabel(session.duration)})`;

    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatUtcIcsDateTime(start)}`,
      `DTEND:${formatUtcIcsDateTime(end)}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(desc)}`,
      "END:VEVENT"
    );
  });

  exams.forEach((exam, index) => {
    if (!exam.exam_date) return;
    const startKey = formatIcsDateOnly(exam.exam_date, 0);
    const endKey = formatIcsDateOnly(exam.exam_date, 1);
    const uid = `st-exam-${exam.id ?? index}-${startKey}@studyingtracker.com`;
    const summary = exam.subject
      ? `Exam: ${exam.title} (${exam.subject})`
      : `Exam: ${exam.title}`;
    const descParts = ["StudyTracker Exam Countdown"];
    if (exam.subject) descParts.push(`Subject: ${exam.subject}`);
    if (exam.target_hours) descParts.push(`Target: ${exam.target_hours}h`);

    lines.push(
      "BEGIN:VEVENT",
      `UID:${uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${startKey}`,
      `DTEND;VALUE=DATE:${endKey}`,
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descParts.join(" · "))}`,
      "END:VEVENT"
    );
  });

  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}

export async function exportStudyCalendarIcs(
  sessions: CalendarSessionItem[],
  exams: CalendarExamItem[] = [],
  filenamePrefix = "studytracker-calendar"
): Promise<"downloaded" | "shared" | "cancelled"> {
  const icsContent = buildStudyCalendarIcs(sessions, exams);
  const todayStr = new Date().toISOString().slice(0, 10);
  const filename = `${filenamePrefix}-${todayStr}.ics`;

  if (
    Capacitor.isNativePlatform() &&
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      const file = new File([icsContent], filename, {
        type: "text/calendar;charset=utf-8",
      });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: "StudyTracker Calendar (.ics)",
          files: [file],
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        return "cancelled";
      }
    }
  }

  const blob = new Blob([icsContent], {
    type: "text/calendar;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return "downloaded";
}
