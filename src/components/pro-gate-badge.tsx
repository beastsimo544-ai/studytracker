"use client";

import Link from "next/link";
import type { ReactNode } from "react";

export function ProBadge({
  size = "sm",
  label = "PRO",
}: {
  size?: "xs" | "sm";
  label?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 rounded-full border border-amber-400/40 bg-gradient-to-r from-amber-400/20 to-emerald-400/20 font-bold tracking-wider text-amber-200 uppercase ${
        size === "xs"
          ? "px-1.5 py-0 text-[9px] leading-4"
          : "px-2 py-0.5 text-[10px] leading-4"
      }`}
    >
      <span aria-hidden="true">✦</span>
      <span>{label}</span>
    </span>
  );
}

export function ProFeatureLockCard({
  title,
  description,
  compact = false,
  ctaLabel = "Unlock with Pro · 1-Month Free Trial",
}: {
  title: string;
  description: string;
  compact?: boolean;
  ctaLabel?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-amber-400/25 bg-gradient-to-br from-amber-500/[0.08] via-[#111113] to-emerald-500/[0.07] ${
        compact ? "p-3.5 sm:p-4" : "p-4 sm:p-5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ProBadge />
            <h3 className="text-xs font-semibold text-white sm:text-sm">
              {title}
            </h3>
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-white/65 sm:text-xs">
            {description}
          </p>
        </div>

        <Link
          href="/pricing"
          className="inline-flex h-8 shrink-0 items-center rounded-xl bg-white px-3 text-[11px] font-semibold text-black transition hover:bg-white/90 sm:h-9 sm:px-3.5 sm:text-xs"
        >
          {ctaLabel} &rarr;
        </Link>
      </div>
    </div>
  );
}

export function ProChartGate({
  isPro,
  title,
  description,
  teaserPill,
  highlights,
  children,
}: {
  isPro: boolean;
  title: string;
  description: string;
  teaserPill?: string;
  highlights?: string[];
  children: ReactNode;
}) {
  if (isPro) {
    return <>{children}</>;
  }

  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div
        aria-hidden="true"
        className="pointer-events-none select-none opacity-30 blur-[5px]"
      >
        {children}
      </div>

      <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#09090b]/55 p-4 backdrop-blur-[2px]">
        <div className="max-w-md rounded-2xl border border-amber-400/35 bg-[#111113]/95 p-4 text-center shadow-2xl sm:p-5">
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <ProBadge />
            {teaserPill && (
              <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-200">
                {teaserPill}
              </span>
            )}
          </div>
          <h3 className="mt-2 text-sm font-bold text-white sm:text-base">
            {title}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-white/65">
            {description}
          </p>
          {highlights && highlights.length > 0 && (
            <div className="mt-2.5 flex flex-col items-center gap-1 text-[11px] text-white/75">
              {highlights.slice(0, 3).map((item) => (
                <span key={item} className="inline-flex items-center gap-1.5">
                  <span className="text-emerald-400" aria-hidden="true">
                    ✓
                  </span>
                  <span>{item}</span>
                </span>
              ))}
            </div>
          )}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center rounded-xl bg-white px-4 text-xs font-semibold text-black transition hover:bg-white/90"
            >
              Unlock with Pro &rarr;
            </Link>
            <Link
              href="/dashboard#free-trial"
              className="inline-flex h-9 items-center rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-200 transition hover:bg-emerald-500/25"
            >
              1 Month Free Trial
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
