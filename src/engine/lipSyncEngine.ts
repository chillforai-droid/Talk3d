import type { SubtitleSegment, VisemeFrame, VisemeName, VisemeWeights } from '../types/talk3d';

const FFT_SIZE = 1024;
export const DEFAULT_LIPSYNC_FPS = 60;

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
 * In-place Radix-2 Cooley-Tukey FFT on power-of-two arrays (size 1024).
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
  // Bilabial closures (lips press firmly shut)
  if ('pbm'.includes(c) || 'पबभम'.includes(c)) return 'MBP';
  // Labiodental / fricatives / sibilants
  if ('fvszcx'.includes(c) || 'फवशषसहज़फ़'.includes(c)) return 'FV';
  // Open jaw vowels
  if ('a'.includes(c) || 'अआाँ'.includes(c)) return 'AA';
  // Wide smile vowels
  if ('e'.includes(c) || 'एऐेै'.includes(c)) return 'EE';
  // Mid-high vowels & alveolar tongue taps
  if ('iyltdnrkgjh'.includes(c) || 'इईिीकखगघचछजझटठडढतथदधनयरल'.includes(c)) return 'IH';
  // Rounded open vowels
  if ('o'.includes(c) || 'ओऔोौ'.includes(c)) return 'OH';
  // Tight pursed vowels
  if ('uwq'.includes(c) || 'उऊुू'.includes(c)) return 'OU';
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
      if (!ch || ch === ' ') return 'rest';
      return charToViseme(ch);
    }
  }
  return null;
}

/**
 * Studio-grade 60fps 1024-point multi-band formant + syllable-dip + bilabial pre-closure
 * lip-sync analyzer. Produces crisp, lifelike mouth articulation (AA, EE, IH, OH, OU, FV, MBP)
 * with syllable valleys and co-articulation smoothing so characters genuinely look like they speak.
 */
export function analyzeAudioBufferToVisemeTimeline(
  audioBuffer: AudioBuffer,
  subtitles?: SubtitleSegment[],
  fps = DEFAULT_LIPSYNC_FPS
): VisemeFrame[] {
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;
  const channelData = audioBuffer.getChannelData(0);
  const totalFrames = Math.max(1, Math.ceil(duration * fps));

  // Hann window for 1024-pt FFT (sharp F1/F2 vowel formant separation!)
  const hann = new Float32Array(FFT_SIZE);
  for (let i = 0; i < FFT_SIZE; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  }

  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);

  const rawRms = new Float32Array(totalFrames);
  const rawBands: Array<{
    subLow: number;
    f1: number;
    f2Back: number;
    f2Front: number;
    fric: number;
    zcr: number;
  }> = new Array(totalFrames);

  const hzPerBin = sampleRate / FFT_SIZE;
  const bSubStart = Math.max(1, Math.floor(110 / hzPerBin));
  const bSubEnd = Math.max(bSubStart + 1, Math.floor(380 / hzPerBin));
  const bF1End = Math.max(bSubEnd + 1, Math.floor(880 / hzPerBin));
  const bF2BackEnd = Math.max(bF1End + 1, Math.floor(1650 / hzPerBin));
  const bF2FrontEnd = Math.max(bF2BackEnd + 1, Math.floor(3400 / hzPerBin));
  const bFricEnd = Math.min(FFT_SIZE / 2 - 1, Math.max(bF2FrontEnd + 1, Math.floor(8000 / hzPerBin)));

  for (let f = 0; f < totalFrames; f++) {
    const centerSample = Math.floor((f / fps) * sampleRate);
    const startSample = Math.max(0, centerSample - (FFT_SIZE >> 1));

    let sumSq = 0;
    let zeroCrossings = 0;
    let prevSample = 0;

    for (let i = 0; i < FFT_SIZE; i++) {
      const idx = startSample + i;
      const s = idx < channelData.length ? channelData[idx] : 0;
      sumSq += s * s;
      if (i > 0 && ((s >= 0 && prevSample < 0) || (s < 0 && prevSample >= 0))) {
        zeroCrossings++;
      }
      prevSample = s;
      re[i] = s * hann[i];
      im[i] = 0;
    }

    rawRms[f] = Math.sqrt(sumSq / FFT_SIZE);
    fftReal(re, im);

    let subLow = 0;
    let f1 = 0;
    let f2Back = 0;
    let f2Front = 0;
    let fric = 0;

    for (let b = bSubStart; b < bFricEnd; b++) {
      const mag = Math.hypot(re[b], im[b]);
      if (b < bSubEnd) subLow += mag;
      else if (b < bF1End) f1 += mag;
      else if (b < bF2BackEnd) f2Back += mag;
      else if (b < bF2FrontEnd) f2Front += mag;
      else fric += mag;
    }

    rawBands[f] = {
      subLow: subLow / Math.max(1, bSubEnd - bSubStart),
      f1: f1 / Math.max(1, bF1End - bSubEnd),
      f2Back: f2Back / Math.max(1, bF2BackEnd - bF1End),
      f2Front: f2Front / Math.max(1, bF2FrontEnd - bF2BackEnd),
      fric: fric / Math.max(1, bFricEnd - bF2FrontEnd),
      zcr: zeroCrossings / FFT_SIZE,
    };
  }

  // Adaptive noise floor & dynamic speech peak (handles whisper, normal, loud & uploaded songs/dialogues!)
  const sortedRms = Array.from(rawRms).sort((a, b) => a - b);
  const p12 = sortedRms[Math.floor(sortedRms.length * 0.12)] || 0;
  const p95 = sortedRms[Math.floor(sortedRms.length * 0.95)] || 0.12;
  const noiseFloor = Math.max(0.006, p12 * 1.38);
  const peakRms = Math.max(noiseFloor * 3.8, p95);

  // Compute normalized energy + rolling local average (to carve out natural syllable dips!)
  const normEnergies = new Float32Array(totalFrames);
  const localAvg = new Float32Array(totalFrames);
  const halfWin = Math.max(2, Math.round(fps * 0.11));

  for (let f = 0; f < totalFrames; f++) {
    const lin = Math.min(1, Math.max(0, (rawRms[f] - noiseFloor) / (peakRms - noiseFloor)));
    // Mild perceptual compression so clear consonants & quiet syllables animate crisply
    normEnergies[f] = Math.pow(lin, 0.78);
  }

  for (let f = 0; f < totalFrames; f++) {
    let acc = 0;
    let cnt = 0;
    const lo = Math.max(0, f - halfWin);
    const hi = Math.min(totalFrames - 1, f + halfWin);
    for (let k = lo; k <= hi; k++) {
      acc += normEnergies[k];
      cnt++;
    }
    localAvg[f] = acc / Math.max(1, cnt);
  }

  const rawTimeline: VisemeFrame[] = new Array(totalFrames);
  let prevE = 0;

  for (let f = 0; f < totalFrames; f++) {
    const timeSec = f / fps;
    const baseE = normEnergies[f];
    const onsetStrength = Math.max(0, baseE - prevE);
    prevE = baseE;

    // Carve natural syllable articulation valleys when energy dips below local syllable average
    const valleyRatio = localAvg[f] > 0.08 ? baseE / (localAvg[f] + 1e-4) : 1;
    const isSyllableDip = baseE >= 0.06 && valleyRatio < 0.62;
    const energy = isSyllableDip ? baseE * 0.48 : Math.min(1, baseE * (valleyRatio > 1.15 ? 1.16 : 1.0));

    const weights = createRestVisemes();

    // Strict silence gate: mouth returns cleanly to rest during pauses
    if (baseE < 0.055) {
      rawTimeline[f] = {
        timeSec,
        energy: 0,
        viseme: 'rest',
        weights,
        isSpeech: false,
        onsetStrength: 0,
      };
      continue;
    }

    const { subLow, f1, f2Back, f2Front, fric, zcr } = rawBands[f];
    const totalSpec = subLow + f1 + f2Back + f2Front + fric + 1e-6;

    const rSub = subLow / totalSpec;
    const rF1 = f1 / totalSpec;
    const rF2Back = f2Back / totalSpec;
    const rF2Front = f2Front / totalSpec;
    const rFric = fric / totalSpec;

    weights.rest = Math.max(0, 1 - energy * 1.35);

    let dominant: VisemeName = 'IH';

    if (isSyllableDip && rSub + rF1 > 0.45 && energy < 0.35) {
      // Natural brief bilabial/consonant dip between syllables
      weights.MBP = Math.min(1, 0.72 + (1 - valleyRatio) * 0.4);
      weights.rest = 0.25;
      dominant = 'MBP';
    } else if (rFric > 0.24 || (zcr > 0.23 && rF2Front + rFric > 0.48)) {
      // Crisp fricative / sibilant (f, v, s, sh, th, स, श, फ, व)
      weights.FV = Math.min(1, 0.62 + energy * 0.42);
      weights.IH = energy * 0.2;
      dominant = 'FV';
    } else if (rSub > 0.36 && rF2Front < 0.16 && rF1 < 0.32) {
      // Tight pursed vowel (oo / u / ऊ)
      weights.OU = Math.min(1, 0.62 + energy * 0.45);
      weights.OH = energy * 0.22;
      dominant = 'OU';
    } else if (rF1 + rSub > 0.56 && rF2Back > 0.16 && rF2Front < 0.19 && energy < 0.82) {
      // Rounded open vowel (oh / o / ओ)
      weights.OH = Math.min(1, 0.58 + energy * 0.5);
      weights.AA = energy * 0.24;
      dominant = 'OH';
    } else if (rF2Front > 0.27 && rF1 < 0.36) {
      // Wide bright front vowel (ee / e / ई / ए)
      weights.EE = Math.min(1, 0.58 + energy * 0.52);
      weights.IH = energy * 0.28;
      dominant = 'EE';
    } else if (rF1 > 0.31 || (energy > 0.52 && rF1 + rF2Back > 0.48)) {
      // Wide open jaw vowel (aa / a / आ)
      weights.AA = Math.min(1, 0.52 + energy * 0.62);
      weights.OH = energy * 0.16;
      dominant = 'AA';
    } else {
      // Crisp mid-open conversational vowel (ih / schwa)
      weights.IH = Math.min(1, 0.5 + energy * 0.48);
      weights.AA = energy * 0.26;
      dominant = 'IH';
    }

    // Blend in Devanagari / English phoneme hint from subtitles if present
    const textViseme = getTranscriptVisemeAtTime(subtitles, timeSec);
    if (textViseme && textViseme !== 'rest') {
      weights[textViseme] = Math.min(1, weights[textViseme] * 0.42 + (0.58 + energy * 0.42));
      if (textViseme === 'MBP') {
        weights.AA *= 0.2;
        weights.OH *= 0.2;
        weights.IH *= 0.25;
      }
      if (weights[textViseme] >= weights[dominant]) {
        dominant = textViseme;
      }
    }

    rawTimeline[f] = {
      timeSec,
      energy,
      viseme: dominant,
      weights,
      isSpeech: true,
      onsetStrength,
    };
  }

  // Pass 2: Inject realistic 35ms bilabial pre-closures (MBP) right before sharp plosive bursts
  // so lips press together right before "P/B/M/प/ब/म" bursts!
  const preFrames = Math.max(1, Math.round(fps * 0.035));
  for (let f = preFrames; f < totalFrames; f++) {
    const curr = rawTimeline[f];
    const prev = rawTimeline[f - 1];
    if (curr.isSpeech && curr.onsetStrength > 0.28 && (!prev.isSpeech || prev.energy < 0.16)) {
      for (let p = 1; p <= preFrames; p++) {
        const target = rawTimeline[f - p];
        target.isSpeech = true;
        target.viseme = 'MBP';
        target.energy = Math.max(target.energy, 0.18);
        target.weights = {
          rest: 0.15,
          AA: 0,
          EE: 0,
          IH: 0,
          OH: 0,
          OU: 0,
          FV: 0,
          MBP: 0.92,
        };
      }
    }
  }

  // Pass 3: Asymmetric co-articulation smoothing (fast opening attack, smooth natural closing!)
  const smoothed: VisemeFrame[] = new Array(totalFrames);
  const keys: VisemeName[] = ['rest', 'AA', 'EE', 'IH', 'OH', 'OU', 'FV', 'MBP'];
  let prevWeights = createRestVisemes();
  let prevSmoothedE = 0;

  for (let f = 0; f < totalFrames; f++) {
    const cur = rawTimeline[f];
    const nextW = createRestVisemes();
    for (const k of keys) {
      const targetVal = cur.weights[k];
      const prevVal = prevWeights[k];
      // Fast attack (0.72) when opening or closing into MBP; smoother release (0.42) for organic flow
      const alpha = targetVal > prevVal ? 0.72 : 0.42;
      nextW[k] = prevVal + (targetVal - prevVal) * alpha;
    }

    const eAlpha = cur.energy > prevSmoothedE ? 0.74 : 0.44;
    const nextE = prevSmoothedE + (cur.energy - prevSmoothedE) * eAlpha;
    prevWeights = nextW;
    prevSmoothedE = nextE;

    smoothed[f] = {
      timeSec: cur.timeSec,
      energy: nextE,
      viseme: cur.viseme,
      weights: nextW,
      isSpeech: cur.isSpeech || nextE > 0.04,
      onsetStrength: cur.onsetStrength,
    };
  }

  return smoothed;
}

/**
 * Samples the pre-computed viseme timeline at any exact audio playback timestamp.
 * Automatically detects the timeline FPS and applies a 25ms visual anticipation lead
 * (matching natural human lip anticipation before acoustic peak!).
 */
export function sampleVisemeTimeline(
  timeline: VisemeFrame[],
  timeSec: number,
  fallbackFps = DEFAULT_LIPSYNC_FPS
): VisemeFrame {
  if (!timeline.length || timeSec < -0.05) {
    return {
      timeSec: 0,
      energy: 0,
      viseme: 'rest',
      weights: createRestVisemes(),
      isSpeech: false,
      onsetStrength: 0,
    };
  }

  // Auto-detect exact FPS from timeline spacing so 30fps & 60fps timelines both sample accurately
  const detectedFps =
    timeline.length > 1 && timeline[1].timeSec > timeline[0].timeSec
      ? Math.round(1 / (timeline[1].timeSec - timeline[0].timeSec))
      : fallbackFps;

  // 25ms visual anticipation: lips begin forming shapes slightly before sound peaks
  const anticipatedTime = Math.max(0, timeSec + 0.025);
  const idxFloat = anticipatedTime * detectedFps;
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
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    return decoded;
  } finally {
    await ctx.close().catch(() => {});
  }
}
