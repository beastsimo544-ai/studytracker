"use client";

import { useEffect, useState } from "react";
import {
  formatNowPlayingDisplay,
  getNowPlayingSourceMeta,
  resolveVisibleNowPlaying,
} from "@/lib/now-playing-math";

export default function NowPlayingPill({
  nowPlaying,
  shareListening = true,
  compact = false,
  className = "",
}: {
  nowPlaying?: unknown;
  shareListening?: boolean | null;
  compact?: boolean;
  className?: string;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const syncNow = () => setNowMs(Date.now());
    const timer = window.setInterval(syncNow, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        syncNow();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", syncNow);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", syncNow);
    };
  }, []);

  const visible = resolveVisibleNowPlaying(nowPlaying, shareListening, nowMs);
  if (!visible) return null;

  const meta = getNowPlayingSourceMeta(visible.source);
  const trackText = formatNowPlayingDisplay(visible);

  return (
    <div
      title={`Listening on ${meta.label}: ${trackText}`}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full border bg-[#09090b]/85 ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-1 text-[11px]"
      } ${meta.badgeClass} ${className}`}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
        style={{ backgroundColor: meta.accentColor }}
      />
      <span aria-hidden="true" className="shrink-0 text-[10px]">
        🎵
      </span>
      <span className="truncate font-normal text-white/85">
        Listening to <strong className="font-semibold text-white">{trackText}</strong>
      </span>
      <span
        className="shrink-0 rounded-full border border-white/12 bg-black/35 px-1.5 py-0.25 text-[9px] font-semibold uppercase tracking-wide"
        style={{ color: meta.accentColor }}
      >
        {compact ? meta.shortLabel : meta.label}
      </span>
    </div>
  );
}
