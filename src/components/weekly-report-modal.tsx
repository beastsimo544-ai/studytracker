"use client";

import { useEffect, useMemo, useState } from "react";
import { ProBadge, ProFeatureLockCard } from "@/components/pro-gate-badge";
import { resolveSubjectColor } from "@/lib/subject-colors";
import { lookupSubjectSeconds } from "@/lib/subject-matching";

export type WeeklyReportSession = {
  subject: string;
  duration: number;
  created_at: string;
};

export type WeeklyReportExam = {
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

function formatDurationShort(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  if (hrs > 0 && mins > 0) return `${hrs}h ${mins}m`;
  if (hrs > 0) return `${hrs}h`;
  return `${mins}m`;
}

function formatHourRange(hour24: number): string {
  const fmt = (h: number) => {
    const normalized = ((h % 24) + 24) % 24;
    const suffix = normalized >= 12 ? "PM" : "AM";
    const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
    return `${h12} ${suffix}`;
  };
  return `${fmt(hour24)} – ${fmt(hour24 + 1)}`;
}

export default function WeeklyReportModal({
  open,
  onClose,
  sessions,
  exams,
  colorBySubject,
  username,
  isPro,
}: {
  open: boolean;
  onClose: () => void;
  sessions: WeeklyReportSession[];
  exams: WeeklyReportExam[];
  colorBySubject: Record<string, string | null>;
  username: string | null;
  isPro: boolean;
}) {
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  const report = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    const daysSinceMonday = day === 0 ? 6 : day - 1;

    const thisWeekStart = new Date(now);
    thisWeekStart.setDate(now.getDate() - daysSinceMonday);
    thisWeekStart.setHours(0, 0, 0, 0);

    const lastWeekStart = new Date(thisWeekStart);
    lastWeekStart.setDate(thisWeekStart.getDate() - 7);

    const endOfToday = new Date(now);
    endOfToday.setHours(23, 59, 59, 999);

    const thisWeekSessions = sessions.filter((s) => {
      const dt = new Date(s.created_at);
      return dt >= thisWeekStart && dt <= endOfToday;
    });

    const lastWeekSessions = sessions.filter((s) => {
      const dt = new Date(s.created_at);
      return dt >= lastWeekStart && dt < thisWeekStart;
    });

    const thisWeekSeconds = thisWeekSessions.reduce(
      (sum, s) => sum + (Number(s.duration) || 0),
      0
    );
    const lastWeekSeconds = lastWeekSessions.reduce(
      (sum, s) => sum + (Number(s.duration) || 0),
      0
    );

    const deltaPercent =
      lastWeekSeconds > 0
        ? Math.round(
            ((thisWeekSeconds - lastWeekSeconds) / lastWeekSeconds) * 100
          )
        : thisWeekSeconds > 0
          ? 100
          : 0;

    const activeDayKeys = new Set(
      thisWeekSessions.map((s) => {
        const dt = new Date(s.created_at);
        return `${dt.getFullYear()}-${dt.getMonth()}-${dt.getDate()}`;
      })
    );

    const hourBuckets = Array.from({ length: 24 }, () => 0);
    const subjectTotals: Record<string, number> = {};

    for (const s of thisWeekSessions) {
      const dt = new Date(s.created_at);
      const dur = Number(s.duration) || 0;
      hourBuckets[dt.getHours()] += dur;
      subjectTotals[s.subject] = (subjectTotals[s.subject] || 0) + dur;
    }

    let peakHour = 19;
    let peakHourSeconds = 0;
    hourBuckets.forEach((secs, idx) => {
      if (secs > peakHourSeconds) {
        peakHourSeconds = secs;
        peakHour = idx;
      }
    });

    const sortedSubjects = Object.entries(subjectTotals)
      .map(([subject, seconds]) => ({
        subject,
        seconds,
        color: resolveSubjectColor(subject, colorBySubject),
      }))
      .sort((a, b) => b.seconds - a.seconds);

    const todayZero = new Date(now);
    todayZero.setHours(0, 0, 0, 0);

    const upcomingExams = exams
      .filter((ex) => {
        if (!ex.subject) return false;
        const [y, m, d] = ex.exam_date.split("-").map(Number);
        const target = new Date(y, (m || 1) - 1, d || 1);
        target.setHours(0, 0, 0, 0);
        return target >= todayZero;
      })
      .map((ex) => ({
        title: ex.title,
        subject: ex.subject as string,
        exam_date: ex.exam_date,
        thisWeekSeconds: lookupSubjectSeconds(
          subjectTotals,
          ex.subject as string
        ),
      }))
      .sort((a, b) => a.thisWeekSeconds - b.thisWeekSeconds);

    const dailyBars = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
      (label, i) => {
        const d = new Date(thisWeekStart);
        d.setDate(thisWeekStart.getDate() + i);
        const secs = thisWeekSessions
          .filter((s) => {
            const sd = new Date(s.created_at);
            return (
              sd.getFullYear() === d.getFullYear() &&
              sd.getMonth() === d.getMonth() &&
              sd.getDate() === d.getDate()
            );
          })
          .reduce((acc, s) => acc + (Number(s.duration) || 0), 0);
        return { label, seconds: secs };
      }
    );

    const maxDaySeconds = Math.max(
      ...dailyBars.map((b) => b.seconds),
      1
    );

    return {
      thisWeekSeconds,
      lastWeekSeconds,
      deltaPercent,
      activeDays: activeDayKeys.size,
      sessionsCount: thisWeekSessions.length,
      peakHourLabel:
        peakHourSeconds > 0 ? formatHourRange(peakHour) : "No sessions yet",
      topSubject: sortedSubjects[0] ?? null,
      sortedSubjects: sortedSubjects.slice(0, 4),
      neglectedExam: upcomingExams[0] ?? null,
      dailyBars,
      maxDaySeconds,
      weekRangeLabel: `${thisWeekStart.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })} – ${now.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
      })}`,
    };
  }, [sessions, exams, colorBySubject]);

  if (!open) return null;

  const handleDownloadPng = async () => {
    if (!isPro || isDownloading) return;
    setIsDownloading(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 1080;
      canvas.height = 1350;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Dark gradient background
      const grad = ctx.createLinearGradient(0, 0, 1080, 1350);
      grad.addColorStop(0, "#09090b");
      grad.addColorStop(0.5, "#0f1512");
      grad.addColorStop(1, "#09090b");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1080, 1350);

      // Border card
      ctx.strokeStyle = "rgba(16,185,129,0.35)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(48, 48, 984, 1254, 36);
      ctx.stroke();

      // Header
      ctx.fillStyle = "#10b981";
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.fillText("STUDYTRACKER PRO · WEEKLY REPORT", 96, 128);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 52px system-ui, sans-serif";
      ctx.fillText(
        username ? `@${username}'s Week` : "Weekly Study Summary",
        96,
        198
      );

      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = "28px system-ui, sans-serif";
      ctx.fillText(report.weekRangeLabel, 96, 244);

      // Total hours hero box
      ctx.fillStyle = "#111113";
      ctx.beginPath();
      ctx.roundRect(96, 290, 888, 200, 28);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.1)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.font = "26px system-ui, sans-serif";
      ctx.fillText("TOTAL STUDIED THIS WEEK", 136, 352);

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 76px system-ui, monospace";
      ctx.fillText(formatDurationShort(report.thisWeekSeconds), 136, 444);

      const deltaText =
        report.deltaPercent >= 0
          ? `+${report.deltaPercent}% vs last week`
          : `${report.deltaPercent}% vs last week`;
      ctx.fillStyle = report.deltaPercent >= 0 ? "#6ee7b7" : "#fca5a5";
      ctx.font = "bold 30px system-ui, sans-serif";
      ctx.fillText(deltaText, 610, 434);

      // Insights row
      const insights = [
        { label: "ACTIVE DAYS", val: `${report.activeDays} / 7 days` },
        { label: "PEAK FOCUS HOUR", val: report.peakHourLabel },
        {
          label: "TOP SUBJECT",
          val: report.topSubject
            ? `${report.topSubject.subject} (${formatDurationShort(report.topSubject.seconds)})`
            : "None yet",
        },
      ];
      insights.forEach((item, idx) => {
        const y = 528 + idx * 96;
        ctx.fillStyle = "#111113";
        ctx.beginPath();
        ctx.roundRect(96, y, 888, 78, 20);
        ctx.fill();
        ctx.fillStyle = "rgba(255,255,255,0.5)";
        ctx.font = "22px system-ui, sans-serif";
        ctx.fillText(item.label, 132, y + 48);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 28px system-ui, sans-serif";
        ctx.fillText(item.val, 440, y + 48);
      });

      // 7-day bar chart
      ctx.fillStyle = "#111113";
      ctx.beginPath();
      ctx.roundRect(96, 845, 888, 340, 28);
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,0.6)";
      ctx.font = "bold 24px system-ui, sans-serif";
      ctx.fillText("DAILY BREAKDOWN", 132, 900);

      report.dailyBars.forEach((bar, i) => {
        const x = 148 + i * 116;
        const barMaxH = 160;
        const barH =
          bar.seconds > 0
            ? Math.max(12, Math.round((bar.seconds / report.maxDaySeconds) * barMaxH))
            : 4;
        const baseY = 1105;
        ctx.fillStyle = bar.seconds > 0 ? "#10b981" : "rgba(255,255,255,0.15)";
        ctx.beginPath();
        ctx.roundRect(x, baseY - barH, 68, barH, 10);
        ctx.fill();

        ctx.fillStyle = "rgba(255,255,255,0.6)";
        ctx.font = "22px system-ui, sans-serif";
        ctx.fillText(bar.label, x + 10, baseY + 38);
      });

      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.font = "24px system-ui, sans-serif";
      ctx.fillText("studyingtracker.com", 96, 1248);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), "image/png")
      );
      if (!blob) return;

      const filename = `studytracker-weekly-report-${new Date().toISOString().slice(0, 10)}.png`;
      const file = new File([blob], filename, { type: "image/png" });

      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        try {
          await navigator.share({
            title: "My StudyTracker Weekly Report",
            files: [file],
          });
          return;
        } catch {
          // Fall back to download
        }
      }

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="weekly-report-title"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/12 bg-[#111113] p-5 shadow-2xl sm:p-6"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="weekly-report-title"
                className="text-lg font-bold text-white sm:text-xl"
              >
                Weekly Study Report
              </h2>
              <ProBadge />
            </div>
            <p className="mt-0.5 text-xs text-white/55">
              {report.weekRangeLabel} &middot; Insights &amp; downloadable recap
              card
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="h-8 rounded-lg border border-white/12 px-3 text-xs font-medium text-white/75 transition hover:border-white/25 hover:text-white"
          >
            Close
          </button>
        </div>

        {!isPro ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-white/[0.08] bg-[#09090b] p-5 opacity-70 blur-[2px]">
              <p className="text-xs text-white/50">Weekly Recap Preview</p>
              <p className="mt-1 font-mono text-3xl font-bold text-white">
                {formatDurationShort(report.thisWeekSeconds)}
              </p>
              <p className="mt-2 text-xs text-white/60">
                Peak Focus Hour &middot; Week-over-Week Growth &middot; Neglected
                Exam Subjects &middot; Exportable PNG Card
              </p>
            </div>
            <ProFeatureLockCard
              title="Unlock Weekly Study Report Cards"
              description="See your peak focus hours, week-over-week growth, neglected upcoming exam subjects, and download a shareable PNG weekly summary card."
            />
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
                <p className="text-[11px] text-white/50">This Week</p>
                <p className="mt-1 font-mono text-xl font-bold text-white tabular-nums">
                  {formatDurationShort(report.thisWeekSeconds)}
                </p>
                <p
                  className={`mt-0.5 text-[11px] font-semibold ${
                    report.deltaPercent >= 0
                      ? "text-emerald-300"
                      : "text-rose-300"
                  }`}
                >
                  {report.deltaPercent >= 0 ? "+" : ""}
                  {report.deltaPercent}% vs last week
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
                <p className="text-[11px] text-white/50">Peak Focus Hour</p>
                <p className="mt-1 text-base font-bold text-amber-200 sm:text-lg">
                  {report.peakHourLabel}
                </p>
                <p className="mt-0.5 text-[11px] text-white/50">
                  Most productive window
                </p>
              </div>

              <div className="col-span-2 rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 sm:col-span-1">
                <p className="text-[11px] text-white/50">Consistency</p>
                <p className="mt-1 font-mono text-xl font-bold text-emerald-300 tabular-nums">
                  {report.activeDays} / 7 days
                </p>
                <p className="mt-0.5 text-[11px] text-white/50">
                  {report.sessionsCount}{" "}
                  {report.sessionsCount === 1 ? "session" : "sessions"} logged
                </p>
              </div>
            </div>

            {/* Daily Bars */}
            <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-4">
              <p className="text-xs font-semibold text-white/80">
                Daily Rhythm This Week
              </p>
              <div className="mt-3 flex h-28 items-end justify-between gap-2">
                {report.dailyBars.map((bar) => {
                  const pct =
                    bar.seconds > 0
                      ? Math.max(8, Math.round((bar.seconds / report.maxDaySeconds) * 100))
                      : 0;
                  return (
                    <div
                      key={bar.label}
                      className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
                    >
                      <span className="text-[10px] text-white/55 tabular-nums">
                        {bar.seconds > 0 ? formatDurationShort(bar.seconds) : "0m"}
                      </span>
                      <div
                        className={`w-full max-w-8 rounded-t-md ${
                          bar.seconds > 0 ? "bg-emerald-400" : "bg-white/10"
                        }`}
                        style={{ height: bar.seconds > 0 ? `${pct}%` : "3px" }}
                      />
                      <span className="text-[11px] text-white/50">
                        {bar.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Subject & Exam Insights */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
                <p className="text-xs font-semibold text-white">
                  Top Subjects This Week
                </p>
                {report.sortedSubjects.length === 0 ? (
                  <p className="mt-2 text-xs text-white/45">
                    No sessions logged yet this week.
                  </p>
                ) : (
                  <div className="mt-2.5 space-y-2">
                    {report.sortedSubjects.map((item) => (
                      <div
                        key={item.subject}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="truncate text-white/85">
                            {item.subject}
                          </span>
                        </div>
                        <span className="font-mono font-semibold text-white tabular-nums">
                          {formatDurationShort(item.seconds)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5">
                <p className="text-xs font-semibold text-white">
                  Exam Focus Check
                </p>
                {report.neglectedExam ? (
                  <div className="mt-2 space-y-1">
                    <p className="text-xs text-amber-200">
                      ⚠️ Needs attention: {report.neglectedExam.title}
                    </p>
                    <p className="text-[11px] text-white/60">
                      Subject{" "}
                      <strong className="text-white">
                        {report.neglectedExam.subject}
                      </strong>{" "}
                      has{" "}
                      <strong className="text-white">
                        {formatDurationShort(
                          report.neglectedExam.thisWeekSeconds
                        )}
                      </strong>{" "}
                      this week (exam {report.neglectedExam.exam_date}).
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-white/45">
                    Link a subject to an upcoming exam to track weak-spot coverage
                    automatically.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isDownloading}
                onClick={() => void handleDownloadPng()}
                className="h-9 rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
              >
                {isDownloading ? "Generating PNG..." : "Download PNG Report"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
