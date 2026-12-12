"use client";

import Link from "next/link";
import { useState } from "react";
import {
  hasVisitedSocial,
  isChecklistDismissed,
  markChecklistDismissed,
} from "@/lib/app-guide";

export default function GettingStartedChecklist({
  userId,
  username,
  hasSubjects,
  hasExamOrCustomGoal,
  hasFirstSession,
  totalSessions,
  onOpenSetup,
  onStartTour,
}: {
  userId: string;
  username: string | null;
  hasSubjects: boolean;
  hasExamOrCustomGoal: boolean;
  hasFirstSession: boolean;
  totalSessions: number;
  onOpenSetup: () => void;
  onStartTour: () => void;
}) {
  const [dismissed, setDismissed] = useState(() => isChecklistDismissed(userId));
  const [collapsed, setCollapsed] = useState(false);

  if (dismissed || totalSessions >= 5) {
    return null;
  }

  const visitedSocial = hasVisitedSocial(userId);
  const steps = [
    {
      id: "username",
      label: "Set your @username",
      done: Boolean(username && username.trim().length >= 3),
      actionType: "button" as const,
      onClick: onOpenSetup,
    },
    {
      id: "goal",
      label: "Add subject & sync exam goal",
      done: hasSubjects && hasExamOrCustomGoal,
      actionType: "button" as const,
      onClick: onOpenSetup,
    },
    {
      id: "session",
      label: "Complete your first focus session",
      done: hasFirstSession,
      actionType: "link" as const,
      href: "/timer",
    },
    {
      id: "social",
      label: "Visit Friends, Duos & Study Rooms",
      done: visitedSocial,
      actionType: "link" as const,
      href: "/friends",
    },
  ];

  const doneCount = steps.filter((s) => s.done).length;
  const allDone = doneCount === steps.length;

  const handleDismiss = () => {
    markChecklistDismissed(userId);
    setDismissed(true);
  };

  return (
    <section
      aria-label="Getting Started Checklist"
      className="mt-4 rounded-2xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.07] via-[#111113] to-[#111113] p-4 sm:mt-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-white">
            🧭 Getting Started Guide
          </span>
          <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 tabular-nums">
            {doneCount}/{steps.length} done
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onStartTour}
            className="h-7 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
          >
            Take 30s Tour
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="h-7 rounded-lg border border-white/10 px-2 text-[11px] text-white/60 hover:text-white"
          >
            {collapsed ? "Show" : "Hide"}
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss getting started guide"
            className="h-7 rounded-lg px-1.5 text-xs text-white/40 hover:text-white"
          >
            ✕
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((item) => {
              const inner = (
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                      item.done
                        ? "bg-emerald-400 text-black"
                        : "border border-white/25 text-white/50"
                    }`}
                  >
                    {item.done ? "✓" : "→"}
                  </span>
                  <span
                    className={`truncate text-xs font-medium ${
                      item.done ? "text-white/55 line-through" : "text-white/90"
                    }`}
                  >
                    {item.label}
                  </span>
                </div>
              );

              if (item.actionType === "link") {
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="rounded-xl border border-white/[0.08] bg-[#09090b]/80 px-3 py-2 transition hover:border-emerald-400/35"
                  >
                    {inner}
                  </Link>
                );
              }

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="rounded-xl border border-white/[0.08] bg-[#09090b]/80 px-3 py-2 text-left transition hover:border-emerald-400/35"
                >
                  {inner}
                </button>
              );
            })}
          </div>

          {allDone && (
            <div className="mt-2.5 flex items-center justify-between gap-2 text-xs text-emerald-200">
              <span>🚀 All set up! You&apos;re ready to crush your exams.</span>
              <button
                type="button"
                onClick={handleDismiss}
                className="font-semibold underline hover:text-white"
              >
                Dismiss checklist
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
