"use client";

import { useMemo, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  addMockScore,
  deleteMockScore,
  getSubjectMockStats,
  loadAllMockScores,
  type MockScoreEntry,
} from "@/lib/mock-scores";

export type ExamInsightExam = {
  id: number;
  title: string;
  subject: string | null;
  exam_date: string;
  target_hours?: number | null;
};

export type ExamInsightSession = {
  subject: string;
  duration: number;
  created_at: string;
};

function toDayIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function ExamInsightsDrawer({
  open,
  userId,
  exam,
  sessions,
  onClose,
}: {
  open: boolean;
  userId: string;
  exam: ExamInsightExam | null;
  sessions: ExamInsightSession[];
  onClose: () => void;
}) {
  const { toast } = useNotifications();
  const [scores, setScores] = useState<MockScoreEntry[]>(() =>
    loadAllMockScores(userId)
  );
  const [testTitle, setTestTitle] = useState("");
  const [rawScore, setRawScore] = useState("80");
  const [maxScore, setMaxScore] = useState("100");
  const [testDate, setTestDate] = useState(() => toDayIso(new Date()));

  const burnDown = useMemo(() => {
    if (!exam) return null;
    const matching = sessions.filter((s) =>
      exam.subject ? s.subject === exam.subject : true
    );
    const totalLoggedHours =
      matching.reduce((sum, s) => sum + Math.max(0, s.duration), 0) / 3600;
    const targetHours = Math.max(5, Number(exam.target_hours) || 40);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const endParts = exam.exam_date.split("-").map(Number);
    const examDay =
      endParts.length === 3
        ? new Date(endParts[0], endParts[1] - 1, endParts[2])
        : new Date(today);
    examDay.setHours(0, 0, 0, 0);

    const spanDays = Math.max(
      7,
      Math.min(
        45,
        Math.round((examDay.getTime() - today.getTime()) / 86400000) + 14
      )
    );
    const startDay = new Date(today);
    startDay.setDate(startDay.getDate() - 13);

    const hoursByDay: Record<string, number> = {};
    for (const s of matching) {
      const key = toDayIso(new Date(s.created_at));
      hoursByDay[key] = (hoursByDay[key] || 0) + Math.max(0, s.duration) / 3600;
    }

    const baseBeforeWindow = Math.max(
      0,
      totalLoggedHours -
        Array.from({ length: 14 }, (_, idx) => {
          const d = new Date(startDay);
          d.setDate(d.getDate() + idx);
          return hoursByDay[toDayIso(d)] || 0;
        }).reduce((a, b) => a + b, 0)
    );

    const points: Array<{ dayIdx: number; ideal: number; actual: number | null }> = [];
    let cumulative = baseBeforeWindow;
    for (let i = 0; i < spanDays; i += 1) {
      const d = new Date(startDay);
      d.setDate(d.getDate() + i);
      const key = toDayIso(d);
      const isFuture = d.getTime() > today.getTime();
      if (!isFuture) {
        cumulative += hoursByDay[key] || 0;
      }
      const ideal = Math.min(targetHours, ((i + 1) / spanDays) * targetHours);
      points.push({
        dayIdx: i,
        ideal: Math.round(ideal * 10) / 10,
        actual: isFuture ? null : Math.round(cumulative * 10) / 10,
      });
    }

    const todayIdeal = points[Math.min(13, points.length - 1)]?.ideal ?? 0;
    const paceDiff = Math.round((totalLoggedHours - todayIdeal) * 10) / 10;

    return {
      targetHours,
      totalLoggedHours: Math.round(totalLoggedHours * 10) / 10,
      points,
      paceDiff,
      spanDays,
    };
  }, [exam, sessions]);

  if (!open || !exam || !burnDown) return null;

  const mockStats = getSubjectMockStats(scores, exam.id, exam.subject);

  const width = 340;
  const height = 120;
  const padX = 12;
  const padY = 12;
  const maxY = Math.max(burnDown.targetHours, burnDown.totalLoggedHours, 10);

  const toCoord = (idx: number, val: number) => {
    const x =
      padX +
      (idx / Math.max(1, burnDown.spanDays - 1)) * (width - padX * 2);
    const y = height - padY - (val / maxY) * (height - padY * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  };

  const idealPolyline = burnDown.points
    .map((p) => toCoord(p.dayIdx, p.ideal))
    .join(" ");
  const actualPoints = burnDown.points.filter((p) => p.actual !== null);
  const actualPolyline = actualPoints
    .map((p) => toCoord(p.dayIdx, p.actual || 0))
    .join(" ");

  const handleAddMock = (e: React.FormEvent) => {
    e.preventDefault();
    const title = testTitle.trim() || `Practice Test #${mockStats.items.length + 1}`;
    const updated = addMockScore(userId, {
      examId: exam.id,
      subject: exam.subject || exam.title,
      title,
      score: Number(rawScore),
      maxScore: Number(maxScore),
      date: testDate,
    });
    setScores(updated);
    setTestTitle("");
    triggerHaptic("success");
    toast.success("Mock score added!");
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pace and Mock Scores for ${exam.title}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl overflow-hidden rounded-3xl border border-white/15 bg-[#111114] p-5 shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
              Exam Analytics &middot; {exam.subject || "General"}
            </span>
            <h2 className="mt-1.5 text-lg font-bold text-white">
              {exam.title}
            </h2>
            <p className="text-xs text-white/50">Exam date: {exam.exam_date}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-3 py-1.5 text-xs font-medium text-white/75 hover:text-white"
          >
            Close
          </button>
        </div>

        {/* BURN-DOWN PACE CHART */}
        <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#09090b] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                📈 Exam Pace Burn-Up
              </p>
              <p className="text-[11px] text-white/50">
                {burnDown.totalLoggedHours}h logged / {burnDown.targetHours}h target
              </p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                burnDown.paceDiff >= 0
                  ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                  : "border-amber-400/40 bg-amber-500/15 text-amber-200"
              }`}
            >
              {burnDown.paceDiff >= 0
                ? `+${burnDown.paceDiff}h ahead of pace`
                : `${Math.abs(burnDown.paceDiff)}h behind pace`}
            </span>
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="mt-3 h-32 w-full overflow-visible"
            role="img"
            aria-label="Ideal vs actual exam study hours"
          >
            <line
              x1={padX}
              y1={height - padY}
              x2={width - padX}
              y2={height - padY}
              stroke="rgba(255,255,255,0.12)"
            />
            <polyline
              fill="none"
              stroke="rgba(255,255,255,0.35)"
              strokeDasharray="4 4"
              strokeWidth="1.75"
              points={idealPolyline}
            />
            {actualPoints.length >= 2 && (
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                points={actualPolyline}
              />
            )}
          </svg>
          <div className="mt-1 flex items-center gap-4 text-[10px] text-white/50">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 bg-emerald-400" /> Actual hours
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3 border-t border-dashed border-white/50" />{" "}
              Ideal pace
            </span>
          </div>
        </section>

        {/* MOCK EXAM SCORE TRACKER */}
        <section className="mt-4 rounded-2xl border border-white/[0.08] bg-[#09090b] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-white">
                📝 Mock Exam &amp; Quiz Scores
              </p>
              <p className="text-[11px] text-white/50">
                {mockStats.items.length === 0
                  ? "Log practice scores to watch your progress climb with study hours."
                  : `Latest: ${mockStats.latestPercent}% · Avg: ${mockStats.averagePercent}%`}
              </p>
            </div>
            {mockStats.deltaPercent !== null && (
              <span
                className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                  mockStats.deltaPercent >= 0
                    ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                    : "border-rose-400/40 bg-rose-500/15 text-rose-200"
                }`}
              >
                {mockStats.deltaPercent >= 0
                  ? `+${mockStats.deltaPercent}%`
                  : `${mockStats.deltaPercent}%`}{" "}
                since #1
              </span>
            )}
          </div>

          <form onSubmit={handleAddMock} className="mt-3 grid grid-cols-12 gap-2">
            <input
              type="text"
              value={testTitle}
              onChange={(e) => setTestTitle(e.target.value)}
              placeholder="e.g. Mock Paper 1"
              maxLength={80}
              className="col-span-5 h-9 rounded-lg border border-white/12 bg-[#111113] px-2.5 text-xs text-white outline-none"
            />
            <input
              type="number"
              min={0}
              max={1000}
              step="0.5"
              value={rawScore}
              onChange={(e) => setRawScore(e.target.value)}
              aria-label="Score"
              placeholder="Score"
              className="col-span-2 h-9 rounded-lg border border-white/12 bg-[#111113] px-2 text-center text-xs text-white outline-none"
            />
            <input
              type="number"
              min={1}
              max={1000}
              value={maxScore}
              onChange={(e) => setMaxScore(e.target.value)}
              aria-label="Max score"
              placeholder="Out of"
              className="col-span-2 h-9 rounded-lg border border-white/12 bg-[#111113] px-2 text-center text-xs text-white outline-none"
            />
            <button
              type="submit"
              className="col-span-3 h-9 rounded-lg bg-emerald-400 text-xs font-bold text-black transition hover:bg-emerald-300"
            >
              + Log
            </button>
          </form>
          <div className="mt-2 flex items-center gap-2 text-[11px] text-white/45">
            <span>Date:</span>
            <input
              type="date"
              value={testDate}
              onChange={(e) => setTestDate(e.target.value)}
              className="h-7 rounded border border-white/10 bg-[#111113] px-2 text-[11px] text-white/80 outline-none"
            />
          </div>

          {mockStats.items.length > 0 && (
            <div className="mt-3 max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {mockStats.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#111113] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-white">
                      {item.title}
                    </p>
                    <p className="text-[10px] text-white/45">
                      {item.date} &middot; {item.score}/{item.maxScore}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-mono font-bold text-emerald-300">
                      {item.percent}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setScores(deleteMockScore(userId, item.id))}
                      className="text-white/35 hover:text-rose-300"
                      aria-label={`Remove ${item.title}`}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
