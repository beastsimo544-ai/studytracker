export type SoundscapeMode =
  | "off"
  | "rain"
  | "storm"
  | "wind"
  | "snow"
  | "brown"
  | "library"
  | "fireplace";

export const SOUNDSCAPE_OPTIONS: Array<{
  id: SoundscapeMode;
  label: string;
  emoji: string;
  hint: string;
}> = [
  { id: "off", label: "Off", emoji: "🔇", hint: "Silence" },
  { id: "rain", label: "Rain", emoji: "🌧️", hint: "Steady soft rainfall" },
  {
    id: "storm",
    label: "Lightning",
    emoji: "⚡",
    hint: "Night storm rain & distant rolling thunder",
  },
  {
    id: "wind",
    label: "Wind",
    emoji: "🍃",
    hint: "Flowing night breeze & soft air gusts",
  },
  {
    id: "snow",
    label: "Snow",
    emoji: "❄️",
    hint: "Hushed winter snowfall & frosty stillness",
  },
  {
    id: "brown",
    label: "Deep Noise",
    emoji: "🌊",
    hint: "Warm low-frequency brown noise",
  },
  {
    id: "library",
    label: "Library",
    emoji: "📚",
    hint: "Gentle room air & distant murmur",
  },
  {
    id: "fireplace",
    label: "Cozy Warmth",
    emoji: "🔥",
    hint: "Warm amber crackle",
  },
];

const MODE_KEY = "studytracker_soundscape_mode_v1";
const VOLUME_KEY = "studytracker_soundscape_vol_v1";
const THEME_SYNC_KEY = "studytracker_soundscape_theme_sync_v1";

export function mapAmbientBackgroundToSoundscape(
  bg: string | null | undefined
): SoundscapeMode {
  switch (bg) {
    case "rain":
      return "rain";
    case "storm":
      return "storm";
    case "wind":
      return "wind";
    case "snow":
      return "snow";
    case "fireflies":
      return "fireplace";
    default:
      return "off";
  }
}

export function loadSavedSoundscapeMode(): SoundscapeMode {
  if (typeof window === "undefined") return "off";
  try {
    const raw = window.localStorage.getItem(MODE_KEY);
    if (
      raw === "rain" ||
      raw === "storm" ||
      raw === "wind" ||
      raw === "snow" ||
      raw === "brown" ||
      raw === "library" ||
      raw === "fireplace"
    ) {
      return raw;
    }
    return "off";
  } catch {
    return "off";
  }
}

export function saveSoundscapeMode(mode: SoundscapeMode): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MODE_KEY, mode);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedSoundscapeThemeSync(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(THEME_SYNC_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveSoundscapeThemeSync(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_SYNC_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage quota errors
  }
}

export function loadSavedSoundscapeVolume(): number {
  if (typeof window === "undefined") return 0.35;
  try {
    const raw = Number(window.localStorage.getItem(VOLUME_KEY));
    if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw;
    return 0.35;
  } catch {
    return 0.35;
  }
}

export function saveSoundscapeVolume(volume: number): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      VOLUME_KEY,
      String(Math.max(0, Math.min(1, volume)))
    );
  } catch {
    // Ignore storage quota errors
  }
}

class ProceduralSoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private activeOscs: OscillatorNode[] = [];
  private activeSources: AudioBufferSourceNode[] = [];
  private thunderTimer: number | null = null;
  private activeMode: SoundscapeMode = "off";
  private volume = 0.35;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private clearThunderTimer(): void {
    if (this.thunderTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.thunderTimer);
      this.thunderTimer = null;
    }
  }

  private clearNodes(): void {
    this.clearThunderTimer();

    for (const osc of this.activeOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeOscs = [];

    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeSources = [];

    for (const node of this.activeNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeNodes = [];
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    kind: "white" | "pink" | "brown" | "crackle",
    durationSeconds = 4
  ): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSeconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === "brown") {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
      }
    } else if (kind === "pink") {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
    } else if (kind === "crackle") {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.018 * white) / 1.018;
        const pop = Math.random() > 0.9992 ? (Math.random() * 2 - 1) * 0.75 : 0;
        data[i] = Math.max(-1, Math.min(1, lastOut * 2.6 + pop));
      }
    } else {
      for (let i = 0; i < length; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    }

    return buffer;
  }

  private scheduleThunderRumble(ctx: AudioContext, masterGain: GainNode): void {
    this.clearThunderTimer();
    if (this.activeMode !== "storm" || typeof window === "undefined") return;

    const delayMs = 6800 + Math.floor(Math.random() * 6200);
    this.thunderTimer = window.setTimeout(() => {
      this.thunderTimer = null;
      if (this.activeMode !== "storm" || !this.ctx || !this.masterGain) return;

      const rumbleDuration = 3.2;
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = this.createNoiseBuffer(ctx, "brown", rumbleDuration);

      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.frequency.value = 115;
      rumbleFilter.Q.value = 0.9;

      const rumbleGain = ctx.createGain();
      const now = ctx.currentTime;
      rumbleGain.gain.setValueAtTime(0.001, now);
      rumbleGain.gain.linearRampToValueAtTime(0.85, now + 0.35);
      rumbleGain.gain.exponentialRampToValueAtTime(0.32, now + 1.15);
      rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + rumbleDuration);

      rumbleSrc.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(masterGain);

      rumbleSrc.onended = () => {
        try {
          rumbleSrc.disconnect();
          rumbleFilter.disconnect();
          rumbleGain.disconnect();
        } catch {
          // Ignore cleanup errors
        }
      };

      rumbleSrc.start(now);
      rumbleSrc.stop(now + rumbleDuration);

      this.scheduleThunderRumble(ctx, masterGain);
    }, delayMs);
  }

  setMode(mode: SoundscapeMode, nextVolume?: number): void {
    if (typeof nextVolume === "number") {
      this.volume = Math.max(0, Math.min(1, nextVolume));
    }
    this.activeMode = mode;

    if (mode === "off") {
      this.stop();
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    this.clearNodes();

    const connectLayer = (
      kind: "white" | "pink" | "brown" | "crackle",
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      layerGainValue: number,
      lfoConfig?: { freq: number; depth: number }
    ) => {
      const src = ctx.createBufferSource();
      src.buffer = this.createNoiseBuffer(ctx, kind);
      src.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.value = freq;
      filter.Q.value = q;

      const layerGain = ctx.createGain();
      layerGain.gain.value = layerGainValue;

      if (lfoConfig) {
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        lfo.frequency.value = lfoConfig.freq;
        lfoGain.gain.value = lfoConfig.depth;
        lfo.connect(lfoGain);
        lfoGain.connect(filter.frequency);
        lfo.start();
        this.activeOscs.push(lfo);
        this.activeNodes.push(lfoGain);
      }

      src.connect(filter);
      filter.connect(layerGain);
      layerGain.connect(this.masterGain!);
      src.start();

      this.activeSources.push(src);
      this.activeNodes.push(filter, layerGain);
    };

    if (mode === "rain") {
      connectLayer("pink", "bandpass", 1150, 0.45, 1.0, {
        freq: 0.14,
        depth: 180,
      });
    } else if (mode === "storm") {
      connectLayer("pink", "bandpass", 950, 0.4, 0.9, {
        freq: 0.16,
        depth: 200,
      });
      connectLayer("brown", "lowpass", 170, 0.8, 0.55);
      this.scheduleThunderRumble(ctx, this.masterGain);
    } else if (mode === "wind") {
      connectLayer("pink", "bandpass", 420, 1.6, 1.05, {
        freq: 0.11,
        depth: 220,
      });
      connectLayer("pink", "bandpass", 1400, 0.9, 0.22, {
        freq: 0.07,
        depth: 260,
      });
    } else if (mode === "snow") {
      connectLayer("pink", "lowpass", 600, 0.5, 0.72, {
        freq: 0.06,
        depth: 80,
      });
      connectLayer("white", "bandpass", 3200, 0.7, 0.08);
    } else if (mode === "brown") {
      connectLayer("brown", "lowpass", 280, 0.7, 1.0);
    } else if (mode === "library") {
      connectLayer("pink", "bandpass", 480, 0.6, 1.0, {
        freq: 0.08,
        depth: 90,
      });
    } else {
      connectLayer("crackle", "lowpass", 650, 0.7, 1.0);
    }

    this.masterGain.gain.cancelScheduledValues(ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(
      Math.max(0.02, this.volume * 0.42),
      ctx.currentTime,
      0.15
    );
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (!this.ctx || !this.masterGain || this.activeMode === "off") return;
    this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
    this.masterGain.gain.setTargetAtTime(
      Math.max(0.01, this.volume * 0.42),
      this.ctx.currentTime,
      0.08
    );
  }

  stop(): void {
    this.activeMode = "off";
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    }
    this.clearNodes();
  }
}

export const soundscapeEngine = new ProceduralSoundscapeEngine();
