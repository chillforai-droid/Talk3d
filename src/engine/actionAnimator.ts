import * as THREE from 'three';
import type {
  ActionType,
  AspectRatio,
  CameraShotType,
  ReactionType,
  TimelineCue,
} from '../types/talk3d';

export interface ActionPoseOutput {
  bodyY: number;
  bodyZ: number;
  bodyRotX: number;
  bodyRotY: number;
  bodyRotZ: number;
  leftHipX: number;
  rightHipX: number;
  leftKneeX: number;
  rightKneeX: number;
  leftArmAddX: number;
  leftArmAddZ: number;
  rightArmAddX: number;
  rightArmAddZ: number;
  leftElbowAddX: number;
  rightElbowAddX: number;
  headAddX: number;
  headAddY: number;
  headAddZ: number;
  armOverrideBlend: number;
  stoolScale: number;
}

export interface ActionSmootherState {
  pose: ActionPoseOutput;
}

export function createActionSmoother(): ActionSmootherState {
  return {
    pose: {
      bodyY: 0,
      bodyZ: 0,
      bodyRotX: 0,
      bodyRotY: 0,
      bodyRotZ: 0,
      leftHipX: 0,
      rightHipX: 0,
      leftKneeX: 0,
      rightKneeX: 0,
      leftArmAddX: 0,
      leftArmAddZ: 0,
      rightArmAddX: 0,
      rightArmAddZ: 0,
      leftElbowAddX: 0,
      rightElbowAddX: 0,
      headAddX: 0,
      headAddY: 0,
      headAddZ: 0,
      armOverrideBlend: 0,
      stoolScale: 0,
    },
  };
}

export interface ActionPoseOptions {
  hideStool?: boolean;
  backgroundId?: string;
  customPoseOverride?: Partial<ActionPoseOutput> | null;
}

/**
 * Computes silky-smooth full-body kinematics for all 14 actions (Stand, Sit, Sit & Rise,
 * Walk, Run, Dance, Wave, Jump, Work-Dig, Work-Chop, Work-Sweep, Work-Cook, Work-Swing, Lie-Relax)
 * with zero per-frame allocations.
 */
export function updateActionPose(
  smoother: ActionSmootherState,
  action: ActionType,
  t: number,
  energy: number,
  dt: number,
  options?: ActionPoseOptions
): ActionPoseOutput {
  const safeDt = Math.min(0.08, Math.max(0.001, dt));
  const hideStool = Boolean(options?.hideStool);

  let bodyY = 0;
  let bodyZ = 0;
  let bodyRotX = 0;
  let bodyRotY = 0;
  let bodyRotZ = 0;
  let leftHipX = 0;
  let rightHipX = 0;
  let leftKneeX = 0;
  let rightKneeX = 0;
  let leftArmAddX = 0;
  let leftArmAddZ = 0;
  let rightArmAddX = 0;
  let rightArmAddZ = 0;
  let leftElbowAddX = 0;
  let rightElbowAddX = 0;
  let headAddX = 0;
  let headAddY = 0;
  let headAddZ = 0;
  let armOverrideBlend = 0;
  let stoolScale = 0;

  if (action === 'sit') {
    // Comfortably seated on 3D stool OR on Charpai / Palang / Chabutra / Bench when hideStool=true
    bodyY = hideStool ? -0.15 : -0.22;
    bodyZ = hideStool ? -0.1 : -0.06;
    bodyRotX = 0.04;
    bodyRotZ = Math.sin(t * 1.4) * 0.025;
    leftHipX = -1.32;
    rightHipX = -1.32;
    leftKneeX = 1.32 + Math.sin(t * 2.2) * 0.05;
    rightKneeX = 1.32 - Math.sin(t * 2.2) * 0.05;
    stoolScale = hideStool ? 0 : 1.0;
  } else if (action === 'lie-relax') {
    // Reclined comfort pose designed for Charpai & Bedroom Palang!
    const breath = Math.sin(t * 1.6);
    bodyY = -0.14;
    bodyZ = -0.18;
    bodyRotX = -0.32 + breath * 0.02;
    bodyRotZ = Math.sin(t * 0.9) * 0.03;
    leftHipX = -1.08 + breath * 0.03;
    rightHipX = -1.02 - breath * 0.03;
    leftKneeX = 0.36;
    rightKneeX = 0.28;
    armOverrideBlend = 0.72;
    leftArmAddX = -0.22;
    leftArmAddZ = -0.25;
    rightArmAddX = -0.32;
    rightArmAddZ = 0.22;
    leftElbowAddX = -0.5;
    rightElbowAddX = -0.55;
    headAddX = 0.24;
    stoolScale = 0;
  } else if (action === 'standup') {
    const phase = (t * 0.28) % 1;
    let sitFactor = 0;
    let leanBoost = 0;
    if (phase < 0.35) {
      sitFactor = 1;
    } else if (phase < 0.55) {
      const u = (phase - 0.35) / 0.2;
      sitFactor = 1 - THREE.MathUtils.smoothstep(u, 0, 1);
      leanBoost = Math.sin(u * Math.PI) * 0.26;
    } else if (phase < 0.82) {
      sitFactor = 0;
    } else {
      const u = (phase - 0.82) / 0.18;
      sitFactor = THREE.MathUtils.smoothstep(u, 0, 1);
      leanBoost = Math.sin(u * Math.PI) * 0.2;
    }

    bodyY = (hideStool ? -0.15 : -0.22) * sitFactor;
    bodyZ = (hideStool ? -0.1 : -0.06) * sitFactor + leanBoost * 0.12;
    bodyRotX = 0.04 * sitFactor + leanBoost;
    leftHipX = -1.32 * sitFactor - leanBoost * 0.5;
    rightHipX = -1.32 * sitFactor - leanBoost * 0.5;
    leftKneeX = 1.32 * sitFactor + leanBoost * 0.5;
    rightKneeX = 1.32 * sitFactor + leanBoost * 0.5;
    leftArmAddX = -0.35 * leanBoost;
    rightArmAddX = -0.35 * leanBoost;
    stoolScale = hideStool ? 0 : 1.0;
  } else if (action === 'walk') {
    const freq = 5.4;
    const stride = Math.sin(t * freq);
    const bounce = Math.abs(Math.cos(t * freq));

    bodyY = bounce * 0.055;
    bodyZ = Math.sin(t * freq * 0.5) * 0.04;
    bodyRotX = 0.07;
    bodyRotY = stride * 0.14;
    bodyRotZ = stride * 0.055;

    leftHipX = stride * 0.68;
    rightHipX = -stride * 0.68;
    // Lift knee during forward swing (cos < 0 -> hipX moving from +back to -front)
    // and keep planted foot extended during backward stance (cos > 0 -> pushing body forward)
    leftKneeX = Math.max(0, -Math.cos(t * freq)) * 0.72 + 0.08;
    rightKneeX = Math.max(0, Math.cos(t * freq)) * 0.72 + 0.08;

    armOverrideBlend = 0.68;
    leftArmAddX = -stride * 0.62 - 0.12;
    rightArmAddX = stride * 0.62 - 0.12;
    leftArmAddZ = -0.14;
    rightArmAddZ = 0.14;
    leftElbowAddX = -0.38 - Math.max(0, -stride) * 0.35;
    rightElbowAddX = -0.38 - Math.max(0, stride) * 0.35;
    headAddY = -stride * 0.08;
  } else if (action === 'run') {
    const freq = 9.2;
    const stride = Math.sin(t * freq);
    const bounce = Math.abs(Math.cos(t * freq));

    bodyY = bounce * 0.11;
    bodyRotX = 0.2;
    bodyRotY = stride * 0.2;
    bodyRotZ = stride * 0.07;

    leftHipX = stride * 1.02 - 0.12;
    rightHipX = -stride * 1.02 - 0.12;
    leftKneeX = Math.max(0, -Math.cos(t * freq)) * 1.25 + 0.18;
    rightKneeX = Math.max(0, Math.cos(t * freq)) * 1.25 + 0.18;

    armOverrideBlend = 0.85;
    leftArmAddX = -stride * 0.95 - 0.25;
    rightArmAddX = stride * 0.95 - 0.25;
    leftArmAddZ = -0.2;
    rightArmAddZ = 0.2;
    leftElbowAddX = -1.25;
    rightElbowAddX = -1.25;
    headAddX = -0.12;
  } else if (action === 'dance') {
    const beat = Math.sin(t * 6.8);
    const halfBeat = Math.sin(t * 3.4);
    const bounce = Math.abs(Math.sin(t * 6.8));

    bodyY = -0.04 + bounce * 0.11;
    bodyRotY = halfBeat * 0.24;
    bodyRotZ = beat * 0.13;
    bodyRotX = 0.04 * (1 - bounce);

    leftHipX = -0.25 * (1 - bounce) + beat * 0.22;
    rightHipX = -0.25 * (1 - bounce) - beat * 0.22;
    leftKneeX = 0.42 * (1 - bounce) + Math.max(0, beat) * 0.28;
    rightKneeX = 0.42 * (1 - bounce) + Math.max(0, -beat) * 0.28;

    armOverrideBlend = 0.92;
    leftArmAddX = -1.45 + beat * 0.42;
    rightArmAddX = -1.45 - beat * 0.42;
    leftArmAddZ = -0.62 - bounce * 0.22;
    rightArmAddZ = 0.62 + bounce * 0.22;
    leftElbowAddX = -0.75 + halfBeat * 0.35;
    rightElbowAddX = -0.75 - halfBeat * 0.35;

    headAddZ = -beat * 0.14;
    headAddY = halfBeat * 0.16;
  } else if (action === 'wave') {
    const waveOsc = Math.sin(t * 9.5);
    bodyRotZ = -0.06;
    bodyY = Math.abs(Math.sin(t * 3.0)) * 0.025;
    armOverrideBlend = 0.85;
    leftArmAddX = -0.18;
    leftArmAddZ = -0.15;
    leftElbowAddX = -0.45;
    rightArmAddX = -2.15 + waveOsc * 0.12;
    rightArmAddZ = 0.45 + waveOsc * 0.38;
    rightElbowAddX = -0.55 + waveOsc * 0.25;
    headAddZ = 0.1 + waveOsc * 0.04;
    headAddY = Math.sin(t * 2.2) * 0.08;
  } else if (action === 'jump') {
    const cycle = (t * 0.85) % 1;
    let jumpY = 0;
    let crouch = 0;
    let airborne = 0;
    if (cycle < 0.22) {
      crouch = Math.sin((cycle / 0.22) * Math.PI);
      jumpY = -crouch * 0.12;
    } else if (cycle < 0.78) {
      const u = (cycle - 0.22) / 0.56;
      airborne = Math.sin(u * Math.PI);
      jumpY = airborne * (0.42 + energy * 0.1);
    } else {
      const u = (cycle - 0.78) / 0.22;
      crouch = Math.sin(u * Math.PI) * 0.75;
      jumpY = -crouch * 0.09;
    }

    bodyY = jumpY;
    bodyRotX = crouch * 0.16 - airborne * 0.08;
    leftHipX = -crouch * 0.65 - airborne * 0.58;
    rightHipX = -crouch * 0.65 - airborne * 0.58;
    leftKneeX = crouch * 1.05 + airborne * 1.15;
    rightKneeX = crouch * 1.05 + airborne * 1.15;

    armOverrideBlend = 0.85;
    leftArmAddX = crouch * 0.35 - airborne * 2.25;
    rightArmAddX = crouch * 0.35 - airborne * 2.25;
    leftArmAddZ = -0.25 - airborne * 0.55;
    rightArmAddZ = 0.25 + airborne * 0.55;
    leftElbowAddX = -0.45;
    rightElbowAddX = -0.45;
  } else if (action === 'work-dig') {
    // Rhythmic farming / spade digging motion
    const phase = (t * 0.75) % 1;
    const stroke = Math.sin(phase * Math.PI * 2);
    const lean = 0.34 + stroke * 0.18;
    bodyY = -0.06 - Math.max(0, stroke) * 0.06;
    bodyRotX = lean;
    bodyRotY = -0.14 + stroke * 0.08;
    leftHipX = -0.35 - stroke * 0.12;
    rightHipX = -0.22 - stroke * 0.1;
    leftKneeX = 0.45 + stroke * 0.14;
    rightKneeX = 0.32 + stroke * 0.12;
    armOverrideBlend = 0.94;
    leftArmAddX = -0.88 + stroke * 0.55;
    leftArmAddZ = -0.16;
    rightArmAddX = -1.12 + stroke * 0.72;
    rightArmAddZ = 0.1;
    leftElbowAddX = -0.52 - stroke * 0.18;
    rightElbowAddX = -0.48 - stroke * 0.22;
    headAddX = -0.18;
  } else if (action === 'work-chop') {
    // Overhead raise + downward strike for Axe / Hammer / Wrench
    const cycle = (t * 0.95) % 1;
    const strike = cycle < 0.55 ? THREE.MathUtils.smoothstep(cycle / 0.55, 0, 1) : 1 - THREE.MathUtils.smoothstep((cycle - 0.55) / 0.45, 0, 1);
    const downWhip = Math.pow(strike, 2.2);
    bodyY = -downWhip * 0.08;
    bodyRotX = -0.06 + downWhip * 0.32;
    bodyRotY = 0.12 - downWhip * 0.22;
    leftHipX = -0.18 - downWhip * 0.2;
    rightHipX = -0.14 - downWhip * 0.18;
    leftKneeX = 0.26 + downWhip * 0.26;
    rightKneeX = 0.2 + downWhip * 0.22;
    armOverrideBlend = 0.96;
    leftArmAddX = -0.35;
    leftArmAddZ = -0.22;
    rightArmAddX = -2.25 + downWhip * 1.78;
    rightArmAddZ = 0.24 - downWhip * 0.16;
    leftElbowAddX = -0.55;
    rightElbowAddX = -0.35 - downWhip * 0.55;
    headAddX = downWhip * 0.12;
  } else if (action === 'work-sweep') {
    // Side-to-side floor sweeping motion for Broom / Jhadu
    const sweep = Math.sin(t * 5.2);
    bodyY = -0.05;
    bodyRotX = 0.28;
    bodyRotY = sweep * 0.22;
    leftHipX = -0.2;
    rightHipX = -0.18;
    leftKneeX = 0.26;
    rightKneeX = 0.24;
    armOverrideBlend = 0.94;
    leftArmAddX = -0.45;
    leftArmAddZ = -0.2;
    rightArmAddX = -0.82 + Math.abs(sweep) * 0.18;
    rightArmAddZ = 0.25 + sweep * 0.52;
    leftElbowAddX = -0.5;
    rightElbowAddX = -0.38;
    headAddX = -0.12;
  } else if (action === 'work-cook') {
    // Circular ladle stirring motion
    const stirX = Math.cos(t * 5.8);
    const stirZ = Math.sin(t * 5.8);
    bodyRotX = 0.1;
    bodyRotY = stirZ * 0.06;
    armOverrideBlend = 0.92;
    leftArmAddX = -0.55;
    leftArmAddZ = -0.18;
    rightArmAddX = -0.96 + stirX * 0.16;
    rightArmAddZ = 0.22 + stirZ * 0.26;
    leftElbowAddX = -0.7;
    rightElbowAddX = -0.82 + stirX * 0.15;
    headAddX = 0.08;
  } else if (action === 'work-swing') {
    // Energetic Cricket Bat / Stick swing!
    const cycle = (t * 0.72) % 1;
    const hit = cycle < 0.35 ? Math.sin((cycle / 0.35) * Math.PI * 0.5) : 1 - THREE.MathUtils.smoothstep((cycle - 0.35) / 0.65, 0, 1);
    bodyY = -0.05;
    bodyRotX = 0.16;
    bodyRotY = -0.38 + hit * 0.96;
    leftHipX = -0.24;
    rightHipX = -0.18;
    leftKneeX = 0.34;
    rightKneeX = 0.24;
    armOverrideBlend = 0.95;
    leftArmAddX = -0.95 + hit * 0.45;
    leftArmAddZ = -0.2 + hit * 0.3;
    rightArmAddX = -1.35 + hit * 0.95;
    rightArmAddZ = 0.55 - hit * 0.78;
    leftElbowAddX = -0.55;
    rightElbowAddX = -0.45;
    headAddY = 0.22 - hit * 0.4;
  } else if (action === 'drive') {
    // Realistic seated steering / handlebar riding pose with gentle road rumble
    const steer = Math.sin(t * 2.1);
    const engineVib = Math.sin(t * 26) * 0.008 + Math.sin(t * 4.5) * 0.012;
    bodyY = -0.14 + engineVib;
    bodyZ = -0.02;
    bodyRotX = 0.14 + Math.sin(t * 3.2) * 0.025;
    bodyRotY = steer * 0.06;
    bodyRotZ = -steer * 0.05;
    leftHipX = -1.24;
    rightHipX = -1.24;
    leftKneeX = 1.18;
    rightKneeX = 1.18;
    armOverrideBlend = 0.96;
    leftArmAddX = -1.16 + steer * 0.12;
    leftArmAddZ = -0.14;
    rightArmAddX = -1.16 - steer * 0.12;
    rightArmAddZ = 0.14;
    leftElbowAddX = -0.68 - steer * 0.08;
    rightElbowAddX = -0.68 + steer * 0.08;
    headAddX = -0.08;
    headAddY = steer * 0.09 + Math.sin(t * 1.1) * 0.05;
    stoolScale = 0;
  } else if (action === 'sip-drink') {
    // Rhythmic sipping gesture: lifts cup/mug up to mouth every ~4s, tilts head back slightly
    const cycle = (t * 0.25) % 1;
    const raise =
      cycle < 0.22
        ? THREE.MathUtils.smoothstep(cycle, 0, 0.22)
        : cycle < 0.44
          ? 1
          : cycle < 0.66
            ? 1 - THREE.MathUtils.smoothstep(cycle, 0.44, 0.66)
            : 0;
    bodyY = Math.sin(t * 2.0) * 0.012;
    bodyRotX = -raise * 0.05 + 0.02;
    bodyRotY = Math.sin(t * 1.1) * 0.04;
    armOverrideBlend = 0.88;
    leftArmAddX = -0.25;
    leftArmAddZ = -0.1;
    leftElbowAddX = -0.45;
    rightArmAddX = -0.78 - raise * 0.88;
    rightArmAddZ = 0.24 - raise * 0.12;
    rightElbowAddX = -0.75 - raise * 0.72;
    headAddX = -raise * 0.18 + Math.sin(t * 1.6) * 0.03;
    headAddY = Math.sin(t * 0.9) * 0.08 * (1 - raise * 0.6);
  } else if (action === 'use-phone') {
    // Looks down at phone held in both hands with tiny scrolling thumb/wrist motion
    const glanceUp = Math.pow(Math.max(0, Math.sin(t * 0.55)), 8);
    const scrollBob = Math.sin(t * 6.5) * 0.035;
    bodyY = Math.sin(t * 1.9) * 0.01;
    bodyRotX = 0.09 - glanceUp * 0.08;
    bodyRotZ = Math.sin(t * 1.2) * 0.025;
    armOverrideBlend = 0.92;
    leftArmAddX = -0.82;
    leftArmAddZ = -0.24;
    rightArmAddX = -0.86 + scrollBob * 0.5;
    rightArmAddZ = 0.24;
    leftElbowAddX = -0.92;
    rightElbowAddX = -0.96 + scrollBob;
    headAddX = 0.28 - glanceUp * 0.28;
    headAddY = Math.sin(t * 0.85) * 0.06;
    headAddZ = Math.sin(t * 1.15) * 0.03;
  } else if (action === 'type-laptop') {
    // Seated comfortably while hands tap rapidly on an imaginary/table keyboard
    const tapL = Math.sin(t * 14.5) * 0.08;
    const tapR = Math.sin(t * 14.5 + Math.PI * 0.85) * 0.08;
    const lean = Math.sin(t * 1.6) * 0.025;
    bodyY = -0.16;
    bodyZ = -0.02;
    bodyRotX = 0.14 + lean;
    bodyRotY = Math.sin(t * 1.1) * 0.04;
    leftHipX = -1.25;
    rightHipX = -1.25;
    leftKneeX = 1.2;
    rightKneeX = 1.2;
    armOverrideBlend = 0.96;
    leftArmAddX = -0.88 + tapL * 0.45;
    leftArmAddZ = -0.16;
    rightArmAddX = -0.88 + tapR * 0.45;
    rightArmAddZ = 0.16;
    leftElbowAddX = -0.78 + tapL;
    rightElbowAddX = -0.78 + tapR;
    headAddX = 0.16 + lean * 0.5;
    headAddY = Math.sin(t * 1.7) * 0.07;
    stoolScale = hideStool ? 0 : 1;
  } else if (action === 'clap') {
    // Enthusiastic applause converging hands cleanly in front of chest
    const c = Math.sin(t * 10.5);
    const meet = Math.max(0, c);
    bodyY = Math.abs(Math.sin(t * 5.25)) * 0.065;
    bodyRotX = -0.04 + Math.sin(t * 5.25) * 0.04;
    bodyRotZ = Math.sin(t * 2.6) * 0.045;
    leftHipX = -0.08;
    rightHipX = -0.08;
    leftKneeX = 0.14;
    rightKneeX = 0.14;
    armOverrideBlend = 0.95;
    leftArmAddX = -1.06;
    rightArmAddX = -1.06;
    leftArmAddZ = -0.18 + meet * 0.42;
    rightArmAddZ = 0.18 - meet * 0.42;
    leftElbowAddX = -0.72;
    rightElbowAddX = -0.72;
    headAddX = -0.06 + meet * 0.04;
    headAddY = Math.sin(t * 2.8) * 0.12;
  } else if (action === 'facepalm') {
    // Comedic forehead slap with gentle shaking head & slump
    const shake = Math.sin(t * 7.2);
    const drop = 0.5 + 0.5 * Math.sin(t * 1.4);
    bodyY = -0.03 - drop * 0.03;
    bodyRotX = 0.16 + drop * 0.05;
    bodyRotZ = shake * 0.04;
    armOverrideBlend = 0.95;
    leftArmAddX = -0.18;
    leftArmAddZ = -0.18;
    leftElbowAddX = -0.35;
    rightArmAddX = -2.08;
    rightArmAddZ = 0.34;
    rightElbowAddX = -1.28;
    headAddX = 0.24 + drop * 0.06;
    headAddY = shake * 0.18;
    headAddZ = shake * 0.06;
  } else if (action === 'point-explain') {
    // Confident explainer/debate gesture: right arm forward & waving on points
    const beat = Math.sin(t * 4.2);
    const pulse = Math.sin(t * 2.1);
    bodyY = Math.abs(beat) * 0.025;
    bodyRotX = 0.06;
    bodyRotY = -0.16 + pulse * 0.12;
    bodyRotZ = pulse * 0.035;
    armOverrideBlend = 0.92;
    leftArmAddX = -0.38 + pulse * 0.18;
    leftArmAddZ = -0.22;
    leftElbowAddX = -0.58;
    rightArmAddX = -1.22 + beat * 0.16;
    rightArmAddZ = 0.12 + pulse * 0.14;
    rightElbowAddX = -0.22 + Math.abs(beat) * 0.16;
    headAddX = -0.03 + Math.abs(beat) * 0.08;
    headAddY = 0.12 - pulse * 0.1;
  }

  // Override pose channels when driven by Video-to-3D Motion Mimic
  const ov = options?.customPoseOverride;
  if (ov) {
    if (Number.isFinite(ov.bodyY)) bodyY = ov.bodyY as number;
    if (Number.isFinite(ov.bodyZ)) bodyZ = ov.bodyZ as number;
    if (Number.isFinite(ov.bodyRotX)) bodyRotX = ov.bodyRotX as number;
    if (Number.isFinite(ov.bodyRotY)) bodyRotY = ov.bodyRotY as number;
    if (Number.isFinite(ov.bodyRotZ)) bodyRotZ = ov.bodyRotZ as number;
    if (Number.isFinite(ov.leftHipX)) leftHipX = ov.leftHipX as number;
    if (Number.isFinite(ov.rightHipX)) rightHipX = ov.rightHipX as number;
    if (Number.isFinite(ov.leftKneeX)) leftKneeX = ov.leftKneeX as number;
    if (Number.isFinite(ov.rightKneeX)) rightKneeX = ov.rightKneeX as number;
    if (Number.isFinite(ov.leftArmAddX)) leftArmAddX = ov.leftArmAddX as number;
    if (Number.isFinite(ov.leftArmAddZ)) leftArmAddZ = ov.leftArmAddZ as number;
    if (Number.isFinite(ov.rightArmAddX)) rightArmAddX = ov.rightArmAddX as number;
    if (Number.isFinite(ov.rightArmAddZ)) rightArmAddZ = ov.rightArmAddZ as number;
    if (Number.isFinite(ov.leftElbowAddX)) leftElbowAddX = ov.leftElbowAddX as number;
    if (Number.isFinite(ov.rightElbowAddX)) rightElbowAddX = ov.rightElbowAddX as number;
    if (Number.isFinite(ov.headAddX)) headAddX = ov.headAddX as number;
    if (Number.isFinite(ov.headAddY)) headAddY = ov.headAddY as number;
    if (Number.isFinite(ov.headAddZ)) headAddZ = ov.headAddZ as number;
    armOverrideBlend = Number.isFinite(ov.armOverrideBlend) ? (ov.armOverrideBlend as number) : 1;
    stoolScale = Number.isFinite(ov.stoolScale) ? (ov.stoolScale as number) : 0;
  }

  // Smoothly damp every channel so transitions feel natural!
  const p = smoother.pose;
  const lambda = ov ? 18 : 11;
  p.bodyY = THREE.MathUtils.damp(p.bodyY, bodyY, lambda, safeDt);
  p.bodyZ = THREE.MathUtils.damp(p.bodyZ, bodyZ, lambda, safeDt);
  p.bodyRotX = THREE.MathUtils.damp(p.bodyRotX, bodyRotX, lambda, safeDt);
  p.bodyRotY = THREE.MathUtils.damp(p.bodyRotY, bodyRotY, lambda, safeDt);
  p.bodyRotZ = THREE.MathUtils.damp(p.bodyRotZ, bodyRotZ, lambda, safeDt);
  p.leftHipX = THREE.MathUtils.damp(p.leftHipX, leftHipX, lambda, safeDt);
  p.rightHipX = THREE.MathUtils.damp(p.rightHipX, rightHipX, lambda, safeDt);
  p.leftKneeX = THREE.MathUtils.damp(p.leftKneeX, leftKneeX, lambda, safeDt);
  p.rightKneeX = THREE.MathUtils.damp(p.rightKneeX, rightKneeX, lambda, safeDt);
  p.leftArmAddX = THREE.MathUtils.damp(p.leftArmAddX, leftArmAddX, lambda, safeDt);
  p.leftArmAddZ = THREE.MathUtils.damp(p.leftArmAddZ, leftArmAddZ, lambda, safeDt);
  p.rightArmAddX = THREE.MathUtils.damp(p.rightArmAddX, rightArmAddX, lambda, safeDt);
  p.rightArmAddZ = THREE.MathUtils.damp(p.rightArmAddZ, rightArmAddZ, lambda, safeDt);
  p.leftElbowAddX = THREE.MathUtils.damp(p.leftElbowAddX, leftElbowAddX, lambda, safeDt);
  p.rightElbowAddX = THREE.MathUtils.damp(p.rightElbowAddX, rightElbowAddX, lambda, safeDt);
  p.headAddX = THREE.MathUtils.damp(p.headAddX, headAddX, lambda, safeDt);
  p.headAddY = THREE.MathUtils.damp(p.headAddY, headAddY, lambda, safeDt);
  p.headAddZ = THREE.MathUtils.damp(p.headAddZ, headAddZ, lambda, safeDt);
  p.armOverrideBlend = THREE.MathUtils.damp(p.armOverrideBlend, armOverrideBlend, lambda, safeDt);
  p.stoolScale = THREE.MathUtils.damp(p.stoolScale, stoolScale, 10, safeDt);

  return p;
}

/**
 * Builds a sleek 3D studio wooden stool with plush matching cushion & brass ring
 * that appears smoothly underneath any human or animal when Action === 'sit' or 'standup'.
 */
export function createStudioStool(
  parent: THREE.Object3D,
  disposables: Array<{ dispose: () => void }>,
  accentHex: string,
  seatHeight = 0.34
): THREE.Group {
  const stool = new THREE.Group();
  stool.name = 'StudioStoolProp';
  stool.position.set(0, 0, -0.07);
  stool.visible = false;

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c4a26,
    roughness: 0.62,
    metalness: 0.04,
  });
  const cushionMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.55,
    metalness: 0.04,
    sheen: 0.45,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    roughness: 0.25,
    metalness: 0.85,
  });

  const cushionGeo = new THREE.CylinderGeometry(0.35, 0.33, 0.085, 24);
  const rimGeo = new THREE.TorusGeometry(0.34, 0.018, 10, 24);
  const legGeo = new THREE.CylinderGeometry(0.028, 0.022, seatHeight + 0.02, 10);
  const ringGeo = new THREE.TorusGeometry(0.24, 0.013, 8, 22);

  disposables.push(woodMat, cushionMat, brassMat, cushionGeo, rimGeo, legGeo, ringGeo);

  const cushion = new THREE.Mesh(cushionGeo, cushionMat);
  cushion.position.y = seatHeight;
  stool.add(cushion);

  const rim = new THREE.Mesh(rimGeo, woodMat);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = seatHeight - 0.036;
  stool.add(rim);

  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const leg = new THREE.Mesh(legGeo, woodMat);
    leg.position.set(Math.cos(ang) * 0.24, seatHeight * 0.5, Math.sin(ang) * 0.24);
    leg.rotation.z = -Math.cos(ang) * 0.14;
    leg.rotation.x = Math.sin(ang) * 0.14;
    stool.add(leg);
  }

  const footrest = new THREE.Mesh(ringGeo, brassMat);
  footrest.rotation.x = Math.PI / 2;
  footrest.position.y = seatHeight * 0.34;
  stool.add(footrest);

  parent.add(stool);
  return stool;
}

/**
 * Resolves the active Action, Reaction, and Camera Shot at a given playback/export timestamp
 * using user-defined Scene Director Timeline Cues (if any).
 */
export function resolveDirectorStateAtTime(
  timeSec: number,
  defaultAction: ActionType,
  defaultReaction: ReactionType,
  defaultCameraShot: CameraShotType,
  cues?: TimelineCue[]
): { action: ActionType; reaction: ReactionType; cameraShot: CameraShotType } {
  if (!cues || cues.length === 0) {
    return {
      action: defaultAction,
      reaction: defaultReaction,
      cameraShot: defaultCameraShot,
    };
  }

  let matched: TimelineCue | null = null;
  for (let i = 0; i < cues.length; i++) {
    const c = cues[i];
    if (c.timeSec <= timeSec + 0.02) {
      if (!matched || c.timeSec >= matched.timeSec) {
        matched = c;
      }
    }
  }

  if (!matched) {
    return {
      action: defaultAction,
      reaction: defaultReaction,
      cameraShot: defaultCameraShot,
    };
  }

  return {
    action: matched.action,
    reaction: matched.reaction,
    cameraShot: matched.cameraShot,
  };
}

/**
 * Extra camera pullback for 2-character Duet mode so both characters
 * (positioned at ±0.68m) plus waving arms and props fit comfortably in frame.
 */
export function getDuetExtraZ(aspectRatio: AspectRatio): number {
  if (aspectRatio === '9:16') return 2.45;
  if (aspectRatio === '1:1') return 1.25;
  return 1.05;
}

/**
 * Extra camera pullback when rendering scenic 3D environments (tables, chairs,
 * sofas, lamps, benches, etc.) so the entire set plus standing characters and
 * outstretched hands stay comfortably inside the 9:16 / 1:1 safe frame.
 */
export function getScenicExtraZ(
  aspectRatio: AspectRatio,
  isScenic: boolean,
  isDuet: boolean,
  shot: CameraShotType
): number {
  if (!isScenic || shot === 'closeup') return 0;
  if (aspectRatio === '9:16') {
    if (isDuet) return shot === 'fullbody' ? 0.85 : 1.45;
    return shot === 'fullbody' ? 1.15 : 2.25;
  }
  if (aspectRatio === '1:1') {
    if (isDuet) return 0.35;
    return shot === 'fullbody' ? 0.25 : 0.45;
  }
  return 0;
}

/**
 * Computes crisp cinematic 3D camera coordinates & lookAt targets for Close-Up,
 * Medium, Full Body, and Dynamic Auto-Camera shots across 9:16, 1:1, and 16:9.
 * Vertical FOV is 34 deg, so portrait 9:16 needs a larger Z pullback to keep
 * outstretched hands, props, and side scenery fully inside the frame.
 */
export function computeCameraShotPose(
  shot: CameraShotType,
  aspectRatio: AspectRatio,
  action: ActionType,
  timeSec: number
): { posX: number; posY: number; posZ: number; targetY: number } {
  const isPortrait = aspectRatio === '9:16';
  const aspectZMult = isPortrait ? 1.65 : aspectRatio === '1:1' ? 1.12 : 0.92;

  const fullBodyActions = new Set<ActionType>([
    'walk',
    'run',
    'dance',
    'jump',
    'sit',
    'standup',
    'work-dig',
    'work-chop',
    'work-sweep',
    'work-cook',
    'work-swing',
    'lie-relax',
    'drive',
    'type-laptop',
  ]);

  if (shot === 'closeup') {
    const sitDrop = action === 'sit' || action === 'lie-relax' || action === 'type-laptop' ? -0.18 : 0;
    const closeMult = isPortrait ? 1.52 : aspectRatio === '1:1' ? 1.08 : 0.92;
    return {
      posX: 0,
      posY: 1.52 + sitDrop,
      posZ: 2.38 * closeMult,
      targetY: 1.46 + sitDrop,
    };
  }

  if (shot === 'fullbody') {
    const fullMult = isPortrait ? 1.56 : aspectRatio === '1:1' ? 1.1 : 0.92;
    return {
      posX: 0,
      posY: 1.16,
      posZ: 4.55 * fullMult,
      targetY: 0.98,
    };
  }

  if (shot === 'dynamic') {
    const isFullAction = fullBodyActions.has(action);
    const baseZ = (isFullAction ? 4.25 : 3.25) * aspectZMult;
    const baseTargetY = isFullAction ? 1.06 : 1.32;
    const orbitAmp = isPortrait ? 0.24 : aspectRatio === '1:1' ? 0.36 : 0.52;
    const orbitX = Math.sin(timeSec * 0.55) * orbitAmp;
    const zoomWave = Math.sin(timeSec * 0.42) * (isPortrait ? 0.18 : 0.32);
    return {
      posX: orbitX,
      posY: (isFullAction ? 1.24 : 1.48) + Math.cos(timeSec * 0.5) * 0.08,
      posZ: baseZ + zoomWave,
      targetY: baseTargetY,
    };
  }

  // Default: Medium shot (auto-pulls back for full-body actions & keeps arms/props inside 9:16!)
  const needsRoom = fullBodyActions.has(action);
  if (needsRoom) {
    return {
      posX: 0,
      posY: 1.24,
      posZ: 4.15 * aspectZMult,
      targetY: 1.04,
    };
  }
  return {
    posX: 0,
    posY: 1.44,
    posZ: 3.5 * aspectZMult,
    targetY: 1.24,
  };
}

export interface AutoCameraMovementOptions {
  enabled?: boolean;
  shot: CameraShotType;
  aspectRatio: AspectRatio;
  timeSec: number;
  isDuet?: boolean;
  activeSpeaker?: 'left' | 'right' | 'both' | 'none';
  isSpeaking?: boolean;
  energy?: number;
}

/**
 * Adds gentle, cinematic automatic camera drift, speaking push-in, and Duet
 * speaker pan on top of any base shot pose while keeping horizontal offsets
 * tightly clamped in portrait 9:16 so hands, props, and partners never crop.
 * When `enabled` is false, returns the exact static `basePose` untouched.
 */
export function applyAutoCameraMovement(
  basePose: { posX: number; posY: number; posZ: number; targetY: number },
  opts: AutoCameraMovementOptions
): { posX: number; posY: number; posZ: number; targetY: number } {
  const enabled = opts.enabled ?? true;
  if (!enabled) return basePose;

  const isPortrait = opts.aspectRatio === '9:16';
  const isSquare = opts.aspectRatio === '1:1';
  const t = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
  const clampedEnergy = Math.max(0, Math.min(1, opts.energy ?? 0));

  // Avoid double-stacking full sway on top of the 'dynamic' shot orbit
  const driftScale = opts.shot === 'dynamic' ? 0.25 : 1;

  // Safe horizontal sway (tighter in 9:16 portrait so side props & hands never clip)
  const maxSwayX = (isPortrait ? 0.14 : isSquare ? 0.22 : 0.34) * driftScale;
  const swayX = Math.sin(t * 0.42) * maxSwayX;

  // Subtle vertical breathing & natural push-in during speech beats
  const swayY = Math.cos(t * 0.36) * 0.045 * driftScale;
  const breatheZ = Math.sin(t * 0.31) * (isPortrait ? 0.08 : 0.14) * driftScale;
  const speakPushZ = opts.isSpeaking ? -(0.06 + clampedEnergy * 0.11) : 0.02;

  // Subtle Duet speaker focus pan (clamped safe for 9:16)
  let speakerPanX = 0;
  if (opts.isDuet) {
    const panAmp = isPortrait ? 0.1 : isSquare ? 0.18 : 0.24;
    if (opts.activeSpeaker === 'left') speakerPanX = -panAmp;
    else if (opts.activeSpeaker === 'right') speakerPanX = panAmp;
  }

  const maxTotalX = isPortrait ? 0.26 : isSquare ? 0.42 : 0.56;
  const nextX = Math.max(-maxTotalX, Math.min(maxTotalX, basePose.posX + swayX + speakerPanX));

  return {
    posX: nextX,
    posY: basePose.posY + swayY,
    posZ: Math.max(1.5, basePose.posZ + breatheZ + speakPushZ),
    targetY: basePose.targetY + (opts.isSpeaking ? 0.015 : 0),
  };
}

/**
 * Podcast Auto-Cut camera mode:
 * In Duet mode, smoothly cuts/zooms toward the active speaker ('left' / 'right')
 * and pulls back to a balanced wide two-shot when both or neither are speaking.
 * Horizontal shift & zoom are tightly clamped in 9:16 so nobody clips out of frame.
 */
export function applyPodcastAutoCutPose(
  basePose: { posX: number; posY: number; posZ: number; targetY: number },
  opts: AutoCameraMovementOptions
): { posX: number; posY: number; posZ: number; targetY: number } {
  const isPortrait = opts.aspectRatio === '9:16';
  const isSquare = opts.aspectRatio === '1:1';
  const t = Number.isFinite(opts.timeSec) ? opts.timeSec : 0;
  const microBreathX = Math.sin(t * 0.35) * (isPortrait ? 0.03 : 0.05);
  const microBreathZ = Math.cos(t * 0.28) * 0.04;

  if (!opts.isDuet) {
    // Solo podcast cut: subtle speaking punch-in every phrase beat
    const punch = opts.isSpeaking ? (isPortrait ? -0.18 : -0.32) : 0.08;
    return {
      posX: basePose.posX + microBreathX,
      posY: basePose.posY + (opts.isSpeaking ? 0.02 : 0),
      posZ: Math.max(1.6, basePose.posZ + punch + microBreathZ),
      targetY: basePose.targetY + (opts.isSpeaking ? 0.03 : 0),
    };
  }

  const focusLeft = opts.activeSpeaker === 'left';
  const focusRight = opts.activeSpeaker === 'right';
  if (focusLeft || focusRight) {
    const dir = focusLeft ? -1 : 1;
    const shiftX = dir * (isPortrait ? 0.22 : isSquare ? 0.42 : 0.56);
    const zoomIn = isPortrait ? -0.22 : isSquare ? -0.36 : -0.46;
    return {
      posX: basePose.posX + shiftX + microBreathX,
      posY: basePose.posY + 0.03,
      posZ: Math.max(1.8, basePose.posZ + zoomIn + microBreathZ),
      targetY: basePose.targetY + 0.04,
    };
  }

  // Wide balanced two-shot on silence or simultaneous speech
  return {
    posX: basePose.posX + microBreathX,
    posY: basePose.posY,
    posZ: basePose.posZ + 0.08 + microBreathZ,
    targetY: basePose.targetY,
  };
}
