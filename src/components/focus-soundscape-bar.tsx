"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import {
  SOUNDSCAPE_OPTIONS,
  loadSavedSoundscapeMode,
  loadSavedSoundscapeVolume,
  saveSoundscapeMode,
  saveSoundscapeVolume,
  soundscapeEngine,
  type SoundscapeMode,
} from "@/lib/focus-soundscapes";
import { triggerHaptic } from "@/lib/haptics-audio";

const FocusSoundscapeMixer = dynamic(
  () => import("@/components/focus-soundscape-mixer"),
  { ssr: false }
);

export const STOP_SOUNDSCAPE_EVENT = "studytracker-stop-soundscape-engine";

export default function FocusSoundscapeBar({
  userId,
  compact = false,
  isPro = false,
  showMixerToggle = false,
}: {
  userId: string | null;
  compact?: boolean;
  isPro?: boolean;
  showMixerToggle?: boolean;
}) {
  const [mode, setMode] = useState<SoundscapeMode>("off");
  const [volume, setVolume] = useState<number>(() => loadSavedSoundscapeVolume());
  const [mixerOpen, setMixerOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  useEffect(() => {
    const handleOtherStart = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === "mixer") {
        soundscapeEngine.stop();
        setMode("off");
      }
    };
    window.addEventListener(STOP_SOUNDSCAPE_EVENT, handleOtherStart);
    return () => {
      window.removeEventListener(STOP_SOUNDSCAPE_EVENT, handleOtherStart);
      soundscapeEngine.stop();
    };
  }, []);

  const handleSelectMode = (nextMode: SoundscapeMode) => {
    triggerHaptic("light");
    const resolved = nextMode === mode && nextMode !== "off" ? "off" : nextMode;
    setMode(resolved);
    saveSoundscapeMode(resolved);
    if (resolved !== "off" && typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent(STOP_SOUNDSCAPE_EVENT, { detail: { source: "bar" } })
      );
      trackFunnelEvent(userId, "soundscape_started", { mode: resolved });
    }
    soundscapeEngine.setMode(resolved, volume);
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    saveSoundscapeVolume(clamped);
    soundscapeEngine.setVolume(clamped);
  };

  const savedLast = loadSavedSoundscapeMode();

  const showChipsOnMobile = mobileExpanded || mode !== "off" || mixerOpen;

  return (
    <div
      className={`rounded-2xl border border-white/[0.06] bg-[#111114]/90 ${
        compact ? "p-2.5" : "p-3 sm:p-3.5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-white/80">
            🎧 Focus Audio
          </span>
          <span className="hidden text-[10px] text-white/40 sm:inline">
            Offline Web Audio &middot; 0 KB
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {mode === "off" && savedLast !== "off" && (
            <button
              type="button"
              onClick={() => handleSelectMode(savedLast)}
              className="rounded-lg border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              Resume {SOUNDSCAPE_OPTIONS.find((o) => o.id === savedLast)?.label}
            </button>
          )}
          {mode !== "off" && (
            <label className="flex items-center gap-1.5 text-[10px] text-white/55">
              <span>Vol</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => handleVolumeChange(Number(e.target.value))}
                aria-label="Soundscape volume"
                className="h-1.5 w-16 accent-emerald-400"
              />
            </label>
          )}
          {showMixerToggle && (
            <button
              type="button"
              onClick={() => setMixerOpen((prev) => !prev)}
              className={`rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition ${
                mixerOpen
                  ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                  : "border-white/15 bg-[#09090b] text-white/70 hover:text-white"
              } ${showChipsOnMobile ? "inline-flex" : "hidden sm:inline-flex"}`}
            >
              {mixerOpen ? "Hide Pro Mixer" : "🎛 Pro Mixer"}
            </button>
          )}
          {mode === "off" && !mixerOpen && (
            <button
              type="button"
              onClick={() => setMobileExpanded((prev) => !prev)}
              className="rounded-full border border-white/[0.1] bg-[#09090b]/80 px-2.5 py-0.5 text-[10px] font-medium text-white/70 transition hover:text-white sm:hidden"
            >
              {mobileExpanded ? "Hide ▴" : "Sounds ▾"}
            </button>
          )}
        </div>
      </div>

      <div
        className={`mt-2 flex-wrap gap-1.5 ${
          showChipsOnMobile ? "flex" : "hidden sm:flex"
        }`}
      >
        {SOUNDSCAPE_OPTIONS.map((opt) => {
          const active = mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectMode(opt.id)}
              title={opt.hint}
              className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition ${
                active
                  ? opt.id === "off"
                    ? "border-white/25 bg-white/10 text-white"
                    : "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                  : "border-white/10 bg-[#09090b] text-white/65 hover:border-white/25 hover:text-white"
              }`}
            >
              <span aria-hidden="true">{opt.emoji}</span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      {showMixerToggle && mixerOpen && (
        <div className="mt-3 border-t border-white/[0.07] pt-3">
          <FocusSoundscapeMixer isPro={isPro} embedded />
        </div>
      )}
    </div>
  );
}
