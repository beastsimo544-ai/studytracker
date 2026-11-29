type WindowWithWebkitAudio = Window & {
  webkitAudioContext?: typeof AudioContext;
};

let sharedAudioCtx: AudioContext | null = null;
let loopIntervalId: number | null = null;
let autoStopTimeoutId: number | null = null;
let masterGainNode: GainNode | null = null;
let activeNodes: OscillatorNode[] = [];
let isPlayingCalmAlarm = false;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as WindowWithWebkitAudio;
  return window.AudioContext ?? win.webkitAudioContext ?? null;
}

function getOrCreateAudioContext(): AudioContext | null {
  const Ctor = getAudioContextConstructor();
  if (!Ctor) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctor();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks / warms the browser AudioContext inside a user gesture (e.g. clicking
 * "Start Break Alarm") so calm music can play when the break timer finishes.
 */
export function primeCalmAlarmAudio(): void {
  try {
    const ctx = getOrCreateAudioContext();
    if (!ctx) return;

    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const buffer = ctx.createBuffer(1, 1, 22050);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    source.start(0);
  } catch {
    // Ignore audio context errors on restricted environments
  }
}

export function isCalmAlarmAudioBlocked(): boolean {
  if (!sharedAudioCtx) return false;
  return sharedAudioCtx.state === "suspended";
}

function clearTimers() {
  if (typeof window === "undefined") return;
  if (loopIntervalId !== null) {
    window.clearInterval(loopIntervalId);
    loopIntervalId = null;
  }
  if (autoStopTimeoutId !== null) {
    window.clearTimeout(autoStopTimeoutId);
    autoStopTimeoutId = null;
  }
}

function stopActiveOscillators(ctx: AudioContext | null) {
  const nodes = activeNodes;
  activeNodes = [];
  for (const osc of nodes) {
    try {
      osc.stop(ctx ? ctx.currentTime + 0.05 : 0);
    } catch {
      // Oscillator already ended
    }
    try {
      osc.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }
}

function scheduleWarmNote(
  ctx: AudioContext,
  destination: AudioNode,
  startTime: number,
  freq: number,
  durationSec: number,
  peakGain: number,
  waveform: OscillatorType
) {
  const osc = ctx.createOscillator();
  const noteGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();

  osc.type = waveform;
  osc.frequency.setValueAtTime(freq, startTime);

  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1400, startTime);
  filter.Q.setValueAtTime(0.7, startTime);

  const attack = Math.min(0.18, durationSec * 0.25);
  noteGain.gain.setValueAtTime(0.0001, startTime);
  noteGain.gain.linearRampToValueAtTime(peakGain, startTime + attack);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  osc.connect(filter);
  filter.connect(noteGain);
  noteGain.connect(destination);

  osc.start(startTime);
  osc.stop(startTime + durationSec + 0.06);

  activeNodes.push(osc);
  osc.onended = () => {
    activeNodes = activeNodes.filter((n) => n !== osc);
    try {
      osc.disconnect();
      filter.disconnect();
      noteGain.disconnect();
    } catch {
      // Ignore cleanup errors
    }
  };
}

function playCalmPhrase(ctx: AudioContext, destination: AudioNode) {
  const now = ctx.currentTime + 0.05;

  // Soft warm ambient bass/pad tones (Cmaj9 -> Am9 -> Fmaj7 -> G6 feel)
  const pads: { time: number; freq: number; dur: number; gain: number }[] = [
    { time: 0.0, freq: 130.81, dur: 2.3, gain: 0.18 }, // C3
    { time: 0.05, freq: 196.0, dur: 2.2, gain: 0.12 }, // G3
    { time: 2.0, freq: 110.0, dur: 2.3, gain: 0.17 }, // A2
    { time: 2.05, freq: 164.81, dur: 2.2, gain: 0.11 }, // E3
    { time: 4.0, freq: 174.61, dur: 2.3, gain: 0.16 }, // F3
    { time: 4.05, freq: 220.0, dur: 2.2, gain: 0.11 }, // A3
    { time: 6.0, freq: 196.0, dur: 2.2, gain: 0.15 }, // G3
    { time: 6.05, freq: 246.94, dur: 2.1, gain: 0.10 }, // B3
  ];

  for (const pad of pads) {
    scheduleWarmNote(
      ctx,
      destination,
      now + pad.time,
      pad.freq,
      pad.dur,
      pad.gain,
      "sine"
    );
  }

  // Gentle pentatonic bell / Rhodes melody notes
  const chimes: { time: number; freq: number; dur: number; gain: number }[] = [
    { time: 0.15, freq: 261.63, dur: 1.9, gain: 0.22 }, // C4
    { time: 0.7, freq: 329.63, dur: 1.8, gain: 0.19 }, // E4
    { time: 1.25, freq: 392.0, dur: 1.9, gain: 0.19 }, // G4
    { time: 2.15, freq: 493.88, dur: 2.1, gain: 0.16 }, // B4
    { time: 2.8, freq: 440.0, dur: 1.8, gain: 0.17 }, // A4
    { time: 3.35, freq: 329.63, dur: 1.7, gain: 0.16 }, // E4
    { time: 4.15, freq: 349.23, dur: 2.0, gain: 0.2 }, // F4
    { time: 4.75, freq: 440.0, dur: 1.9, gain: 0.18 }, // A4
    { time: 5.35, freq: 523.25, dur: 2.2, gain: 0.18 }, // C5
    { time: 6.15, freq: 392.0, dur: 2.0, gain: 0.17 }, // G4
    { time: 6.85, freq: 587.33, dur: 1.9, gain: 0.14 }, // D5
  ];

  for (const note of chimes) {
    scheduleWarmNote(
      ctx,
      destination,
      now + note.time,
      note.freq,
      note.dur,
      note.gain,
      "triangle"
    );
    // Whisper-soft fundamental reinforcement
    scheduleWarmNote(
      ctx,
      destination,
      now + note.time,
      note.freq,
      note.dur * 0.9,
      note.gain * 0.55,
      "sine"
    );
  }
}

export function startCalmAlarmMusic(options?: {
  onBlocked?: () => void;
  onAutoStop?: () => void;
}): void {
  if (typeof window === "undefined") return;

  stopCalmAlarmMusic();

  const ctx = getOrCreateAudioContext();
  if (!ctx) {
    options?.onBlocked?.();
    return;
  }

  isPlayingCalmAlarm = true;

  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, ctx.currentTime);
  master.gain.linearRampToValueAtTime(0.18, ctx.currentTime + 0.6);
  master.connect(ctx.destination);
  masterGainNode = master;

  const beginLoop = () => {
    if (!isPlayingCalmAlarm || masterGainNode !== master) return;
    playCalmPhrase(ctx, master);
    clearTimers();

    loopIntervalId = window.setInterval(() => {
      if (!isPlayingCalmAlarm || ctx.state !== "running") return;
      playCalmPhrase(ctx, master);
    }, 8000);

    // Gentle auto-fade after 90 seconds so an unattended alarm stops politely
    autoStopTimeoutId = window.setTimeout(() => {
      stopCalmAlarmMusic();
      options?.onAutoStop?.();
    }, 90000);
  };

  if (ctx.state === "suspended") {
    void ctx
      .resume()
      .then(() => {
        if (!isPlayingCalmAlarm) return;
        if (ctx.state === "running") {
          beginLoop();
        } else {
          options?.onBlocked?.();
        }
      })
      .catch(() => {
        options?.onBlocked?.();
      });
  } else {
    beginLoop();
  }
}

export function stopCalmAlarmMusic(): void {
  isPlayingCalmAlarm = false;
  clearTimers();

  const ctx = sharedAudioCtx;
  const master = masterGainNode;
  masterGainNode = null;

  if (ctx && master) {
    try {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
      master.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    } catch {
      // Ignore gain ramp errors
    }
  }

  stopActiveOscillators(ctx);
}
