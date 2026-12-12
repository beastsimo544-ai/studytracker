"use client";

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

export default function FocusSoundscapeBar({
  userId,
  compact = false,
}: {
  userId: string | null;
  compact?: boolean;
}) {
  const [mode, setMode] = useState<SoundscapeMode>("off");
  const [volume, setVolume] = useState<number>(() => loadSavedSoundscapeVolume());

  useEffect(() => {
    // Only stop audio when unmounting completely so focus sound plays uninterrupted
    return () => {
      soundscapeEngine.stop();
    };
  }, []);

  const handleSelectMode = (nextMode: SoundscapeMode) => {
    triggerHaptic("light");
    const resolved = nextMode === mode && nextMode !== "off" ? "off" : nextMode;
    setMode(resolved);
    saveSoundscapeMode(resolved);
    soundscapeEngine.setMode(resolved, volume);
    if (resolved !== "off") {
      trackFunnelEvent(userId, "soundscape_started", { mode: resolved });
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    saveSoundscapeVolume(clamped);
    soundscapeEngine.setVolume(clamped);
  };

  const savedLast = loadSavedSoundscapeMode();

  return (
    <div
      className={`rounded-2xl border border-white/[0.08] bg-[#111113]/90 ${
        compact ? "p-2.5" : "p-3"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-semibold text-white/75">
            🎧 Focus Soundscapes
          </span>
          <span className="hidden text-[10px] text-white/40 sm:inline">
            Offline Web Audio &middot; 0 KB
          </span>
        </div>

        <div className="flex items-center gap-2">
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
        </div>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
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
    </div>
  );
}
