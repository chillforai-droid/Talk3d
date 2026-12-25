/**
 * Pure Web Audio procedural ambience beds for TALK3D scenes.
 * Zero external MP3 files required — works offline, in live preview (AudioContext),
 * and inside OfflineAudioContext / AudioBuffer export mixes.
 */

export interface SceneAmbienceProfile {
  label: string;
  hindiLabel: string;
  baseGain: number;
  noiseType: 'pink' | 'brown' | 'white';
  filterType: BiquadFilterType;
  filterFreq: number;
  filterQ: number;
  lfoFreq?: number;
  lfoDepth?: number;
  /** Optional subtle harmonic hum or drone frequency (Hz) */
  droneFreq?: number;
  droneGain?: number;
  /** Optional soft rhythmic chug / pulse (e.g., train track) */
  pulseHz?: number;
  pulseDepth?: number;
  /** Optional gentle melodic chimes / birds / temple bells */
  chimeKind?: 'bird' | 'bell' | 'cup' | 'none';
}

const SCENE_AMBIENCE_MAP: Record<string, SceneAmbienceProfile> = {
  'coffee-shop': {
    label: 'Café Chatter',
    hindiLabel: 'कैफ़े की हल्की चहल-पहल',
    baseGain: 0.14,
    noiseType: 'pink',
    filterType: 'bandpass',
    filterFreq: 720,
    filterQ: 0.65,
    lfoFreq: 0.25,
    lfoDepth: 220,
    chimeKind: 'cup',
  },
  'desi-dhaba': {
    label: 'Dhaba Buzz',
    hindiLabel: 'ढाबा माहौल',
    baseGain: 0.15,
    noiseType: 'brown',
    filterType: 'lowpass',
    filterFreq: 680,
    filterQ: 0.7,
    lfoFreq: 0.19,
    lfoDepth: 160,
    chimeKind: 'cup',
  },
  'tea-stall': {
    label: 'Chai Tapri',
    hindiLabel: 'चाय की टपरी',
    baseGain: 0.14,
    noiseType: 'pink',
    filterType: 'bandpass',
    filterFreq: 620,
    filterQ: 0.7,
    lfoFreq: 0.22,
    lfoDepth: 150,
    chimeKind: 'cup',
  },
  'train-seat': {
    label: 'Train Rhythm',
    hindiLabel: 'ट्रेन छुक-छुक',
    baseGain: 0.18,
    noiseType: 'brown',
    filterType: 'lowpass',
    filterFreq: 420,
    filterQ: 0.85,
    pulseHz: 2.35,
    pulseDepth: 0.42,
    droneFreq: 86,
    droneGain: 0.04,
  },
  'park-bench': {
    label: 'Park Breeze & Birds',
    hindiLabel: 'पार्क की हवा और पक्षी',
    baseGain: 0.13,
    noiseType: 'pink',
    filterType: 'bandpass',
    filterFreq: 980,
    filterQ: 0.55,
    lfoFreq: 0.16,
    lfoDepth: 320,
    chimeKind: 'bird',
  },
  'jungle-river': {
    label: 'River & Forest',
    hindiLabel: 'नदी और जंगल',
    baseGain: 0.16,
    noiseType: 'pink',
    filterType: 'bandpass',
    filterFreq: 860,
    filterQ: 0.5,
    lfoFreq: 0.21,
    lfoDepth: 280,
    chimeKind: 'bird',
  },
  'rooftop-evening': {
    label: 'Evening Breeze',
    hindiLabel: 'शाम की हवा',
    baseGain: 0.12,
    noiseType: 'pink',
    filterType: 'lowpass',
    filterFreq: 640,
    filterQ: 0.65,
    lfoFreq: 0.14,
    lfoDepth: 210,
  },
  'restaurant-dinner': {
    label: 'Warm Dining Room',
    hindiLabel: 'रेस्टोरेंट माहौल',
    baseGain: 0.12,
    noiseType: 'pink',
    filterType: 'lowpass',
    filterFreq: 560,
    filterQ: 0.7,
    lfoFreq: 0.2,
    lfoDepth: 110,
    chimeKind: 'cup',
  },
  'podcast-studio': {
    label: 'Studio Room Tone',
    hindiLabel: 'स्टूडियो टोन',
    baseGain: 0.06,
    noiseType: 'brown',
    filterType: 'lowpass',
    filterFreq: 260,
    filterQ: 0.9,
    droneFreq: 110,
    droneGain: 0.015,
  },
  'talk-show': {
    label: 'Stage Warmth',
    hindiLabel: 'टॉक शो माहौल',
    baseGain: 0.08,
    noiseType: 'brown',
    filterType: 'lowpass',
    filterFreq: 380,
    filterQ: 0.7,
    droneFreq: 130.8,
    droneGain: 0.018,
  },
  'temple-courtyard': {
    label: 'Temple Bells',
    hindiLabel: 'मंदिर घंटी और शांति',
    baseGain: 0.11,
    noiseType: 'pink',
    filterType: 'lowpass',
    filterFreq: 520,
    filterQ: 0.6,
    droneFreq: 146.83,
    droneGain: 0.04,
    chimeKind: 'bell',
  },
  'modern-office': {
    label: 'Office Soft Hum',
    hindiLabel: 'ऑफिस माहौल',
    baseGain: 0.09,
    noiseType: 'brown',
    filterType: 'lowpass',
    filterFreq: 440,
    filterQ: 0.75,
    droneFreq: 98,
    droneGain: 0.016,
  },
};

export function hasSceneAmbience(backgroundId?: string | null): boolean {
  return Boolean(backgroundId && SCENE_AMBIENCE_MAP[backgroundId]);
}

export function getSceneAmbienceProfile(backgroundId?: string | null): SceneAmbienceProfile | null {
  if (!backgroundId) return null;
  return SCENE_AMBIENCE_MAP[backgroundId] ?? null;
}

export function getSceneAmbienceLabel(backgroundId?: string | null): string {
  const profile = getSceneAmbienceProfile(backgroundId);
  return profile ? profile.label : 'No Ambience';
}

function fillNoiseChannel(data: Float32Array, type: 'pink' | 'brown' | 'white', seed = 1337): void {
  // Deterministic PRNG so exports sound consistent and avoid Math.random flicker
  let s = seed >>> 0;
  const rand = () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };

  if (type === 'white') {
    for (let i = 0; i < data.length; i++) data[i] = rand() * 0.5;
    return;
  }

  if (type === 'brown') {
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const w = rand();
      last = (last + 0.03 * w) / 1.03;
      data[i] = last * 3.1;
    }
    return;
  }

  // Paul Kellet's refined pink noise approximation
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  for (let i = 0; i < data.length; i++) {
    const w = rand();
    b0 = 0.99886 * b0 + w * 0.0555179;
    b1 = 0.99332 * b1 + w * 0.0750759;
    b2 = 0.96900 * b2 + w * 0.1538520;
    b3 = 0.86650 * b3 + w * 0.3104856;
    b4 = 0.55000 * b4 + w * 0.5329522;
    b5 = -0.7616 * b5 - w * 0.0168980;
    data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
    b6 = w * 0.115926;
  }
}

function addProceduralChime(
  out: Float32Array,
  sampleRate: number,
  startSec: number,
  kind: 'bird' | 'bell' | 'cup'
): void {
  const startIdx = Math.floor(startSec * sampleRate);
  if (startIdx >= out.length) return;

  if (kind === 'bell') {
    const dur = Math.min(2.6, (out.length - startIdx) / sampleRate);
    const count = Math.floor(dur * sampleRate);
    const freqs = [587.33, 1174.66, 1760];
    for (let i = 0; i < count; i++) {
      const t = i / sampleRate;
      const env = Math.exp(-t * 1.9) * Math.min(1, t * 90);
      const val =
        Math.sin(2 * Math.PI * freqs[0] * t) * 0.55 +
        Math.sin(2 * Math.PI * freqs[1] * t) * 0.25 +
        Math.sin(2 * Math.PI * freqs[2] * t) * 0.12;
      out[startIdx + i] += val * env * 0.09;
    }
    return;
  }

  if (kind === 'bird') {
    const dur = Math.min(0.24, (out.length - startIdx) / sampleRate);
    const count = Math.floor(dur * sampleRate);
    const baseF = 2150 + ((startIdx % 5) * 180);
    for (let i = 0; i < count; i++) {
      const t = i / sampleRate;
      const env = Math.sin((t / dur) * Math.PI);
      const freq = baseF + Math.sin(t * 48) * 320 + t * 1400;
      out[startIdx + i] += Math.sin(2 * Math.PI * freq * t) * env * 0.04;
    }
    return;
  }

  // Subtle porcelain cup clink for café/dhaba/tea stall
  const dur = Math.min(0.14, (out.length - startIdx) / sampleRate);
  const count = Math.floor(dur * sampleRate);
  for (let i = 0; i < count; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 36) * Math.min(1, t * 220);
    const val =
      Math.sin(2 * Math.PI * 2420 * t) * 0.6 + Math.sin(2 * Math.PI * 3880 * t) * 0.3;
    out[startIdx + i] += val * env * 0.025;
  }
}

/**
 * Directly synthesizes and mixes a subtle scene ambience bed into an existing
 * AudioBuffer (used by video exporters without needing extra network assets).
 */
export function mixSceneAmbienceIntoAudioBuffer(
  target: AudioBuffer,
  backgroundId?: string | null,
  enabled = true,
  volumeScale = 1
): AudioBuffer {
  if (!enabled) return target;
  const profile = getSceneAmbienceProfile(backgroundId);
  if (!profile) return target;

  const sampleRate = target.sampleRate;
  const length = target.length;
  const masterGain = Math.max(0, Math.min(0.4, profile.baseGain * volumeScale));
  const noiseBuf = new Float32Array(length);
  fillNoiseChannel(noiseBuf, profile.noiseType, 4242 + (backgroundId?.length ?? 0) * 97);

  // One-pole smoothing approximates gentle lowpass/bandpass warmth reliably in all browsers
  const alpha = Math.min(0.95, Math.max(0.02, (2 * Math.PI * profile.filterFreq) / (sampleRate + 2 * Math.PI * profile.filterFreq)));
  let lp = 0;
  let hp = 0;
  const hpAlpha = profile.filterType === 'bandpass' ? Math.min(0.25, alpha * 0.25) : 0;

  const bed = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    const t = i / sampleRate;
    lp += alpha * (noiseBuf[i] - lp);
    let sig = lp;
    if (hpAlpha > 0) {
      hp += hpAlpha * (lp - hp);
      sig = lp - hp;
    }

    if (profile.pulseHz && profile.pulseDepth) {
      // Rhythmic double-beat train track cadences ("chug-chug ... chug-chug")
      const beat = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * profile.pulseHz * t), 2);
      const subBeat = Math.pow(0.5 + 0.5 * Math.sin(2 * Math.PI * profile.pulseHz * t - 0.85), 3);
      sig *= 1 - profile.pulseDepth * 0.5 + profile.pulseDepth * (0.55 * beat + 0.35 * subBeat);
    }

    if (profile.droneFreq && profile.droneGain) {
      sig += Math.sin(2 * Math.PI * profile.droneFreq * t) * profile.droneGain * 2.2;
    }

    // Gentle fade-in and fade-out at clip edges so ambience never pops
    const fadeIn = Math.min(1, t / 0.45);
    const fadeOut = Math.min(1, (length - 1 - i) / (sampleRate * 0.45));
    bed[i] = sig * masterGain * Math.max(0, fadeIn * fadeOut);
  }

  // Sprinkle occasional soft natural chimes/birds/cups every few seconds
  if (profile.chimeKind && profile.chimeKind !== 'none') {
    const step = profile.chimeKind === 'bell' ? 4.4 : profile.chimeKind === 'bird' ? 2.9 : 3.7;
    for (let s = 1.1; s < length / sampleRate - 0.6; s += step) {
      addProceduralChime(bed, sampleRate, s, profile.chimeKind);
    }
  }

  const channels = target.numberOfChannels;
  for (let c = 0; c < channels; c++) {
    const chData = target.getChannelData(c);
    for (let i = 0; i < length; i++) {
      chData[i] = Math.max(-0.98, Math.min(0.98, chData[i] + bed[i]));
    }
  }
  return target;
}

export interface LiveSceneAmbienceController {
  start: (backgroundId?: string | null, volumeScale?: number) => void;
  stop: () => void;
  dispose: () => void;
}

/**
 * Lightweight live preview ambience player using Web Audio API looping noise
 * and gentle LFO modulation. Safely handles browser autoplay restrictions.
 */
export function createLiveSceneAmbienceController(): LiveSceneAmbienceController {
  let ctx: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let noiseSource: AudioBufferSourceNode | null = null;
  let droneOsc: OscillatorNode | null = null;
  let lfoOsc: OscillatorNode | null = null;
  let activeBgId: string | null = null;

  const stop = () => {
    try {
      if (masterGain && ctx) {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      }
      if (noiseSource) {
        noiseSource.stop();
        noiseSource.disconnect();
        noiseSource = null;
      }
      if (droneOsc) {
        droneOsc.stop();
        droneOsc.disconnect();
        droneOsc = null;
      }
      if (lfoOsc) {
        lfoOsc.stop();
        lfoOsc.disconnect();
        lfoOsc = null;
      }
    } catch {
      // Ignore already-stopped nodes
    }
    activeBgId = null;
  };

  const start = (backgroundId?: string | null, volumeScale = 1) => {
    const profile = getSceneAmbienceProfile(backgroundId);
    if (!profile || !backgroundId) {
      stop();
      return;
    }
    if (activeBgId === backgroundId && noiseSource) {
      if (masterGain && ctx) {
        masterGain.gain.setTargetAtTime(profile.baseGain * volumeScale, ctx.currentTime, 0.12);
      }
      return;
    }

    stop();

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const bufferSeconds = 4;
    const bufLen = ctx.sampleRate * bufferSeconds;
    const noiseBuffer = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    fillNoiseChannel(noiseBuffer.getChannelData(0), profile.noiseType, 1777 + backgroundId.length * 31);

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = profile.filterType;
    filter.frequency.value = profile.filterFreq;
    filter.Q.value = profile.filterQ;

    const gain = ctx.createGain();
    gain.gain.value = 0;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    if (profile.lfoFreq && profile.lfoDepth) {
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.type = 'sine';
      lfo.frequency.value = profile.lfoFreq;
      lfoGain.gain.value = profile.lfoDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
      lfoOsc = lfo;
    }

    if (profile.droneFreq && profile.droneGain) {
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = profile.droneFreq;
      og.gain.value = profile.droneGain;
      osc.connect(og);
      og.connect(gain);
      osc.start();
      droneOsc = osc;
    }

    src.start();
    gain.gain.setTargetAtTime(Math.min(0.28, profile.baseGain * volumeScale), ctx.currentTime, 0.25);

    masterGain = gain;
    noiseSource = src;
    activeBgId = backgroundId;
  };

  const dispose = () => {
    stop();
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
    masterGain = null;
  };

  return { start, stop, dispose };
}
