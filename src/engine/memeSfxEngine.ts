import type { MemeSfxType, SfxEvent } from '../types/talk3d';
import { getMemeSfxPreset } from '../config/appConfig';

/**
 * Schedules a procedural viral meme sound effect onto any BaseAudioContext
 * (works identically for live WebAudio preview AND offline MP4/WebM export!).
 */
export function scheduleMemeSfxOnContext(
  ctx: BaseAudioContext,
  destination: AudioNode,
  sfx: MemeSfxType,
  startTime: number,
  volume = 0.85
): void {
  const t0 = Math.max(0, startTime);
  const master = ctx.createGain();
  master.gain.setValueAtTime(volume, t0);
  master.connect(destination);

  if (sfx === 'vine-boom') {
    // Deep iconic cinematic sub-bass boom + punchy transient thud
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t0);
    osc.frequency.exponentialRampToValueAtTime(34, t0 + 0.42);
    osc.frequency.exponentialRampToValueAtTime(26, t0 + 0.95);
    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.95, t0 + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 1.05);
    osc.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + 1.08);

    // Subtle crunch distortion overtone
    const punch = ctx.createOscillator();
    const pg = ctx.createGain();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(220, t0);
    punch.frequency.exponentialRampToValueAtTime(48, t0 + 0.16);
    pg.gain.setValueAtTime(0.45, t0);
    pg.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    punch.connect(pg);
    pg.connect(master);
    punch.start(t0);
    punch.stop(t0 + 0.2);
    return;
  }

  if (sfx === 'laugh') {
    // Playful sitcom/cartoon "Ha-Ha-Ha-Ha!" formant-filtered chuckle bursts
    const bursts = [0, 0.2, 0.39, 0.57, 0.76, 0.96, 1.15];
    bursts.forEach((off, idx) => {
      const start = t0 + off;
      const pitch = 390 - idx * 24 + (idx % 2) * 32;
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(pitch, start);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.84, start + 0.15);

      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(1150 + (idx % 3) * 240, start);
      filt.Q.setValueAtTime(3.2, start);

      const peak = Math.max(0.18, 0.55 - idx * 0.05);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(peak, start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

      osc.connect(filt);
      filt.connect(g);
      g.connect(master);
      osc.start(start);
      osc.stop(start + 0.17);
    });
    return;
  }

  if (sfx === 'sad-violin') {
    // Expressive minor descending sad violin melody with gentle vibrato
    const notes = [
      { freq: 587.33, dur: 0.45, off: 0.0 },
      { freq: 523.25, dur: 0.45, off: 0.46 },
      { freq: 466.16, dur: 0.45, off: 0.92 },
      { freq: 440.0, dur: 0.68, off: 1.38 },
    ];
    notes.forEach((n) => {
      const start = t0 + n.off;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(n.freq, start);

      lfo.frequency.setValueAtTime(5.6, start);
      lfoGain.gain.setValueAtTime(5.5, start);
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(1900, start);
      filt.Q.setValueAtTime(2.0, start);

      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.32, start + 0.08);
      g.gain.setValueAtTime(0.28, start + n.dur * 0.72);
      g.gain.exponentialRampToValueAtTime(0.001, start + n.dur);

      osc.connect(filt);
      filt.connect(g);
      g.connect(master);
      osc.start(start);
      lfo.start(start);
      osc.stop(start + n.dur + 0.02);
      lfo.stop(start + n.dur + 0.02);
    });
    return;
  }

  if (sfx === 'drum-roll') {
    // Classic comedy "Ba-Dum-Tss!" snare roll + kick + crisp cymbal splash
    const bufferSize = Math.floor(ctx.sampleRate * 0.25);
    const noiseBuf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Fast snare taps
    const taps = [0, 0.11, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72];
    taps.forEach((off, i) => {
      const start = t0 + off;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1600, start);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.22 + i * 0.03, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.085);
      src.connect(bp);
      bp.connect(g);
      g.connect(master);
      src.start(start);
      src.stop(start + 0.09);
    });

    // Punchy tom hit
    const tom = ctx.createOscillator();
    const tg = ctx.createGain();
    tom.type = 'sine';
    tom.frequency.setValueAtTime(195, t0 + 0.85);
    tom.frequency.exponentialRampToValueAtTime(82, t0 + 1.03);
    tg.gain.setValueAtTime(0.7, t0 + 0.85);
    tg.gain.exponentialRampToValueAtTime(0.001, t0 + 1.05);
    tom.connect(tg);
    tg.connect(master);
    tom.start(t0 + 0.85);
    tom.stop(t0 + 1.06);

    // Bright "Tss!" hi-hat/cymbal
    const cym = ctx.createBufferSource();
    cym.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(5200, t0 + 1.02);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.5, t0 + 1.02);
    cg.gain.exponentialRampToValueAtTime(0.001, t0 + 1.38);
    cym.connect(hp);
    hp.connect(cg);
    cg.connect(master);
    cym.start(t0 + 1.02);
    cym.stop(t0 + 1.4);
    return;
  }

  if (sfx === 'scratch') {
    // Classic comedy vinyl record scratch ("Wait a second!")
    const osc = ctx.createOscillator();
    const filt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(240, t0);
    osc.frequency.exponentialRampToValueAtTime(1450, t0 + 0.14);
    osc.frequency.exponentialRampToValueAtTime(165, t0 + 0.34);
    osc.frequency.exponentialRampToValueAtTime(980, t0 + 0.46);
    osc.frequency.exponentialRampToValueAtTime(110, t0 + 0.64);

    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1800, t0);
    filt.Q.setValueAtTime(2.6, t0);

    g.gain.setValueAtTime(0.001, t0);
    g.gain.linearRampToValueAtTime(0.65, t0 + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.66);

    osc.connect(filt);
    filt.connect(g);
    g.connect(master);
    osc.start(t0);
    osc.stop(t0 + 0.68);
    return;
  }

  if (sfx === 'airhorn') {
    // Viral MLG / Party triple-blast airhorn chord!
    const blasts = [
      { off: 0, dur: 0.16 },
      { off: 0.2, dur: 0.16 },
      { off: 0.4, dur: 0.65 },
    ];
    const freqs = [466.16, 587.33, 739.99];
    blasts.forEach((b) => {
      const start = t0 + b.off;
      freqs.forEach((f) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f * 0.94, start);
        osc.frequency.linearRampToValueAtTime(f, start + 0.035);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.015);
        g.gain.setValueAtTime(0.16, start + b.dur * 0.8);
        g.gain.exponentialRampToValueAtTime(0.001, start + b.dur);
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(start + b.dur + 0.02);
      });
    });
  }
}

let sharedPreviewCtx: AudioContext | null = null;

/**
 * Instant 1-tap live SFX preview in Studio.
 */
export function playMemeSfxLive(sfx: MemeSfxType, volume = 0.8): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!sharedPreviewCtx || sharedPreviewCtx.state === 'closed') {
      sharedPreviewCtx = new AudioCtx();
    }
    if (sharedPreviewCtx.state === 'suspended') {
      void sharedPreviewCtx.resume();
    }
    scheduleMemeSfxOnContext(sharedPreviewCtx, sharedPreviewCtx.destination, sfx, sharedPreviewCtx.currentTime + 0.01, volume);
  } catch {
    // Ignore preview audio errors on restricted devices
  }
}

/**
 * Mixes all scheduled viral Meme SFX events onto an existing voice+music AudioBuffer
 * so exported MP4/WebM videos contain every single comedy sound at the exact second!
 */
export async function mixSfxEventsIntoAudioBuffer(
  baseBuffer: AudioBuffer,
  sfxEvents?: SfxEvent[]
): Promise<AudioBuffer> {
  if (!sfxEvents || sfxEvents.length === 0) return baseBuffer;

  try {
    const sampleRate = baseBuffer.sampleRate;
    const duration = Math.max(0.2, baseBuffer.duration);
    const totalSamples = Math.max(1, Math.ceil(duration * sampleRate));
    const channels = Math.min(2, Math.max(1, baseBuffer.numberOfChannels));
    const offline = new OfflineAudioContext(channels, totalSamples, sampleRate);

    const baseSrc = offline.createBufferSource();
    baseSrc.buffer = baseBuffer;
    baseSrc.connect(offline.destination);
    baseSrc.start(0);

    for (const ev of sfxEvents) {
      const preset = getMemeSfxPreset(ev.sfx);
      if (ev.timeSec < duration + preset.durationSec) {
        scheduleMemeSfxOnContext(offline, offline.destination, ev.sfx, ev.timeSec, 0.72);
      }
    }

    return await offline.startRendering();
  } catch (err) {
    console.warn('[memeSfxEngine] Failed to mix SFX events into export buffer:', err);
    return baseBuffer;
  }
}
