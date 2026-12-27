import type { ActionType, ReactionType, TalkingMotionIntensity } from '../types/talk3d';

export type SpeechMotionPersonality = 'graceful' | 'divine' | 'lively' | 'calm' | 'animal';

export type ConversationalGestureMode =
  | 'explain-right'
  | 'explain-left'
  | 'open-palms'
  | 'emphasis-beat'
  | 'chest-warm';

export type EmotionActingKey = ReactionType | 'neutral';

export interface SpeechMotionInput {
  timeSec: number;
  dt: number;
  isSpeaking: boolean;
  energy: number;
  onsetStrength: number;
  reaction?: ReactionType;
  action?: ActionType;
  intensity?: TalkingMotionIntensity;
  personality?: SpeechMotionPersonality;
  hasCustomMotion?: boolean;
  hasRightProp?: boolean;
  hasLeftProp?: boolean;
  seedOffset?: number;
  /** Optional per-sentence acting cues from dialogueReactionEngine */
  variationIndex?: number;
  isNeutral?: boolean;
  isNamaste?: boolean;
  isQuestion?: boolean;
  isSentenceEnd?: boolean;
  isStressed?: boolean;
  /** Model capability flags: animals/handless models only animate head+body */
  isAnimal?: boolean;
  hasArms?: boolean;
  hasFaceMorphs?: boolean;
}

export interface SpeechMotionTracker {
  smoothEnergy: number;
  beatAccent: number;
  speakPresence: number;
  pauseTimer: number;
  phraseTimer: number;
  phraseIndex: number;
  gestureMode: ConversationalGestureMode;
  gestureWeights: Record<ConversationalGestureMode, number>;
  /** Smooth ~0.3s crossfade weights across emotions */
  emotionWeights: Record<EmotionActingKey, number>;
  lastEmotionKey: EmotionActingKey;
  autoVariationIndex: number;
  /** Deterministic random blinking every 2-6 seconds */
  nextBlinkAt: number;
  blinkStartAt: number;
  blinkDuration: number;
  blinkCounter: number;
  lastBlinkSampleTime: number;
  lastWasSpeaking: boolean;
  /** Delayed follow-through state for natural elbow/wrist lag */
  followShoulderRX: number;
  followShoulderLX: number;
  followElbowRX: number;
  followElbowLX: number;
  followWristRX: number;
  followWristLX: number;
  followHeadX: number;
  followHeadY: number;
  followHeadZ: number;
  followBodyX: number;
  followBodyZ: number;
  followBodyY: number;
  followLegLHipX: number;
  followLegRHipX: number;
  followLegLKneeX: number;
  followLegRKneeX: number;
  gazePhase: number;
}

export interface SpeechMotionOutput {
  /** Effective motion scale after intensity + personality + reaction */
  scale: number;
  /** 0..1 smooth speaking engagement (lean-in, relaxes slowly on pauses) */
  speakPresence: number;
  /** 0..1 decaying syllable/word beat accent */
  beatAccent: number;
  /** Active gesture mode selected for current phrase */
  gestureMode: ConversationalGestureMode;
  /** Active emotion key currently driving acting */
  activeEmotion: EmotionActingKey;
  /** 0..2 active acting variation index */
  variationIndex: number;
  /** True when folded-hands namaste gesture is active */
  isNamaste: boolean;
  /** 0..1 deterministic natural blink every 2-6s (matches live preview & export) */
  blinkAmount: number;
  /** 0..1 gentle eyelid droop for sleepy/sad moods */
  eyeDroop: number;
  /** 0..1 gentle mouth open boost for sleepy yawn */
  yawnOpen: number;
  /** Face expression offsets (safe additive offsets) */
  browLift: number;
  browAsym: number;
  eyeWiden: number;
  smileBoost: number;
  gazeYaw: number;
  gazePitch: number;
  /** Head motion offsets (radians) */
  headPitch: number;
  headYaw: number;
  headRoll: number;
  /** Torso / body motion offsets */
  bodyLeanX: number;
  bodySwayZ: number;
  bodyTwistY: number;
  bodyBounceY: number;
  breathBoost: number;
  /** Conversational arm offsets with shoulder -> elbow -> wrist follow-through */
  armScale: number;
  leftShoulderAddX: number;
  leftShoulderAddY: number;
  leftShoulderAddZ: number;
  rightShoulderAddX: number;
  rightShoulderAddY: number;
  rightShoulderAddZ: number;
  leftElbowAddX: number;
  leftElbowAddZ: number;
  rightElbowAddX: number;
  rightElbowAddZ: number;
  leftWristAddX: number;
  leftWristAddZ: number;
  rightWristAddX: number;
  rightWristAddZ: number;
  fingerCurlDelta: number;
  /** Grounded talking leg/foot offsets (weight shift, soft knee flex, beat foot tap) */
  legScale: number;
  leftHipAddX: number;
  rightHipAddX: number;
  leftKneeAddX: number;
  rightKneeAddX: number;
  leftHipAddZ: number;
  rightHipAddZ: number;
  leftFootAddX: number;
  rightFootAddX: number;
}

const GESTURE_SEQUENCE: ConversationalGestureMode[] = [
  'explain-right',
  'open-palms',
  'explain-left',
  'emphasis-beat',
  'chest-warm',
];

const EMOTION_KEYS: EmotionActingKey[] = [
  'neutral',
  'funny',
  'sad',
  'laughing',
  'crying',
  'angry',
  'love',
  'shocked',
  'scared',
  'party',
  'sleepy',
];

const NON_STANDING_BODY_ACTIONS = new Set<ActionType>([
  'walk',
  'run',
  'dance',
  'jump',
  'wave',
  'work-dig',
  'work-chop',
  'work-sweep',
  'work-cook',
  'work-swing',
  'lie-relax',
  'drive',
  'sip-drink',
  'use-phone',
  'type-laptop',
  'clap',
  'facepalm',
  'point-explain',
]);

const NON_STANDING_LEG_ACTIONS = new Set<ActionType>([
  'walk',
  'run',
  'dance',
  'jump',
  'work-dig',
  'work-chop',
  'work-sweep',
  'work-cook',
  'work-swing',
  'drive',
  'type-laptop',
]);

function z(v: number): number {
  return v === 0 ? 0 : v;
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  const safeDt = clamp(dt, 0.001, 0.1);
  return current + (target - current) * (1 - Math.exp(-lambda * safeDt));
}

/** Deterministic pseudo-random in [0, 1) so preview and exported video blink identically. */
function seededRand01(seed: number): number {
  const s = Math.sin(seed * 12.9898 + 78.233) * 43758.5453123;
  return s - Math.floor(s);
}

/** Computes next random blink interval strictly within 2..6 seconds. */
export function computeNextBlinkIntervalSec(seed: number): number {
  return 2.0 + seededRand01(seed) * 4.0;
}

function makeInitialEmotionWeights(): Record<EmotionActingKey, number> {
  return {
    neutral: 1,
    funny: 0,
    sad: 0,
    laughing: 0,
    crying: 0,
    angry: 0,
    love: 0,
    shocked: 0,
    scared: 0,
    party: 0,
    sleepy: 0,
  };
}

export function createSpeechMotionTracker(initialSeed = 0): SpeechMotionTracker {
  const startIdx = Math.abs(Math.floor(initialSeed)) % GESTURE_SEQUENCE.length;
  const startMode = GESTURE_SEQUENCE[startIdx];
  const firstBlinkDelay = computeNextBlinkIntervalSec(initialSeed + 1.13);
  return {
    smoothEnergy: 0,
    beatAccent: 0,
    speakPresence: 0,
    pauseTimer: 0,
    phraseTimer: 0,
    phraseIndex: startIdx,
    gestureMode: startMode,
    gestureWeights: {
      'explain-right': startMode === 'explain-right' ? 1 : 0,
      'explain-left': startMode === 'explain-left' ? 1 : 0,
      'open-palms': startMode === 'open-palms' ? 1 : 0,
      'emphasis-beat': startMode === 'emphasis-beat' ? 1 : 0,
      'chest-warm': startMode === 'chest-warm' ? 1 : 0,
    },
    emotionWeights: makeInitialEmotionWeights(),
    lastEmotionKey: 'neutral',
    autoVariationIndex: Math.abs(Math.floor(initialSeed)) % 3,
    nextBlinkAt: firstBlinkDelay,
    blinkStartAt: -10,
    blinkDuration: 0.16,
    blinkCounter: 0,
    lastBlinkSampleTime: 0,
    lastWasSpeaking: false,
    followShoulderRX: 0,
    followShoulderLX: 0,
    followElbowRX: 0,
    followElbowLX: 0,
    followWristRX: 0,
    followWristLX: 0,
    followHeadX: 0,
    followHeadY: 0,
    followHeadZ: 0,
    followBodyX: 0,
    followBodyZ: 0,
    followBodyY: 0,
    followLegLHipX: 0,
    followLegRHipX: 0,
    followLegLKneeX: 0,
    followLegRKneeX: 0,
    gazePhase: initialSeed * 1.37,
  };
}

/** Personality baseline multipliers so each avatar speaks in character. */
function getPersonalityFactor(personality: SpeechMotionPersonality): {
  face: number;
  head: number;
  body: number;
  arm: number;
  leg: number;
  tempo: number;
} {
  switch (personality) {
    case 'graceful':
      return { face: 1.0, head: 0.96, body: 0.92, arm: 0.95, leg: 0.95, tempo: 0.95 };
    case 'divine':
      return { face: 0.85, head: 0.78, body: 0.65, arm: 0.76, leg: 0.52, tempo: 0.76 };
    case 'lively':
      return { face: 1.18, head: 1.15, body: 1.16, arm: 1.22, leg: 1.18, tempo: 1.18 };
    case 'animal':
      return { face: 1.12, head: 1.22, body: 1.1, arm: 0.85, leg: 1.12, tempo: 1.12 };
    case 'calm':
    default:
      return { face: 0.92, head: 0.88, body: 0.8, arm: 0.88, leg: 0.78, tempo: 0.86 };
  }
}

/** Reaction modulation in Auto mode so angry/funny/shocked emote stronger than sad/sleepy. */
function getReactionFactor(reaction?: ReactionType): number {
  switch (reaction) {
    case 'angry':
    case 'laughing':
    case 'party':
    case 'shocked':
      return 1.22;
    case 'funny':
    case 'scared':
      return 1.1;
    case 'crying':
    case 'love':
      return 0.9;
    case 'sad':
      return 0.72;
    case 'sleepy':
      return 0.45;
    default:
      return 1.0;
  }
}

export function resolveEffectiveSpeechMotionScale(
  intensity: TalkingMotionIntensity = 'auto',
  personality: SpeechMotionPersonality = 'calm',
  reaction?: ReactionType
): number {
  if (intensity === 'off') return 0;
  if (intensity === 'normal') return 0.82;
  if (intensity === 'expressive') return 1.32;
  const pf = getPersonalityFactor(personality);
  const rf = getReactionFactor(reaction);
  return clamp(((pf.face + pf.body + pf.arm) / 3) * rf, 0.4, 1.38);
}

const ZERO_OUTPUT: SpeechMotionOutput = {
  scale: 0,
  speakPresence: 0,
  beatAccent: 0,
  gestureMode: 'explain-right',
  activeEmotion: 'neutral',
  variationIndex: 0,
  isNamaste: false,
  blinkAmount: 0,
  eyeDroop: 0,
  yawnOpen: 0,
  browLift: 0,
  browAsym: 0,
  eyeWiden: 0,
  smileBoost: 0,
  gazeYaw: 0,
  gazePitch: 0,
  headPitch: 0,
  headYaw: 0,
  headRoll: 0,
  bodyLeanX: 0,
  bodySwayZ: 0,
  bodyTwistY: 0,
  bodyBounceY: 0,
  breathBoost: 0,
  armScale: 0,
  leftShoulderAddX: 0,
  leftShoulderAddY: 0,
  leftShoulderAddZ: 0,
  rightShoulderAddX: 0,
  rightShoulderAddY: 0,
  rightShoulderAddZ: 0,
  leftElbowAddX: 0,
  leftElbowAddZ: 0,
  rightElbowAddX: 0,
  rightElbowAddZ: 0,
  leftWristAddX: 0,
  leftWristAddZ: 0,
  rightWristAddX: 0,
  rightWristAddZ: 0,
  fingerCurlDelta: 0,
  legScale: 0,
  leftHipAddX: 0,
  rightHipAddX: 0,
  leftKneeAddX: 0,
  rightKneeAddX: 0,
  leftHipAddZ: 0,
  rightHipAddZ: 0,
  leftFootAddX: 0,
  rightFootAddX: 0,
};

interface EmotionPoseOffsets {
  headPitch: number;
  headYaw: number;
  headRoll: number;
  bodyLeanX: number;
  bodySwayZ: number;
  bodyBounceY: number;
  browLift: number;
  browAsym: number;
  eyeWiden: number;
  eyeDroop: number;
  smileBoost: number;
  yawnOpen: number;
  gazeYaw: number;
  gazePitch: number;
  rShX: number;
  rShY: number;
  rShZ: number;
  lShX: number;
  lShY: number;
  lShZ: number;
  rElX: number;
  rElZ: number;
  lElX: number;
  lElZ: number;
}

/**
 * Generates gentle, coordinated face + head + hands + body acting offsets
 * for every emotion with 3 non-repeating variations.
 * Kept gentle so no limbs ever clip through torso, clothes, or props.
 */
function sampleEmotionOffsets(
  emotion: EmotionActingKey,
  variation: number,
  t: number,
  isNamaste: boolean
): EmotionPoseOffsets {
  const v = ((variation % 3) + 3) % 3;
  const o: EmotionPoseOffsets = {
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    bodyLeanX: 0,
    bodySwayZ: 0,
    bodyBounceY: 0,
    browLift: 0,
    browAsym: 0,
    eyeWiden: 0,
    eyeDroop: 0,
    smileBoost: 0,
    yawnOpen: 0,
    gazeYaw: 0,
    gazePitch: 0,
    rShX: 0,
    rShY: 0,
    rShZ: 0,
    lShX: 0,
    lShY: 0,
    lShZ: 0,
    rElX: 0,
    rElZ: 0,
    lElX: 0,
    lElZ: 0,
  };

  switch (emotion) {
    case 'sad':
    case 'crying': {
      // Head down, slumped shoulders, slow small movements, occasional eye-wipe
      const slow = Math.sin(t * 1.15);
      const wipeWave = Math.max(0, Math.sin(t * 1.05 - 0.6));
      const tearScale = emotion === 'crying' ? 1.18 : 1.0;
      o.headPitch = 0.14 * tearScale + slow * 0.025;
      o.headRoll = (v === 1 ? -0.08 : 0.06) + slow * 0.02;
      o.bodyLeanX = 0.08 * tearScale; // slumped forward
      o.bodyBounceY = -0.018 * tearScale + Math.sin(t * 0.9) * 0.004;
      o.eyeDroop = 0.28 * tearScale;
      o.browLift = 0.006;
      o.browAsym = v === 0 ? 0.05 : -0.05;
      o.gazePitch = -0.06;
      // Drooped shoulders
      o.rShZ = -0.08;
      o.lShZ = 0.08;
      if (v === 1 || (emotion === 'crying' && wipeWave > 0.45)) {
        // Gentle eye-wipe gesture (right hand near cheek, kept clear of face mesh)
        const wipe = emotion === 'crying' ? wipeWave : 0.55 + Math.sin(t * 1.9) * 0.2;
        o.rShX = -0.62 * wipe;
        o.rShZ = 0.16 * wipe;
        o.rElX = -0.65 * wipe;
      } else if (v === 2) {
        // Quiet somber head shake
        o.headYaw = Math.sin(t * 1.6) * 0.08;
        o.lShX = -0.14;
        o.rShX = -0.14;
      }
      break;
    }

    case 'funny':
    case 'laughing': {
      // Bouncing shoulders, head tilt, hand on belly
      const bounce = Math.abs(Math.sin(t * (emotion === 'laughing' ? 6.2 : 4.2)));
      const laughScale = emotion === 'laughing' ? 1.12 : 0.86;
      o.bodyBounceY = bounce * 0.022 * laughScale;
      o.bodyLeanX = -0.04 * laughScale;
      o.bodySwayZ = Math.sin(t * 3.1) * 0.032;
      o.headRoll = (v === 1 ? -0.11 : 0.1) + Math.sin(t * 3.6) * 0.04;
      o.headPitch = -0.06 * laughScale + bounce * 0.035;
      o.smileBoost = 0.16 * laughScale;
      o.browLift = 0.012;
      if (v === 0) {
        // Right hand resting gently on belly
        o.rShX = -0.34 * laughScale;
        o.rShY = 0.2 * laughScale;
        o.rElX = -0.52 * laughScale;
      } else if (v === 1) {
        // Left hand on belly, right shoulder bounces out
        o.lShX = -0.34 * laughScale;
        o.lShY = -0.2 * laughScale;
        o.lElX = -0.5 * laughScale;
        o.rShZ = 0.12 + bounce * 0.06;
      } else {
        // Both shoulders lively giggle bounce
        o.rShZ = 0.14 + bounce * 0.06;
        o.lShZ = -0.14 - bounce * 0.06;
        o.rShX = -0.22;
        o.lShX = -0.22;
      }
      break;
    }

    case 'angry': {
      // Lean forward, pointing gesture, sharp head shake
      const shake = Math.sin(t * 9.5) * (0.065 + (v === 1 ? 0.025 : 0));
      o.bodyLeanX = 0.095;
      o.bodyBounceY = -0.008;
      o.headPitch = 0.05;
      o.headYaw = shake;
      o.browLift = -0.014;
      o.browAsym = v === 2 ? -0.06 : 0.06;
      o.eyeWiden = 0.08;
      if (v === 0) {
        // Right hand pointing forward safely clear of body
        o.rShX = -0.58;
        o.rShZ = 0.08;
        o.rElX = -0.18;
        o.lShX = -0.12;
        o.lShZ = -0.12;
      } else if (v === 1) {
        // Left hand pointing + sharp head shake
        o.lShX = -0.56;
        o.lShZ = -0.08;
        o.lElX = -0.18;
        o.rShX = -0.14;
        o.rShZ = 0.12;
      } else {
        // Both hands tense forward beats
        const beat = Math.sin(t * 5.4) * 0.08;
        o.rShX = -0.34 + beat;
        o.lShX = -0.34 - beat;
        o.rElX = -0.36;
        o.lElX = -0.36;
      }
      break;
    }

    case 'scared': {
      // Step/lean back, hands up defensively, quick glances
      const jitter = Math.sin(t * 14) * 0.012;
      const glance = Math.sin(t * 3.8) > 0 ? 0.14 : -0.14;
      o.bodyLeanX = -0.085;
      o.bodySwayZ = jitter;
      o.bodyBounceY = -0.012;
      o.headYaw = v === 2 ? glance * 0.7 : Math.sin(t * 3.1) * 0.11;
      o.headPitch = -0.03;
      o.gazeYaw = glance;
      o.eyeWiden = 0.24;
      o.browLift = 0.022;
      // Defensive hands raised slightly forward
      const hLift = v === 1 ? -0.48 : -0.4;
      o.rShX = hLift;
      o.lShX = hLift;
      o.rShZ = 0.18;
      o.lShZ = -0.18;
      o.rElX = -0.48;
      o.lElX = -0.48;
      break;
    }

    case 'shocked': {
      // Jerk back, wide eyes, hand near mouth
      const gasp = Math.max(0, Math.sin(t * 1.8));
      o.bodyLeanX = -0.095;
      o.bodyBounceY = 0.01 + gasp * 0.008;
      o.headPitch = -0.08;
      o.headRoll = v === 1 ? 0.06 : v === 2 ? -0.06 : 0;
      o.eyeWiden = 0.3;
      o.browLift = 0.028;
      if (v === 0) {
        // Right hand near mouth
        o.rShX = -0.62;
        o.rShY = 0.22;
        o.rShZ = 0.12;
        o.rElX = -0.7;
        o.lShX = -0.18;
        o.lShZ = -0.18;
      } else if (v === 1) {
        // Left hand near mouth
        o.lShX = -0.62;
        o.lShY = -0.22;
        o.lShZ = -0.12;
        o.lElX = -0.7;
        o.rShX = -0.18;
        o.rShZ = 0.18;
      } else {
        // Wide open-palm recoil
        o.rShX = -0.34;
        o.lShX = -0.34;
        o.rShZ = 0.28;
        o.lShZ = -0.28;
        o.rElX = -0.4;
        o.lElX = -0.4;
      }
      break;
    }

    case 'love': {
      // Soft smile, hand on heart OR folded hands (namaste)
      const sway = Math.sin(t * 1.6) * 0.025;
      o.bodySwayZ = sway;
      o.smileBoost = 0.14;
      o.browLift = 0.008;
      if (isNamaste || v === 2) {
        // Folded hands namaste + gentle bow
        o.headPitch = 0.09 + Math.sin(t * 1.5) * 0.02;
        o.bodyLeanX = 0.05;
        o.rShX = -0.46;
        o.lShX = -0.46;
        o.rShY = 0.32;
        o.lShY = -0.32;
        o.rShZ = -0.1;
        o.lShZ = 0.1;
        o.rElX = -0.58;
        o.lElX = -0.58;
      } else if (v === 0) {
        // Right hand softly on heart
        o.headRoll = 0.08;
        o.headPitch = 0.02;
        o.rShX = -0.42;
        o.rShY = 0.28;
        o.rElX = -0.62;
      } else {
        // Left hand softly on heart + warm sway
        o.headRoll = -0.08;
        o.lShX = -0.42;
        o.lShY = -0.28;
        o.lElX = -0.62;
      }
      break;
    }

    case 'party': {
      // Clap rhythm, small dance bounce
      const beat = Math.sin(t * 6.8);
      const clap = Math.abs(beat);
      const sway = Math.sin(t * 3.4);
      o.bodyBounceY = clap * 0.028;
      o.bodySwayZ = sway * 0.048;
      o.headRoll = sway * 0.075;
      o.headPitch = clap * 0.04 - 0.02;
      o.smileBoost = 0.16;
      o.browLift = 0.014;
      if (v === 0) {
        // Rhythmic clap in front of chest
        const inOut = Math.sin(t * 7.2) * 0.14;
        o.rShX = -0.44;
        o.lShX = -0.44;
        o.rShY = 0.28 + inOut;
        o.lShY = -0.28 - inOut;
        o.rElX = -0.42;
        o.lElX = -0.42;
      } else if (v === 1) {
        // Small side dance groove
        o.rShX = -0.32 + beat * 0.14;
        o.lShX = -0.32 - beat * 0.14;
        o.rShZ = 0.22;
        o.lShZ = -0.22;
        o.rElX = -0.38;
        o.lElX = -0.38;
      } else {
        // Cheer pump
        o.rShX = -0.62 + clap * 0.12;
        o.lShX = -0.62 + clap * 0.12;
        o.rShZ = 0.22;
        o.lShZ = -0.22;
        o.rElX = -0.24;
        o.lElX = -0.24;
      }
      break;
    }

    case 'sleepy': {
      // Yawn, drooping eyes, heavy head nod
      const yawnWave = Math.max(0, Math.sin(t * 0.92 - 0.4));
      const droopNod = Math.sin(t * 0.78);
      o.eyeDroop = 0.48 + yawnWave * 0.2;
      o.yawnOpen = v === 0 || yawnWave > 0.55 ? yawnWave * 0.48 : 0;
      o.headPitch = 0.14 + Math.max(0, droopNod) * 0.08;
      o.headRoll = v === 2 ? -0.1 : 0.08;
      o.bodyLeanX = 0.055;
      o.bodySwayZ = Math.sin(t * 0.65) * 0.025;
      o.rShZ = -0.06;
      o.lShZ = 0.06;
      if (v === 0 && yawnWave > 0.45) {
        // Soft hand raise near yawn
        o.rShX = -0.52 * yawnWave;
        o.rElX = -0.62 * yawnWave;
      }
      break;
    }

    case 'neutral':
    default: {
      // Calm conversational composure
      o.headPitch = Math.sin(t * 0.85) * 0.012;
      o.bodySwayZ = Math.sin(t * 0.62) * 0.012;
      break;
    }
  }

  return o;
}

/**
 * Computes natural, audio-reactive, non-repetitive speech motion + coordinated
 * emotion acting (face + head + hands + body), smooth 0.3s emotion transitions,
 * stressed-word/question/sentence-end gestures, and deterministic 2-6s blinking.
 */
export function updateNaturalSpeechMotion(
  tracker: SpeechMotionTracker,
  input: SpeechMotionInput
): SpeechMotionOutput {
  const safeDt = clamp(input.dt || 0.016, 0.001, 0.1);
  const intensity = input.intensity ?? 'auto';
  const personality = input.personality ?? 'calm';

  if (intensity === 'off') {
    tracker.smoothEnergy = damp(tracker.smoothEnergy, 0, 10, safeDt);
    tracker.beatAccent = damp(tracker.beatAccent, 0, 10, safeDt);
    tracker.speakPresence = damp(tracker.speakPresence, 0, 8, safeDt);
    return ZERO_OUTPUT;
  }

  const pf = getPersonalityFactor(personality);
  const isNeutral = Boolean(input.isNeutral);
  const targetEmotion: EmotionActingKey = isNeutral
    ? 'neutral'
    : (input.reaction ?? 'neutral');
  const rf = getReactionFactor(targetEmotion === 'neutral' ? undefined : targetEmotion);
  const baseScale =
    intensity === 'normal'
      ? 0.82
      : intensity === 'expressive'
        ? 1.32
        : clamp(rf, 0.45, 1.3);

  const isSpeaking = Boolean(input.isSpeaking);
  const rawEnergy = isSpeaking ? clamp(input.energy, 0, 1) : 0;
  const onset = isSpeaking ? clamp(input.onsetStrength, 0, 1) : 0;

  // Deterministic random blinking every 2-6 seconds (matches preview & export!)
  const tAbs = input.timeSec;
  if (tAbs < tracker.lastBlinkSampleTime - 0.5) {
    // Timeline scrubbed backward or restarted
    tracker.blinkCounter = 0;
    tracker.blinkStartAt = -10;
    tracker.nextBlinkAt = tAbs + computeNextBlinkIntervalSec((input.seedOffset ?? 0) + 1.13);
  }
  tracker.lastBlinkSampleTime = tAbs;
  if (tAbs >= tracker.nextBlinkAt) {
    tracker.blinkStartAt = tAbs;
    tracker.blinkDuration = 0.14 + seededRand01((input.seedOffset ?? 0) + tracker.blinkCounter * 3.7) * 0.06;
    tracker.blinkCounter += 1;
    tracker.nextBlinkAt =
      tAbs + computeNextBlinkIntervalSec((input.seedOffset ?? 0) + tracker.blinkCounter * 7.19 + 1.13);
  }
  let blinkAmount = 0;
  const blinkElapsed = tAbs - tracker.blinkStartAt;
  if (blinkElapsed >= 0 && blinkElapsed <= tracker.blinkDuration) {
    blinkAmount = Math.sin((blinkElapsed / tracker.blinkDuration) * Math.PI);
  }

  // Track emotion switches & auto-rotate variation (0..2) so emotions never repeat rigidly
  if (targetEmotion !== tracker.lastEmotionKey) {
    tracker.lastEmotionKey = targetEmotion;
    if (input.variationIndex === undefined) {
      tracker.autoVariationIndex = (tracker.autoVariationIndex + 1) % 3;
    }
  }
  const activeVariation =
    input.variationIndex !== undefined
      ? ((Math.floor(input.variationIndex) % 3) + 3) % 3
      : tracker.autoVariationIndex;

  // Smooth ~0.3s emotion crossfade (lambda=10 -> 95% settled in 0.30s)
  for (const key of EMOTION_KEYS) {
    const target = key === targetEmotion ? 1 : 0;
    tracker.emotionWeights[key] = damp(tracker.emotionWeights[key], target, 10.0, safeDt);
  }

  // Smooth speech energy & detect crisp word beats
  tracker.smoothEnergy = damp(tracker.smoothEnergy, rawEnergy, isSpeaking ? 13 : 6, safeDt);
  const energyRise = rawEnergy - tracker.smoothEnergy;
  if (isSpeaking && (onset > 0.14 || energyRise > 0.14)) {
    const spike = Math.max(onset, energyRise * 1.35);
    tracker.beatAccent = clamp(tracker.beatAccent + spike * 0.85, 0, 1.15);
  } else {
    tracker.beatAccent = damp(tracker.beatAccent, 0, 5.2, safeDt);
  }

  // Smooth speaking presence
  tracker.speakPresence = damp(
    tracker.speakPresence,
    isSpeaking ? 1 : 0,
    isSpeaking ? 5.8 : 2.6,
    safeDt
  );

  // Advance conversational gesture mode on natural phrase pauses or long sentences
  if (isSpeaking) {
    if (!tracker.lastWasSpeaking && tracker.pauseTimer > 0.22) {
      tracker.phraseIndex = (tracker.phraseIndex + 1) % GESTURE_SEQUENCE.length;
      tracker.phraseTimer = 0;
    }
    tracker.pauseTimer = 0;
    tracker.phraseTimer += safeDt;
    const phraseDuration = 3.1 / pf.tempo + (tracker.phraseIndex % 3) * 0.55;
    if (tracker.phraseTimer > phraseDuration) {
      tracker.phraseIndex = (tracker.phraseIndex + 1) % GESTURE_SEQUENCE.length;
      tracker.phraseTimer = 0;
    }
  } else {
    tracker.pauseTimer += safeDt;
    tracker.phraseTimer = 0;
  }
  tracker.lastWasSpeaking = isSpeaking;
  tracker.gestureMode = GESTURE_SEQUENCE[tracker.phraseIndex];

  for (const mode of GESTURE_SEQUENCE) {
    const target = mode === tracker.gestureMode ? 1 : 0;
    tracker.gestureWeights[mode] = damp(tracker.gestureWeights[mode], target, 3.8, safeDt);
  }

  const t = input.timeSec + (input.seedOffset ?? 0);
  const tempo = pf.tempo;
  const e = tracker.smoothEnergy;
  const sp = tracker.speakPresence;
  const beat = clamp(tracker.beatAccent, 0, 1);

  const organicSlow = Math.sin(t * 0.83 * tempo) * 0.6 + Math.sin(t * 1.37 * tempo + 1.1) * 0.4;
  const organicMed = Math.sin(t * 2.13 * tempo + 0.4) * 0.55 + Math.cos(t * 3.41 * tempo) * 0.45;
  const organicTalk = Math.sin(t * 4.65 * tempo) * 0.5 + Math.sin(t * 7.12 * tempo + 0.8) * 0.5;

  const isBusyAction = input.action ? NON_STANDING_BODY_ACTIONS.has(input.action) : false;
  const hasCustom = Boolean(input.hasCustomMotion);
  const isAnimal = Boolean(input.isAnimal || personality === 'animal');
  const allowArms = input.hasArms !== false && !isAnimal;
  const allowFace = input.hasFaceMorphs !== false;

  const faceScale = allowFace ? baseScale * pf.face : 0;
  const headScale = hasCustom ? 0 : baseScale * pf.head * (isBusyAction ? 0.35 : 1);
  const bodyScale = hasCustom ? 0 : baseScale * pf.body * (isBusyAction ? 0.18 : 1);
  const armScale = hasCustom || !allowArms ? 0 : baseScale * pf.arm * (isBusyAction ? 0.12 : 1);

  // Blend coordinated emotion acting pose smoothly across weights
  const emo: EmotionPoseOffsets = {
    headPitch: 0,
    headYaw: 0,
    headRoll: 0,
    bodyLeanX: 0,
    bodySwayZ: 0,
    bodyBounceY: 0,
    browLift: 0,
    browAsym: 0,
    eyeWiden: 0,
    eyeDroop: 0,
    smileBoost: 0,
    yawnOpen: 0,
    gazeYaw: 0,
    gazePitch: 0,
    rShX: 0,
    rShY: 0,
    rShZ: 0,
    lShX: 0,
    lShY: 0,
    lShZ: 0,
    rElX: 0,
    rElZ: 0,
    lElX: 0,
    lElZ: 0,
  };
  const activeEmoStrength = 0.45 + sp * 0.55; // Gentle acting even in preview pauses
  const isNamaste = Boolean(input.isNamaste);
  for (const key of EMOTION_KEYS) {
    const w = tracker.emotionWeights[key];
    if (w < 0.005) continue;
    const sample = sampleEmotionOffsets(key, activeVariation, t, isNamaste);
    const k = w * activeEmoStrength;
    emo.headPitch += sample.headPitch * k;
    emo.headYaw += sample.headYaw * k;
    emo.headRoll += sample.headRoll * k;
    emo.bodyLeanX += sample.bodyLeanX * k;
    emo.bodySwayZ += sample.bodySwayZ * k;
    emo.bodyBounceY += sample.bodyBounceY * k;
    emo.browLift += sample.browLift * k;
    emo.browAsym += sample.browAsym * k;
    emo.eyeWiden += sample.eyeWiden * k;
    emo.eyeDroop += sample.eyeDroop * k;
    emo.smileBoost += sample.smileBoost * k;
    emo.yawnOpen += sample.yawnOpen * k;
    emo.gazeYaw += sample.gazeYaw * k;
    emo.gazePitch += sample.gazePitch * k;
    emo.rShX += sample.rShX * k;
    emo.rShY += sample.rShY * k;
    emo.rShZ += sample.rShZ * k;
    emo.lShX += sample.lShX * k;
    emo.lShY += sample.lShY * k;
    emo.lShZ += sample.lShZ * k;
    emo.rElX += sample.rElX * k;
    emo.rElZ += sample.rElZ * k;
    emo.lElX += sample.lElX * k;
    emo.lElZ += sample.lElZ * k;
  }

  // Extra sentence-level cues: stressed word boost, question raised brows + tilt, sentence-end nod
  const qBoost = input.isQuestion ? sp : 0;
  const endNod = input.isSentenceEnd ? sp * 0.085 : 0;
  const stressBoost = input.isStressed ? sp * 0.35 : 0;

  // 1. FACE EXPRESSIONS
  const browLift =
    (e * 0.014 + beat * 0.018 + sp * 0.004 + qBoost * 0.018 + stressBoost * 0.01) * faceScale +
    emo.browLift * (allowFace ? 0.9 : 0);
  const browAsym =
    (organicSlow * 0.055 * sp + (tracker.phraseIndex % 2 === 0 ? 1 : -1) * beat * 0.04 + qBoost * 0.05) * faceScale +
    emo.browAsym * (allowFace ? 0.85 : 0);
  const eyeWiden = clamp(
    (beat * 0.22 + e * 0.1 + qBoost * 0.08) * faceScale + emo.eyeWiden * (allowFace ? 0.9 : 0),
    0,
    0.45
  );
  const eyeDroop = allowFace ? clamp(emo.eyeDroop, 0, 0.72) : 0;
  const yawnOpen = allowFace ? clamp(emo.yawnOpen, 0, 0.55) : 0;
  const smileBoost = clamp(
    (sp * 0.08 + e * 0.06) * faceScale + emo.smileBoost * (allowFace ? 0.85 : 0),
    0,
    0.26
  );
  tracker.gazePhase += safeDt * (isSpeaking ? 1.15 : 0.45);
  const gazeYaw =
    (Math.sin(tracker.gazePhase * 0.9) * 0.06 + Math.sin(tracker.gazePhase * 2.1) * 0.03) *
      (0.4 + sp * 0.6) *
      faceScale +
    emo.gazeYaw * (allowFace ? 0.85 : 0);
  const gazePitch =
    (Math.sin(tracker.gazePhase * 0.63 + 1.2) * 0.035 + beat * 0.025) * faceScale +
    emo.gazePitch * (allowFace ? 0.85 : 0);

  // 2. HEAD MOVEMENT
  const targetHeadPitch =
    (sp * -0.025 + beat * 0.075 + organicTalk * e * 0.045 + organicSlow * 0.018 + endNod) * headScale +
    emo.headPitch * (hasCustom ? 0 : isBusyAction ? 0.3 : 0.95);
  const targetHeadYaw =
    (organicSlow * (0.045 + sp * 0.075) +
      (tracker.gestureMode === 'explain-right' ? -0.035 : tracker.gestureMode === 'explain-left' ? 0.035 : 0) * sp) *
      headScale +
    emo.headYaw * (hasCustom ? 0 : isBusyAction ? 0.3 : 0.95);
  const targetHeadRoll =
    (organicSlow * (0.028 + sp * 0.036) + (tracker.phraseIndex % 2 === 0 ? 1 : -1) * beat * 0.022 + qBoost * 0.055) *
      headScale +
    emo.headRoll * (hasCustom ? 0 : isBusyAction ? 0.3 : 0.95);

  tracker.followHeadX = damp(tracker.followHeadX, targetHeadPitch, 8.5, safeDt);
  tracker.followHeadY = damp(tracker.followHeadY, targetHeadYaw, 7.2, safeDt);
  tracker.followHeadZ = damp(tracker.followHeadZ, targetHeadRoll, 7.8, safeDt);

  // 3. BODY MOVEMENT
  const recoilWeight =
    (tracker.emotionWeights.shocked ?? 0) + (tracker.emotionWeights.scared ?? 0);
  const forwardTalkSuppress = clamp(1 - recoilWeight * 1.15, 0, 1);
  const targetBodyLeanX =
    (sp * 0.048 * forwardTalkSuppress + beat * 0.032 * forwardTalkSuppress + stressBoost * 0.025) * bodyScale +
    emo.bodyLeanX * (hasCustom ? 0 : isBusyAction ? 0.2 : 1.05);
  const targetBodySwayZ =
    (organicSlow * (0.022 + sp * 0.034) + organicMed * e * 0.016) * bodyScale +
    emo.bodySwayZ * (hasCustom ? 0 : isBusyAction ? 0.2 : 0.9);
  tracker.followBodyX = damp(tracker.followBodyX, targetBodyLeanX, 9.0, safeDt);
  tracker.followBodyZ = damp(tracker.followBodyZ, targetBodySwayZ, 5.2, safeDt);

  const wR = tracker.gestureWeights['explain-right'];
  const wL = tracker.gestureWeights['explain-left'];
  const wO = tracker.gestureWeights['open-palms'];
  const wE = tracker.gestureWeights['emphasis-beat'];
  const wC = tracker.gestureWeights['chest-warm'];

  const bodyTwistY = ((wR * -0.055 + wL * 0.055 + organicSlow * 0.032) * sp + beat * 0.022) * bodyScale;
  const targetBodyBounceY =
    (Math.abs(organicMed) * e * 0.018 + beat * 0.02) * bodyScale +
    emo.bodyBounceY * (hasCustom ? 0 : isBusyAction ? 0.2 : 0.9);
  tracker.followBodyY = damp(tracker.followBodyY, targetBodyBounceY, 9.5, safeDt);
  const breathBoost = (sp * 0.008 + e * 0.014) * baseScale;

  // 4. CONVERSATIONAL & EMOTION HAND GESTURES (zeroed for animals / handless rigs)
  const pulse = (0.35 + e * 0.65 + beat * 0.45 + stressBoost * 0.4) * sp;
  const wave = organicMed * (0.35 + e * 0.65) * sp;
  const rightPropFactor = input.hasRightProp ? 0.36 : 1.0;
  const leftPropFactor = input.hasLeftProp ? 0.36 : 1.0;

  const baseSRX =
    armScale *
    sp *
    rightPropFactor *
    (wR * (-0.34 - pulse * 0.22 - wave * 0.09) +
      wO * (-0.28 - pulse * 0.16) +
      wL * (-0.08 - wave * 0.05) +
      wE * (-0.32 - beat * 0.28) +
      wC * (-0.36 - pulse * 0.1));

  const baseSLX =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.34 - pulse * 0.22 + wave * 0.09) +
      wO * (-0.28 - pulse * 0.16) +
      wR * (-0.08 + wave * 0.05) +
      wE * (-0.24 - beat * 0.22) +
      wC * (-0.38 - pulse * 0.12));

  const baseSRZ =
    armScale *
    sp *
    rightPropFactor *
    (wR * (0.1 + pulse * 0.08) +
      wO * (0.22 + pulse * 0.14) +
      wL * 0.04 +
      wE * (0.1 + beat * 0.08) +
      wC * -0.04);

  const baseSLZ =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.1 - pulse * 0.08) +
      wO * (-0.22 - pulse * 0.14) +
      wR * -0.04 +
      wE * (-0.1 - beat * 0.08) +
      wC * 0.04);

  const baseSRY = armScale * rightPropFactor * (wO * -0.18 * sp + wC * 0.22 * sp + wR * -0.08 * sp);
  const baseSLY = armScale * leftPropFactor * (wO * 0.18 * sp + wC * -0.22 * sp + wL * 0.08 * sp);

  const baseERX =
    armScale *
    sp *
    rightPropFactor *
    (wR * (-0.26 - pulse * 0.18) +
      wO * (-0.18 - pulse * 0.14) +
      wL * -0.08 +
      wE * (-0.32 - beat * 0.24) +
      wC * (-0.42 - pulse * 0.1));

  const baseELX =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.26 - pulse * 0.18) +
      wO * (-0.18 - pulse * 0.14) +
      wR * -0.08 +
      wE * (-0.22 - beat * 0.2) +
      wC * (-0.44 - pulse * 0.1));

  const emoArmGate = allowArms && !hasCustom && !isBusyAction ? 0.65 * sp : 0;
  const targetShoulderRX = clamp(baseSRX + emo.rShX * rightPropFactor * emoArmGate, -1.05, 0.35);
  const targetShoulderLX = clamp(baseSLX + emo.lShX * leftPropFactor * emoArmGate, -1.05, 0.35);
  const targetShoulderRZ = clamp(baseSRZ + emo.rShZ * rightPropFactor * emoArmGate, -0.35, 0.65);
  const targetShoulderLZ = clamp(baseSLZ + emo.lShZ * leftPropFactor * emoArmGate, -0.65, 0.35);
  const targetShoulderRY = clamp(baseSRY + emo.rShY * rightPropFactor * emoArmGate, -0.45, 0.45);
  const targetShoulderLY = clamp(baseSLY + emo.lShY * leftPropFactor * emoArmGate, -0.45, 0.45);
  const targetElbowRX = clamp(baseERX + emo.rElX * rightPropFactor * emoArmGate, -0.95, 0.15);
  const targetElbowLX = clamp(baseELX + emo.lElX * leftPropFactor * emoArmGate, -0.95, 0.15);

  const targetWristRX = targetElbowRX * 0.35 + wave * 0.14 * armScale * rightPropFactor;
  const targetWristLX = targetElbowLX * 0.35 - wave * 0.14 * armScale * leftPropFactor;

  tracker.followShoulderRX = damp(tracker.followShoulderRX, targetShoulderRX, 9.0, safeDt);
  tracker.followShoulderLX = damp(tracker.followShoulderLX, targetShoulderLX, 9.0, safeDt);
  tracker.followElbowRX = damp(tracker.followElbowRX, targetElbowRX, 6.4, safeDt);
  tracker.followElbowLX = damp(tracker.followElbowLX, targetElbowLX, 6.4, safeDt);
  tracker.followWristRX = damp(tracker.followWristRX, targetWristRX, 4.8, safeDt);
  tracker.followWristLX = damp(tracker.followWristLX, targetWristLX, 4.8, safeDt);

  const fingerCurlDelta =
    ((wO * -0.18 + wE * 0.16 + wC * 0.12) * sp + organicMed * e * 0.08) * armScale;

  // 5. LEG & FOOT MOVEMENT
  const isSeatedAction =
    input.action === 'sit' || input.action === 'lie-relax' || input.action === 'type-laptop';
  const isLegBusy = input.action ? NON_STANDING_LEG_ACTIONS.has(input.action) : false;
  const legScale = hasCustom || isLegBusy
    ? 0
    : baseScale * pf.leg * (isSeatedAction ? 0.35 : 1.0);

  const leftFlex = Math.max(0, organicSlow * sp);
  const rightFlex = Math.max(0, -organicSlow * sp);
  const tapSide = tracker.phraseIndex % 2 === 0 ? 1 : -1;
  const beatLegWave = (Math.abs(organicMed) * e * 0.45 + beat * 0.72) * sp;

  const targetLeftKnee = isSeatedAction
    ? (tapSide === 1 ? beatLegWave * 0.28 : 0.025 * sp) * legScale
    : (leftFlex * 0.14 + (tapSide === 1 ? beatLegWave * 0.24 : beatLegWave * 0.06)) * legScale;
  const targetRightKnee = isSeatedAction
    ? (tapSide === -1 ? beatLegWave * 0.28 : 0.025 * sp) * legScale
    : (rightFlex * 0.14 + (tapSide === -1 ? beatLegWave * 0.24 : beatLegWave * 0.06)) * legScale;

  const targetLeftHipX = isSeatedAction
    ? -0.02 * sp * legScale
    : -targetLeftKnee * 0.56 - (tapSide === 1 ? beat * 0.09 * sp * legScale : 0);
  const targetRightHipX = isSeatedAction
    ? -0.02 * sp * legScale
    : -targetRightKnee * 0.56 - (tapSide === -1 ? beat * 0.09 * sp * legScale : 0);

  tracker.followLegLKneeX = damp(tracker.followLegLKneeX, targetLeftKnee, 7.6, safeDt);
  tracker.followLegRKneeX = damp(tracker.followLegRKneeX, targetRightKnee, 7.6, safeDt);
  tracker.followLegLHipX = damp(tracker.followLegLHipX, targetLeftHipX, 8.6, safeDt);
  tracker.followLegRHipX = damp(tracker.followLegRHipX, targetRightHipX, 8.6, safeDt);

  const hipZShift = isSeatedAction || legScale === 0 ? 0 : -tracker.followBodyZ * 0.55;
  const leftFootAddX =
    legScale === 0
      ? 0
      : -(tracker.followLegLHipX + tracker.followLegLKneeX) * 0.52 +
        (tapSide === 1 ? beat * 0.11 * sp * legScale : 0);
  const rightFootAddX =
    legScale === 0
      ? 0
      : -(tracker.followLegRHipX + tracker.followLegRKneeX) * 0.52 +
        (tapSide === -1 ? beat * 0.11 * sp * legScale : 0);

  return {
    scale: baseScale,
    speakPresence: sp,
    beatAccent: beat,
    gestureMode: tracker.gestureMode,
    activeEmotion: targetEmotion,
    variationIndex: activeVariation,
    isNamaste: isNamaste && targetEmotion === 'love',
    blinkAmount: z(clamp(blinkAmount, 0, 1)),
    eyeDroop: z(eyeDroop),
    yawnOpen: z(yawnOpen),
    browLift: z(browLift),
    browAsym: z(browAsym),
    eyeWiden: z(eyeWiden),
    smileBoost: z(smileBoost),
    gazeYaw: z(gazeYaw),
    gazePitch: z(gazePitch),
    headPitch: z(tracker.followHeadX),
    headYaw: z(tracker.followHeadY),
    headRoll: z(tracker.followHeadZ),
    bodyLeanX: z(tracker.followBodyX),
    bodySwayZ: z(tracker.followBodyZ),
    bodyTwistY: z(bodyTwistY),
    bodyBounceY: z(tracker.followBodyY),
    breathBoost: z(breathBoost),
    armScale: z(armScale),
    leftShoulderAddX: allowArms ? z(tracker.followShoulderLX) : 0,
    leftShoulderAddY: allowArms ? z(targetShoulderLY) : 0,
    leftShoulderAddZ: allowArms ? z(targetShoulderLZ) : 0,
    rightShoulderAddX: allowArms ? z(tracker.followShoulderRX) : 0,
    rightShoulderAddY: allowArms ? z(targetShoulderRY) : 0,
    rightShoulderAddZ: allowArms ? z(targetShoulderRZ) : 0,
    leftElbowAddX: allowArms ? z(tracker.followElbowLX) : 0,
    leftElbowAddZ: allowArms ? z((wO * -0.14 + wC * 0.12) * sp * armScale * leftPropFactor) : 0,
    rightElbowAddX: allowArms ? z(tracker.followElbowRX) : 0,
    rightElbowAddZ: allowArms ? z((wO * 0.14 - wC * 0.12) * sp * armScale * rightPropFactor) : 0,
    leftWristAddX: allowArms ? z(tracker.followWristLX) : 0,
    leftWristAddZ: allowArms ? z((wO * -0.1 + organicMed * 0.08) * sp * armScale * leftPropFactor) : 0,
    rightWristAddX: allowArms ? z(tracker.followWristRX) : 0,
    rightWristAddZ: allowArms ? z((wO * 0.1 - organicMed * 0.08) * sp * armScale * rightPropFactor) : 0,
    fingerCurlDelta: allowArms ? z(fingerCurlDelta) : 0,
    legScale: z(legScale),
    leftHipAddX: legScale === 0 ? 0 : z(tracker.followLegLHipX),
    rightHipAddX: legScale === 0 ? 0 : z(tracker.followLegRHipX),
    leftKneeAddX: legScale === 0 ? 0 : z(tracker.followLegLKneeX),
    rightKneeAddX: legScale === 0 ? 0 : z(tracker.followLegRKneeX),
    leftHipAddZ: z(hipZShift),
    rightHipAddZ: z(hipZShift),
    leftFootAddX: z(leftFootAddX),
    rightFootAddX: z(rightFootAddX),
  };
}
