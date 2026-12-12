"use client";

import { useState } from "react";
import { triggerHaptic } from "@/lib/haptics-audio";
import type { StudyMilestone } from "@/lib/milestones";

export default function MilestoneCelebrationModal({
  milestone,
  onClose,
}: {
  milestone: StudyMilestone | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (!milestone) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[93] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={milestone.title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-400/35 bg-[#111114] p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center shadow-[0_28px_90px_-18px_rgba(16,185,129,0.35)]"
      >
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-emerald-400/40 bg-emerald-500/15 text-3xl">
          {milestone.icon}
        </div>
        <span className="mt-4 inline-block rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-200">
          {milestone.badge}
        </span>
        <h2 className="mt-2.5 text-xl font-bold text-white">
          {milestone.title}
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-white/65 sm:text-sm">
          {milestone.subtitle}
        </p>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            onClick={() => {
              triggerHaptic("light");
              const msg = `${milestone.icon} Just unlocked "${milestone.badge}" (${milestone.title}) on StudyTracker!`;
              if (typeof navigator !== "undefined" && navigator.clipboard) {
                void navigator.clipboard.writeText(msg);
                setCopied(true);
              }
            }}
            className="h-10 rounded-xl border border-white/15 bg-[#09090b] px-4 text-xs font-semibold text-white/85 hover:border-white/30"
          >
            {copied ? "Copied Brag Text ✓" : "Copy Brag Text"}
          </button>
          <button
            type="button"
            onClick={() => {
              triggerHaptic("success");
              onClose();
            }}
            className="h-10 rounded-xl bg-emerald-400 px-5 text-xs font-bold text-black hover:bg-emerald-300"
          >
            Keep Going!
          </button>
        </div>
      </div>
    </div>
  );
}
