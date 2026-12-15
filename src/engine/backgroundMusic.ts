import type { MusicMood } from '../types/talk3d';

/**
 * Generates subtle procedural background music tracks via OfflineAudioContext
 * so background music works offline with zero external audio URLs and mixes
 * cleanly underneath the user's recorded voice during preview & video export.
 */
export async function renderProceduralMusicTrack(
  mood: MusicMood,
  durationSec: number,
  sampleRate = 44100
): Promise<AudioBuffer | null> {
  if (mood === 'none' || durationSec <= 0.1) return null;

  const length = Math.ceil(durationSec * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const master = offline.createGain();
  master.gain.value = 0.14; // Always subtle underneath the user's voice!
  master.connect(offline.destination);

  if (mood === 'comedy') {
    // Bouncy upbeat pizzicato pattern
    const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 392.0];
    const step = 0.25;
    for (let t = 0, idx = 0; t < durationSec - 0.03; t += step, idx++) {
      const freq = notes[idx % notes.length];
      const stopT = Math.min(durationSec, t + 0.2);
      const attackT = Math.min(t + 0.015, stopT - 0.01);
      const releaseT = Math.min(t + 0.18, stopT);
      if (attackT <= t || releaseT <= attackT) continue;
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.42, attackT);
      g.gain.exponentialRampToValueAtTime(0.001, releaseT);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(stopT);
    }
  } else if (mood === 'sad') {
    // Gentle melancholic minor chord progression
    const chords = [
      [220.0, 261.63, 329.63], // Am
      [174.61, 220.0, 261.63], // F
      [196.0, 246.94, 293.66], // G
      [164.81, 196.0, 246.94], // Em
    ];
    const chordDur = 2.0;
    for (let t = 0, idx = 0; t < durationSec - 0.06; t += chordDur, idx++) {
      const stopT = Math.min(durationSec, t + chordDur);
      const segDur = stopT - t;
      if (segDur < 0.05) continue;
      const attackT = t + Math.min(0.35, segDur * 0.4);
      const releaseT = Math.max(attackT + 0.02, stopT - 0.03);
      const chord = chords[idx % chords.length];
      for (const freq of chord) {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22, attackT);
        g.gain.exponentialRampToValueAtTime(0.001, Math.min(stopT, releaseT));
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(stopT);
      }
    }
  } else if (mood === 'romantic') {
    // Warm lush major-7th arpeggio pad
    const chords = [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
    ];
    const chordDur = 1.6;
    for (let t = 0, idx = 0; t < durationSec - 0.06; t += chordDur, idx++) {
      const chord = chords[idx % chords.length];
      chord.forEach((freq, nIdx) => {
        const start = t + nIdx * 0.12;
        const stopT = Math.min(durationSec, t + chordDur);
        const segDur = stopT - start;
        if (segDur < 0.05) return;
        const attackT = start + Math.min(0.2, segDur * 0.4);
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.18, attackT);
        g.gain.exponentialRampToValueAtTime(0.001, stopT);
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(stopT);
      });
    }
  } else if (mood === 'dramatic') {
    // Rhythmic low tension pulse
    const notes = [110.0, 110.0, 130.81, 116.54];
    const step = 0.5;
    for (let t = 0, idx = 0; t < durationSec - 0.05; t += step, idx++) {
      const stopT = Math.min(durationSec, t + 0.45);
      const segDur = stopT - t;
      if (segDur < 0.04) continue;
      const attackT = t + Math.min(0.04, segDur * 0.35);
      const releaseT = Math.max(attackT + 0.015, Math.min(stopT, t + 0.42));
      const freq = notes[idx % notes.length];
      const osc = offline.createOscillator();
      const filter = offline.createBiquadFilter();
      const g = offline.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, attackT);
      g.gain.exponentialRampToValueAtTime(0.001, releaseT);
      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(stopT);
    }
  }

  return offline.startRendering();
}

/**
 * Mixes the user's original recorded voice buffer with optional subtle background music
 * into a single stereo AudioBuffer preserving the user's exact voice fidelity.
 */
export async function mixVoiceAndMusic(
  voiceBuffer: AudioBuffer,
  mood: MusicMood
): Promise<AudioBuffer> {
  // Fast zero-allocation path when no background music is requested and sampleRate is AAC-friendly
  const standardRates = [48000, 44100, 32000, 24000, 22050];
  if (mood === 'none' && standardRates.includes(voiceBuffer.sampleRate)) {
    return voiceBuffer;
  }

  try {
    const sampleRate = standardRates.includes(voiceBuffer.sampleRate) ? voiceBuffer.sampleRate : 48000;
    const duration = Math.max(0.1, voiceBuffer.duration);
    const totalSamples = Math.max(1, Math.ceil(duration * sampleRate));
    const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

    const voiceSource = offline.createBufferSource();
    voiceSource.buffer = voiceBuffer;
    const voiceGain = offline.createGain();
    voiceGain.gain.value = 1.0;
    voiceSource.connect(voiceGain);
    voiceGain.connect(offline.destination);
    voiceSource.start(0);

    if (mood !== 'none') {
      try {
        const musicBuf = await renderProceduralMusicTrack(mood, duration, sampleRate);
        if (musicBuf) {
          const musicSource = offline.createBufferSource();
          musicSource.buffer = musicBuf;
          const musicGain = offline.createGain();
          musicGain.gain.value = 0.75;
          musicSource.connect(musicGain);
          musicGain.connect(offline.destination);
          musicSource.start(0);
        }
      } catch (musicErr) {
        console.warn('[backgroundMusic] Procedural music mix failed, exporting voice only:', musicErr);
      }
    }

    return await offline.startRendering();
  } catch (err) {
    console.warn('[backgroundMusic] OfflineAudioContext mix failed, using original voice buffer:', err);
    return voiceBuffer;
  }
}

/**
 * Applies a real pitch/speed voice character effect (Cartoon, Cute, Deep Bass, Chipmunk)
 * via OfflineAudioContext so both Studio playback and exported MP4 videos match 100%.
 */
export async function applyVoiceEffectToBuffer(
  sourceBuffer: AudioBuffer,
  effect: import('../types/talk3d').VoiceEffectType
): Promise<AudioBuffer> {
  if (effect === 'original') return sourceBuffer;

  const rateMap: Record<import('../types/talk3d').VoiceEffectType, number> = {
    original: 1.0,
    cute: 1.15,
    cartoon: 1.28,
    chipmunk: 1.44,
    deep: 0.78,
  };
  const rate = rateMap[effect] ?? 1.0;
  if (Math.abs(rate - 1.0) < 0.01) return sourceBuffer;

  try {
    const sampleRate = sourceBuffer.sampleRate;
    const outDuration = Math.max(0.2, sourceBuffer.duration / rate);
    const outSamples = Math.max(1, Math.ceil(outDuration * sampleRate));
    const channels = Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));
    const offline = new OfflineAudioContext(channels, outSamples, sampleRate);

    const src = offline.createBufferSource();
    src.buffer = sourceBuffer;
    src.playbackRate.value = rate;

    // Gentle voice presence EQ so Deep doesn't get muddy and Cartoon/Chipmunk stays crisp
    const eq = offline.createBiquadFilter();
    if (effect === 'deep') {
      eq.type = 'lowshelf';
      eq.frequency.value = 260;
      eq.gain.value = 4.5;
    } else {
      eq.type = 'peaking';
      eq.frequency.value = 2200;
      eq.Q.value = 1.2;
      eq.gain.value = 3.0;
    }

    src.connect(eq);
    eq.connect(offline.destination);
    src.start(0);
    return await offline.startRendering();
  } catch (err) {
    console.warn('[backgroundMusic] Voice FX processing failed, using original audio:', err);
    return sourceBuffer;
  }
}

/**
 * Encodes an AudioBuffer to a clean 16-bit PCM WAV Blob for instant HTML5 <audio> playback.
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const ch0 = buffer.getChannelData(0);
  const ch1 = numChannels > 1 ? buffer.getChannelData(1) : ch0;
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    const s0 = Math.max(-1, Math.min(1, ch0[i]));
    view.setInt16(offset, s0 < 0 ? s0 * 0x8000 : s0 * 0x7fff, true);
    offset += 2;
    if (numChannels > 1) {
      const s1 = Math.max(-1, Math.min(1, ch1[i]));
      view.setInt16(offset, s1 < 0 ? s1 * 0x8000 : s1 * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}
