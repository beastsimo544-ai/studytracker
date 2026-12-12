"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LATEST_RELEASE_HIGHLIGHTS } from "@/lib/changelog";

export default function WhatsNewModal({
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
      className="fixed inset-0 z-[91] flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={LATEST_RELEASE_HIGHLIGHTS.headline}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-3xl border border-white/15 bg-[#111114] shadow-[0_28px_90px_-18px_rgba(0,0,0,0.95)]"
      >
        <div className="border-b border-white/[0.08] bg-gradient-to-r from-emerald-500/15 via-transparent to-sky-500/15 p-5 sm:p-6">
          <span className="inline-flex rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-200">
            ✨ New Update
          </span>
          <h2 className="mt-2 text-lg font-bold text-white sm:text-xl">
            {LATEST_RELEASE_HIGHLIGHTS.headline}
          </h2>
          <p className="mt-1 text-xs text-white/60">
            {LATEST_RELEASE_HIGHLIGHTS.subtitle}
          </p>
        </div>

        <div className="max-h-[55dvh] space-y-2.5 overflow-y-auto p-5 sm:p-6">
          {LATEST_RELEASE_HIGHLIGHTS.items.map((item) => (
            <div
              key={item.title}
              className="flex items-start gap-3 rounded-2xl border border-white/[0.07] bg-[#09090b] p-3.5"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#111114] text-base">
                {item.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-white sm:text-sm">
                  {item.title}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-white/55">
                  {item.detail}
                </p>
              </div>
              {item.href && (
                <Link
                  href={item.href}
                  onClick={onClose}
                  className="shrink-0 self-center rounded-lg border border-white/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:border-emerald-400/40"
                >
                  Open
                </Link>
              )}
            </div>
          ))}
        </div>

        <div className="flex justify-end border-t border-white/[0.08] px-5 py-3.5 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="h-9 rounded-xl bg-white px-5 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
