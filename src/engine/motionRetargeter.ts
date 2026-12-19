import type { ActionPoseOutput } from './actionAnimator';

export interface PoseLandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface MotionPoseFrame extends Partial<ActionPoseOutput> {
  timeSec: number;
}

export type MotionStyleType = 'dance' | 'acting';

export interface ExtractedMotionClip {
  id: string;
  name: string;
  sourceVideoName: string;
  durationSec: number;
  sampleFps: number;
  motionType: MotionStyleType;
  mirrorX: boolean;
  hasAudio: boolean;
  isDemo?: boolean;
  createdAtMs: number;
  frames: MotionPoseFrame[];
}

export interface RetargetOptions {
  mirrorX?: boolean;
  baselineHipY?: number;
  motionStrength?: number;
}

// MediaPipe Pose Landmark indices (33-point topology)
const MP = {
  NOSE: 0,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
} as const;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return 0;
  return v < min ? min : v > max ? max : v;
}

function dist3(a: PoseLandmarkPoint, b: PoseLandmarkPoint): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function angleBetween(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const la = Math.sqrt(ax * ax + ay * ay + az * az);
  const lb = Math.sqrt(bx * bx + by * by + bz * bz);
  if (la < 1e-5 || lb < 1e-5) return 0;
  const dot = clamp((ax * bx + ay * by + az * bz) / (la * lb), -1, 1);
  return Math.acos(dot);
}

function visOk(p: PoseLandmarkPoint | undefined, minVis = 0.25): boolean {
  if (!p) return false;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  return (p.visibility ?? 1) >= minVis;
}

/**
 * Estimates baseline hip height (Y in normalized image coordinates, 0 top -> 1 bottom)
 * from the first several valid frames so vertical squat/jump deltas stay grounded.
 */
export function computeBaselineHipY(landmarkFrames: Array<PoseLandmarkPoint[] | null>): number {
  const samples: number[] = [];
  for (const lm of landmarkFrames) {
    if (!lm || lm.length < 25) continue;
    const lh = lm[MP.LEFT_HIP];
    const rh = lm[MP.RIGHT_HIP];
    if (visOk(lh, 0.2) && visOk(rh, 0.2)) {
      samples.push((lh.y + rh.y) * 0.5);
    }
  }
  if (samples.length === 0) return 0.56;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length * 0.5)];
}

/**
 * Retargets a single frame of MediaPipe 33-point pose landmarks into TALK3D's
 * unified ActionPoseOutput coordinate convention:
 * - armAddX: 0 = down, -PI/2 = forward horizontal, -PI = overhead
 * - leftArmAddZ: negative = outward left; rightArmAddZ: positive = outward right
 * - elbowAddX: 0 = straight, negative = forearm bent up/forward
 * - hipX: 0 = straight, negative = lift forward, positive = extend back
 * - kneeX: 0 = straight, positive = bend backward
 */
export function retargetLandmarksToPose(
  landmarks: PoseLandmarkPoint[],
  timeSec: number,
  options: RetargetOptions = {}
): MotionPoseFrame {
  const mirror = Boolean(options.mirrorX);
  const strength = clamp(options.motionStrength ?? 1, 0.4, 1.4);
  const baselineHipY = options.baselineHipY ?? 0.56;

  // Map landmark coordinates into a clean right-handed character space (+X = viewer right, +Y = up, +Z = toward viewer)
  const pt = (idx: number): PoseLandmarkPoint => {
    const raw = landmarks[idx];
    if (!raw) return { x: 0, y: 0, z: 0, visibility: 0 };
    const sx = mirror ? 1 - raw.x : raw.x;
    return {
      x: sx,
      y: raw.y,
      z: -raw.z, // MediaPipe z is negative toward camera; flip so +Z points toward viewer
      visibility: raw.visibility ?? 1,
    };
  };

  // When mirrored, swap anatomical left/right so dancer's visual side stays matched to character
  const lSh = pt(mirror ? MP.RIGHT_SHOULDER : MP.LEFT_SHOULDER);
  const rSh = pt(mirror ? MP.LEFT_SHOULDER : MP.RIGHT_SHOULDER);
  const lEl = pt(mirror ? MP.RIGHT_ELBOW : MP.LEFT_ELBOW);
  const rEl = pt(mirror ? MP.LEFT_ELBOW : MP.RIGHT_ELBOW);
  const lWr = pt(mirror ? MP.RIGHT_WRIST : MP.LEFT_WRIST);
  const rWr = pt(mirror ? MP.LEFT_WRIST : MP.RIGHT_WRIST);
  const lHp = pt(mirror ? MP.RIGHT_HIP : MP.LEFT_HIP);
  const rHp = pt(mirror ? MP.LEFT_HIP : MP.RIGHT_HIP);
  const lKn = pt(mirror ? MP.RIGHT_KNEE : MP.LEFT_KNEE);
  const rKn = pt(mirror ? MP.LEFT_KNEE : MP.RIGHT_KNEE);
  const lAn = pt(mirror ? MP.RIGHT_ANKLE : MP.LEFT_ANKLE);
  const rAn = pt(mirror ? MP.LEFT_ANKLE : MP.RIGHT_ANKLE);
  const nose = pt(MP.NOSE);
  const lEar = pt(mirror ? MP.RIGHT_EAR : MP.LEFT_EAR);
  const rEar = pt(mirror ? MP.LEFT_EAR : MP.RIGHT_EAR);

  const shMid = {
    x: (lSh.x + rSh.x) * 0.5,
    y: (lSh.y + rSh.y) * 0.5,
    z: (lSh.z + rSh.z) * 0.5,
  };
  const hpMid = {
    x: (lHp.x + rHp.x) * 0.5,
    y: (lHp.y + rHp.y) * 0.5,
    z: (lHp.z + rHp.z) * 0.5,
  };

  const torsoLen = Math.max(0.08, Math.hypot(shMid.x - hpMid.x, shMid.y - hpMid.y));

  // Torso orientation
  const dxTorso = shMid.x - hpMid.x;
  const dyTorso = hpMid.y - shMid.y; // positive when shoulders above hips
  const dzTorso = shMid.z - hpMid.z; // positive when leaning toward viewer

  const bodyRotZ = clamp(-Math.atan2(dxTorso, Math.max(0.06, dyTorso)) * 1.15 * strength, -0.55, 0.55);
  const bodyRotX = clamp(Math.atan2(dzTorso, Math.max(0.08, dyTorso)) * 0.72 * strength, -0.45, 0.55);

  const shDepthDiff = lSh.z - rSh.z;
  const shSpan = Math.max(0.06, Math.abs(rSh.x - lSh.x));
  const bodyRotY = clamp(Math.atan2(shDepthDiff, shSpan) * 0.85 * strength, -0.78, 0.78);

  // Ground-clamped bounce / crouch / jump (note: +Y in TALK3D = up, whereas image Y = down)
  const hipDeltaImgY = baselineHipY - hpMid.y;
  const bodyY = clamp((hipDeltaImgY / torsoLen) * 0.42 * strength, -0.34, 0.34);

  // Helper to convert upper-arm direction vector (from shoulder -> elbow) to TALK3D shoulder Euler angles
  const computeArmAngles = (
    sh: PoseLandmarkPoint,
    el: PoseLandmarkPoint,
    wr: PoseLandmarkPoint,
    isLeftArm: boolean
  ): { armX: number; armZ: number; elbowX: number } => {
    if (!visOk(sh, 0.2) || !visOk(el, 0.2)) {
      return {
        armX: -0.14,
        armZ: isLeftArm ? -0.12 : 0.12,
        elbowX: -0.18,
      };
    }

    // Vector in character space where +Y is UP, +X is viewer RIGHT, +Z is TOWARD viewer
    const vx = el.x - sh.x;
    const vy = sh.y - el.y; // flip image Y so +vy = raising arm UP
    const vz = el.z - sh.z; // +vz = reaching FORWARD toward viewer

    const downMag = -vy; // positive when hanging down
    const horizLen = Math.hypot(vx, vz);

    // Elevation angle from hanging straight down (0) through horizontal (PI/2) to overhead (PI)
    const raiseAngle = Math.atan2(Math.max(0, horizLen), downMag);
    const armXBase = -clamp(raiseAngle, 0, Math.PI * 0.96);

    // Distribute between forward swing (armX) and outward side abduction (armZ)
    const sideAmount = Math.abs(vx) / Math.max(0.01, horizLen);
    const fwdBias = vz > 0 ? 1 : 0.45;
    const armX = clamp(armXBase * (0.38 + 0.62 * (1 - sideAmount * 0.55) * fwdBias) * strength, -2.95, 0.55);

    // Outward side angle: left arm uses NEGATIVE Z, right arm uses POSITIVE Z
    const sideLift = Math.atan2(Math.abs(vx), Math.max(0.04, downMag + 0.08 * torsoLen));
    const sideSign = isLeftArm ? -1 : 1;
    // Also detect arm crossing inward in front of body
    const isOutward = isLeftArm ? vx >= -0.02 : vx <= 0.02;
    const signedLift = isOutward ? sideLift : -sideLift * 0.35;
    const armZ = clamp(sideSign * signedLift * 0.95 * strength, -2.4, 2.4);

    // Elbow bend angle (0 = straight line upper->lower arm, negative = bent)
    let elbowX = -0.22;
    if (visOk(wr, 0.2)) {
      const fx = wr.x - el.x;
      const fy = el.y - wr.y;
      const fz = wr.z - el.z;
      const bend = angleBetween(vx, vy, vz, fx, fy, fz);
      elbowX = -clamp(bend * 1.08 * strength, 0, 2.25);
    }

    return { armX, armZ, elbowX };
  };

  const leftArm = computeArmAngles(lSh, lEl, lWr, true);
  const rightArm = computeArmAngles(rSh, rEl, rWr, false);

  // Leg kinematics (hips + knees)
  const computeLegAngles = (
    hp: PoseLandmarkPoint,
    kn: PoseLandmarkPoint,
    an: PoseLandmarkPoint
  ): { hipX: number; kneeX: number } => {
    if (!visOk(hp, 0.2) || !visOk(kn, 0.2)) {
      return { hipX: 0, kneeX: 0 };
    }
    const ux = kn.x - hp.x;
    const uy = hp.y - kn.y; // flip image Y: negative when thigh hangs down
    const uz = kn.z - hp.z; // positive when knee lifts forward toward camera
    const thighLen = Math.max(0.05, Math.hypot(ux, uy, uz));

    // Forward lift ratio (negative hipX lifts thigh forward in TALK3D)
    const liftRatio = clamp(uz / thighLen, -0.7, 0.95);
    const hipSpread = Math.abs(ux) / thighLen;
    const hipX = clamp((-liftRatio * 1.35 - hipSpread * 0.18) * strength, -1.45, 0.72);

    let kneeX = Math.max(0, -hipX * 0.55);
    if (visOk(an, 0.2)) {
      const sx = an.x - kn.x;
      const sy = kn.y - an.y;
      const sz = an.z - kn.z;
      const bend = angleBetween(ux, uy, uz, sx, sy, sz);
      kneeX = clamp(bend * 1.05 * strength, 0, 1.85);
    }
    return { hipX, kneeX };
  };

  const leftLeg = computeLegAngles(lHp, lKn, lAn);
  const rightLeg = computeLegAngles(rHp, rKn, rAn);

  // Head pitch, yaw & tilt
  let headAddX = 0;
  let headAddY = 0;
  let headAddZ = 0;

  if (visOk(nose, 0.25)) {
    const earMidX = (lEar.x + rEar.x) * 0.5;
    const earMidY = (lEar.y + rEar.y) * 0.5;
    const headScale = Math.max(0.05, dist3(lEar, rEar) || torsoLen * 0.42);
    headAddY = clamp(((nose.x - earMidX) / headScale) * 1.1 * strength, -0.68, 0.68);
    headAddX = clamp(((nose.y - earMidY) / headScale) * 0.85 * strength, -0.45, 0.45);
  }
  if (visOk(lEar, 0.2) && visOk(rEar, 0.2)) {
    const earDx = rEar.x - lEar.x;
    const earDy = rEar.y - lEar.y;
    headAddZ = clamp(Math.atan2(earDy, Math.max(0.04, Math.abs(earDx))) * 0.9 * strength, -0.48, 0.48);
  }

  return {
    timeSec,
    bodyY,
    bodyZ: 0,
    bodyRotX,
    bodyRotY,
    bodyRotZ,
    leftHipX: leftLeg.hipX,
    rightHipX: rightLeg.hipX,
    leftKneeX: leftLeg.kneeX,
    rightKneeX: rightLeg.kneeX,
    leftArmAddX: leftArm.armX,
    leftArmAddZ: leftArm.armZ,
    rightArmAddX: rightArm.armX,
    rightArmAddZ: rightArm.armZ,
    leftElbowAddX: leftArm.elbowX,
    rightElbowAddX: rightArm.elbowX,
    headAddX,
    headAddY,
    headAddZ,
    armOverrideBlend: 1,
    stoolScale: 0,
  };
}

const SMOOTH_KEYS: Array<keyof ActionPoseOutput> = [
  'bodyY',
  'bodyZ',
  'bodyRotX',
  'bodyRotY',
  'bodyRotZ',
  'leftHipX',
  'rightHipX',
  'leftKneeX',
  'rightKneeX',
  'leftArmAddX',
  'leftArmAddZ',
  'rightArmAddX',
  'rightArmAddZ',
  'leftElbowAddX',
  'rightElbowAddX',
  'headAddX',
  'headAddY',
  'headAddZ',
];

/**
 * Applies zero-phase (forward + backward) exponential smoothing across tracked frames
 * to eliminate MediaPipe frame-to-frame jitter while keeping crisp dance timing intact.
 */
export function smoothMotionFrames(
  frames: MotionPoseFrame[],
  alpha = 0.42
): MotionPoseFrame[] {
  if (frames.length <= 2) return frames.map((f) => ({ ...f }));
  const a = clamp(alpha, 0.15, 0.9);
  const pass1 = frames.map((f) => ({ ...f }));

  // Forward pass
  for (let i = 1; i < pass1.length; i++) {
    const prev = pass1[i - 1];
    const curr = pass1[i];
    for (const k of SMOOTH_KEYS) {
      const pv = Number(prev[k] ?? 0);
      const cv = Number(curr[k] ?? 0);
      curr[k] = pv + (cv - pv) * a;
    }
  }

  // Backward pass for zero phase lag
  const pass2 = pass1.map((f) => ({ ...f }));
  for (let i = pass2.length - 2; i >= 0; i--) {
    const next = pass2[i + 1];
    const curr = pass2[i];
    for (const k of SMOOTH_KEYS) {
      const nv = Number(next[k] ?? 0);
      const cv = Number(curr[k] ?? 0);
      curr[k] = cv + (nv - cv) * a;
    }
  }

  return pass2;
}

/**
 * Linearly interpolates a MotionPoseFrame at any continuous timestamp (e.g. 60fps render or MP4 export).
 */
export function sampleMotionClip(
  clip: ExtractedMotionClip,
  timeSec: number,
  loop = true
): MotionPoseFrame | null {
  const frames = clip.frames;
  if (!frames || frames.length === 0) return null;
  if (frames.length === 1) return frames[0];

  const duration = Math.max(0.05, clip.durationSec || frames[frames.length - 1].timeSec || 1);
  let t = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  if (loop) {
    t = t % duration;
  } else {
    t = Math.min(t, duration);
  }

  // Binary search enclosing frames
  let lo = 0;
  let hi = frames.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].timeSec <= t) lo = mid;
    else hi = mid;
  }

  const f0 = frames[lo];
  const f1 = frames[hi];
  const span = Math.max(0.0001, f1.timeSec - f0.timeSec);
  const u = clamp((t - f0.timeSec) / span, 0, 1);

  const out: MotionPoseFrame = {
    timeSec: t,
    armOverrideBlend: 1,
    stoolScale: 0,
  };
  for (const k of SMOOTH_KEYS) {
    const v0 = Number(f0[k] ?? 0);
    const v1 = Number(f1[k] ?? 0);
    out[k] = v0 + (v1 - v0) * u;
  }
  return out;
}

/**
 * Built-in demo motion clips so every visitor can immediately preview the Motion Mimic
 * 3D retargeting pipeline on any of the 26 models before subscribing.
 */
export function createDemoMotionClip(style: MotionStyleType): ExtractedMotionClip {
  const sampleFps = 20;
  const durationSec = style === 'dance' ? 6 : 5;
  const count = Math.round(durationSec * sampleFps) + 1;
  const frames: MotionPoseFrame[] = [];

  for (let i = 0; i < count; i++) {
    const t = i / sampleFps;
    if (style === 'dance') {
      const beat = Math.sin(t * Math.PI * 2 * 1.25);
      const half = Math.sin(t * Math.PI * 1.25);
      const bounce = Math.abs(Math.sin(t * Math.PI * 1.25));
      const hook = Math.sin(t * Math.PI * 0.62);
      frames.push({
        timeSec: t,
        bodyY: -0.05 + bounce * 0.14,
        bodyZ: 0,
        bodyRotX: 0.05 * (1 - bounce) + Math.max(0, hook) * 0.06,
        bodyRotY: half * 0.34,
        bodyRotZ: beat * 0.18,
        leftHipX: -0.22 * (1 - bounce) + beat * 0.28,
        rightHipX: -0.22 * (1 - bounce) - beat * 0.28,
        leftKneeX: 0.36 * (1 - bounce) + Math.max(0, beat) * 0.34,
        rightKneeX: 0.36 * (1 - bounce) + Math.max(0, -beat) * 0.34,
        leftArmAddX: hook > 0 ? -2.2 + beat * 0.35 : -1.25 + beat * 0.48,
        leftArmAddZ: -0.78 - bounce * 0.34,
        rightArmAddX: hook > 0 ? -1.3 - beat * 0.45 : -2.2 - beat * 0.35,
        rightArmAddZ: 0.78 + bounce * 0.34,
        leftElbowAddX: -0.9 + half * 0.38,
        rightElbowAddX: -0.9 - half * 0.38,
        headAddX: -0.05 + bounce * 0.08,
        headAddY: half * 0.22,
        headAddZ: -beat * 0.18,
        armOverrideBlend: 1,
        stoolScale: 0,
      });
    } else {
      // Expressive Acting & Dialogue Gesture clip
      const phrase = Math.sin(t * Math.PI * 0.9);
      const emph = Math.sin(t * Math.PI * 2.2);
      const nod = Math.sin(t * Math.PI * 1.6);
      frames.push({
        timeSec: t,
        bodyY: Math.abs(Math.sin(t * Math.PI * 0.45)) * 0.03,
        bodyZ: 0,
        bodyRotX: 0.06 + Math.max(0, phrase) * 0.08,
        bodyRotY: phrase * 0.22,
        bodyRotZ: Math.sin(t * 1.3) * 0.07,
        leftHipX: -0.05,
        rightHipX: -0.05,
        leftKneeX: 0.08,
        rightKneeX: 0.08,
        leftArmAddX: -0.95 + emph * 0.32,
        leftArmAddZ: -0.36 - Math.max(0, phrase) * 0.25,
        rightArmAddX: -1.42 - emph * 0.42,
        rightArmAddZ: 0.42 + Math.max(0, -phrase) * 0.32,
        leftElbowAddX: -1.05 + emph * 0.24,
        rightElbowAddX: -1.18 - emph * 0.28,
        headAddX: nod * 0.12,
        headAddY: phrase * 0.24,
        headAddZ: emph * 0.11,
        armOverrideBlend: 1,
        stoolScale: 0,
      });
    }
  }

  return {
    id: style === 'dance' ? 'demo-bollywood-groove' : 'demo-acting-dialogue',
    name: style === 'dance' ? 'Bollywood Groove (Demo)' : 'Expressive Acting (Demo)',
    sourceVideoName: style === 'dance' ? 'Built-in Dance Preview' : 'Built-in Acting Preview',
    durationSec,
    sampleFps,
    motionType: style,
    mirrorX: false,
    hasAudio: false,
    isDemo: true,
    createdAtMs: 0,
    frames,
  };
}
