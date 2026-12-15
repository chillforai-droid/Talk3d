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
    for (let t = 0, idx = 0; t < durationSec; t += step, idx++) {
      const freq = notes[idx % notes.length];
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.42, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(Math.min(durationSec, t + 0.2));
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
    for (let t = 0, idx = 0; t < durationSec; t += chordDur, idx++) {
      const chord = chords[idx % chords.length];
      for (const freq of chord) {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.22, t + 0.35);
        g.gain.exponentialRampToValueAtTime(0.001, Math.min(durationSec, t + chordDur - 0.05));
        osc.connect(g);
        g.connect(master);
        osc.start(t);
        osc.stop(Math.min(durationSec, t + chordDur));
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
    for (let t = 0, idx = 0; t < durationSec; t += chordDur, idx++) {
      const chord = chords[idx % chords.length];
      chord.forEach((freq, nIdx) => {
        const start = t + nIdx * 0.12;
        if (start >= durationSec) return;
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(0.18, start + 0.2);
        g.gain.exponentialRampToValueAtTime(0.001, Math.min(durationSec, t + chordDur));
        osc.connect(g);
        g.connect(master);
        osc.start(start);
        osc.stop(Math.min(durationSec, t + chordDur));
      });
    }
  } else if (mood === 'dramatic') {
    // Rhythmic low tension pulse
    const notes = [110.0, 110.0, 130.81, 116.54];
    const step = 0.5;
    for (let t = 0, idx = 0; t < durationSec; t += step, idx++) {
      const freq = notes[idx % notes.length];
      const osc = offline.createOscillator();
      const filter = offline.createBiquadFilter();
      const g = offline.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, Math.min(durationSec, t + 0.42));
      osc.connect(filter);
      filter.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(Math.min(durationSec, t + 0.45));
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
  const sampleRate = 48000;
  const duration = voiceBuffer.duration;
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
  }

  return offline.startRendering();
}
