"use client";

import dynamic from "next/dynamic";
import { memo, useEffect, useRef, useState } from "react";
import {
  AMBIENT_BACKGROUND_UPDATED_EVENT,
  loadAmbientBackground,
  type AmbientBackgroundId,
} from "@/lib/ambient-background";
import { trackFunnelEvent } from "@/lib/funnel-analytics";
import {
  SOUNDSCAPE_OPTIONS,
  loadSavedSoundscapeMode,
  loadSavedSoundscapeThemeSync,
  loadSavedSoundscapeVolume,
  mapAmbientBackgroundToSoundscape,
  saveSoundscapeMode,
  saveSoundscapeThemeSync,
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

const FocusSoundscapeBar = memo(function FocusSoundscapeBar({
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
  const [volume, setVolume] = useState<number>(() =>
    loadSavedSoundscapeVolume()
  );
  const [themeSync, setThemeSync] = useState<boolean>(() =>
    loadSavedSoundscapeThemeSync()
  );
  const [ambientBg, setAmbientBg] = useState<AmbientBackgroundId>(() =>
    loadAmbientBackground()
  );
  const [mixerOpen, setMixerOpen] = useState(false);
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const themeSyncRef = useRef(themeSync);
  const modeRef = useRef(mode);
  const volumeRef = useRef(volume);
  const hasUserStartedAudioRef = useRef(false);

  useEffect(() => {
    themeSyncRef.current = themeSync;
  }, [themeSync]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    const handleOtherStart = (event: Event) => {
      const detail = (event as CustomEvent<{ source?: string }>).detail;
      if (detail?.source === "mixer") {
        soundscapeEngine.stop();
        setMode("off");
      }
    };

    const handleAmbientChange = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: AmbientBackgroundId }>).detail;
      const nextBg = detail?.id ?? loadAmbientBackground();
      setAmbientBg(nextBg);

      if (
        themeSyncRef.current &&
        (modeRef.current !== "off" || hasUserStartedAudioRef.current)
      ) {
        const mapped = mapAmbientBackgroundToSoundscape(nextBg);
        setMode(mapped);
        saveSoundscapeMode(mapped);
        if (mapped !== "off") {
          window.dispatchEvent(
            new CustomEvent(STOP_SOUNDSCAPE_EVENT, { detail: { source: "bar" } })
          );
        }
        soundscapeEngine.setMode(mapped, volumeRef.current);
      }
    };

    window.addEventListener(STOP_SOUNDSCAPE_EVENT, handleOtherStart);
    window.addEventListener(
      AMBIENT_BACKGROUND_UPDATED_EVENT,
      handleAmbientChange
    );
    return () => {
      window.removeEventListener(STOP_SOUNDSCAPE_EVENT, handleOtherStart);
      window.removeEventListener(
        AMBIENT_BACKGROUND_UPDATED_EVENT,
        handleAmbientChange
      );
      soundscapeEngine.stop();
    };
  }, []);

  const handleSelectMode = (
    nextMode: SoundscapeMode,
    options?: { keepThemeSync?: boolean }
  ) => {
    triggerHaptic("light");
    const resolved =
      nextMode === mode && nextMode !== "off" ? "off" : nextMode;

    if (!options?.keepThemeSync) {
      const mappedCurrent = mapAmbientBackgroundToSoundscape(ambientBg);
      if (themeSync && (resolved === "off" || resolved !== mappedCurrent)) {
        setThemeSync(false);
        saveSoundscapeThemeSync(false);
      }
    }

    hasUserStartedAudioRef.current = resolved !== "off";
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

  const handleToggleThemeSync = () => {
    triggerHaptic("light");
    const nextEnabled = !themeSync;
    setThemeSync(nextEnabled);
    saveSoundscapeThemeSync(nextEnabled);

    if (nextEnabled) {
      const currentBg = loadAmbientBackground();
      setAmbientBg(currentBg);
      const mapped = mapAmbientBackgroundToSoundscape(currentBg);
      hasUserStartedAudioRef.current = true;
      setMode(mapped);
      saveSoundscapeMode(mapped);
      if (mapped !== "off" && typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(STOP_SOUNDSCAPE_EVENT, { detail: { source: "bar" } })
        );
        trackFunnelEvent(userId, "soundscape_started", {
          mode: mapped,
          theme_sync: true,
        });
      }
      soundscapeEngine.setMode(mapped, volume);
    }
  };

  const handleVolumeChange = (nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolume(clamped);
    saveSoundscapeVolume(clamped);
    soundscapeEngine.setVolume(clamped);
  };

  const syncedMode = mapAmbientBackgroundToSoundscape(ambientBg);
  const syncedOption = SOUNDSCAPE_OPTIONS.find((o) => o.id === syncedMode);
  const savedLast = loadSavedSoundscapeMode();
  const resumeMode =
    themeSync && syncedMode !== "off" ? syncedMode : savedLast;
  const resumeOption = SOUNDSCAPE_OPTIONS.find((o) => o.id === resumeMode);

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
          <button
            type="button"
            onClick={handleToggleThemeSync}
            title="Automatically match Focus Audio to your background nature theme (Rain, Lightning, Wind, Snow, Fireflies)"
            className={`inline-flex h-6 items-center gap-1 rounded-lg border px-2 text-[10px] font-semibold transition ${
              themeSync
                ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                : "border-white/12 bg-[#09090b] text-white/60 hover:border-white/25 hover:text-white"
            }`}
          >
            <span aria-hidden="true">🔗</span>
            <span>{themeSync ? "Theme Sync On" : "Theme Sync"}</span>
          </button>

          {mode === "off" && resumeMode !== "off" && resumeOption && (
            <button
              type="button"
              onClick={() =>
                handleSelectMode(resumeMode, { keepThemeSync: themeSync })
              }
              className="rounded-lg border border-emerald-400/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-200 transition hover:bg-emerald-500/20"
            >
              {themeSync && syncedMode !== "off"
                ? `Resume ${resumeOption.label} Audio`
                : `Resume ${resumeOption.label}`}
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

      {themeSync && syncedMode === "off" && (
        <p className="mt-1.5 text-[10px] text-white/45">
          Theme Sync is on — pick Rain, Lightning, Wind, Snow, or Fireflies in
          your background theme to hear it automatically.
        </p>
      )}
      {themeSync && syncedMode !== "off" && mode === syncedMode && syncedOption && (
        <p className="mt-1.5 text-[10px] text-sky-300/80">
          Synced to background theme · {syncedOption.emoji} {syncedOption.label}
        </p>
      )}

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
});

export default FocusSoundscapeBar;
