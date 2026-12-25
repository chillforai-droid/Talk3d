import type { ActionType, ReactionType, TalkingMotionIntensity } from '../types/talk3d';

export type SpeechMotionPersonality = 'graceful' | 'divine' | 'lively' | 'calm' | 'animal';

export type ConversationalGestureMode =
  | 'explain-right'
  | 'explain-left'
  | 'open-palms'
  | 'emphasis-beat'
  | 'chest-warm';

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
  followBodyZ: number;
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

export function createSpeechMotionTracker(initialSeed = 0): SpeechMotionTracker {
  const startIdx = Math.abs(Math.floor(initialSeed)) % GESTURE_SEQUENCE.length;
  const startMode = GESTURE_SEQUENCE[startIdx];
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
    lastWasSpeaking: false,
    followShoulderRX: 0,
    followShoulderLX: 0,
    followElbowRX: 0,
    followElbowLX: 0,
    followWristRX: 0,
    followWristLX: 0,
    followHeadX: 0,
    followHeadY: 0,
    followBodyZ: 0,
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
  // 'auto': naturally adapts to character personality and current emotion
  const pf = getPersonalityFactor(personality);
  const rf = getReactionFactor(reaction);
  return clamp(((pf.face + pf.body + pf.arm) / 3) * rf, 0.4, 1.38);
}

const ZERO_OUTPUT: SpeechMotionOutput = {
  scale: 0,
  speakPresence: 0,
  beatAccent: 0,
  gestureMode: 'explain-right',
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

/**
 * Computes natural, audio-reactive, non-repetitive speech motion offsets
 * with phrase-level hand gesture switching and shoulder -> elbow -> wrist follow-through.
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
  const rf = getReactionFactor(input.reaction);
  const baseScale =
    intensity === 'normal'
      ? 0.82
      : intensity === 'expressive'
        ? 1.32
        : clamp(rf, 0.45, 1.3);

  const isSpeaking = Boolean(input.isSpeaking);
  const rawEnergy = isSpeaking ? clamp(input.energy, 0, 1) : 0;
  const onset = isSpeaking ? clamp(input.onsetStrength, 0, 1) : 0;

  // Smooth speech energy & detect crisp word beats
  tracker.smoothEnergy = damp(tracker.smoothEnergy, rawEnergy, isSpeaking ? 13 : 6, safeDt);
  const energyRise = rawEnergy - tracker.smoothEnergy;
  if (isSpeaking && (onset > 0.14 || energyRise > 0.14)) {
    const spike = Math.max(onset, energyRise * 1.35);
    tracker.beatAccent = clamp(tracker.beatAccent + spike * 0.85, 0, 1.15);
  } else {
    tracker.beatAccent = damp(tracker.beatAccent, 0, 5.2, safeDt);
  }

  // Smooth speaking presence: fast lean-in when starting, gentle relax on pauses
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

  // Smoothly crossfade weights between all 5 gesture modes (no pops!)
  for (const mode of GESTURE_SEQUENCE) {
    const target = mode === tracker.gestureMode ? 1 : 0;
    tracker.gestureWeights[mode] = damp(tracker.gestureWeights[mode], target, 3.8, safeDt);
  }

  const t = input.timeSec + (input.seedOffset ?? 0);
  const tempo = pf.tempo;
  const e = tracker.smoothEnergy;
  const sp = tracker.speakPresence;
  const beat = clamp(tracker.beatAccent, 0, 1);

  // Organic non-repeating wave mixture (irrational ratios prevent mechanical loop feel)
  const organicSlow = Math.sin(t * 0.83 * tempo) * 0.6 + Math.sin(t * 1.37 * tempo + 1.1) * 0.4;
  const organicMed = Math.sin(t * 2.13 * tempo + 0.4) * 0.55 + Math.cos(t * 3.41 * tempo) * 0.45;
  const organicTalk = Math.sin(t * 4.65 * tempo) * 0.5 + Math.sin(t * 7.12 * tempo + 0.8) * 0.5;

  // Motion Mimic custom tracking takes priority over procedural arm/head/body sway
  const isBusyAction = input.action ? NON_STANDING_BODY_ACTIONS.has(input.action) : false;
  const hasCustom = Boolean(input.hasCustomMotion);

  const faceScale = baseScale * pf.face;
  const headScale = hasCustom ? 0 : baseScale * pf.head * (isBusyAction ? 0.35 : 1);
  const bodyScale = hasCustom ? 0 : baseScale * pf.body * (isBusyAction ? 0.18 : 1);
  const armScale = hasCustom ? 0 : baseScale * pf.arm * (isBusyAction ? 0.12 : 1);

  // 1. FACE EXPRESSIONS (brows, eye widen, natural gaze shift, smile boost)
  const browLift = (e * 0.014 + beat * 0.018 + sp * 0.004) * faceScale;
  const browAsym = (organicSlow * 0.055 * sp + (tracker.phraseIndex % 2 === 0 ? 1 : -1) * beat * 0.04) * faceScale;
  const eyeWiden = clamp((beat * 0.22 + e * 0.1) * faceScale, 0, 0.35);
  const smileBoost = clamp((sp * 0.08 + e * 0.06) * faceScale, 0, 0.18);
  tracker.gazePhase += safeDt * (isSpeaking ? 1.15 : 0.45);
  const gazeYaw = (Math.sin(tracker.gazePhase * 0.9) * 0.06 + Math.sin(tracker.gazePhase * 2.1) * 0.03) * (0.4 + sp * 0.6) * faceScale;
  const gazePitch = (Math.sin(tracker.gazePhase * 0.63 + 1.2) * 0.035 + beat * 0.025) * faceScale;

  // 2. HEAD MOVEMENT (emphasis nod on beats, conversational glance, gentle tilt)
  const targetHeadPitch =
    (sp * -0.025 + beat * 0.075 + organicTalk * e * 0.045 + organicSlow * 0.018) * headScale;
  const targetHeadYaw =
    (organicSlow * (0.045 + sp * 0.075) + (tracker.gestureMode === 'explain-right' ? -0.035 : tracker.gestureMode === 'explain-left' ? 0.035 : 0) * sp) * headScale;
  const targetHeadRoll =
    (organicSlow * (0.028 + sp * 0.036) + (tracker.phraseIndex % 2 === 0 ? 1 : -1) * beat * 0.022) * headScale;

  tracker.followHeadX = damp(tracker.followHeadX, targetHeadPitch, 8.5, safeDt);
  tracker.followHeadY = damp(tracker.followHeadY, targetHeadYaw, 5.2, safeDt);

  // 3. BODY MOVEMENT (lean-in when talking, weight shift sway, shoulder twist, beat bounce)
  const bodyLeanX = (sp * 0.048 + beat * 0.032) * bodyScale;
  const targetBodySwayZ = (organicSlow * (0.022 + sp * 0.034) + organicMed * e * 0.016) * bodyScale;
  tracker.followBodyZ = damp(tracker.followBodyZ, targetBodySwayZ, 4.2, safeDt);
  const wR = tracker.gestureWeights['explain-right'];
  const wL = tracker.gestureWeights['explain-left'];
  const wO = tracker.gestureWeights['open-palms'];
  const wE = tracker.gestureWeights['emphasis-beat'];
  const wC = tracker.gestureWeights['chest-warm'];

  const bodyTwistY = ((wR * -0.055 + wL * 0.055 + organicSlow * 0.032) * sp + beat * 0.022) * bodyScale;
  const bodyBounceY = (Math.abs(organicMed) * e * 0.018 + beat * 0.02) * bodyScale;
  const breathBoost = (sp * 0.008 + e * 0.014) * baseScale;

  // 4. CONVERSATIONAL HAND GESTURES (5 crossfaded phrase modes + delayed follow-through)
  const pulse = (0.35 + e * 0.65 + beat * 0.45) * sp;
  const wave = organicMed * (0.35 + e * 0.65) * sp;
  const rightPropFactor = input.hasRightProp ? 0.36 : 1.0;
  const leftPropFactor = input.hasLeftProp ? 0.36 : 1.0;

  const targetShoulderRX =
    armScale *
    sp *
    rightPropFactor *
    (wR * (-0.34 - pulse * 0.22 - wave * 0.09) +
      wO * (-0.28 - pulse * 0.16) +
      wL * (-0.08 - wave * 0.05) +
      wE * (-0.32 - beat * 0.28) +
      wC * (-0.36 - pulse * 0.1));

  const targetShoulderLX =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.34 - pulse * 0.22 + wave * 0.09) +
      wO * (-0.28 - pulse * 0.16) +
      wR * (-0.08 + wave * 0.05) +
      wE * (-0.24 - beat * 0.22) +
      wC * (-0.38 - pulse * 0.12));

  const targetShoulderRZ =
    armScale *
    sp *
    rightPropFactor *
    (wR * (0.1 + pulse * 0.08) +
      wO * (0.22 + pulse * 0.14) +
      wL * 0.04 +
      wE * (0.1 + beat * 0.08) +
      wC * -0.04);

  const targetShoulderLZ =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.1 - pulse * 0.08) +
      wO * (-0.22 - pulse * 0.14) +
      wR * -0.04 +
      wE * (-0.1 - beat * 0.08) +
      wC * 0.04);

  const targetShoulderRY =
    armScale * rightPropFactor * (wO * -0.18 * sp + wC * 0.22 * sp + wR * -0.08 * sp);
  const targetShoulderLY =
    armScale * leftPropFactor * (wO * 0.18 * sp + wC * -0.22 * sp + wL * 0.08 * sp);

  const targetElbowRX =
    armScale *
    sp *
    rightPropFactor *
    (wR * (-0.26 - pulse * 0.18) +
      wO * (-0.18 - pulse * 0.14) +
      wL * -0.08 +
      wE * (-0.32 - beat * 0.24) +
      wC * (-0.42 - pulse * 0.1));

  const targetElbowLX =
    armScale *
    sp *
    leftPropFactor *
    (wL * (-0.26 - pulse * 0.18) +
      wO * (-0.18 - pulse * 0.14) +
      wR * -0.08 +
      wE * (-0.22 - beat * 0.2) +
      wC * (-0.44 - pulse * 0.1));

  const targetWristRX = targetElbowRX * 0.35 + wave * 0.14 * armScale * rightPropFactor;
  const targetWristLX = targetElbowLX * 0.35 - wave * 0.14 * armScale * leftPropFactor;

  // Follow-through springs: shoulder moves fastest, elbow lags softly, wrist lags most
  tracker.followShoulderRX = damp(tracker.followShoulderRX, targetShoulderRX, 9.0, safeDt);
  tracker.followShoulderLX = damp(tracker.followShoulderLX, targetShoulderLX, 9.0, safeDt);
  tracker.followElbowRX = damp(tracker.followElbowRX, targetElbowRX, 6.4, safeDt);
  tracker.followElbowLX = damp(tracker.followElbowLX, targetElbowLX, 6.4, safeDt);
  tracker.followWristRX = damp(tracker.followWristRX, targetWristRX, 4.8, safeDt);
  tracker.followWristLX = damp(tracker.followWristLX, targetWristLX, 4.8, safeDt);

  const fingerCurlDelta = ((wO * -0.18 + wE * 0.16 + wC * 0.12) * sp + organicMed * e * 0.08) * armScale;

  // 5. LEG & FOOT MOVEMENT (grounded weight shift, soft knee flex, alternating beat foot-taps)
  const isSeatedAction =
    input.action === 'sit' || input.action === 'lie-relax' || input.action === 'type-laptop';
  const isLegBusy = input.action ? NON_STANDING_LEG_ACTIONS.has(input.action) : false;
  const legScale = hasCustom || isLegBusy
    ? 0
    : baseScale * pf.leg * (isSeatedAction ? 0.35 : 1.0);

  // Positive kneeX bends backward naturally; negative hipX brings thigh slightly forward.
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

  // Subtle counter-tilt keeps hips centered over feet while upper torso sways
  const hipZShift = isSeatedAction || legScale === 0 ? 0 : -tracker.followBodyZ * 0.55;
  const leftFootAddX = legScale === 0
    ? 0
    : -(tracker.followLegLHipX + tracker.followLegLKneeX) * 0.52 +
      (tapSide === 1 ? beat * 0.11 * sp * legScale : 0);
  const rightFootAddX = legScale === 0
    ? 0
    : -(tracker.followLegRHipX + tracker.followLegRKneeX) * 0.52 +
      (tapSide === -1 ? beat * 0.11 * sp * legScale : 0);

  return {
    scale: baseScale,
    speakPresence: sp,
    beatAccent: beat,
    gestureMode: tracker.gestureMode,
    browLift: z(browLift),
    browAsym: z(browAsym),
    eyeWiden: z(eyeWiden),
    smileBoost: z(smileBoost),
    gazeYaw: z(gazeYaw),
    gazePitch: z(gazePitch),
    headPitch: z(tracker.followHeadX),
    headYaw: z(tracker.followHeadY),
    headRoll: z(targetHeadRoll),
    bodyLeanX: z(bodyLeanX),
    bodySwayZ: z(tracker.followBodyZ),
    bodyTwistY: z(bodyTwistY),
    bodyBounceY: z(bodyBounceY),
    breathBoost: z(breathBoost),
    armScale: z(armScale),
    leftShoulderAddX: z(tracker.followShoulderLX),
    leftShoulderAddY: z(targetShoulderLY),
    leftShoulderAddZ: z(targetShoulderLZ),
    rightShoulderAddX: z(tracker.followShoulderRX),
    rightShoulderAddY: z(targetShoulderRY),
    rightShoulderAddZ: z(targetShoulderRZ),
    leftElbowAddX: z(tracker.followElbowLX),
    leftElbowAddZ: z((wO * -0.14 + wC * 0.12) * sp * armScale * leftPropFactor),
    rightElbowAddX: z(tracker.followElbowRX),
    rightElbowAddZ: z((wO * 0.14 - wC * 0.12) * sp * armScale * rightPropFactor),
    leftWristAddX: z(tracker.followWristLX),
    leftWristAddZ: z((wO * -0.1 + organicMed * 0.08) * sp * armScale * leftPropFactor),
    rightWristAddX: z(tracker.followWristRX),
    rightWristAddZ: z((wO * 0.1 - organicMed * 0.08) * sp * armScale * rightPropFactor),
    fingerCurlDelta: z(fingerCurlDelta),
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
