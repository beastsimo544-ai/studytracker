"use client";

import { useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { triggerHaptic } from "@/lib/haptics-audio";
import { supabase } from "@/lib/supabase";

export type SquadMemberSummary = {
  user_id: string;
  username: string;
  week_seconds: number;
};

const PRESET_GOALS = [25, 50, 100, 150];

function loadLocalGroupGoal(groupId: number): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = Number(
      window.localStorage.getItem(`studyGroupWeeklyGoal_${groupId}`)
    );
    return Number.isFinite(raw) && raw > 0 ? raw : null;
  } catch {
    return null;
  }
}

function saveLocalGroupGoal(groupId: number, hours: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `studyGroupWeeklyGoal_${groupId}`,
      String(hours)
    );
  } catch {
    // Ignore storage errors
  }
}

export default function SquadWeeklyGoalCard({
  groupId,
  groupName,
  initialGoalHours,
  members,
  isCreator,
  onGoalUpdated,
}: {
  groupId: number;
  groupName: string;
  initialGoalHours?: number | null;
  members: SquadMemberSummary[];
  isCreator: boolean;
  onGoalUpdated?: (nextHours: number) => void;
}) {
  const { toast } = useNotifications();
  const [goalHours, setGoalHours] = useState<number>(() => {
    if (typeof initialGoalHours === "number" && initialGoalHours > 0) {
      return initialGoalHours;
    }
    return loadLocalGroupGoal(groupId) ?? 50;
  });
  const [editing, setEditing] = useState(false);
  const [customHours, setCustomHours] = useState(String(goalHours));
  const [saving, setSaving] = useState(false);

  const totalWeekSeconds = members.reduce(
    (sum, m) => sum + Math.max(0, m.week_seconds),
    0
  );
  const totalWeekHours = Math.round((totalWeekSeconds / 3600) * 10) / 10;
  const targetHours = Math.max(1, goalHours);
  const pct = Math.min(100, Math.round((totalWeekHours / targetHours) * 100));

  const sortedContributors = [...members]
    .filter((m) => m.week_seconds > 0)
    .sort((a, b) => b.week_seconds - a.week_seconds)
    .slice(0, 4);

  const handleSaveGoal = async (nextHoursRaw: number) => {
    const nextHours = Math.max(1, Math.min(2000, Math.round(nextHoursRaw) || 50));
    setSaving(true);
    setGoalHours(nextHours);
    setCustomHours(String(nextHours));
    saveLocalGroupGoal(groupId, nextHours);

    const { error } = await supabase
      .from("study_groups")
      .update({ weekly_goal_hours: nextHours })
      .eq("id", groupId);

    setSaving(false);
    setEditing(false);
    triggerHaptic("success");

    if (error && !error.message.includes("weekly_goal_hours")) {
      toast.info("Saved locally", error.message);
    } else {
      toast.success("Squad goal updated!", `${groupName}: ${nextHours}h / week`);
    }
    onGoalUpdated?.(nextHours);
  };

  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-white">
            🤝 Squad Weekly Target
          </h3>
          <p className="mt-0.5 text-xs text-white/50">
            Combined group hours this week toward {groupName}&apos;s shared goal
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-bold text-emerald-200 tabular-nums">
            {totalWeekHours}h / {targetHours}h ({pct}%)
          </span>
          {isCreator && (
            <button
              type="button"
              onClick={() => setEditing((prev) => !prev)}
              className="h-7 rounded-lg border border-white/15 bg-[#09090b] px-2.5 text-[11px] font-medium text-white/75 hover:text-white"
            >
              {editing ? "Cancel" : "Edit Goal"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
        <div
          className="h-full rounded-full bg-emerald-400 transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>

      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] p-2.5">
          {PRESET_GOALS.map((hrs) => (
            <button
              key={hrs}
              type="button"
              disabled={saving}
              onClick={() => void handleSaveGoal(hrs)}
              className={`h-7 rounded-lg border px-2.5 text-xs font-semibold ${
                goalHours === hrs
                  ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : "border-white/12 text-white/70 hover:text-white"
              }`}
            >
              {hrs}h
            </button>
          ))}
          <input
            type="number"
            min={1}
            max={2000}
            value={customHours}
            onChange={(e) => setCustomHours(e.target.value)}
            aria-label="Custom squad weekly hours"
            className="h-7 w-20 rounded-lg border border-white/12 bg-[#111113] px-2 text-center text-xs text-white outline-none"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveGoal(Number(customHours))}
            className="h-7 rounded-lg bg-white px-3 text-xs font-semibold text-black hover:bg-white/90"
          >
            Save
          </button>
        </div>
      )}

      {sortedContributors.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {sortedContributors.map((m) => (
            <span
              key={m.user_id}
              className="rounded-lg border border-white/[0.08] bg-[#09090b] px-2 py-1 text-[11px] text-white/75 tabular-nums"
            >
              @{m.username}: {Math.round((m.week_seconds / 3600) * 10) / 10}h
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
