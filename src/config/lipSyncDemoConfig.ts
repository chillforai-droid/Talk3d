import seoManifest from '../../seo-routes.json';

export type DemoMode = 'auto' | 'emotion' | 'mouth' | 'audio';

export type DemoEmotionId =
  | 'happy'
  | 'sad'
  | 'angry'
  | 'surprised'
  | 'thinking'
  | 'laughing';

export type DemoMouthShapeId =
  | 'neutral'
  | 'slightly_open'
  | 'wide_open'
  | 'smile'
  | 'rounded_o'
  | 'closed_lips'
  | 'wide_vowel'
  | 'narrow_vowel';

export interface AudioReactiveMetrics {
  active: boolean;
  energy: number;
  low: number;
  mid: number;
  high: number;
}

export interface DemoMouthShapeConfig {
  id: DemoMouthShapeId;
  label: string;
  visemeCode: string;
  phoneticExample: string;
  description: string;
  cavityOpen: boolean;
  scaleX: number;
  scaleY: number;
  jawDrop: number;
  posYOffset: number;
  showTeeth: boolean;
  showTongue: boolean;
  closedFlipY: number;
}

export interface DemoEmotionConfig {
  id: DemoEmotionId;
  label: string;
  description: string;
  defaultMouth: DemoMouthShapeId;
  accentHex: string;
  headTiltX: number;
  headTiltY: number;
  headTiltZ: number;
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  armStyle: 'neutral' | 'droop' | 'assertive' | 'surprise' | 'thinking' | 'laugh';
}

export interface AutoTalkingBeat {
  startSec: number;
  endSec: number;
  label: string;
  emotion: DemoEmotionId;
  mouth: DemoMouthShapeId;
  speaking: boolean;
  energy: number;
}

export interface LipSyncPipelineStep {
  number: string;
  tag: string;
  title: string;
  shortDesc: string;
}

export interface ProductionVisemeItem {
  code: string;
  title: string;
  desc: string;
  demoShape?: DemoMouthShapeId;
}

export interface AiLipSyncFaqItem {
  q: string;
  a: string;
}

export const DEMO_MOUTH_SHAPES: DemoMouthShapeConfig[] = [
  {
    id: 'neutral',
    label: 'Neutral',
    visemeCode: 'rest',
    phoneticExample: 'silence',
    description: 'Relaxed resting lips between words and pauses.',
    cavityOpen: false,
    scaleX: 0.92,
    scaleY: 0.25,
    jawDrop: 0,
    posYOffset: 0,
    showTeeth: false,
    showTongue: false,
    closedFlipY: 0.52,
  },
  {
    id: 'slightly_open',
    label: 'Slightly Open',
    visemeCode: 'IH',
    phoneticExample: 'sit, ki, hi',
    description: 'Small vertical opening used for short vowels and light consonants.',
    cavityOpen: true,
    scaleX: 0.86,
    scaleY: 0.44,
    jawDrop: 0.28,
    posYOffset: -0.004,
    showTeeth: true,
    showTongue: false,
    closedFlipY: 0.3,
  },
  {
    id: 'wide_open',
    label: 'Wide Open',
    visemeCode: 'AA',
    phoneticExample: 'aa, haa, father',
    description: 'Open jaw revealing upper teeth and tongue for stressed vowels.',
    cavityOpen: true,
    scaleX: 0.96,
    scaleY: 1.06,
    jawDrop: 0.86,
    posYOffset: -0.014,
    showTeeth: true,
    showTongue: true,
    closedFlipY: 0.2,
  },
  {
    id: 'smile',
    label: 'Smile',
    visemeCode: 'EE',
    phoneticExample: 'happy pause',
    description: 'Wide upturned mouth corners for warm and friendly expressions.',
    cavityOpen: false,
    scaleX: 1.18,
    scaleY: 0.36,
    jawDrop: 0.08,
    posYOffset: 0.005,
    showTeeth: true,
    showTongue: false,
    closedFlipY: 1.05,
  },
  {
    id: 'rounded_o',
    label: 'Rounded O',
    visemeCode: 'OH',
    phoneticExample: 'oh, go, bolo',
    description: 'Narrower circular lip shape for round mid-back vowels.',
    cavityOpen: true,
    scaleX: 0.58,
    scaleY: 0.84,
    jawDrop: 0.58,
    posYOffset: -0.01,
    showTeeth: false,
    showTongue: false,
    closedFlipY: 0.25,
  },
  {
    id: 'closed_lips',
    label: 'Closed Lips',
    visemeCode: 'MBP',
    phoneticExample: 'm, b, p, maa',
    description: 'Sealed lip contact for bilabial sounds like M, B, and P.',
    cavityOpen: false,
    scaleX: 0.88,
    scaleY: 0.14,
    jawDrop: 0,
    posYOffset: 0.002,
    showTeeth: false,
    showTongue: false,
    closedFlipY: 0.12,
  },
  {
    id: 'wide_vowel',
    label: 'Wide Vowel',
    visemeCode: 'EE',
    phoneticExample: 'ee, see, jee',
    description: 'Broad horizontal stretch with visible teeth for high front vowels.',
    cavityOpen: true,
    scaleX: 1.16,
    scaleY: 0.52,
    jawDrop: 0.36,
    posYOffset: -0.003,
    showTeeth: true,
    showTongue: false,
    closedFlipY: 0.6,
  },
  {
    id: 'narrow_vowel',
    label: 'Narrow Vowel',
    visemeCode: 'OU',
    phoneticExample: 'oo, you, tu',
    description: 'Compact pursed opening for high rounded sounds.',
    cavityOpen: true,
    scaleX: 0.48,
    scaleY: 0.56,
    jawDrop: 0.32,
    posYOffset: -0.006,
    showTeeth: false,
    showTongue: false,
    closedFlipY: 0.22,
  },
];

export const DEMO_MOUTH_SHAPE_MAP = Object.fromEntries(
  DEMO_MOUTH_SHAPES.map((m) => [m.id, m])
) as Record<DemoMouthShapeId, DemoMouthShapeConfig>;

export const DEMO_EMOTIONS: DemoEmotionConfig[] = [
  {
    id: 'happy',
    label: 'Happy',
    description: 'Bright open eyes, lifted brows, gentle smile, and energetic head bounce.',
    defaultMouth: 'smile',
    accentHex: '#38bdf8',
    headTiltX: -0.03,
    headTiltY: 0.04,
    headTiltZ: -0.03,
    upperLid: -0.34,
    lowerLid: -0.1,
    browYL: 0.195,
    browYR: 0.195,
    browRotZL: 0.06,
    browRotZR: -0.06,
    armStyle: 'neutral',
  },
  {
    id: 'sad',
    label: 'Sad',
    description: 'Lowered gaze, softened shoulders, tilted inner brows, and quiet mouth.',
    defaultMouth: 'closed_lips',
    accentHex: '#6366f1',
    headTiltX: 0.14,
    headTiltY: -0.05,
    headTiltZ: 0.06,
    upperLid: -0.12,
    lowerLid: -0.04,
    browYL: 0.172,
    browYR: 0.172,
    browRotZL: 0.24,
    browRotZR: -0.24,
    armStyle: 'droop',
  },
  {
    id: 'angry',
    label: 'Angry',
    description: 'Furrowed brows angled inward, focused eyes, and assertive hand posture.',
    defaultMouth: 'wide_open',
    accentHex: '#f43f5e',
    headTiltX: 0.08,
    headTiltY: 0,
    headTiltZ: 0,
    upperLid: -0.18,
    lowerLid: 0.02,
    browYL: 0.16,
    browYR: 0.16,
    browRotZL: -0.28,
    browRotZR: 0.28,
    armStyle: 'assertive',
  },
  {
    id: 'surprised',
    label: 'Surprised',
    description: 'Raised eyebrows, wide-open eyes, rounded O mouth, and lifted arms.',
    defaultMouth: 'rounded_o',
    accentHex: '#f59e0b',
    headTiltX: -0.1,
    headTiltY: 0,
    headTiltZ: 0.02,
    upperLid: -0.52,
    lowerLid: -0.18,
    browYL: 0.228,
    browYR: 0.228,
    browRotZL: 0.04,
    browRotZR: -0.04,
    armStyle: 'surprise',
  },
  {
    id: 'thinking',
    label: 'Thinking',
    description: 'Asymmetric brows, slight head tilt, pursed mouth, and raised chin hand.',
    defaultMouth: 'narrow_vowel',
    accentHex: '#a78bfa',
    headTiltX: -0.04,
    headTiltY: -0.14,
    headTiltZ: -0.1,
    upperLid: -0.24,
    lowerLid: -0.02,
    browYL: 0.205,
    browYR: 0.175,
    browRotZL: 0.14,
    browRotZR: -0.1,
    armStyle: 'thinking',
  },
  {
    id: 'laughing',
    label: 'Laughing',
    description: 'Squinted happy eyes, wide open smile cavity, and upbeat bobbing motion.',
    defaultMouth: 'wide_open',
    accentHex: '#10b981',
    headTiltX: -0.11,
    headTiltY: 0.05,
    headTiltZ: 0.05,
    upperLid: -0.04,
    lowerLid: 0.12,
    browYL: 0.212,
    browYR: 0.212,
    browRotZL: 0.1,
    browRotZR: -0.1,
    armStyle: 'laugh',
  },
];

export const DEMO_EMOTION_MAP = Object.fromEntries(
  DEMO_EMOTIONS.map((e) => [e.id, e])
) as Record<DemoEmotionId, DemoEmotionConfig>;

export const AUTO_TALKING_SEQUENCE: AutoTalkingBeat[] = [
  { startSec: 0.0, endSec: 0.9, label: 'Friendly Greeting', emotion: 'happy', mouth: 'smile', speaking: false, energy: 0.1 },
  { startSec: 0.9, endSec: 1.7, label: 'Opening Syllable (AA)', emotion: 'happy', mouth: 'wide_open', speaking: true, energy: 0.85 },
  { startSec: 1.7, endSec: 2.3, label: 'Bilabial Contact (MBP)', emotion: 'happy', mouth: 'closed_lips', speaking: true, energy: 0.25 },
  { startSec: 2.3, endSec: 3.1, label: 'Bright Vowel (EE)', emotion: 'happy', mouth: 'wide_vowel', speaking: true, energy: 0.72 },
  { startSec: 3.1, endSec: 3.9, label: 'Rounded Vowel (OH)', emotion: 'surprised', mouth: 'rounded_o', speaking: true, energy: 0.68 },
  { startSec: 3.9, endSec: 4.7, label: 'Short Vowel (IH)', emotion: 'happy', mouth: 'slightly_open', speaking: true, energy: 0.48 },
  { startSec: 4.7, endSec: 5.5, label: 'Curious Pause', emotion: 'thinking', mouth: 'narrow_vowel', speaking: true, energy: 0.42 },
  { startSec: 5.5, endSec: 6.4, label: 'Punchline Setup', emotion: 'surprised', mouth: 'wide_open', speaking: true, energy: 0.9 },
  { startSec: 6.4, endSec: 7.4, label: 'Big Laugh', emotion: 'laughing', mouth: 'wide_open', speaking: true, energy: 0.95 },
  { startSec: 7.4, endSec: 8.2, label: 'Closing Consonant', emotion: 'happy', mouth: 'closed_lips', speaking: true, energy: 0.28 },
  { startSec: 8.2, endSec: 9.0, label: 'Warm Smile', emotion: 'happy', mouth: 'smile', speaking: false, energy: 0.08 },
];

export const AUTO_DEMO_DURATION_SEC = 9.0;

export const LIP_SYNC_PIPELINE_STEPS: LipSyncPipelineStep[] = [
  {
    number: '01',
    tag: 'Input',
    title: 'Voice / Audio',
    shortDesc: 'Record mic audio, upload MP3/WAV/M4A, or synthesize Hindi & English AI TTS.',
  },
  {
    number: '02',
    tag: 'FFT',
    title: 'Frequency Bands',
    shortDesc: 'Browser Web Audio API runs 1024-point FFT to extract low, mid, and high energy.',
  },
  {
    number: '03',
    tag: 'Mapping',
    title: '8 Viseme Weights',
    shortDesc: 'Acoustic formants map smoothly to rest, AA, EE, IH, OH, OU, FV, and MBP.',
  },
  {
    number: '04',
    tag: 'Rigging',
    title: '3D Face Drive',
    shortDesc: 'Jaw drop, teeth, tongue, brows, and head cadence update cleanly at 60fps.',
  },
  {
    number: '05',
    tag: 'Output',
    title: 'Studio Export',
    shortDesc: 'Combine lip-sync with 3D scenes, outfits, and subtitles for HD MP4 export.',
  },
];

export const LIP_SYNC_PRODUCTION_VISEMES: ProductionVisemeItem[] = [
  { code: 'rest', title: 'Neutral Rest', desc: 'Relaxed jaw between spoken phrases and silence.', demoShape: 'neutral' },
  { code: 'AA', title: 'Open Vowel', desc: 'Wide vertical jaw opening for strong vowels like A and AA.', demoShape: 'wide_open' },
  { code: 'EE', title: 'Wide Vowel', desc: 'Horizontally stretched smile shape for EE and AY sounds.', demoShape: 'wide_vowel' },
  { code: 'IH', title: 'Short Vowel', desc: 'Soft half-open shape for quick syllables like IH and E.', demoShape: 'slightly_open' },
  { code: 'OH', title: 'Rounded O', desc: 'Circular pursed lip ring for O and AW vowels.', demoShape: 'rounded_o' },
  { code: 'OU', title: 'Narrow U', desc: 'Tight rounded opening for OO, U, and W transitions.', demoShape: 'narrow_vowel' },
  { code: 'FV', title: 'Labiodental', desc: 'Lower lip tucked gently near upper teeth for F and V.' },
  { code: 'MBP', title: 'Closed Bilabial', desc: 'Full lip press for crisp M, B, and P consonant beats.', demoShape: 'closed_lips' },
];

export const AI_LIP_SYNC_FAQS: AiLipSyncFaqItem[] =
  (seoManifest as { aiLipSyncFaqItems?: AiLipSyncFaqItem[] }).aiLipSyncFaqItems ?? [];
