"use client";

import { useState } from "react";
import { useNotifications } from "@/components/notification-provider";
import { triggerHaptic } from "@/lib/haptics-audio";
import {
  clearWeeklyPledge,
  loadWeeklyPledge,
  saveWeeklyPledge,
  type WeeklyPledge,
} from "@/lib/weekly-pledge";

const PLEDGE_PRESETS = [15, 25, 35, 50];

export default function WeeklyPledgeCard({
  userId,
  myWeekSeconds,
}: {
  userId: string;
  myWeekSeconds: number;
}) {
  const { toast } = useNotifications();
  const [pledge, setPledge] = useState<WeeklyPledge | null>(() =>
    loadWeeklyPledge(userId)
  );
  const [editing, setEditing] = useState(false);
  const [customHours, setCustomHours] = useState(() =>
    String(loadWeeklyPledge(userId)?.targetHours ?? 25)
  );

  const loggedHours = Math.round((myWeekSeconds / 3600) * 10) / 10;

  if (!pledge && !editing) {
    return (
      <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#111113] p-4">
        <div>
          <p className="text-sm font-semibold text-white">
            🤝 Weekly Accountability Pledge
          </p>
          <p className="mt-0.5 text-xs text-white/50">
            Lock in your personal hours commitment for this week ({loggedHours}h logged so far).
          </p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="h-9 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3.5 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
        >
          Make a Pledge
        </button>
      </section>
    );
  }

  const target = pledge?.targetHours ?? (Number(customHours) || 25);
  const pct = Math.min(100, Math.round((loggedHours / Math.max(1, target)) * 100));

  return (
    <section className="mt-5 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.07] via-[#111113] to-[#111113] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-white">
            🤝 Weekly Pledge: {loggedHours}h / {target}h ({pct}%)
          </p>
          <p className="mt-0.5 text-xs text-white/55">
            {pct >= 100
              ? "Pledge fulfilled this week! 🎉"
              : `${Math.max(0, Math.round((target - loggedHours) * 10) / 10)}h left to honor this week's commitment.`}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {pledge && (
            <button
              type="button"
              onClick={() => {
                const msg = `I pledged to study ${target}h this week on StudyTracker (${loggedHours}h/${target}h done)!`;
                if (typeof navigator !== "undefined" && navigator.clipboard) {
                  void navigator.clipboard.writeText(msg);
                  toast.success("Pledge copied!", msg);
                }
              }}
              className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-2.5 text-xs font-medium text-white/80 hover:text-white"
            >
              Copy
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing((prev) => !prev)}
            className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-2.5 text-xs font-medium text-white/80 hover:text-white"
          >
            {editing ? "Close" : "Change"}
          </button>
        </div>
      </div>

      {pledge && (
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
          <div
            className="h-full rounded-full bg-emerald-400 transition-all duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      )}

      {editing && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-white/[0.08] bg-[#09090b] p-2.5">
          {PLEDGE_PRESETS.map((hrs) => (
            <button
              key={hrs}
              type="button"
              onClick={() => {
                const saved = saveWeeklyPledge(userId, hrs);
                setPledge(saved);
                setCustomHours(String(hrs));
                setEditing(false);
                triggerHaptic("success");
                toast.success(`Weekly pledge set to ${hrs}h!`);
              }}
              className="h-8 rounded-lg border border-white/12 px-2.5 text-xs font-semibold text-white/80 hover:border-emerald-400/40 hover:text-emerald-200"
            >
              {hrs}h
            </button>
          ))}
          <input
            type="number"
            min={1}
            max={120}
            value={customHours}
            onChange={(e) => setCustomHours(e.target.value)}
            aria-label="Custom weekly hours pledge"
            className="h-8 w-16 rounded-lg border border-white/12 bg-[#111113] px-2 text-center text-xs text-white outline-none"
          />
          <button
            type="button"
            onClick={() => {
              const saved = saveWeeklyPledge(userId, Number(customHours) || 25);
              setPledge(saved);
              setEditing(false);
              triggerHaptic("success");
              toast.success(`Weekly pledge set to ${saved?.targetHours}h!`);
            }}
            className="h-8 rounded-lg bg-emerald-400 px-3 text-xs font-bold text-black hover:bg-emerald-300"
          >
            Lock In
          </button>
          {pledge && (
            <button
              type="button"
              onClick={() => {
                clearWeeklyPledge(userId);
                setPledge(null);
                setEditing(false);
              }}
              className="h-8 rounded-lg px-2 text-xs text-white/45 hover:text-rose-300"
            >
              Clear
            </button>
          )}
        </div>
      )}
    </section>
  );
}
