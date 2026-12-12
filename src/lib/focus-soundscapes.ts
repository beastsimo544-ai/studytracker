export type SoundscapeMode = "off" | "rain" | "brown" | "library" | "fireplace";

export const SOUNDSCAPE_OPTIONS: Array<{
  id: SoundscapeMode;
  label: string;
  emoji: string;
  hint: string;
}> = [
  { id: "off", label: "Off", emoji: "🔇", hint: "Silence" },
  { id: "rain", label: "Rain", emoji: "🌧️", hint: "Steady soft rain" },
  { id: "brown", label: "Deep Noise", emoji: "🌊", hint: "Warm low-frequency brown noise" },
  { id: "library", label: "Library", emoji: "📚", hint: "Gentle room air & distant murmer" },
  { id: "fireplace", label: "Cozy Warmth", emoji: "🔥", hint: "Warm amber crackle" },
];

const MODE_KEY = "studytracker_soundscape_mode_v1";
const VOLUME_KEY = "studytracker_soundscape_vol_v1";

export function loadSavedSoundscapeMode(): SoundscapeMode {
  if (typeof window === "undefined") return "off";
  try {
    const raw = window.localStorage.getItem(MODE_KEY);
    if (
      raw === "rain" ||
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
  private activeSource: AudioNode | null = null;
  private activeSecondary: AudioNode | null = null;
  private lfoOsc: OscillatorNode | null = null;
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

  private clearNodes(): void {
    try {
      if (this.lfoOsc) {
        this.lfoOsc.stop();
        this.lfoOsc.disconnect();
      }
    } catch {
      // Ignore cleanup errors
    }
    this.lfoOsc = null;

    for (const node of [this.activeSource, this.activeSecondary]) {
      if (!node) continue;
      try {
        if ("stop" in node && typeof (node as AudioBufferSourceNode).stop === "function") {
          (node as AudioBufferSourceNode).stop();
        }
        node.disconnect();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.activeSource = null;
    this.activeSecondary = null;
  }

  private createNoiseBuffer(
    ctx: AudioContext,
    kind: "white" | "pink" | "brown" | "crackle"
  ): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    if (kind === "brown") {
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 3.2;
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
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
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

    const bufferKind =
      mode === "brown"
        ? "brown"
        : mode === "fireplace"
          ? "crackle"
          : "pink";

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(ctx, bufferKind);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    if (mode === "rain") {
      filter.type = "bandpass";
      filter.frequency.value = 1150;
      filter.Q.value = 0.45;
    } else if (mode === "brown") {
      filter.type = "lowpass";
      filter.frequency.value = 280;
      filter.Q.value = 0.7;
    } else if (mode === "library") {
      filter.type = "bandpass";
      filter.frequency.value = 480;
      filter.Q.value = 0.6;
    } else {
      filter.type = "lowpass";
      filter.frequency.value = 650;
      filter.Q.value = 0.7;
    }

    // Subtle slow breathing LFO on rain/library so sound feels organic
    if (mode === "rain" || mode === "library") {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = mode === "rain" ? 0.14 : 0.08;
      lfoGain.gain.value = mode === "rain" ? 180 : 90;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      this.lfoOsc = lfo;
    }

    src.connect(filter);
    filter.connect(this.masterGain);
    src.start();
    this.activeSource = src;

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
