const HAPTICS_ENABLED_KEY = "studytracker_haptics_enabled_v1";
const SOUND_CUES_ENABLED_KEY = "studytracker_sound_cues_enabled_v1";

export type HapticStyle = "light" | "medium" | "success" | "warning";
export type SoundCueType = "start" | "pause" | "complete" | "goal" | "cheer";

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (sharedAudioCtx && sharedAudioCtx.state !== "closed") {
    return sharedAudioCtx;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedAudioCtx = new Ctor();
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export function loadHapticsEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(HAPTICS_ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

export function saveHapticsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(HAPTICS_ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSoundCuesEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SOUND_CUES_ENABLED_KEY) !== "0";
  } catch {
    return true;
  }
}

export function saveSoundCuesEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_CUES_ENABLED_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota errors
  }
}

export function triggerHaptic(style: HapticStyle = "light"): void {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  if (!loadHapticsEnabled()) return;
  if (
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    return;
  }
  if (typeof navigator.vibrate !== "function") return;

  try {
    const pattern: number | number[] =
      style === "medium"
        ? 18
        : style === "success"
          ? [14, 40, 22]
          : style === "warning"
            ? [20, 35, 20]
            : 10;
    navigator.vibrate(pattern);
  } catch {
    // Ignore vibration permission/support failures
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType = "sine"
) {
  const startAt = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(peakGain, startAt + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.01);
}

export function playSubtleCue(cue: SoundCueType): void {
  if (typeof window === "undefined") return;
  if (!loadSoundCuesEnabled()) return;

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    if (cue === "start") {
      scheduleTone(ctx, 523.25, 0, 0.11, 0.045, "sine");
      scheduleTone(ctx, 659.25, 0.055, 0.14, 0.05, "sine");
    } else if (cue === "pause") {
      scheduleTone(ctx, 493.88, 0, 0.09, 0.035, "triangle");
      scheduleTone(ctx, 392.0, 0.045, 0.11, 0.03, "triangle");
    } else if (cue === "complete") {
      scheduleTone(ctx, 523.25, 0, 0.12, 0.045, "sine");
      scheduleTone(ctx, 659.25, 0.07, 0.14, 0.05, "sine");
      scheduleTone(ctx, 783.99, 0.14, 0.22, 0.055, "sine");
    } else if (cue === "goal") {
      scheduleTone(ctx, 587.33, 0, 0.11, 0.05, "sine");
      scheduleTone(ctx, 783.99, 0.06, 0.13, 0.055, "sine");
      scheduleTone(ctx, 1046.5, 0.12, 0.24, 0.06, "sine");
    } else if (cue === "cheer") {
      scheduleTone(ctx, 659.25, 0, 0.09, 0.045, "sine");
      scheduleTone(ctx, 880.0, 0.055, 0.14, 0.05, "sine");
    }
  } catch {
    // Ignore Web Audio policy errors
  }
}
