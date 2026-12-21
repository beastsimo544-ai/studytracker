"use client";

import { memo, useMemo, useState } from "react";
import {
  buildExamStudyDayGlowMap,
  DEFAULT_STUDY_GLOW,
  getStudyLocationMeta,
  STUDY_LOCATIONS,
} from "@/lib/session-tags";
import { toLocalIsoDateKey } from "@/lib/streak-freezes";
import { resolveSubjectColor } from "@/lib/subject-colors";

export type ExamCalendarItem = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
};

type ExamCountdownCalendarProps = {
  exams: ExamCalendarItem[];
  colorBySubject: Record<string, string | null>;
  sessions?: Array<{
    subject?: string;
    duration: number;
    created_at: string;
    note?: string | null;
  }>;
  highlightedExam?: ExamCalendarItem | null;
};

const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"] as const;

function diffLocalDateDays(fromKey: string, toKey: string): number {
  const [fy, fm, fd] = fromKey.split("-").map(Number);
  const [ty, tm, td] = toKey.split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 0;
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000
  );
}

function formatCompactDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  if (safe === 0) return "No study logged";
  if (safe < 60) return "<1m studied";
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hours === 0) return `${mins}m studied`;
  if (mins === 0) return `${hours}h studied`;
  return `${hours}h ${mins}m studied`;
}

function formatMonthYear(year: number, month: number): string {
  return new Date(year, month, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

function formatShortDateLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return dateKey;
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

const ExamCountdownCalendar = memo(function ExamCountdownCalendar({
  exams,
  colorBySubject,
  sessions = [],
  highlightedExam = null,
}: ExamCountdownCalendarProps) {
  const [today] = useState<Date>(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  });
  const todayKey = useMemo(() => toLocalIsoDateKey(today), [today]);

  const [viewYear, setViewYear] = useState<number>(() => today.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(() => today.getMonth());
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);

  const examsByDate = useMemo(() => {
    const map: Record<string, ExamCalendarItem[]> = {};
    for (const exam of exams) {
      if (!exam.exam_date) continue;
      if (!map[exam.exam_date]) {
        map[exam.exam_date] = [];
      }
      map[exam.exam_date].push(exam);
    }
    return map;
  }, [exams]);

  const nearestUpcomingExam = useMemo(() => {
    const upcoming = exams
      .filter((exam) => exam.exam_date && exam.exam_date >= todayKey)
      .sort((a, b) => a.exam_date.localeCompare(b.exam_date));
    return upcoming[0] ?? null;
  }, [exams, todayKey]);

  const daysUntilNextExam = useMemo(() => {
    if (!nearestUpcomingExam) return null;
    return diffLocalDateDays(todayKey, nearestUpcomingExam.exam_date);
  }, [nearestUpcomingExam, todayKey]);

  const studiedSecondsByDate = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of sessions) {
      if (!s.created_at) continue;
      const d = new Date(s.created_at);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalIsoDateKey(d);
      map[key] = (map[key] || 0) + Math.max(0, Number(s.duration) || 0);
    }
    return map;
  }, [sessions]);

  const highlightedGlowByDate = useMemo(() => {
    if (!highlightedExam?.subject) return null;
    return buildExamStudyDayGlowMap(sessions, highlightedExam.subject);
  }, [highlightedExam, sessions]);

  const highlightedStats = useMemo(() => {
    if (!highlightedGlowByDate) return null;
    const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-`;
    let monthDays = 0;
    let monthSeconds = 0;
    let totalDays = 0;
    let hasUntaggedDay = false;

    for (const [dateKey, entry] of Object.entries(highlightedGlowByDate)) {
      totalDays += 1;
      if (!entry.dominantLocation) {
        hasUntaggedDay = true;
      }
      if (dateKey.startsWith(monthPrefix)) {
        monthDays += 1;
        monthSeconds += entry.totalSeconds;
      }
    }

    return { monthDays, monthSeconds, totalDays, hasUntaggedDay };
  }, [highlightedGlowByDate, viewYear, viewMonth]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const leadingBlankCount = (firstOfMonth.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: Array<{
      key: string;
      dayNumber: number | null;
      dateKey: string | null;
    }> = [];

    for (let i = 0; i < leadingBlankCount; i += 1) {
      cells.push({ key: `blank-${i}`, dayNumber: null, dateKey: null });
    }

    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateKey = `${viewYear}-${String(viewMonth + 1).padStart(
        2,
        "0"
      )}-${String(day).padStart(2, "0")}`;
      cells.push({
        key: dateKey,
        dayNumber: day,
        dateKey,
      });
    }

    return cells;
  }, [viewYear, viewMonth]);

  const isViewingCurrentMonth =
    viewYear === today.getFullYear() && viewMonth === today.getMonth();

  const nearestExamParts = useMemo(() => {
    if (!nearestUpcomingExam) return null;
    const [y, m] = nearestUpcomingExam.exam_date.split("-").map(Number);
    if (!y || !m) return null;
    return { year: y, month: m - 1 };
  }, [nearestUpcomingExam]);

  const isViewingExamMonth = Boolean(
    nearestExamParts &&
      nearestExamParts.year === viewYear &&
      nearestExamParts.month === viewMonth
  );

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const jumpToToday = () => {
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDateKey(todayKey);
  };

  const jumpToNearestExam = () => {
    if (!nearestUpcomingExam || !nearestExamParts) return;
    setViewYear(nearestExamParts.year);
    setViewMonth(nearestExamParts.month);
    setSelectedDateKey(nearestUpcomingExam.exam_date);
  };

  const selectedExams = selectedDateKey ? examsByDate[selectedDateKey] || [] : [];
  const selectedStudiedSeconds = selectedDateKey
    ? studiedSecondsByDate[selectedDateKey] || 0
    : 0;

  let headerCountdownText = "No upcoming exams";
  let headerCountdownClass = "text-white/45";
  if (daysUntilNextExam !== null) {
    if (daysUntilNextExam === 0) {
      headerCountdownText = "Exam is today!";
      headerCountdownClass = "text-rose-300 font-semibold";
    } else if (daysUntilNextExam === 1) {
      headerCountdownText = "1 day left until next exam";
      headerCountdownClass = "text-amber-300 font-medium";
    } else {
      headerCountdownText = `${daysUntilNextExam} days left until next exam`;
      headerCountdownClass = "text-emerald-300 font-medium";
    }
  }

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">
            {formatMonthYear(viewYear, viewMonth)}
          </p>
          <p className={`mt-0.5 truncate text-[11px] ${headerCountdownClass}`}>
            {headerCountdownText}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!isViewingCurrentMonth && (
            <button
              type="button"
              onClick={jumpToToday}
              className="rounded-md border border-white/12 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-medium text-white/75 transition hover:border-white/25 hover:text-white"
            >
              Today
            </button>
          )}
          {nearestUpcomingExam && !isViewingExamMonth && (
            <button
              type="button"
              onClick={jumpToNearestExam}
              className="rounded-md border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-200 transition hover:bg-amber-500/20"
            >
              Exam &rarr;
            </button>
          )}
          <button
            type="button"
            aria-label="Previous month"
            onClick={goPrevMonth}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 text-xs text-white/65 transition hover:border-white/25 hover:text-white"
          >
            &lsaquo;
          </button>
          <button
            type="button"
            aria-label="Next month"
            onClick={goNextMonth}
            className="flex h-6 w-6 items-center justify-center rounded-md border border-white/10 text-xs text-white/65 transition hover:border-white/25 hover:text-white"
          >
            &rsaquo;
          </button>
        </div>
      </div>

      {/* Weekday Labels */}
      <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wider text-white/35">
        {WEEKDAY_LABELS.map((label, idx) => (
          <div key={`${label}-${idx}`}>{label}</div>
        ))}
      </div>

      {/* Day Grid */}
      <div className="mt-1.5 grid grid-cols-7 gap-1">
        {calendarCells.map((cell) => {
          if (!cell.dateKey || cell.dayNumber === null) {
            return <div key={cell.key} className="aspect-square" />;
          }

          const dateKey = cell.dateKey;
          const isPassed = dateKey < todayKey;
          const isToday = dateKey === todayKey;
          const examsOnDay = examsByDate[dateKey] || [];
          const hasExam = examsOnDay.length > 0;
          const isRunway =
            !isPassed &&
            !isToday &&
            Boolean(nearestUpcomingExam) &&
            dateKey < (nearestUpcomingExam?.exam_date ?? "");
          const isSelected = selectedDateKey === dateKey;
          const studiedSec = studiedSecondsByDate[dateKey] || 0;
          const glowEntry = highlightedGlowByDate?.[dateKey] ?? null;
          const isHighlightedExamDate = Boolean(
            highlightedExam && highlightedExam.exam_date === dateKey
          );
          const dominantMeta = glowEntry
            ? getStudyLocationMeta(glowEntry.dominantLocation)
            : undefined;
          const glowRgb = glowEntry
            ? dominantMeta?.glowRgb ?? DEFAULT_STUDY_GLOW.rgb
            : null;
          const glowStyle = glowRgb
            ? {
                borderColor: `rgba(${glowRgb}, 0.92)`,
                backgroundColor: `rgba(${glowRgb}, 0.24)`,
                boxShadow: `0 0 14px rgba(${glowRgb}, 0.55), inset 0 0 8px rgba(${glowRgb}, 0.25)`,
              }
            : undefined;
          const isDimmedByHover = Boolean(
            highlightedGlowByDate && !glowEntry && !isHighlightedExamDate
          );

          let cellClasses =
            "border-white/[0.05] bg-transparent text-white/55 hover:border-white/20";
          if (glowEntry) {
            cellClasses = "font-semibold text-white";
          } else if (isPassed) {
            cellClasses =
              "border-white/[0.04] bg-white/[0.015] text-white/30 hover:border-rose-500/35";
          } else if (isToday && hasExam) {
            cellClasses =
              "border-rose-400/80 bg-rose-500/15 font-semibold text-white ring-1 ring-rose-400/40";
          } else if (isToday) {
            cellClasses =
              "border-emerald-400/75 bg-emerald-500/15 font-semibold text-white ring-1 ring-emerald-400/35";
          } else if (hasExam) {
            cellClasses =
              "border-amber-400/50 bg-amber-500/10 font-semibold text-white hover:border-amber-300";
          } else if (isRunway) {
            cellClasses =
              "border-white/[0.09] bg-white/[0.04] text-white/85 hover:border-white/25";
          }

          const tooltipParts = [formatShortDateLabel(dateKey)];
          if (isPassed) tooltipParts.push("Passed");
          if (isToday) tooltipParts.push("Today");
          if (hasExam) {
            tooltipParts.push(
              `Exam: ${examsOnDay.map((e) => e.title).join(", ")}`
            );
          }
          if (glowEntry && highlightedExam?.subject) {
            tooltipParts.push(
              `${highlightedExam.subject}: ${formatCompactDuration(glowEntry.totalSeconds)}`
            );
            if (glowEntry.locations.length > 0) {
              const locLabels = glowEntry.locations
                .map((id) => {
                  const meta = getStudyLocationMeta(id);
                  return meta ? `${meta.emoji} ${meta.label}` : null;
                })
                .filter(Boolean)
                .join(", ");
              if (locLabels) tooltipParts.push(locLabels);
            }
          } else if (studiedSec > 0) {
            tooltipParts.push(formatCompactDuration(studiedSec));
          }

          return (
            <button
              key={dateKey}
              type="button"
              onClick={() =>
                setSelectedDateKey((prev) =>
                  prev === dateKey ? null : dateKey
                )
              }
              style={glowStyle}
              title={tooltipParts.join(" · ")}
              aria-label={tooltipParts.join(", ")}
              className={`relative flex aspect-square flex-col items-center justify-center rounded-lg border text-[11px] tabular-nums transition ${cellClasses} ${
                isSelected ? "ring-2 ring-white/60" : ""
              } ${
                isHighlightedExamDate
                  ? "ring-2 ring-amber-300/90"
                  : ""
              } ${isDimmedByHover ? "opacity-45" : ""}`}
            >
              <span className="relative z-10 leading-none">{cell.dayNumber}</span>

              {glowEntry && glowEntry.locations.length > 1 && (
                <span className="pointer-events-none absolute right-0.5 top-0.5 flex items-center gap-0.5">
                  {glowEntry.locations.slice(1, 3).map((locId) => {
                    const meta = getStudyLocationMeta(locId);
                    if (!meta) return null;
                    return (
                      <span
                        key={locId}
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: meta.glowHex }}
                      />
                    );
                  })}
                </span>
              )}

              {isPassed && (
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)]"
                >
                  <path
                    d="M5.5 6.5 L18.5 17.5"
                    stroke="#f43f5e"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    opacity={glowEntry ? "0.18" : "0.82"}
                  />
                  <path
                    d="M18.2 5.8 L5.8 18.2"
                    stroke="#f43f5e"
                    strokeWidth="2.3"
                    strokeLinecap="round"
                    opacity={glowEntry ? "0.18" : "0.82"}
                  />
                </svg>
              )}

              {hasExam && (
                <span className="pointer-events-none absolute bottom-1 flex items-center gap-0.5">
                  {examsOnDay.slice(0, 3).map((ex) => (
                    <span
                      key={ex.id}
                      className="h-1.5 w-1.5 rounded-full"
                      style={{
                        backgroundColor: ex.subject
                          ? resolveSubjectColor(ex.subject, colorBySubject)
                          : "#f59e0b",
                      }}
                    />
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Selected Day or Next Exam Detail Strip */}
      <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#111113] px-2.5 py-2 text-[11px]">
        {highlightedExam && highlightedStats ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 font-medium text-white/90">
              <span aria-hidden="true">✨</span>
              <span className="truncate">
                {highlightedExam.subject || highlightedExam.title}
              </span>
            </span>
            <span className="shrink-0 text-[10px] text-white/55 tabular-nums">
              {highlightedStats.monthDays > 0
                ? `${highlightedStats.monthDays}d · ${formatCompactDuration(highlightedStats.monthSeconds).replace(" studied", "")}`
                : highlightedStats.totalDays > 0
                  ? `${highlightedStats.totalDays}d total`
                  : "No sessions yet"}
            </span>
          </div>
        ) : selectedDateKey ? (
          selectedExams.length > 0 ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-white/50">
                <span className="font-medium text-white/80">
                  {formatShortDateLabel(selectedDateKey)}
                </span>
                <span>
                  {(() => {
                    const diff = diffLocalDateDays(todayKey, selectedDateKey);
                    if (diff < 0) return "Passed";
                    if (diff === 0) return "Today!";
                    if (diff === 1) return "Tomorrow";
                    return `${diff}d left`;
                  })()}
                </span>
              </div>
              {selectedExams.map((ex) => (
                <div
                  key={ex.id}
                  className="flex items-center gap-1.5 text-white/90"
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{
                      backgroundColor: ex.subject
                        ? resolveSubjectColor(ex.subject, colorBySubject)
                        : "#f59e0b",
                    }}
                  />
                  <span className="truncate font-medium">{ex.title}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 text-white/60">
              <span>
                <span className="font-medium text-white/85">
                  {formatShortDateLabel(selectedDateKey)}
                </span>
                {selectedDateKey < todayKey ? " · Crossed off" : ""}
              </span>
              <span className="truncate text-white/50">
                {selectedDateKey <= todayKey
                  ? formatCompactDuration(selectedStudiedSeconds)
                  : "Upcoming"}
              </span>
            </div>
          )
        ) : nearestUpcomingExam ? (
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5 text-white/80">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: nearestUpcomingExam.subject
                    ? resolveSubjectColor(
                        nearestUpcomingExam.subject,
                        colorBySubject
                      )
                    : "#f59e0b",
                }}
              />
              <span className="truncate font-medium">
                Next: {nearestUpcomingExam.title}
              </span>
            </span>
            <span className="shrink-0 text-white/45 tabular-nums">
              {formatShortDateLabel(nearestUpcomingExam.exam_date)}
            </span>
          </div>
        ) : (
          <p className="text-white/45">
            Tap any day to inspect study history or exam pins.
          </p>
        )}
      </div>

      {/* Legend */}
      {highlightedExam && highlightedStats ? (
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-0.5 text-[10px] text-white/55">
          {STUDY_LOCATIONS.map((loc) => (
            <span key={loc.id} className="inline-flex items-center gap-1">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: loc.glowHex,
                  boxShadow: `0 0 6px rgba(${loc.glowRgb}, 0.8)`,
                }}
              />
              <span>
                {loc.emoji} {loc.label}
              </span>
            </span>
          ))}
          {highlightedStats.hasUntaggedDay && (
            <span className="inline-flex items-center gap-1">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: DEFAULT_STUDY_GLOW.hex,
                  boxShadow: `0 0 6px rgba(${DEFAULT_STUDY_GLOW.rgb}, 0.8)`,
                }}
              />
              <span>Other</span>
            </span>
          )}
        </div>
      ) : (
        <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5 text-[10px] text-white/45">
          <span className="flex items-center gap-1">
            <svg
              viewBox="0 0 16 16"
              aria-hidden="true"
              className="h-3 w-3 shrink-0"
            >
              <path
                d="M3.5 3.5 L12.5 12.5"
                stroke="#f43f5e"
                strokeWidth="2"
                strokeLinecap="round"
              />
              <path
                d="M12.5 3.5 L3.5 12.5"
                stroke="#f43f5e"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
            Passed
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded border border-emerald-400/75 bg-emerald-500/20" />
            Today
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-amber-400" />
            Exam
          </span>
        </div>
      )}
    </div>
  );
});

export default ExamCountdownCalendar;
