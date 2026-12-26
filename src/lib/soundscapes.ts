export type SoundscapeTrackId =
  | "rain"
  | "brown"
  | "fireplace"
  | "cafe"
  | "lofi";

export interface SoundscapeTrackMeta {
  id: SoundscapeTrackId;
  name: string;
  icon: string;
  description: string;
}

export const SOUNDSCAPE_TRACKS: SoundscapeTrackMeta[] = [
  {
    id: "rain",
    name: "Soft Rain",
    icon: "🌧️",
    description: "Steady rainfall ambience",
  },
  {
    id: "brown",
    name: "Brown Noise",
    icon: "🌊",
    description: "Warm deep rumble for blocking chatter",
  },
  {
    id: "fireplace",
    name: "Fireplace",
    icon: "🔥",
    description: "Low hearth warmth & gentle crackle",
  },
  {
    id: "cafe",
    name: "Cozy Library",
    icon: "☕",
    description: "Soft room murmur & air tone",
  },
  {
    id: "lofi",
    name: "Focus Pad",
    icon: "🎹",
    description: "Warm lo-fi harmonic drone chord",
  },
];

export type SoundscapeMix = Record<SoundscapeTrackId, number>;

export interface SoundscapePreset {
  id: string;
  name: string;
  icon: string;
  mix: SoundscapeMix;
}

export const DEFAULT_SOUNDSCAPE_MIX: SoundscapeMix = {
  rain: 0.55,
  brown: 0.25,
  fireplace: 0,
  cafe: 0,
  lofi: 0,
};

export const SOUNDSCAPE_PRESETS: SoundscapePreset[] = [
  {
    id: "deep-focus",
    name: "Deep Focus",
    icon: "🧠",
    mix: { rain: 0.2, brown: 0.7, fireplace: 0, cafe: 0, lofi: 0.25 },
  },
  {
    id: "rainy-night",
    name: "Rainy Night",
    icon: "🌧️",
    mix: { rain: 0.75, brown: 0.2, fireplace: 0.4, cafe: 0, lofi: 0 },
  },
  {
    id: "cozy-library",
    name: "Cozy Library",
    icon: "📚",
    mix: { rain: 0.15, brown: 0.15, fireplace: 0.25, cafe: 0.6, lofi: 0.35 },
  },
  {
    id: "midnight-desk",
    name: "Midnight Desk",
    icon: "🌙",
    mix: { rain: 0.35, brown: 0.2, fireplace: 0.25, cafe: 0.1, lofi: 0.65 },
  },
];

function createNoiseBuffer(
  ctx: AudioContext,
  durationSeconds: number,
  mode: "white" | "brown" | "pink" | "crackle"
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (mode === "white") {
    for (let i = 0; i < length; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  if (mode === "brown") {
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.4));
    }
    return buffer;
  }

  if (mode === "pink") {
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
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink * 0.11));
    }
    return buffer;
  }

  // Fireplace: warm low brown body + sparse gentle crackle pops
  let last = 0;
  for (let i = 0; i < length; i += 1) {
    const white = Math.random() * 2 - 1;
    last = (last + 0.018 * white) / 1.018;
    let sample = last * 2.1;
    if (Math.random() < 0.0018) {
      sample += (Math.random() * 2 - 1) * 0.75;
    }
    data[i] = Math.max(-1, Math.min(1, sample));
  }
  return buffer;
}

export class SoundscapeEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private trackGains: Partial<Record<SoundscapeTrackId, GainNode>> = {};
  private stopCallbacks: Array<() => void> = [];
  private isPlaying = false;
  private mix: SoundscapeMix = { ...DEFAULT_SOUNDSCAPE_MIX };
  private masterVolume = 0.75;

  private ensureGraph(): boolean {
    if (typeof window === "undefined") return false;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.masterVolume;
        this.masterGain.connect(this.ctx.destination);
        this.buildChannels();
      }
      return true;
    } catch {
      return false;
    }
  }

  private buildChannels(): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master) return;

    const registerGain = (id: SoundscapeTrackId, initial: number): GainNode => {
      const gain = ctx.createGain();
      gain.gain.value = initial * 0.35;
      gain.connect(master);
      this.trackGains[id] = gain;
      return gain;
    };

    // 1. Rain: pink noise shaped with highpass + bandpass
    {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 4, "white");
      src.loop = true;
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 380;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2800;
      const gain = registerGain("rain", this.mix.rain);
      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);
      src.start();
      this.stopCallbacks.push(() => {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      });
    }

    // 2. Brown Noise
    {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 5, "brown");
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 360;
      const gain = registerGain("brown", this.mix.brown);
      src.connect(lp);
      lp.connect(gain);
      src.start();
      this.stopCallbacks.push(() => {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      });
    }

    // 3. Fireplace
    {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 5, "crackle");
      src.loop = true;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1700;
      const gain = registerGain("fireplace", this.mix.fireplace);
      src.connect(lp);
      lp.connect(gain);
      src.start();
      this.stopCallbacks.push(() => {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      });
    }

    // 4. Library / Cafe Ambience
    {
      const src = ctx.createBufferSource();
      src.buffer = createNoiseBuffer(ctx, 5, "pink");
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 640;
      bp.Q.value = 0.85;
      const gain = registerGain("cafe", this.mix.cafe);
      src.connect(bp);
      bp.connect(gain);
      src.start();
      this.stopCallbacks.push(() => {
        try {
          src.stop();
        } catch {
          // Ignore
        }
      });
    }

    // 5. Warm Lo-Fi Chord Pad (Cmaj7 soft drone)
    {
      const gain = registerGain("lofi", this.mix.lofi);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 620;
      lp.connect(gain);

      const chordFreqs = [130.81, 196.0, 246.94, 293.66];
      chordFreqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = idx % 2 === 0 ? "triangle" : "sine";
        osc.frequency.value = freq;
        osc.detune.value = idx % 2 === 0 ? -4 : 4;
        oscGain.gain.value = 0.08;
        osc.connect(oscGain);
        oscGain.connect(lp);
        osc.start();
        this.stopCallbacks.push(() => {
          try {
            osc.stop();
          } catch {
            // Ignore
          }
        });
      });
    }
  }

  public async start(): Promise<boolean> {
    if (!this.ensureGraph() || !this.ctx || !this.masterGain) return false;
    try {
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(
        this.masterVolume,
        this.ctx.currentTime,
        0.08
      );
      this.isPlaying = true;
      return true;
    } catch {
      return false;
    }
  }

  public async stop(): Promise<void> {
    this.isPlaying = false;
    if (!this.ctx || !this.masterGain) return;
    try {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      if (this.ctx.state === "running") {
        await this.ctx.suspend();
      }
    } catch {
      // Ignore
    }
  }

  public setTrackVolume(id: SoundscapeTrackId, value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.mix[id] = clamped;
    const node = this.trackGains[id];
    if (node && this.ctx) {
      try {
        const scale = id === "lofi" ? 0.3 : 0.38;
        node.gain.setTargetAtTime(clamped * scale, this.ctx.currentTime, 0.06);
      } catch {
        // Ignore
      }
    }
  }

  public setMix(nextMix: SoundscapeMix): void {
    (Object.keys(nextMix) as SoundscapeTrackId[]).forEach((key) => {
      this.setTrackVolume(key, nextMix[key]);
    });
  }

  public setMasterVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1, value));
    this.masterVolume = clamped;
    if (this.masterGain && this.ctx && this.isPlaying) {
      try {
        this.masterGain.gain.setTargetAtTime(
          clamped,
          this.ctx.currentTime,
          0.06
        );
      } catch {
        // Ignore
      }
    }
  }

  public dispose(): void {
    this.isPlaying = false;
    this.stopCallbacks.forEach((fn) => fn());
    this.stopCallbacks = [];
    this.trackGains = {};
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Ignore
      }
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
