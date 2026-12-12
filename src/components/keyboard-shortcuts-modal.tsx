"use client";

import { useEffect } from "react";

export const OPEN_SHORTCUTS_MODAL_EVENT = "studytracker-open-shortcuts";

export function openShortcutsModal(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_SHORTCUTS_MODAL_EVENT));
}

const SHORTCUT_GROUPS = [
  {
    title: "Navigation (Press G then key)",
    items: [
      { keys: "G D", label: "Go to Dashboard" },
      { keys: "G T", label: "Go to Timer" },
      { keys: "G F", label: "Go to Friends & Groups" },
      { keys: "G H", label: "Go to History" },
      { keys: "G P", label: "Go to Profile" },
      { keys: "G S", label: "Go to Settings" },
    ],
  },
  {
    title: "Timer & Global",
    items: [
      { keys: "⌘ K / Ctrl K", label: "Open Command Palette" },
      { keys: "Space", label: "Start / Pause Timer (on /timer)" },
      { keys: "F", label: "Toggle Focus Mode (on /timer)" },
      { keys: "P", label: "Toggle Pop-Out PiP (on /timer)" },
      { keys: "?", label: "Show this Cheat Sheet" },
    ],
  },
];

export default function KeyboardShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[94] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Keyboard Shortcuts"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border border-white/15 bg-[#111114] p-5 shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)] sm:p-6"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">
              ⌨️ Keyboard Shortcuts
            </h2>
            <p className="text-xs text-white/50">
              Navigate StudyTracker without reaching for your mouse.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/15 px-3 py-1 text-xs text-white/75 hover:text-white"
          >
            Esc
          </button>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className="rounded-2xl border border-white/[0.08] bg-[#09090b] p-3.5"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                {group.title}
              </p>
              <div className="mt-2.5 space-y-2">
                {group.items.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-white/75">{item.label}</span>
                    <kbd className="shrink-0 rounded-md border border-white/15 bg-[#111113] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                      {item.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
