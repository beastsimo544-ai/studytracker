export type SoundscapeMode =
  | "off"
  | "rain"
  | "storm"
  | "wind"
  | "snow"
  | "brown"
  | "library"
  | "fireplace"
  | "lofi";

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
    hint: "Night storm rain, lightning cracks & rolling thunder",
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
  {
    id: "lofi",
    label: "Lo-Fi Pad",
    emoji: "🎹",
    hint: "Warm synthesized Fmaj7 chord drone & soft tape hiss",
  },
];

const MODE_KEY = "studytracker_soundscape_mode_v1";
const VOLUME_KEY = "studytracker_soundscape_vol_v1";
const THEME_SYNC_KEY = "studytracker_soundscape_theme_sync_v1";

export const AMBIENT_LIGHTNING_FLASH_EVENT =
  "studytracker:ambient-lightning-flash";
export const INITIAL_THUNDER_DELAY_MS = 650;
export const MIN_THUNDER_INTERVAL_MS = 2800;

export function computeLightningThunderDelayMs(intensity: number): number {
  const safe = Number.isFinite(intensity) ? intensity : 0.85;
  const clamped = Math.max(0.4, Math.min(1.0, safe));
  const normalized = (clamped - 0.4) / 0.6;
  const delayMs = 440 - normalized * (440 - 180);
  return Math.max(160, Math.min(480, Math.round(delayMs)));
}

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
      raw === "fireplace" ||
      raw === "lofi"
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
  private mixBus: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes: AudioNode[] = [];
  private activeOscs: OscillatorNode[] = [];
  private activeSources: AudioBufferSourceNode[] = [];
  private thunderTimer: number | null = null;
  private pendingStrikeTimers = new Set<number>();
  private thunderSources = new Set<AudioBufferSourceNode>();
  private thunderNodes = new Set<AudioNode>();
  private lastThunderAtMs = 0;
  private lightningListener: ((event: Event) => void) | null = null;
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
      this.mixBus = this.ctx.createGain();
      this.mixBus.gain.value = 1;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;

      if (typeof this.ctx.createDynamicsCompressor === "function") {
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -10;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 4;
        this.compressor.attack.value = 0.008;
        this.compressor.release.value = 0.25;
        this.mixBus.connect(this.compressor);
        this.compressor.connect(this.masterGain);
      } else {
        this.mixBus.connect(this.masterGain);
      }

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

  private clearThunderActivity(): void {
    this.clearThunderTimer();

    if (typeof window !== "undefined") {
      for (const timerId of this.pendingStrikeTimers) {
        window.clearTimeout(timerId);
      }
      this.pendingStrikeTimers.clear();

      if (this.lightningListener) {
        window.removeEventListener(
          AMBIENT_LIGHTNING_FLASH_EVENT,
          this.lightningListener
        );
        this.lightningListener = null;
      }
    } else {
      this.pendingStrikeTimers.clear();
    }

    for (const src of this.thunderSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.thunderSources.clear();

    for (const node of this.thunderNodes) {
      try {
        node.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.thunderNodes.clear();
  }

  private clearNodes(): void {
    this.clearThunderActivity();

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

  private triggerThunderStrike(intensity = 0.85): void {
    if (this.activeMode !== "storm" || !this.ctx || !this.mixBus) return;
    const ctx = this.ctx;
    const mixBus = this.mixBus;

    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const strength = Math.max(
      0.55,
      Math.min(1.0, Number.isFinite(intensity) ? intensity : 0.85)
    );
    this.lastThunderAtMs = Date.now();

    const totalDuration = 3.8 + Math.random() * 1.1;
    const now = ctx.currentTime + 0.015;

    const registerLayerCleanup = (
      src: AudioBufferSourceNode,
      nodes: AudioNode[]
    ) => {
      this.thunderSources.add(src);
      for (const node of nodes) this.thunderNodes.add(node);
      src.onended = () => {
        this.thunderSources.delete(src);
        try {
          src.disconnect();
        } catch {
          // Ignore cleanup errors
        }
        for (const node of nodes) {
          this.thunderNodes.delete(node);
          try {
            node.disconnect();
          } catch {
            // Ignore cleanup errors
          }
        }
      };
    };

    // Layer 1: Electric lightning crack/snap (audible on phone & laptop speakers)
    {
      const crackDuration = 0.7;
      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = this.createNoiseBuffer(ctx, "white", crackDuration);

      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = "bandpass";
      crackFilter.frequency.setValueAtTime(1750 + Math.random() * 500, now);
      crackFilter.frequency.exponentialRampToValueAtTime(340, now + 0.42);
      crackFilter.Q.value = 1.0;

      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.0001, now);
      crackGain.gain.linearRampToValueAtTime(0.85 * strength, now + 0.014);
      crackGain.gain.exponentialRampToValueAtTime(0.22 * strength, now + 0.09);
      crackGain.gain.linearRampToValueAtTime(0.52 * strength, now + 0.15);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(mixBus);

      registerLayerCleanup(crackSrc, [crackFilter, crackGain]);
      crackSrc.start(now);
      crackSrc.stop(now + crackDuration);
    }

    // Layer 2: Mid-range thunder clap & rolling sky echoes (core audible thunder body)
    {
      const bodySrc = ctx.createBufferSource();
      bodySrc.buffer = this.createNoiseBuffer(ctx, "pink", totalDuration);

      const bodyHighpass = ctx.createBiquadFilter();
      bodyHighpass.type = "highpass";
      bodyHighpass.frequency.value = 105;
      bodyHighpass.Q.value = 0.7;

      const bodyLowpass = ctx.createBiquadFilter();
      bodyLowpass.type = "lowpass";
      bodyLowpass.frequency.setValueAtTime(
        strength >= 0.82 ? 920 : 680,
        now
      );
      bodyLowpass.frequency.exponentialRampToValueAtTime(
        210,
        now + totalDuration * 0.75
      );
      bodyLowpass.Q.value = 1.15;

      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.0001, now);
      bodyGain.gain.linearRampToValueAtTime(1.55 * strength, now + 0.075);
      bodyGain.gain.exponentialRampToValueAtTime(0.55 * strength, now + 0.38);
      bodyGain.gain.linearRampToValueAtTime(1.05 * strength, now + 0.68);
      bodyGain.gain.exponentialRampToValueAtTime(0.38 * strength, now + 1.25);
      bodyGain.gain.linearRampToValueAtTime(0.68 * strength, now + 1.62);
      bodyGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + totalDuration - 0.1
      );

      bodySrc.connect(bodyHighpass);
      bodyHighpass.connect(bodyLowpass);
      bodyLowpass.connect(bodyGain);
      bodyGain.connect(mixBus);

      registerLayerCleanup(bodySrc, [bodyHighpass, bodyLowpass, bodyGain]);
      bodySrc.start(now);
      bodySrc.stop(now + totalDuration);
    }

    // Layer 3: Deep sub-bass sky rumble tail
    {
      const rumbleDuration = totalDuration + 0.3;
      const rumbleSrc = ctx.createBufferSource();
      rumbleSrc.buffer = this.createNoiseBuffer(ctx, "brown", rumbleDuration);

      const rumbleFilter = ctx.createBiquadFilter();
      rumbleFilter.type = "lowpass";
      rumbleFilter.frequency.setValueAtTime(280, now);
      rumbleFilter.frequency.exponentialRampToValueAtTime(
        95,
        now + totalDuration
      );
      rumbleFilter.Q.value = 0.85;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.setValueAtTime(0.0001, now);
      rumbleGain.gain.linearRampToValueAtTime(1.65 * strength, now + 0.22);
      rumbleGain.gain.exponentialRampToValueAtTime(0.75 * strength, now + 0.95);
      rumbleGain.gain.linearRampToValueAtTime(1.05 * strength, now + 1.45);
      rumbleGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + totalDuration + 0.2
      );

      rumbleSrc.connect(rumbleFilter);
      rumbleFilter.connect(rumbleGain);
      rumbleGain.connect(mixBus);

      registerLayerCleanup(rumbleSrc, [rumbleFilter, rumbleGain]);
      rumbleSrc.start(now);
      rumbleSrc.stop(now + rumbleDuration);
    }
  }

  private scheduleFallbackThunder(): void {
    this.clearThunderTimer();
    if (this.activeMode !== "storm" || typeof window === "undefined") return;

    const delayMs = 5800 + Math.floor(Math.random() * 4800);
    this.thunderTimer = window.setTimeout(() => {
      this.thunderTimer = null;
      if (this.activeMode !== "storm" || !this.ctx || !this.mixBus) return;
      this.triggerThunderStrike(0.68 + Math.random() * 0.3);
      this.scheduleFallbackThunder();
    }, delayMs);
  }

  private startStormThunder(): void {
    this.clearThunderActivity();
    if (this.activeMode !== "storm" || typeof window === "undefined") return;

    this.lastThunderAtMs = 0;

    this.lightningListener = (event: Event) => {
      if (this.activeMode !== "storm") return;
      if (this.pendingStrikeTimers.size > 0) return;
      if (Date.now() - this.lastThunderAtMs < MIN_THUNDER_INTERVAL_MS) return;

      const detail = (event as CustomEvent<{ intensity?: number }>).detail;
      const intensity =
        typeof detail?.intensity === "number" ? detail.intensity : 0.88;
      const delayMs = computeLightningThunderDelayMs(intensity);

      this.scheduleFallbackThunder();
      const strikeTimer = window.setTimeout(() => {
        this.pendingStrikeTimers.delete(strikeTimer);
        if (this.activeMode !== "storm") return;
        this.triggerThunderStrike(intensity);
      }, delayMs);
      this.pendingStrikeTimers.add(strikeTimer);
    };

    window.addEventListener(
      AMBIENT_LIGHTNING_FLASH_EVENT,
      this.lightningListener
    );

    const introTimer = window.setTimeout(() => {
      this.pendingStrikeTimers.delete(introTimer);
      if (this.activeMode !== "storm" || !this.ctx || !this.mixBus) return;
      this.triggerThunderStrike(0.88);
      this.scheduleFallbackThunder();
    }, INITIAL_THUNDER_DELAY_MS);
    this.pendingStrikeTimers.add(introTimer);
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
    if (!ctx || !this.mixBus || !this.masterGain) return;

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
      layerGain.connect(this.mixBus!);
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
      connectLayer("pink", "bandpass", 1050, 0.45, 0.65, {
        freq: 0.16,
        depth: 190,
      });
      connectLayer("brown", "lowpass", 160, 0.7, 0.22);
      this.startStormThunder();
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
    } else if (mode === "lofi") {
      // Warm synthesized Fmaj7 focus pad through gentle lowpass + slow LFO sweep
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 520;
      filter.Q.value = 0.85;

      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = 0.09;
      lfoGain.gain.value = 140;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.activeOscs.push(lfo);
      this.activeNodes.push(lfoGain, filter);

      const padGain = ctx.createGain();
      padGain.gain.value = 0.14;
      filter.connect(padGain);
      padGain.connect(this.mixBus!);
      this.activeNodes.push(padGain);

      // Fmaj7 chord (F3, A3, C4, E4) with gentle detuning for warm analog feel
      const voices: Array<{ freq: number; type: OscillatorType; detune: number; gain: number }> = [
        { freq: 174.61, type: "triangle", detune: -4, gain: 0.34 },
        { freq: 220.0, type: "sine", detune: 3, gain: 0.28 },
        { freq: 261.63, type: "triangle", detune: -2, gain: 0.22 },
        { freq: 329.63, type: "sine", detune: 5, gain: 0.18 },
      ];
      for (const v of voices) {
        const osc = ctx.createOscillator();
        const vg = ctx.createGain();
        osc.type = v.type;
        osc.frequency.value = v.freq;
        osc.detune.value = v.detune;
        vg.gain.value = v.gain;
        osc.connect(vg);
        vg.connect(filter);
        osc.start();
        this.activeOscs.push(osc);
        this.activeNodes.push(vg);
      }

      // Subtle warm tape air layer underneath
      connectLayer("pink", "lowpass", 1800, 0.5, 0.06);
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
