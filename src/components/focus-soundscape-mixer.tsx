"use client";

import Link from "next/link";
import { memo, useEffect, useRef, useState } from "react";
import { ProBadge } from "@/components/pro-gate-badge";
import {
  DEFAULT_SOUNDSCAPE_MIX,
  SOUNDSCAPE_PRESETS,
  SOUNDSCAPE_TRACKS,
  SoundscapeEngine,
  type SoundscapeMix,
  type SoundscapeTrackId,
} from "@/lib/soundscapes";

const FREE_PREVIEW_SECONDS = 15;

const FocusSoundscapeMixer = memo(function FocusSoundscapeMixer({
  isPro,
  embedded = false,
}: {
  isPro: boolean;
  embedded?: boolean;
}) {
  const engineRef = useRef<SoundscapeEngine | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [masterVolume, setMasterVolume] = useState(0.75);
  const [mix, setMix] = useState<SoundscapeMix>(() => ({
    ...DEFAULT_SOUNDSCAPE_MIX,
  }));
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [freeSecondsLeft, setFreeSecondsLeft] = useState<number | null>(null);
  const [previewEnded, setPreviewEnded] = useState(false);

  const getEngine = () => {
    if (!engineRef.current) {
      engineRef.current = new SoundscapeEngine();
    }
    return engineRef.current;
  };

  useEffect(() => {
    const handleOtherStart = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === "bar") {
        void engineRef.current?.stop();
        setIsPlaying(false);
      }
    };
    window.addEventListener("studytracker-stop-soundscape-engine", handleOtherStart);
    return () => {
      window.removeEventListener(
        "studytracker-stop-soundscape-engine",
        handleOtherStart
      );
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isPlaying || isPro) return;
    const interval = window.setInterval(() => {
      setFreeSecondsLeft((prev) => {
        if (prev === null) return FREE_PREVIEW_SECONDS;
        if (prev <= 1) {
          void engineRef.current?.stop();
          setIsPlaying(false);
          setPreviewEnded(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isPlaying, isPro]);

  const togglePlay = async () => {
    const engine = getEngine();
    if (isPlaying) {
      await engine.stop();
      setIsPlaying(false);
      return;
    }

    if (!isPro && previewEnded) {
      return;
    }

    engine.setMasterVolume(masterVolume);
    engine.setMix(mix);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("studytracker-stop-soundscape-engine", {
          detail: { source: "mixer" },
        })
      );
    }
    const started = await engine.start();
    if (started) {
      setIsPlaying(true);
      if (!isPro) {
        setFreeSecondsLeft((prev) =>
          prev && prev > 0 ? prev : FREE_PREVIEW_SECONDS
        );
      }
    }
  };

  const handleTrackChange = (id: SoundscapeTrackId, value: number) => {
    setActivePresetId(null);
    const nextMix = { ...mix, [id]: value };
    setMix(nextMix);
    engineRef.current?.setTrackVolume(id, value);
  };

  const handleMasterChange = (value: number) => {
    setMasterVolume(value);
    engineRef.current?.setMasterVolume(value);
  };

  const applyPreset = async (presetId: string) => {
    const found = SOUNDSCAPE_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setActivePresetId(presetId);
    const nextMix = { ...found.mix };
    setMix(nextMix);
    const engine = getEngine();
    engine.setMix(nextMix);
    engine.setMasterVolume(masterVolume);
    if (!isPlaying && (isPro || !previewEnded)) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("studytracker-stop-soundscape-engine", {
            detail: { source: "mixer" },
          })
        );
      }
      const started = await engine.start();
      if (started) {
        setIsPlaying(true);
        if (!isPro) {
          setFreeSecondsLeft((prev) =>
            prev && prev > 0 ? prev : FREE_PREVIEW_SECONDS
          );
        }
      }
    }
  };

  return (
    <section
      className={
        embedded
          ? ""
          : "mt-4 rounded-2xl border border-white/[0.08] bg-[#111113] p-4 sm:p-5"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => void togglePlay()}
            disabled={!isPro && previewEnded && !isPlaying}
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
              isPlaying
                ? "border border-emerald-400/40 bg-emerald-400/20 text-emerald-200"
                : "bg-white text-black hover:bg-white/90"
            }`}
          >
            <span aria-hidden="true">{isPlaying ? "⏸" : "▶"}</span>
            <span>
              {isPlaying
                ? isPro
                  ? "Playing Soundscape"
                  : `Preview · ${freeSecondsLeft ?? FREE_PREVIEW_SECONDS}s`
                : !isPro && previewEnded
                  ? "Preview Ended"
                  : "Play Soundscape"}
            </span>
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="truncate text-xs font-semibold text-white sm:text-sm">
                🎧 Focus Soundscapes
              </p>
              {!isPro && <ProBadge size="xs" />}
            </div>
            <p className="truncate text-[11px] text-white/50">
              {isPro
                ? "Mix rain, brown noise, fireplace, cozy library & lo-fi pad offline"
                : "Try a 15-second live preview — Pro unlocks unlimited ambience"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className="h-8 rounded-xl border border-white/15 bg-[#09090b] px-3 text-xs font-medium text-white/75 transition hover:border-white/30 hover:text-white"
        >
          {isExpanded ? "Hide Mixer" : "Customize Mix"}
        </button>
      </div>

      {/* Quick Presets Bar */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {SOUNDSCAPE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={!isPro && previewEnded && !isPlaying}
            onClick={() => void applyPreset(preset.id)}
            className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition disabled:opacity-45 ${
              activePresetId === preset.id
                ? "border-emerald-400/45 bg-emerald-500/15 text-emerald-200"
                : "border-white/10 bg-[#09090b] text-white/70 hover:border-white/25 hover:text-white"
            }`}
          >
            {preset.icon} {preset.name}
          </button>
        ))}
      </div>

      {!isPro && previewEnded && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs">
          <span className="text-amber-100">
            15s preview ended. Unlock unlimited Focus Soundscapes with StudyTracker
            Pro (or claim your 1-month free trial).
          </span>
          <Link
            href="/pricing"
            className="inline-flex h-7 shrink-0 items-center rounded-lg bg-white px-3 text-[11px] font-semibold text-black transition hover:bg-white/90"
          >
            Unlock Pro &rarr;
          </Link>
        </div>
      )}

      {isExpanded && (
        <div className="mt-4 space-y-3 border-t border-white/[0.08] pt-3.5">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-[#09090b] px-3 py-2">
            <span className="text-xs font-medium text-white/80">
              🔊 Master Volume
            </span>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                aria-label="Master Volume"
                value={masterVolume}
                onChange={(e) => handleMasterChange(Number(e.target.value))}
                className="h-1.5 w-28 accent-emerald-400 sm:w-36"
              />
              <span className="w-8 text-right font-mono text-[11px] text-white/60 tabular-nums">
                {Math.round(masterVolume * 100)}%
              </span>
            </div>
          </div>

          <div className="grid gap-2.5 sm:grid-cols-2">
            {SOUNDSCAPE_TRACKS.map((track) => {
              const val = mix[track.id];
              return (
                <div
                  key={track.id}
                  className="rounded-xl border border-white/[0.07] bg-[#09090b] px-3 py-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">
                      {track.icon} {track.name}
                    </span>
                    <span className="font-mono text-[11px] text-white/55 tabular-nums">
                      {Math.round(val * 100)}%
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-white/45">
                    {track.description}
                  </p>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    aria-label={track.name}
                    value={val}
                    onChange={(e) =>
                      handleTrackChange(track.id, Number(e.target.value))
                    }
                    className="mt-2 h-1.5 w-full accent-emerald-400"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
});

export default FocusSoundscapeMixer;
