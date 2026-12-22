import * as THREE from 'three';
import type { GeneratorBoneMap, GeneratorHandGesture, GeneratorKind } from './types';

function makeBone(name: string, x: number, y: number, z: number, parent?: THREE.Object3D): THREE.Bone {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(x, y, z);
  if (parent) parent.add(bone);
  return bone;
}

export interface SkeletonBuildResult {
  bonesList: THREE.Bone[];
  boneIndex: Map<string, number>;
  bones: GeneratorBoneMap;
  skeleton: THREE.Skeleton;
}

/**
 * Constructs a real named Bone + Skeleton hierarchy with proper neutral resting pose,
 * individual 5-finger articulation on both hands, and optional species bones (ears & tail).
 */
export function createUniversalSkeleton(options: {
  kind: GeneratorKind;
  hipY: number;
  torsoH: number;
  shoulderW: number;
  upperArmLen: number;
  foreArmLen: number;
  legLen: number;
  headRadius: number;
  hasEars?: boolean;
  hasTail?: boolean;
}): SkeletonBuildResult {
  const {
    kind,
    hipY,
    torsoH,
    shoulderW,
    upperArmLen,
    foreArmLen,
    legLen,
    headRadius,
    hasEars = kind === 'animal',
    hasTail = kind === 'animal',
  } = options;

  const hips = makeBone('Hips', 0, hipY, 0);
  const spine = makeBone('Spine', 0, torsoH * 0.32, 0, hips);
  const chest = makeBone('Chest', 0, torsoH * 0.34, 0, spine);
  const neck = makeBone('Neck', 0, torsoH * 0.32, 0, chest);
  const head = makeBone('Head', 0, 0.085 + headRadius * 0.72, 0, neck);
  const jaw = makeBone('Jaw', 0, -headRadius * 0.24, headRadius * 0.36, head);
  const leftEye = makeBone('LeftEye', headRadius * 0.34, headRadius * 0.14, headRadius * 0.80, head);
  const rightEye = makeBone('RightEye', -headRadius * 0.34, headRadius * 0.14, headRadius * 0.80, head);

  // Neutral zero-rotation bind pose so skinning matrices and localToRoot geometry align 1:1.
  // Relaxed natural A-pose is applied immediately AFTER binding in applyHandGestureToBones().
  const clavicleHalfX = shoulderW * 0.30;
  const upperArmOffsetX = shoulderW * 0.22; // Total shoulder socket = shoulderW * 0.52 (flush with chest edge!)
  const leftShoulder = makeBone('LeftShoulder', clavicleHalfX, torsoH * 0.24, 0, chest);
  const leftUpperArm = makeBone('LeftUpperArm', upperArmOffsetX, -0.015, 0, leftShoulder);
  const leftForeArm = makeBone('LeftForeArm', 0, -upperArmLen, 0, leftUpperArm);
  const leftHand = makeBone('LeftHand', 0, -foreArmLen, 0, leftForeArm);

  const rightShoulder = makeBone('RightShoulder', -clavicleHalfX, torsoH * 0.24, 0, chest);
  const rightUpperArm = makeBone('RightUpperArm', -upperArmOffsetX, -0.015, 0, rightShoulder);
  const rightForeArm = makeBone('RightForeArm', 0, -upperArmLen, 0, rightUpperArm);
  const rightHand = makeBone('RightHand', 0, -foreArmLen, 0, rightForeArm);

  // Individual 5 articulated finger bones per hand
  const leftThumb = makeBone('LeftThumb', -0.036, -0.028, 0.018, leftHand);
  const leftIndex = makeBone('LeftIndex', -0.022, -0.072, 0.008, leftHand);
  const leftMiddle = makeBone('LeftMiddle', -0.002, -0.076, 0.008, leftHand);
  const leftRing = makeBone('LeftRing', 0.017, -0.072, 0.006, leftHand);
  const leftPinky = makeBone('LeftPinky', 0.033, -0.064, 0.004, leftHand);

  const rightThumb = makeBone('RightThumb', 0.036, -0.028, 0.018, rightHand);
  const rightIndex = makeBone('RightIndex', 0.022, -0.072, 0.008, rightHand);
  const rightMiddle = makeBone('RightMiddle', 0.002, -0.076, 0.008, rightHand);
  const rightRing = makeBone('RightRing', -0.017, -0.072, 0.006, rightHand);
  const rightPinky = makeBone('RightPinky', -0.033, -0.064, 0.004, rightHand);

  // Legs (hip sockets seated cleanly inside the rounded pelvis)
  const hipHalfX = Math.max(0.082, shoulderW * 0.26);
  const leftUpperLeg = makeBone('LeftUpperLeg', hipHalfX, -0.02, 0, hips);
  const leftLowerLeg = makeBone('LeftLowerLeg', 0, -legLen * 0.52, 0, leftUpperLeg);
  const leftFoot = makeBone('LeftFoot', 0, -legLen * 0.48, 0.022, leftLowerLeg);

  const rightUpperLeg = makeBone('RightUpperLeg', -hipHalfX, -0.02, 0, hips);
  const rightLowerLeg = makeBone('RightLowerLeg', 0, -legLen * 0.52, 0, rightUpperLeg);
  const rightFoot = makeBone('RightFoot', 0, -legLen * 0.48, 0.022, rightLowerLeg);

  const bonesList: THREE.Bone[] = [
    hips,
    spine,
    chest,
    neck,
    head,
    jaw,
    leftEye,
    rightEye,
    leftShoulder,
    leftUpperArm,
    leftForeArm,
    leftHand,
    leftThumb,
    leftIndex,
    leftMiddle,
    leftRing,
    leftPinky,
    rightShoulder,
    rightUpperArm,
    rightForeArm,
    rightHand,
    rightThumb,
    rightIndex,
    rightMiddle,
    rightRing,
    rightPinky,
    leftUpperLeg,
    leftLowerLeg,
    leftFoot,
    rightUpperLeg,
    rightLowerLeg,
    rightFoot,
  ];

  let earLeft: THREE.Bone | undefined;
  let earRight: THREE.Bone | undefined;
  if (hasEars) {
    earLeft = makeBone('Ear_L', headRadius * 0.56, headRadius * 0.78, -0.02, head);
    earRight = makeBone('Ear_R', -headRadius * 0.56, headRadius * 0.78, -0.02, head);
    bonesList.push(earLeft, earRight);
  }

  let tail: THREE.Bone | undefined;
  let tailTip: THREE.Bone | undefined;
  if (hasTail) {
    tail = makeBone('Tail', 0, 0.02, -0.14, hips);
    tailTip = makeBone('TailTip', 0, 0.04, -0.18, tail);
    bonesList.push(tail, tailTip);
  }

  const boneIndex = new Map<string, number>();
  bonesList.forEach((b, idx) => boneIndex.set(b.name, idx));

  hips.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bonesList);

  const bones: GeneratorBoneMap = {
    hips,
    spine,
    chest,
    neck,
    head,
    jaw,
    leftEye,
    rightEye,
    leftShoulder,
    leftUpperArm,
    leftForeArm,
    leftHand,
    rightShoulder,
    rightUpperArm,
    rightForeArm,
    rightHand,
    leftUpperLeg,
    leftLowerLeg,
    leftFoot,
    rightUpperLeg,
    rightLowerLeg,
    rightFoot,
    leftThumb,
    leftIndex,
    leftMiddle,
    leftRing,
    leftPinky,
    rightThumb,
    rightIndex,
    rightMiddle,
    rightRing,
    rightPinky,
    earLeft,
    earRight,
    tail,
    tailTip,
  };

  return { bonesList, boneIndex, bones, skeleton };
}

/**
 * Applies real articulated arm, wrist, palm, and individual 5-finger gestures
 * (rest, wave, point, open-palm, thumbs-up, talking) without ever freezing in T-pose.
 */
export function applyHandGestureToBones(
  bones: GeneratorBoneMap,
  gesture: GeneratorHandGesture,
  t: number,
  energy: number
): void {
  const breathe = Math.sin(t * 2.1) * 0.03;

  // Reset fingers smoothly to relaxed semi-curl
  const curlRight = (th: number, idx: number, mid: number, rng: number, pnk: number) => {
    bones.rightThumb.rotation.set(th, 0, -0.25);
    bones.rightIndex.rotation.x = idx;
    bones.rightMiddle.rotation.x = mid;
    bones.rightRing.rotation.x = rng;
    bones.rightPinky.rotation.x = pnk;
  };
  const curlLeft = (th: number, idx: number, mid: number, rng: number, pnk: number) => {
    bones.leftThumb.rotation.set(th, 0, 0.25);
    bones.leftIndex.rotation.x = idx;
    bones.leftMiddle.rotation.x = mid;
    bones.leftRing.rotation.x = rng;
    bones.leftPinky.rotation.x = pnk;
  };

  // Base natural arms at sides (never T-pose!)
  bones.leftUpperArm.rotation.set(-0.04 + breathe * 0.4, 0, 0.22);
  bones.leftForeArm.rotation.set(-0.18, 0, 0);
  bones.leftHand.rotation.set(0, 0, 0);
  curlLeft(-0.2, -0.28, -0.32, -0.35, -0.38);

  switch (gesture) {
    case 'wave': {
      const wave = Math.sin(t * 7.2) * 0.34;
      bones.rightUpperArm.rotation.set(-0.42, 0, -2.08 + wave * 0.22);
      bones.rightForeArm.rotation.set(-0.25, 0, -0.28 + wave * 0.45);
      bones.rightHand.rotation.set(0, 0, wave * 0.38);
      curlRight(-0.1, -0.05, -0.04, -0.05, -0.06);
      break;
    }
    case 'point': {
      bones.rightUpperArm.rotation.set(-1.18, -0.15, -0.24);
      bones.rightForeArm.rotation.set(-0.32, 0, 0);
      bones.rightHand.rotation.set(0.15, 0, 0);
      curlRight(-0.75, 0.0, -1.35, -1.42, -1.48);
      break;
    }
    case 'open-palm': {
      bones.rightUpperArm.rotation.set(-0.88, -0.1, -0.46);
      bones.rightForeArm.rotation.set(-0.68, 0.2, 0);
      bones.rightHand.rotation.set(-0.22, 0, 0.12);
      curlRight(0.08, 0.02, 0.02, 0.02, 0.02);
      break;
    }
    case 'thumbs-up': {
      bones.rightUpperArm.rotation.set(-0.92, -0.12, -0.32);
      bones.rightForeArm.rotation.set(-0.76, 0, 0);
      bones.rightHand.rotation.set(0, 0.35, 0.9);
      curlRight(0.28, -1.45, -1.5, -1.52, -1.55);
      break;
    }
    case 'talking': {
      const beat = Math.sin(t * 4.4) * (0.14 + energy * 0.32);
      const opp = Math.cos(t * 3.6) * (0.1 + energy * 0.26);
      bones.rightUpperArm.rotation.set(-0.48 - Math.abs(beat) * 0.35, 0, -0.34 - Math.abs(beat) * 0.18);
      bones.rightForeArm.rotation.set(-0.62 - Math.abs(beat) * 0.28, 0, -0.08);
      bones.rightHand.rotation.set(beat * 0.35, 0, 0.15);
      curlRight(-0.18, -0.2 - energy * 0.15, -0.24, -0.28, -0.32);

      bones.leftUpperArm.rotation.set(-0.34 - Math.abs(opp) * 0.28, 0, 0.32 + Math.abs(opp) * 0.14);
      bones.leftForeArm.rotation.set(-0.48 - Math.abs(opp) * 0.24, 0, 0.08);
      curlLeft(-0.18, -0.22, -0.26, -0.3, -0.34);
      break;
    }
    case 'rest':
    default: {
      bones.rightUpperArm.rotation.set(-0.04 - breathe * 0.4, 0, -0.22);
      bones.rightForeArm.rotation.set(-0.18, 0, 0);
      bones.rightHand.rotation.set(0, 0, 0);
      curlRight(-0.2, -0.28, -0.32, -0.35, -0.38);
      break;
    }
  }
}
