const HAPTICS_ENABLED_KEY = "studytracker_haptics_enabled_v1";
const SOUND_CUES_ENABLED_KEY = "studytracker_sound_cues_enabled_v1";

export type HapticStyle = "light" | "medium" | "success" | "warning";
export type SoundCueType =
  | "start"
  | "pause"
  | "stop"
  | "complete"
  | "goal"
  | "cheer"
  | "break_start"
  | "break_end";

let sharedAudioCtx: AudioContext | null = null;
let audioEnginePrimed = false;

export function getSharedAudioContext(): AudioContext | null {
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

/**
 * Unlocks/warms the shared AudioContext inside a user gesture so later
 * timer-triggered chimes (Pomodoro end, goal reached, break alarm) play cleanly.
 */
export function primeAudioEngine(): void {
  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    if (!audioEnginePrimed) {
      audioEnginePrimed = true;
      const buffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start(0);
    }
  } catch {
    // Ignore audio context errors on restricted environments
  }
}

export function attachGlobalAudioUnlock(): () => void {
  if (typeof window === "undefined") return () => {};
  const unlock = () => {
    primeAudioEngine();
    const ctx = getSharedAudioContext();
    if (ctx && ctx.state === "running") {
      window.removeEventListener("pointerdown", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    }
  };
  window.addEventListener("pointerdown", unlock, true);
  window.addEventListener("keydown", unlock, true);
  return () => {
    window.removeEventListener("pointerdown", unlock, true);
    window.removeEventListener("keydown", unlock, true);
  };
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

function runWithAudioContext(fn: (ctx: AudioContext) => void): void {
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  if (ctx.state === "running") {
    try {
      fn(ctx);
    } catch {
      // Ignore Web Audio scheduling errors
    }
    return;
  }

  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === "running") {
          fn(ctx);
        }
      })
      .catch(() => {
        // Ignore Web Audio policy errors
      });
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
  const startAt = ctx.currentTime + 0.015 + startOffset;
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
  osc.stop(startAt + duration + 0.02);
}

export function playSubtleCue(cue: SoundCueType): void {
  if (typeof window === "undefined") return;
  if (!loadSoundCuesEnabled()) return;

  runWithAudioContext((ctx) => {
    if (cue === "start") {
      scheduleTone(ctx, 523.25, 0, 0.11, 0.24, "triangle");
      scheduleTone(ctx, 659.25, 0.06, 0.13, 0.26, "sine");
      scheduleTone(ctx, 783.99, 0.12, 0.16, 0.22, "sine");
    } else if (cue === "pause") {
      scheduleTone(ctx, 392.0, 0, 0.1, 0.22, "triangle");
      scheduleTone(ctx, 293.66, 0.06, 0.14, 0.2, "triangle");
    } else if (cue === "stop") {
      scheduleTone(ctx, 329.63, 0, 0.11, 0.24, "triangle");
      scheduleTone(ctx, 261.63, 0.07, 0.16, 0.22, "triangle");
    } else if (cue === "break_start") {
      scheduleTone(ctx, 440.0, 0, 0.12, 0.22, "sine");
      scheduleTone(ctx, 329.63, 0.08, 0.14, 0.22, "sine");
      scheduleTone(ctx, 523.25, 0.16, 0.2, 0.2, "sine");
    } else if (cue === "break_end") {
      scheduleTone(ctx, 659.25, 0, 0.12, 0.28, "triangle");
      scheduleTone(ctx, 830.61, 0.08, 0.14, 0.28, "triangle");
      scheduleTone(ctx, 987.77, 0.16, 0.24, 0.3, "triangle");
    } else if (cue === "complete") {
      scheduleTone(ctx, 523.25, 0, 0.16, 0.26, "sine");
      scheduleTone(ctx, 523.25, 0, 0.14, 0.08, "triangle");
      scheduleTone(ctx, 659.25, 0.11, 0.18, 0.27, "sine");
      scheduleTone(ctx, 659.25, 0.11, 0.15, 0.08, "triangle");
      scheduleTone(ctx, 783.99, 0.22, 0.22, 0.28, "sine");
      scheduleTone(ctx, 1046.5, 0.33, 0.34, 0.3, "sine");
    } else if (cue === "goal") {
      scheduleTone(ctx, 587.33, 0, 0.14, 0.26, "sine");
      scheduleTone(ctx, 739.99, 0.1, 0.16, 0.27, "sine");
      scheduleTone(ctx, 880.0, 0.2, 0.2, 0.28, "sine");
      scheduleTone(ctx, 1174.66, 0.3, 0.34, 0.3, "sine");
    } else if (cue === "cheer") {
      scheduleTone(ctx, 659.25, 0, 0.1, 0.24, "sine");
      scheduleTone(ctx, 880.0, 0.07, 0.18, 0.26, "sine");
    }
  });
}

export function playCompletionChime(): void {
  playSubtleCue("complete");
}

/**
 * Plays a clear, dual-phrase bell chime for Pomodoro focus/break completion
 * so users immediately hear when 00:00 is reached even across the room.
 */
export function playPomodoroAlarmChime(
  phase: "focus" | "break" = "focus"
): void {
  if (typeof window === "undefined") return;
  if (!loadSoundCuesEnabled()) return;

  runWithAudioContext((ctx) => {
    const notes =
      phase === "focus"
        ? [523.25, 659.25, 783.99, 1046.5] // C5 -> E5 -> G5 -> C6
        : [659.25, 830.61, 987.77, 1318.51]; // E5 -> G#5 -> B5 -> E6

    [0, 0.95].forEach((phraseOffset) => {
      notes.forEach((freq, idx) => {
        const at = phraseOffset + idx * 0.14;
        scheduleTone(ctx, freq, at, 0.42, 0.42, "triangle");
        scheduleTone(ctx, freq * 2, at, 0.24, 0.16, "sine");
      });
    });
  });

  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    if (loadHapticsEnabled()) {
      try {
        navigator.vibrate([30, 60, 30, 60, 45]);
      } catch {
        // Ignore vibration permission/support failures
      }
    }
  }
}
