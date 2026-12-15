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
