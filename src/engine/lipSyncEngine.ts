import type { SubtitleSegment, VisemeFrame, VisemeName, VisemeWeights } from '../types/talk3d';

const FFT_SIZE = 256;

export function createRestVisemes(): VisemeWeights {
  return {
    rest: 1,
    AA: 0,
    EE: 0,
    IH: 0,
    OH: 0,
    OU: 0,
    FV: 0,
    MBP: 0,
  };
}

/**
 * In-place Radix-2 Cooley-Tukey FFT on power-of-two arrays (size 256).
 */
function fftReal(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) {
      j ^= bit;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wlenRe = Math.cos(ang);
    const wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j];
        const uIm = im[i + j];
        const vRe = re[i + j + half] * wRe - im[i + j + half] * wIm;
        const vIm = re[i + j + half] * wIm + im[i + j + half] * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nextWRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe;
        wRe = nextWRe;
      }
    }
  }
}

/**
 * Maps an English or Hindi/Devanagari character to its closest mouth viseme.
 */
function charToViseme(ch: string): VisemeName | null {
  const c = ch.toLowerCase();
  // Bilabial closures (English + Hindi)
  if ('pbm'.includes(c) || 'पफबभम'.includes(c)) return 'MBP';
  // Labiodental / fricatives
  if ('fvsz'.includes(c) || 'वशषसह'.includes(c)) return 'FV';
  // Open vowels
  if ('a'.includes(c) || 'अआा'.includes(c)) return 'AA';
  // Wide vowels
  if ('e'.includes(c) || 'एऐेै'.includes(c)) return 'EE';
  // Mid-high vowels
  if ('iy'.includes(c) || 'इईिी'.includes(c)) return 'IH';
  // Rounded open vowels
  if ('o'.includes(c) || 'ओऔोौ'.includes(c)) return 'OH';
  // Tight rounded vowels
  if ('uw'.includes(c) || 'उऊुू'.includes(c)) return 'OU';
  return null;
}

function getTranscriptVisemeAtTime(
  subtitles: SubtitleSegment[] | undefined,
  timeSec: number
): VisemeName | null {
  if (!subtitles || subtitles.length === 0) return null;
  for (const seg of subtitles) {
    if (timeSec >= seg.startSec && timeSec <= seg.endSec && seg.text.trim().length > 0) {
      const span = Math.max(0.05, seg.endSec - seg.startSec);
      const frac = Math.min(0.999, Math.max(0, (timeSec - seg.startSec) / span));
      const clean = seg.text.replace(/\s+/g, ' ').trim();
      const idx = Math.floor(frac * clean.length);
      const ch = clean[idx];
      if (!ch || ch === ' ') return null;
      return charToViseme(ch);
    }
  }
  return null;
}

/**
 * Performs offline multi-band spectral formant analysis + optional Hindi/English
 * phoneme alignment on the decoded user AudioBuffer.
 * Produces deterministic 30fps VisemeFrames with strict silence gating.
 */
export function analyzeAudioBufferToVisemeTimeline(
  audioBuffer: AudioBuffer,
  subtitles?: SubtitleSegment[],
  fps = 30
): VisemeFrame[] {
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;
  const channelData = audioBuffer.getChannelData(0);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  // Hann window for FFT
  const hann = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  const rawRms = new Float32Array(totalFrames);
  const rawBands: Array<{ low: number; mid: number; highMid: number; sib: number; zcr: number }> = [];

  const hzPerBin = sampleRate / FFT_SIZE;
  const binLowStart = Math.max(1, Math.floor(140 / hzPerBin));
  const binLowEnd = Math.max(binLowStart + 1, Math.floor(650 / hzPerBin));
  const binMidEnd = Math.max(binLowEnd + 1, Math.floor(1900 / hzPerBin));
  const binHighMidEnd = Math.max(binMidEnd + 1, Math.floor(3800 / hzPerBin));
  const binSibEnd = Math.min(FFT_SIZE / 2 - 1, Math.max(binHighMidEnd + 1, Math.floor(7800 / hzPerBin)));

  for (let f = 0; f < totalFrames; f++) {
    const centerSample = Math.floor((f / fps) * sampleRate);
    const startSample = Math.max(0, centerSample - FFT_SIZE / 2);

    let sumSq = 0;
    let zeroCrossings = 0;
    let prevSample = 0;

    for (let i = 0; i < FFT_SIZE; i++) {
      const s = startSample + i < channelData.length ? channelData[startSample + i] : 0;
      sumSq += s * s;
      if (i > 0 && ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0))) {
        zeroCrossings++;
      }
      prevSample = s;
      re[i] = s * hann[i];
      im[i] = 0;
    }

    const rms = Math.sqrt(sumSq / FFT_SIZE);
    rawRms[f] = rms;

    fftReal(re, im);

    let low = 0;
    let mid = 0;
    let highMid = 0;
    let sib = 0;

    for (let b = binLowStart; b < binSibEnd; b++) {
      const mag = Math.hypot(re[b], im[b]);
      if (b < binLowEnd) low += mag;
      else if (b < binMidEnd) mid += mag;
      else if (b < binHighMidEnd) highMid += mag;
      else sib += mag;
    }

    rawBands.push({
      low: low / Math.max(1, binLowEnd - binLowStart),
      mid: mid / Math.max(1, binMidEnd - binLowEnd),
      highMid: highMid / Math.max(1, binHighMidEnd - binMidEnd),
      sib: sib / Math.max(1, binSibEnd - binHighMidEnd),
      zcr: zeroCrossings / FFT_SIZE,
    });
  }

  // Compute adaptive peak & noise floor so quiet voices still animate vividly while silence stays closed
  const sortedRms = Array.from(rawRms).sort((a, b) => a - b);
  const noiseFloor = Math.max(0.008, sortedRms[Math.floor(sortedRms.length * 0.15)] * 1.45);
  const peakRms = Math.max(noiseFloor * 4, sortedRms[Math.floor(sortedRms.length * 0.96)] || 0.12);

  const timeline: VisemeFrame[] = [];
  let prevEnergy = 0;

  for (let f = 0; f < totalFrames; f++) {
    const timeSec = f / fps;
    const rms = rawRms[f];
    const normEnergy = Math.min(1, Math.max(0, (rms - noiseFloor) / (peakRms - noiseFloor)));
    const onsetStrength = Math.max(0, normEnergy - prevEnergy);
    prevEnergy = normEnergy;

    const weights = createRestVisemes();

    // Strict silence gate: mouth MUST stay closed during pauses & trailing silence
    if (normEnergy < 0.065) {
      timeline.push({
        timeSec,
        energy: 0,
        viseme: 'rest',
        weights,
        isSpeech: false,
        onsetStrength: 0,
      });
      continue;
    }

    const { low, mid, highMid, sib, zcr } = rawBands[f];
    const totalSpec = low + mid + highMid + sib + 1e-6;
    const rLow = low / totalSpec;
    const rMid = mid / totalSpec;
    const rHigh = highMid / totalSpec;
    const rSib = sib / totalSpec;

    weights.rest = Math.max(0, 1 - normEnergy * 1.25);

    // Acoustic formant-to-viseme classification
    let dominant: VisemeName = 'IH';

    if (onsetStrength > 0.24 && normEnergy < 0.35 && rLow > 0.35) {
      // Plosive lip closure before syllable burst
      weights.MBP = Math.min(1, 0.72 + onsetStrength * 0.6);
      dominant = 'MBP';
    } else if (rSib > 0.26 || (zcr > 0.26 && rHigh + rSib > 0.48)) {
      // Fricative / sibilant (f, v, s, sh, th)
      weights.FV = Math.min(1, 0.55 + normEnergy * 0.5);
      weights.IH = normEnergy * 0.25;
      dominant = 'FV';
    } else if (rLow > 0.44 && rMid < 0.28 && normEnergy < 0.65) {
      // Tight rounded vowel (oo / u)
      weights.OU = Math.min(1, 0.52 + normEnergy * 0.55);
      weights.OH = normEnergy * 0.22;
      dominant = 'OU';
    } else if (rLow > 0.34 && rMid >= 0.24 && rHigh < 0.24) {
      // Rounded open vowel (oh / o)
      weights.OH = Math.min(1, 0.5 + normEnergy * 0.6);
      weights.AA = normEnergy * 0.28;
      dominant = 'OH';
    } else if (rHigh > 0.29 && rLow < 0.34) {
      // Wide front vowel (ee / e)
      weights.EE = Math.min(1, 0.48 + normEnergy * 0.62);
      weights.IH = normEnergy * 0.32;
      dominant = 'EE';
    } else if (normEnergy > 0.48 || (rLow + rMid > 0.58 && normEnergy > 0.3)) {
      // Wide open jaw vowel (aa / a)
      weights.AA = Math.min(1, 0.42 + normEnergy * 0.72);
      weights.OH = normEnergy * 0.18;
      dominant = 'AA';
    } else {
      // Half-open neutral vowel (ih / schwa)
      weights.IH = Math.min(1, 0.45 + normEnergy * 0.55);
      weights.AA = normEnergy * 0.22;
      dominant = 'IH';
    }

    // Blend in phoneme-to-viseme hint from Hindi/English subtitles if available
    const textViseme = getTranscriptVisemeAtTime(subtitles, timeSec);
    if (textViseme && textViseme !== 'rest') {
      weights[textViseme] = Math.min(1, weights[textViseme] * 0.55 + (0.45 + normEnergy * 0.5));
      if (weights[textViseme] > weights[dominant]) {
        dominant = textViseme;
      }
    }

    timeline.push({
      timeSec,
      energy: normEnergy,
      viseme: dominant,
      weights,
      isSpeech: true,
      onsetStrength,
    });
  }

  return timeline;
}

/**
 * Samples the pre-computed viseme timeline at any exact audio playback timestamp.
 * Guarantees mouth returns strictly to rest when outside [0, duration].
 */
export function sampleVisemeTimeline(
  timeline: VisemeFrame[],
  timeSec: number,
  fps = 30
): VisemeFrame {
  if (!timeline.length || timeSec < 0) {
    return {
      timeSec: 0,
      energy: 0,
      viseme: 'rest',
      weights: createRestVisemes(),
      isSpeech: false,
      onsetStrength: 0,
    };
  }

  const idxFloat = timeSec * fps;
  const idx0 = Math.floor(idxFloat);
  if (idx0 >= timeline.length) {
    return {
      timeSec,
      energy: 0,
      viseme: 'rest',
      weights: createRestVisemes(),
      isSpeech: false,
      onsetStrength: 0,
    };
  }

  const idx1 = Math.min(timeline.length - 1, idx0 + 1);
  const alpha = idxFloat - idx0;
  const f0 = timeline[idx0];
  const f1 = timeline[idx1];

  const blended: VisemeWeights = {
    rest: f0.weights.rest + (f1.weights.rest - f0.weights.rest) * alpha,
    AA: f0.weights.AA + (f1.weights.AA - f0.weights.AA) * alpha,
    EE: f0.weights.EE + (f1.weights.EE - f0.weights.EE) * alpha,
    IH: f0.weights.IH + (f1.weights.IH - f0.weights.IH) * alpha,
    OH: f0.weights.OH + (f1.weights.OH - f0.weights.OH) * alpha,
    OU: f0.weights.OU + (f1.weights.OU - f0.weights.OU) * alpha,
    FV: f0.weights.FV + (f1.weights.FV - f0.weights.FV) * alpha,
    MBP: f0.weights.MBP + (f1.weights.MBP - f0.weights.MBP) * alpha,
  };

  return {
    timeSec,
    energy: f0.energy + (f1.energy - f0.energy) * alpha,
    viseme: alpha < 0.5 ? f0.viseme : f1.viseme,
    weights: blended,
    isSpeech: f0.isSpeech || f1.isSpeech,
    onsetStrength: Math.max(f0.onsetStrength, f1.onsetStrength),
  };
}

/**
 * Decodes a recorded audio Blob into a Web Audio AudioBuffer.
 */
export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded;
  } finally {
    await ctx.close().catch(() => {});
  }
}
