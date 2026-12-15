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

/**
 * Computes silky-smooth full-body kinematics for all 8 actions (Stand, Sit, Sit & Rise,
 * Walk, Run, Dance, Wave, Jump) with zero per-frame allocations.
 */
export function updateActionPose(
  smoother: ActionSmootherState,
  action: ActionType,
  t: number,
  energy: number,
  dt: number
): ActionPoseOutput {
  const safeDt = Math.min(0.08, Math.max(0.001, dt));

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
    // Comfortably seated on the 3D studio stool!
    bodyY = -0.22;
    bodyZ = -0.06;
    bodyRotX = 0.04;
    bodyRotZ = Math.sin(t * 1.4) * 0.025;
    leftHipX = -1.32;
    rightHipX = -1.32;
    leftKneeX = 1.32 + Math.sin(t * 2.2) * 0.05;
    rightKneeX = 1.32 - Math.sin(t * 2.2) * 0.05;
    stoolScale = 1.0;
  } else if (action === 'standup') {
    // Smooth rhythmic sit-down -> push-off -> stand-tall cycle (period ~3.6s)
    const phase = (t * 0.28) % 1;
    // 0..0.38 sitting, 0.38..0.55 rising with forward lean, 0.55..0.85 standing tall, 0.85..1.0 sitting back down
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

    bodyY = -0.22 * sitFactor;
    bodyZ = -0.06 * sitFactor + leanBoost * 0.12;
    bodyRotX = 0.04 * sitFactor + leanBoost;
    leftHipX = -1.32 * sitFactor - leanBoost * 0.5;
    rightHipX = -1.32 * sitFactor - leanBoost * 0.5;
    leftKneeX = 1.32 * sitFactor + leanBoost * 0.5;
    rightKneeX = 1.32 * sitFactor + leanBoost * 0.5;
    leftArmAddX = -0.35 * leanBoost;
    rightArmAddX = -0.35 * leanBoost;
    stoolScale = 1.0;
  } else if (action === 'walk') {
    // Authentic bipedal walk cycle (opposite arms & legs, knee lift on swing, double-freq bounce)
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
    // Knee bends cleanly when leg swings forward
    leftKneeX = Math.max(0, Math.cos(t * freq)) * 0.72 + 0.08;
    rightKneeX = Math.max(0, -Math.cos(t * freq)) * 0.72 + 0.08;

    // Natural opposite arm swing blended smoothly with talking gestures
    armOverrideBlend = 0.68;
    leftArmAddX = -stride * 0.62 - 0.12;
    rightArmAddX = stride * 0.62 - 0.12;
    leftArmAddZ = -0.14;
    rightArmAddZ = 0.14;
    leftElbowAddX = -0.38 - Math.max(0, -stride) * 0.35;
    rightElbowAddX = -0.38 - Math.max(0, stride) * 0.35;
    headAddY = -stride * 0.08;
  } else if (action === 'run') {
    // Energetic athletic run stride
    const freq = 9.2;
    const stride = Math.sin(t * freq);
    const bounce = Math.abs(Math.cos(t * freq));

    bodyY = bounce * 0.11;
    bodyRotX = 0.2;
    bodyRotY = stride * 0.2;
    bodyRotZ = stride * 0.07;

    leftHipX = stride * 1.02 - 0.12;
    rightHipX = -stride * 1.02 - 0.12;
    leftKneeX = Math.max(0, Math.cos(t * freq)) * 1.25 + 0.18;
    rightKneeX = Math.max(0, -Math.cos(t * freq)) * 1.25 + 0.18;

    armOverrideBlend = 0.85;
    leftArmAddX = -stride * 0.95 - 0.25;
    rightArmAddX = stride * 0.95 - 0.25;
    leftArmAddZ = -0.2;
    rightArmAddZ = 0.2;
    leftElbowAddX = -1.25;
    rightElbowAddX = -1.25;
    headAddX = -0.12;
  } else if (action === 'dance') {
    // Joyful full-body rhythmic groove (hip sway, knee bounce, raised waving arms!)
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
    // Friendly high waving greeting!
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
    // Joyful springy crouch -> leap -> airborne knee tuck -> soft landing!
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
  }

  // Smoothly damp every channel so transitions (e.g. Stand -> Sit -> Walk -> Dance) feel natural!
  const p = smoother.pose;
  const lambda = 11;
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
 * Computes crisp cinematic 3D camera coordinates & lookAt targets for Close-Up,
 * Medium, Full Body, and Dynamic Auto-Camera shots across 9:16, 1:1, and 16:9.
 */
export function computeCameraShotPose(
  shot: CameraShotType,
  aspectRatio: AspectRatio,
  action: ActionType,
  timeSec: number
): { posX: number; posY: number; posZ: number; targetY: number } {
  const aspectZMult = aspectRatio === '9:16' ? 1.18 : aspectRatio === '1:1' ? 1.0 : 0.92;

  if (shot === 'closeup') {
    const sitDrop = action === 'sit' ? -0.18 : 0;
    return {
      posX: 0,
      posY: 1.54 + sitDrop,
      posZ: 2.38 * aspectZMult,
      targetY: 1.48 + sitDrop,
    };
  }

  if (shot === 'fullbody') {
    return {
      posX: 0,
      posY: 1.18,
      posZ: 4.55 * aspectZMult,
      targetY: 1.0,
    };
  }

  if (shot === 'dynamic') {
    const isFullAction =
      action === 'walk' || action === 'run' || action === 'dance' || action === 'jump' || action === 'sit' || action === 'standup';
    const baseZ = (isFullAction ? 4.25 : 2.95) * aspectZMult;
    const baseTargetY = isFullAction ? 1.08 : 1.42;
    const orbitX = Math.sin(timeSec * 0.55) * 0.52;
    const zoomWave = Math.sin(timeSec * 0.42) * 0.32;
    return {
      posX: orbitX,
      posY: (isFullAction ? 1.24 : 1.52) + Math.cos(timeSec * 0.5) * 0.08,
      posZ: baseZ + zoomWave,
      targetY: baseTargetY,
    };
  }

  // Default: Medium shot (auto-pulls slightly back if character is walking/sitting/dancing/jumping!)
  const needsRoom =
    action === 'walk' || action === 'run' || action === 'dance' || action === 'jump' || action === 'sit' || action === 'standup';
  if (needsRoom) {
    return {
      posX: 0,
      posY: 1.26,
      posZ: 4.15 * aspectZMult,
      targetY: 1.06,
    };
  }
  return {
    posX: 0,
    posY: 1.46,
    posZ: 3.5 * aspectZMult,
    targetY: 1.32,
  };
}
