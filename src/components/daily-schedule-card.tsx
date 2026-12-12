"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import { triggerHaptic } from "@/lib/haptics-audio";
import { resolveSubjectColor } from "@/lib/subject-colors";
import {
  TIME_BLOCKS_UPDATED_EVENT,
  addTimeBlock,
  autoGenerateBlocksFromExamPlan,
  deleteTimeBlock,
  loadTodayTimeBlocks,
  parseHHMMToTodayMinutes,
  toggleTimeBlockDone,
  type DailyTimeBlock,
} from "@/lib/time-blocks";

function loadCollapsedPref(userId: string, hasBlocks: boolean): boolean {
  if (typeof window === "undefined") return !hasBlocks;
  try {
    const raw = window.localStorage.getItem(
      `studytracker_schedule_collapsed_v1_${userId}`
    );
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    // Ignore storage errors
  }
  return !hasBlocks;
}

function saveCollapsedPref(userId: string, collapsed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `studytracker_schedule_collapsed_v1_${userId}`,
      collapsed ? "1" : "0"
    );
  } catch {
    // Ignore storage errors
  }
}

export default function DailyScheduleCard({
  userId,
  subjects,
  colorBySubject,
  examPlanItems,
}: {
  userId: string;
  subjects: string[];
  colorBySubject: Record<string, string | null>;
  examPlanItems: Array<{ subject: string | null; todayTargetMinutes: number }>;
}) {
  const { toast } = useNotifications();
  const [blocks, setBlocks] = useState<DailyTimeBlock[]>(() =>
    loadTodayTimeBlocks(userId)
  );
  const [collapsed, setCollapsed] = useState<boolean>(() =>
    loadCollapsedPref(userId, loadTodayTimeBlocks(userId).length > 0)
  );
  const [subject, setSubject] = useState(subjects[0] || "Study");
  const [startTime, setStartTime] = useState("14:00");
  const [durationMinutes, setDurationMinutes] = useState("60");
  const [showForm, setShowForm] = useState(false);

  useEffect(() => {
    const sync = () => setBlocks(loadTodayTimeBlocks(userId));
    window.addEventListener(TIME_BLOCKS_UPDATED_EVENT, sync);
    return () => window.removeEventListener(TIME_BLOCKS_UPDATED_EVENT, sync);
  }, [userId]);

  const activeSubject = subjects.includes(subject)
    ? subject
    : subjects[0] || "Study";

  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const toggleCollapse = (next?: boolean) => {
    const resolved = typeof next === "boolean" ? next : !collapsed;
    setCollapsed(resolved);
    saveCollapsedPref(userId, resolved);
  };

  const handleAddBlock = (e: React.FormEvent) => {
    e.preventDefault();
    const updated = addTimeBlock(userId, {
      subject: activeSubject,
      startTime,
      durationMinutes: Number(durationMinutes) || 60,
    });
    setBlocks(updated);
    setShowForm(false);
    toggleCollapse(false);
    triggerHaptic("light");
  };

  const handleAutoFill = () => {
    const valid = examPlanItems
      .filter((i) => i.subject && i.todayTargetMinutes > 0)
      .map((i) => ({
        subject: i.subject as string,
        minutes: i.todayTargetMinutes,
      }));
    if (valid.length === 0) {
      toast.info(
        "No active exam plan targets today",
        "Add an exam with target hours or add time blocks manually."
      );
      return;
    }
    const generated = autoGenerateBlocksFromExamPlan(userId, valid);
    setBlocks(generated);
    toggleCollapse(false);
    triggerHaptic("success");
    trackFunnelEvent(userId, "schedule_autofilled", { count: generated.length });
    toast.success("Today's time blocks scheduled!");
  };

  const doneCount = blocks.filter((b) => b.done).length;

  return (
    <section className="mt-6 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:mt-8 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => toggleCollapse()}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          <h2 className="text-sm font-semibold text-white sm:text-base">
            🗓️ Today&apos;s Time-Blocking Schedule
          </h2>
          {blocks.length > 0 && (
            <span className="rounded-full border border-white/10 bg-[#09090b] px-2 py-0.5 text-[10px] font-semibold text-white/70 tabular-nums">
              {doneCount}/{blocks.length}
            </span>
          )}
          <span className="text-[11px] text-white/45">
            {collapsed ? "▸" : "▾"}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {examPlanItems.length > 0 && (
            <button
              type="button"
              onClick={handleAutoFill}
              className="h-8 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              ✨ Auto-fill
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (collapsed) toggleCollapse(false);
              setShowForm((prev) => !prev);
            }}
            className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-semibold text-white/80 transition hover:border-white/30 hover:text-white"
          >
            {showForm && !collapsed ? "Cancel" : "+ Add Slot"}
          </button>
          <button
            type="button"
            onClick={() => toggleCollapse()}
            className="h-8 rounded-xl border border-white/10 px-2.5 text-[11px] text-white/55 hover:text-white"
          >
            {collapsed ? "Expand" : "Hide"}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {showForm && (
            <form
              onSubmit={handleAddBlock}
              className="mt-3 grid grid-cols-1 gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] p-3 sm:grid-cols-4"
            >
              <select
                value={activeSubject}
                onChange={(e) => setSubject(e.target.value)}
                className="h-9 rounded-lg border border-white/12 bg-[#111113] px-2.5 text-xs text-white outline-none"
              >
                {(subjects.length > 0 ? subjects : ["Study"]).map((s) => (
                  <option key={s} value={s} className="bg-[#111113]">
                    {s}
                  </option>
                ))}
              </select>
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="h-9 rounded-lg border border-white/12 bg-[#111113] px-2.5 text-xs text-white outline-none"
              />
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="h-9 rounded-lg border border-white/12 bg-[#111113] px-2.5 text-xs text-white outline-none"
              >
                <option value="30">30 min</option>
                <option value="45">45 min</option>
                <option value="60">1 hour</option>
                <option value="90">1h 30m</option>
                <option value="120">2 hours</option>
              </select>
              <button
                type="submit"
                className="h-9 rounded-lg bg-white text-xs font-semibold text-black transition hover:bg-white/90"
              >
                Schedule Slot
              </button>
            </form>
          )}

          {blocks.length === 0 ? (
            <p className="mt-3 text-xs text-white/40">
              No time blocks scheduled for today yet. Add a slot or auto-fill from your exam plan.
            </p>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {blocks.map((block) => {
                const startMins = parseHHMMToTodayMinutes(block.startTime);
                const endMins = startMins + block.durationMinutes;
                const isNow =
                  !block.done && nowMinutes >= startMins && nowMinutes <= endMins;
                const color = resolveSubjectColor(block.subject, colorBySubject);

                return (
                  <div
                    key={block.id}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 ${
                      isNow
                        ? "border-emerald-400/50 bg-emerald-500/10"
                        : "border-white/[0.08] bg-[#09090b]/85"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic("light");
                        setBlocks(toggleTimeBlockDone(userId, block.id));
                      }}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] font-bold ${
                          block.done
                            ? "border-emerald-400 bg-emerald-400 text-black"
                            : "border-white/25 text-transparent"
                        }`}
                      >
                        ✓
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: color }}
                          />
                          <span
                            className={`truncate text-xs font-semibold ${
                              block.done ? "text-white/45 line-through" : "text-white"
                            }`}
                          >
                            {block.subject}
                          </span>
                          {isNow && (
                            <span className="rounded bg-emerald-400 px-1 py-0.2 text-[9px] font-bold text-black">
                              NOW
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-white/50">
                          {block.startTime} &middot; {block.durationMinutes}m
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        href={`/timer?subject=${encodeURIComponent(block.subject)}`}
                        className="rounded-lg border border-white/12 px-2 py-1 text-[10px] font-semibold text-white/80 hover:border-emerald-400/40 hover:text-emerald-200"
                      >
                        ▶
                      </Link>
                      <button
                        type="button"
                        onClick={() => setBlocks(deleteTimeBlock(userId, block.id))}
                        aria-label="Delete block"
                        className="px-1 text-xs text-white/35 hover:text-rose-300"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </section>
  );
}
