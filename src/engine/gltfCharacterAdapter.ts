import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { hasCustomSeatFurniture } from '../config/appConfig';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import type { ActionType, ReactionType, VisemeName, VisemeWeights } from '../types/talk3d';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';

const VISEME_MORPH_ALIASES: Record<VisemeName, string[]> = {
  rest: [],
  AA: ['viseme_aa', 'viseme_AA', 'A', 'aa'],
  EE: ['viseme_E', 'viseme_EE', 'E', 'ee'],
  IH: ['viseme_I', 'viseme_IH', 'I', 'ih'],
  OH: ['viseme_O', 'viseme_OH', 'mouthFunnel', 'O', 'oh'],
  OU: ['viseme_U', 'viseme_OU', 'mouthPucker', 'U', 'ou'],
  FV: ['viseme_FF', 'viseme_FV', 'mouthLowerDownLeft', 'F', 'fv'],
  MBP: ['viseme_PP', 'viseme_MBP', 'mouthPressLeft', 'M', 'mbp'],
};

const EXPRESSION_MORPH_ALIASES = {
  smile: ['mouthSmile', 'mouthSmileLeft', 'mouthSmileRight', 'smile'],
  frown: ['mouthFrown', 'mouthFrownLeft', 'mouthFrownRight', 'frown'],
  blinkL: ['eyeBlinkLeft', 'blinkLeft', 'eyesClosed'],
  blinkR: ['eyeBlinkRight', 'blinkRight', 'eyesClosed'],
  lookIn: ['eyeLookIn', 'eyeLookInLeft'],
  lookOut: ['eyeLookOut', 'eyeLookOutLeft'],
  browUp: ['browInnerUp', 'browOuterUpLeft', 'browOuterUpRight'],
  browDownL: ['browDownLeft'],
  browDownR: ['browDownRight'],
  happy: ['exprHappy', 'happy'],
  sad: ['exprSad', 'sad'],
  angry: ['exprAngry'],
  surprise: ['exprSurprise'],
  jawOpen: ['jawOpen', 'mouthOpen'],
  mouthClose: ['mouthClose'],
};

const ZERO_VISEMES: VisemeWeights = {
  rest: 1,
  AA: 0,
  EE: 0,
  IH: 0,
  OH: 0,
  OU: 0,
  FV: 0,
  MBP: 0,
};

interface BoneRecord {
  node: THREE.Object3D;
  restPos: THREE.Vector3;
  restQuat: THREE.Quaternion;
  restParentWorldQuatInv: THREE.Quaternion;
}

export const GLB_BONE_PATTERNS = {
  hips: [/^hips$/i, /mixamorigHips/i, /(^|[\s_:-])(hips|pelvis)$/i, /pelvis/i],
  spine: [/^spine$/i, /mixamorigSpine$/i, /(^|[\s_:-])spine$/i],
  chest: [/^chest$/i, /upperChest/i, /spine2/i, /(^|[\s_:-])(chest|upperchest|spine2)$/i],
  neck: [/^neck$/i, /mixamorigNeck/i, /(^|[\s_:-])(neck|neck1)$/i],
  neck2: [/(^|[\s_:-])neck2$/i],
  head: [/^head$/i, /mixamorigHead/i, /(^|[\s_:-])head$/i],
  jaw: [/^jaw$/i, /(^|[\s_:-])(mjaw|jaw|mouth|beak|chin)$/i, /chin/i],
  bottomLip: [/(^|[\s_:-])(mbottomlip|bottomlip|lowerlip)$/i],
  upperLip: [/(^|[\s_:-])(mupperlip|upperlip)$/i],
  leftMouthBottom: [/(^|[\s_:-])lmouthbottom$/i],
  rightMouthBottom: [/(^|[\s_:-])rmouthbottom$/i],
  leftUpperLip: [/(^|[\s_:-])lupperlip$/i],
  rightUpperLip: [/(^|[\s_:-])rupperlip$/i],
  leftMouthCorner: [/(^|[\s_:-])(lmouthcorner|mouthcorner_l|l_mouthcorner)$/i],
  rightMouthCorner: [/(^|[\s_:-])(rmouthcorner|mouthcorner_r|r_mouthcorner)$/i],
  tongue: [/(^|[\s_:-])(mtongue|tongue)$/i],
  tail: [/(^|[\s_:-])tail$/i],
  leftEar: [/(^|[\s_:-])(earl|ear_l|leftear|l_ear)$/i],
  rightEar: [/(^|[\s_:-])(earr|ear_r|rightear|r_ear)$/i],
  leftEye: [/^lefteye$/i, /^(?!.*xtra[_ -]?eye).*?(?:^|[\s_:-])(leye|lefteye|eye_l|l_eye)$/i],
  rightEye: [/^righteye$/i, /^(?!.*xtra[_ -]?eye).*?(?:^|[\s_:-])(reye|righteye|eye_r|r_eye)$/i],
  leftEyeBlinkTop: [/(^|[\s_:-])(leyeblinktop|eyeblinktop_l)$/i],
  rightEyeBlinkTop: [/(^|[\s_:-])(reyeblinktop|eyeblinktop_r)$/i],
  leftEyeBlinkBottom: [/(^|[\s_:-])(leyeblinkbottom|eyeblinkbottom_l)$/i],
  rightEyeBlinkBottom: [/(^|[\s_:-])(reyeblinkbottom|eyeblinkbottom_r)$/i],
  leftInnerBrow: [/(^|[\s_:-])linnereyebrow$/i],
  rightInnerBrow: [/(^|[\s_:-])rinnereyebrow$/i],
  midBrow: [/(^|[\s_:-])mmiddleeyebrow$/i],
  leftOuterBrow: [/(^|[\s_:-])loutereyebrow$/i],
  rightOuterBrow: [/(^|[\s_:-])routereyebrow$/i],
  leftArm: [
    /^leftarm$/i,
    /^leftupperarm$/i,
    /upperarm_l/i,
    /mixamorig:?LeftArm$/i,
    /(^|[\s_:-])(leftarm|leftupperarm|upperarm_l|l_upperarm|l_arm|arm_l)$/i,
  ],
  leftForearm: [
    /^leftforearm$/i,
    /forearm_l/i,
    /mixamorig:?LeftForeArm$/i,
    /(^|[\s_:-])(leftforearm|forearm_l|l_forearm|leftlowerarm|lowerarm_l)$/i,
  ],
  leftHand: [
    /^lefthand$/i,
    /hand_l/i,
    /mixamorig:?LeftHand$/i,
    /(^|[\s_:-])(lefthand|hand_l|l_hand)$/i,
  ],
  leftFinger: [
    /^lefthandmiddle1$/i,
    /^lefthandindex1$/i,
    /mixamorig:?LeftHandMiddle1$/i,
    /(^|[\s_:-])(lefthandmiddle1|lefthandindex1|l_finger2|leftmiddle1|l_finger1|l_finger0|leftfinger)$/i,
  ],
  rightArm: [
    /^rightarm$/i,
    /^rightupperarm$/i,
    /upperarm_r/i,
    /mixamorig:?RightArm$/i,
    /(^|[\s_:-])(rightarm|rightupperarm|upperarm_r|r_upperarm|r_arm|arm_r)$/i,
  ],
  rightForearm: [
    /^rightforearm$/i,
    /forearm_r/i,
    /mixamorig:?RightForeArm$/i,
    /(^|[\s_:-])(rightforearm|forearm_r|r_forearm|rightlowerarm|lowerarm_r)$/i,
  ],
  rightHand: [
    /^righthand$/i,
    /hand_r/i,
    /mixamorig:?RightHand$/i,
    /(^|[\s_:-])(righthand|hand_r|r_hand)$/i,
  ],
  rightFinger: [
    /^righthandmiddle1$/i,
    /^righthandindex1$/i,
    /mixamorig:?RightHandMiddle1$/i,
    /(^|[\s_:-])(righthandmiddle1|righthandindex1|r_finger2|rightmiddle1|r_finger1|r_finger0|rightfinger)$/i,
  ],
  leftUpLeg: [
    /^leftupleg$/i,
    /^leftupperleg$/i,
    /upleg_l/i,
    /mixamorig:?LeftUpLeg$/i,
    /(^|[\s_:-])(leftupleg|leftupperleg|upleg_l|l_thigh|thigh_l|l_upleg)$/i,
  ],
  leftLowLeg: [
    /^leftleg$/i,
    /^leftlowerleg$/i,
    /leg_l/i,
    /mixamorig:?LeftLeg$/i,
    /(^|[\s_:-])(leftleg|leftlowerleg|leg_l|l_calf|calf_l|l_shin|shin_l|l_lowerleg)$/i,
  ],
  rightUpLeg: [
    /^rightupleg$/i,
    /^rightupperleg$/i,
    /upleg_r/i,
    /mixamorig:?RightUpLeg$/i,
    /(^|[\s_:-])(rightupleg|rightupperleg|upleg_r|r_thigh|thigh_r|r_upleg)$/i,
  ],
  rightLowLeg: [
    /^rightleg$/i,
    /^rightlowerleg$/i,
    /leg_r/i,
    /mixamorig:?RightLeg$/i,
    /(^|[\s_:-])(rightleg|rightlowerleg|leg_r|r_calf|calf_r|r_shin|shin_r|r_lowerleg)$/i,
  ],
} as const;

const ANIMAL_BONE_NAME_RX =
  /(chicken|rooster|hen|bird|parrot|duck|sparrow|eagle|crow|cat|dog|cow|bull|goat|lion|tiger|bear|rabbit|monkey|horse|donkey|donky|camel|dromedar|deer|roe_deer|fox|wolf|panda|sheep|elephant|animal|beak|tail|wing)/i;
const BIRD_BONE_NAME_RX = /(chicken|rooster|hen|bird|parrot|duck|sparrow|eagle|crow|wing)/i;

function findBoneByNames(root: THREE.Object3D, patterns: readonly RegExp[]): BoneRecord | null {
  let matched: THREE.Object3D | null = null;
  for (const rx of patterns) {
    root.traverse((obj) => {
      if (!matched && rx.test(obj.name)) {
        matched = obj;
      }
    });
    if (matched) break;
  }
  if (!matched) return null;
  const node = matched as THREE.Object3D;
  const parentWorldQuat = new THREE.Quaternion();
  if (node.parent) {
    node.parent.getWorldQuaternion(parentWorldQuat);
  }
  return {
    node,
    restPos: node.position.clone(),
    restQuat: node.quaternion.clone(),
    restParentWorldQuatInv: parentWorldQuat.clone().invert(),
  };
}

export function resolveGlbBones(model: THREE.Object3D) {
  return {
    hips: findBoneByNames(model, GLB_BONE_PATTERNS.hips),
    spine: findBoneByNames(model, GLB_BONE_PATTERNS.spine),
    chest: findBoneByNames(model, GLB_BONE_PATTERNS.chest),
    neck: findBoneByNames(model, GLB_BONE_PATTERNS.neck),
    neck2: findBoneByNames(model, GLB_BONE_PATTERNS.neck2),
    head: findBoneByNames(model, GLB_BONE_PATTERNS.head),
    jaw: findBoneByNames(model, GLB_BONE_PATTERNS.jaw),
    bottomLip: findBoneByNames(model, GLB_BONE_PATTERNS.bottomLip),
    upperLip: findBoneByNames(model, GLB_BONE_PATTERNS.upperLip),
    leftMouthBottom: findBoneByNames(model, GLB_BONE_PATTERNS.leftMouthBottom),
    rightMouthBottom: findBoneByNames(model, GLB_BONE_PATTERNS.rightMouthBottom),
    leftUpperLip: findBoneByNames(model, GLB_BONE_PATTERNS.leftUpperLip),
    rightUpperLip: findBoneByNames(model, GLB_BONE_PATTERNS.rightUpperLip),
    leftMouthCorner: findBoneByNames(model, GLB_BONE_PATTERNS.leftMouthCorner),
    rightMouthCorner: findBoneByNames(model, GLB_BONE_PATTERNS.rightMouthCorner),
    tongue: findBoneByNames(model, GLB_BONE_PATTERNS.tongue),
    tail: findBoneByNames(model, GLB_BONE_PATTERNS.tail),
    leftEar: findBoneByNames(model, GLB_BONE_PATTERNS.leftEar),
    rightEar: findBoneByNames(model, GLB_BONE_PATTERNS.rightEar),
    leftEye: findBoneByNames(model, GLB_BONE_PATTERNS.leftEye),
    rightEye: findBoneByNames(model, GLB_BONE_PATTERNS.rightEye),
    leftEyeBlinkTop: findBoneByNames(model, GLB_BONE_PATTERNS.leftEyeBlinkTop),
    rightEyeBlinkTop: findBoneByNames(model, GLB_BONE_PATTERNS.rightEyeBlinkTop),
    leftEyeBlinkBottom: findBoneByNames(model, GLB_BONE_PATTERNS.leftEyeBlinkBottom),
    rightEyeBlinkBottom: findBoneByNames(model, GLB_BONE_PATTERNS.rightEyeBlinkBottom),
    leftInnerBrow: findBoneByNames(model, GLB_BONE_PATTERNS.leftInnerBrow),
    rightInnerBrow: findBoneByNames(model, GLB_BONE_PATTERNS.rightInnerBrow),
    midBrow: findBoneByNames(model, GLB_BONE_PATTERNS.midBrow),
    leftOuterBrow: findBoneByNames(model, GLB_BONE_PATTERNS.leftOuterBrow),
    rightOuterBrow: findBoneByNames(model, GLB_BONE_PATTERNS.rightOuterBrow),
    leftArm: findBoneByNames(model, GLB_BONE_PATTERNS.leftArm),
    leftForearm: findBoneByNames(model, GLB_BONE_PATTERNS.leftForearm),
    leftHand: findBoneByNames(model, GLB_BONE_PATTERNS.leftHand),
    leftFinger: findBoneByNames(model, GLB_BONE_PATTERNS.leftFinger),
    rightArm: findBoneByNames(model, GLB_BONE_PATTERNS.rightArm),
    rightForearm: findBoneByNames(model, GLB_BONE_PATTERNS.rightForearm),
    rightHand: findBoneByNames(model, GLB_BONE_PATTERNS.rightHand),
    rightFinger: findBoneByNames(model, GLB_BONE_PATTERNS.rightFinger),
    leftUpLeg: findBoneByNames(model, GLB_BONE_PATTERNS.leftUpLeg),
    leftLowLeg: findBoneByNames(model, GLB_BONE_PATTERNS.leftLowLeg),
    rightUpLeg: findBoneByNames(model, GLB_BONE_PATTERNS.rightUpLeg),
    rightLowLeg: findBoneByNames(model, GLB_BONE_PATTERNS.rightLowLeg),
  };
}

export type GlbRigKind = 'human' | 'bipedAnimal' | 'quadruped' | 'bird';

export interface GlbRigClassification {
  rigKind: GlbRigKind;
  isQuadruped: boolean;
  isBird: boolean;
  isBipedAnimal: boolean;
  isBirdOrAnimal: boolean;
  isHorizontalTpose: boolean;
  armSideSign: 1 | -1;
  armOutAngle: number;
  restDropZ: number;
  hasWaggingTail: boolean;
}

/**
 * Classifies any GLB skeleton purely from bone geometry & naming conventions
 * (no hardcoded filenames) so future GitHub-imported humans, biped animals,
 * quadrupeds (cow/bull/camel/deer), and birds (chicken/duck/rooster/sparrow)
 * all animate and pose accurately.
 */
export function classifyGlbRig(
  model: THREE.Object3D,
  bones: ReturnType<typeof resolveGlbBones>
): GlbRigClassification {
  let hasAnimalNamedNode = false;
  let hasBirdNamedNode = false;
  let hasTposeBipedMarker = false;
  model.traverse((obj) => {
    if (!hasAnimalNamedNode && ANIMAL_BONE_NAME_RX.test(obj.name)) {
      hasAnimalNamedNode = true;
    }
    if (!hasBirdNamedNode && BIRD_BONE_NAME_RX.test(obj.name)) {
      hasBirdNamedNode = true;
    }
    if (!hasTposeBipedMarker && /tpose/i.test(obj.name)) {
      hasTposeBipedMarker = true;
    }
  });

  // Measure normalized spine orientation (horizontal +Z spine => quadruped)
  let spineHorizontal = false;
  if (bones.hips && bones.spine) {
    const hPos = new THREE.Vector3();
    const sPos = new THREE.Vector3();
    bones.hips.node.getWorldPosition(hPos);
    bones.spine.node.getWorldPosition(sPos);
    const sp = sPos.sub(hPos);
    if (sp.lengthSq() > 1e-6) {
      sp.normalize();
      spineHorizontal = Math.abs(sp.z) > Math.abs(sp.y) * 1.1;
    }
  }

  // Measure normalized left arm rest vector & side (+X = 1, mirrored -X = -1)
  let armDirWorld: THREE.Vector3 | null = null;
  let armSideSign: 1 | -1 = 1;
  if (bones.leftArm) {
    const la = new THREE.Vector3();
    bones.leftArm.node.getWorldPosition(la);
    if (la.x < -0.02) armSideSign = -1;
    if (bones.leftForearm) {
      const lf = new THREE.Vector3();
      bones.leftForearm.node.getWorldPosition(lf);
      const diff = lf.sub(la);
      if (diff.lengthSq() > 1e-6) {
        armDirWorld = diff.normalize();
      }
    }
  }

  const isQuadruped = Boolean(
    !hasBirdNamedNode &&
      bones.leftArm &&
      bones.rightArm &&
      bones.leftUpLeg &&
      bones.rightUpLeg &&
      spineHorizontal
  );
  const isBird =
    !isQuadruped &&
    (hasBirdNamedNode || (hasAnimalNamedNode && (!bones.leftArm || !bones.leftHand) && Boolean(bones.tail)));
  const isBipedAnimal =
    !isQuadruped &&
    !isBird &&
    (hasTposeBipedMarker ||
      Boolean(bones.leftEar && bones.rightEar) ||
      hasAnimalNamedNode ||
      Boolean(bones.tail));
  const rigKind: GlbRigKind = isQuadruped
    ? 'quadruped'
    : isBird
      ? 'bird'
      : isBipedAnimal
        ? 'bipedAnimal'
        : 'human';

  const armOutAngle = armDirWorld
    ? Math.atan2(Math.abs(armDirWorld.x), Math.max(0.01, Math.abs(armDirWorld.y)))
    : 0.72;
  const isHorizontalTpose = !isQuadruped && !isBird && armOutAngle > 1.15;
  const restDropZ =
    isQuadruped || isBird
      ? 0
      : armDirWorld
        ? THREE.MathUtils.clamp(armOutAngle - 0.28, 0, 1.34)
        : 0.42;

  return {
    rigKind,
    isQuadruped,
    isBird,
    isBipedAnimal,
    isBirdOrAnimal: isQuadruped || isBird || isBipedAnimal,
    isHorizontalTpose,
    armSideSign,
    armOutAngle,
    restDropZ,
    hasWaggingTail: Boolean(bones.tail) && (isQuadruped || isBird || isBipedAnimal),
  };
}

export interface JawCalibration {
  jawScale: number;
  openSign: 1 | -1;
}

/**
 * Auto-calibrates jaw bone open angle and hinge sign from real SkinnedMesh vertex
 * deformation so ducks don't drop 15cm, Bip01 humans stay crisp, and morph+bone
 * rigs (Ara 3D Gen / RPM) never double-open.
 */
export function calibrateJawRig(
  model: THREE.Object3D,
  jawRec: BoneRecord | null,
  rigKind: GlbRigKind,
  hasJawMorph: boolean
): JawCalibration {
  if (!jawRec) {
    return { jawScale: 0, openSign: 1 };
  }
  if (rigKind === 'human' && hasJawMorph) {
    return { jawScale: 0.085, openSign: 1 };
  }

  const targetDisp =
    rigKind === 'human'
      ? 0.028
      : rigKind === 'bird'
        ? 0.048
        : rigKind === 'quadruped'
          ? 0.046
          : 0.042;
  const fallbackScale = rigKind === 'human' ? 0.3 : 0.3;

  const samples: Array<{ mesh: THREE.SkinnedMesh; idx: number; p0: THREE.Vector3 }> = [];
  const v = new THREE.Vector3();
  model.updateMatrixWorld(true);

  model.traverse((obj) => {
    if (samples.length >= 120) return;
    const sm = obj as THREE.SkinnedMesh;
    if (!sm.isSkinnedMesh || !sm.skeleton) return;
    const jIdx = sm.skeleton.bones.indexOf(jawRec.node as THREE.Bone);
    if (jIdx < 0) return;
    const si = sm.geometry.attributes.skinIndex;
    const sw = sm.geometry.attributes.skinWeight;
    const pos = sm.geometry.attributes.position;
    if (!si || !sw || !pos) return;
    sm.skeleton.update();
    const step = Math.max(1, Math.floor(pos.count / 600));
    for (let i = 0; i < pos.count && samples.length < 120; i += step) {
      let w = 0;
      for (let k = 0; k < 4; k++) {
        if (si.getComponent(i, k) === jIdx) w += sw.getComponent(i, k);
      }
      if (w > 0.38) {
        v.fromBufferAttribute(pos, i);
        sm.applyBoneTransform(i, v);
        v.applyMatrix4(sm.matrixWorld);
        samples.push({ mesh: sm, idx: i, p0: v.clone() });
      }
    }
  });

  if (samples.length === 0) {
    return { jawScale: fallbackScale, openSign: 1 };
  }

  const probeAngle = 0.3;
  const restQ = jawRec.node.quaternion.clone();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(probeAngle, 0, 0, 'XYZ'));
  const parentQ = jawRec.restParentWorldQuatInv.clone().invert();
  const localDelta = jawRec.restParentWorldQuatInv.clone().multiply(q).multiply(parentQ);
  jawRec.node.quaternion.copy(localDelta).multiply(restQ);
  model.updateMatrixWorld(true);

  let sumDy = 0;
  let maxMove = 0;
  const updatedSkeletons = new Set<THREE.Skeleton>();
  for (const s of samples) {
    if (!updatedSkeletons.has(s.mesh.skeleton)) {
      s.mesh.skeleton.update();
      updatedSkeletons.add(s.mesh.skeleton);
    }
    v.fromBufferAttribute(s.mesh.geometry.attributes.position, s.idx);
    s.mesh.applyBoneTransform(s.idx, v);
    v.applyMatrix4(s.mesh.matrixWorld);
    sumDy += v.y - s.p0.y;
    const d = v.distanceTo(s.p0);
    if (d > maxMove) maxMove = d;
  }

  jawRec.node.quaternion.copy(restQ);
  model.updateMatrixWorld(true);
  updatedSkeletons.forEach((sk) => sk.update());

  const avgDy = sumDy / samples.length;
  const openSign: 1 | -1 = avgDy > 0.004 ? -1 : 1;
  const effectiveDisp = Math.max(Math.abs(avgDy), maxMove * 0.65);
  if (effectiveDisp < 0.003) {
    return { jawScale: fallbackScale, openSign };
  }
  const dispPerRad = effectiveDisp / probeAngle;
  const jawScale = THREE.MathUtils.clamp(
    targetDisp / dispPerRad,
    rigKind === 'human' ? 0.18 : 0.18,
    rigKind === 'human' ? 0.42 : 0.52
  );
  return { jawScale, openSign };
}

function dampMorphGroup(
  morphMeshes: THREE.Mesh[],
  aliases: string[],
  target: number,
  lambda: number,
  dt: number
) {
  for (const mesh of morphMeshes) {
    const dict = mesh.morphTargetDictionary;
    const influences = mesh.morphTargetInfluences;
    if (!dict || !influences) continue;
    for (const alias of aliases) {
      const idx = dict[alias];
      if (typeof idx === 'number') {
        influences[idx] = THREE.MathUtils.damp(influences[idx], target, lambda, dt);
      }
    }
  }
}

function computeReactionWeights(reaction: ReactionType | undefined, energy: number, t: number) {
  let smile = 0.2;
  let frown = 0;
  let browUp = energy * 0.2;
  let browDown = 0;
  let happy = 0;
  let sad = 0;
  let angry = 0;
  let surprise = 0;
  let extraSquint = 0;

  switch (reaction) {
    case 'laughing':
    case 'party':
    case 'funny':
      smile = 0.72 + Math.sin(t * 4) * 0.08;
      happy = 0.75;
      browUp = 0.25 + energy * 0.25;
      break;
    case 'love':
      smile = 0.55;
      happy = 0.5;
      browUp = 0.15;
      break;
    case 'sad':
    case 'crying':
      smile = 0;
      frown = reaction === 'crying' ? 0.85 : 0.65;
      sad = reaction === 'crying' ? 0.9 : 0.7;
      browUp = 0.45;
      extraSquint = reaction === 'crying' ? 0.28 : 0.14;
      break;
    case 'angry':
      smile = 0;
      frown = 0.55;
      browDown = 0.85;
      angry = 0.9;
      extraSquint = 0.22;
      break;
    case 'shocked':
    case 'scared':
      smile = 0;
      browUp = 0.9;
      surprise = 0.88;
      break;
    case 'sleepy':
      smile = 0.05;
      extraSquint = 0.68;
      break;
    default:
      break;
  }

  return { smile, frown, browUp, browDown, happy, sad, angry, surprise, extraSquint };
}

export interface GlbReactionPose {
  headX: number;
  headY: number;
  headZ: number;
  bodyX: number;
  bodyY: number;
  bodyZ: number;
  bodyPosY: number;
  wingFlapAdd: number;
  wingSpeed: number;
  jawBonus: number;
  tailSpeed: number;
  tailAmp: number;
  tailPitch: number;
}

/**
 * Computes unmistakable full-body skeletal reaction choreography for GLB models
 * (especially birds/animals without facial morph targets) across all 10 reactions.
 */
export function computeGlbReactionPose(
  reaction: ReactionType | undefined,
  t: number,
  energy: number,
  shockRecoil: number
): GlbReactionPose {
  let headX = 0;
  let headY = 0;
  let headZ = 0;
  let bodyX = 0;
  let bodyY = 0;
  let bodyZ = 0;
  let bodyPosY = 0;
  let wingFlapAdd = 0;
  let wingSpeed = 2.2;
  let jawBonus = 0;
  let tailSpeed = 2.1;
  let tailAmp = 0.06;
  let tailPitch = 0;

  switch (reaction) {
    case 'funny': {
      const bob = Math.sin(t * 7.6);
      headX = -0.06 + bob * 0.1;
      headY = Math.sin(t * 3.8) * 0.18;
      headZ = Math.cos(t * 5.2) * 0.14;
      bodyY = Math.sin(t * 3.8) * 0.08;
      bodyZ = bob * 0.06;
      bodyPosY = Math.abs(bob) * (0.04 + energy * 0.03);
      wingFlapAdd = 0.12 + Math.abs(bob) * 0.18;
      wingSpeed = 8.5;
      jawBonus = 0.16 + Math.abs(bob) * 0.08;
      tailSpeed = 7.2;
      tailAmp = 0.24;
      tailPitch = 0.08;
      break;
    }
    case 'laughing': {
      const laugh = Math.sin(t * 11.5);
      headX = -0.22 + laugh * 0.16;
      headY = Math.sin(t * 3.2) * 0.14;
      headZ = Math.cos(t * 4.6) * 0.11;
      bodyX = -0.1 + laugh * 0.05;
      bodyZ = Math.sin(t * 4.0) * 0.07;
      bodyPosY = Math.abs(laugh) * (0.075 + energy * 0.045);
      wingFlapAdd = 0.24 + Math.abs(laugh) * 0.28;
      wingSpeed = 11.5;
      jawBonus = 0.28 + Math.abs(laugh) * 0.12;
      tailSpeed = 9.0;
      tailAmp = 0.34;
      tailPitch = 0.12;
      break;
    }
    case 'party': {
      const groove = Math.sin(t * 7.4);
      headX = Math.abs(groove) * 0.12 - 0.04;
      headY = Math.sin(t * 3.7) * 0.24;
      headZ = groove * 0.18;
      bodyY = Math.sin(t * 3.7) * 0.16;
      bodyZ = groove * 0.12;
      bodyPosY = Math.abs(groove) * (0.085 + energy * 0.05);
      wingFlapAdd = 0.28 + Math.abs(groove) * 0.34;
      wingSpeed = 9.8;
      jawBonus = 0.22;
      tailSpeed = 10.5;
      tailAmp = 0.38;
      tailPitch = 0.14;
      break;
    }
    case 'love': {
      headX = -0.05 + Math.sin(t * 1.8) * 0.05;
      headY = Math.sin(t * 1.2) * 0.14;
      headZ = 0.16 + Math.sin(t * 1.6) * 0.09;
      bodyZ = Math.sin(t * 1.4) * 0.06;
      bodyPosY = Math.sin(t * 2.4) * 0.02;
      wingFlapAdd = 0.06 + Math.abs(Math.sin(t * 2.4)) * 0.08;
      wingSpeed = 3.2;
      jawBonus = 0.06;
      tailSpeed = 4.6;
      tailAmp = 0.26;
      tailPitch = 0.06;
      break;
    }
    case 'sad': {
      headX = 0.24 + Math.sin(t * 1.2) * 0.04;
      headY = Math.sin(t * 0.7) * 0.08;
      headZ = -0.1 + Math.sin(t * 0.9) * 0.04;
      bodyX = 0.1;
      bodyPosY = -0.03 + Math.sin(t * 1.4) * 0.012;
      wingFlapAdd = -0.04;
      wingSpeed = 1.2;
      jawBonus = 0.04;
      tailSpeed = 0.9;
      tailAmp = 0.03;
      tailPitch = -0.18;
      break;
    }
    case 'crying': {
      const sob = Math.sin(t * 11.2);
      headX = 0.28 + sob * 0.07;
      headY = Math.sin(t * 2.2) * 0.12;
      headZ = -0.12 + sob * 0.05;
      bodyX = 0.13 + Math.abs(sob) * 0.03;
      bodyZ = sob * 0.04;
      bodyPosY = -0.03 + Math.abs(sob) * 0.025;
      wingFlapAdd = 0.04;
      wingSpeed = 5.5;
      jawBonus = 0.24 + Math.abs(sob) * 0.12;
      tailSpeed = 1.4;
      tailAmp = 0.04;
      tailPitch = -0.22;
      break;
    }
    case 'angry': {
      const jab = Math.sin(t * 8.6);
      headX = 0.16 + Math.abs(jab) * 0.12;
      headY = Math.sin(t * 2.8) * 0.12;
      headZ = Math.sin(t * 12) * 0.06;
      bodyX = 0.16 + energy * 0.06;
      bodyPosY = Math.abs(jab) * 0.035;
      wingFlapAdd = 0.34 + Math.abs(jab) * 0.16;
      wingSpeed = 10.5;
      jawBonus = 0.26 + Math.abs(jab) * 0.1;
      tailSpeed = 8.4;
      tailAmp = 0.3;
      tailPitch = 0.22;
      break;
    }
    case 'shocked': {
      const jit = Math.sin(t * 22) * (0.02 + shockRecoil * 0.035);
      headX = -0.22 - shockRecoil * 0.18;
      headY = jit;
      headZ = Math.sin(t * 4.5) * 0.06 + jit;
      bodyX = -0.12 - shockRecoil * 0.1;
      bodyPosY = 0.04 + shockRecoil * 0.14;
      wingFlapAdd = 0.56 + shockRecoil * 0.24;
      wingSpeed = 14.0;
      jawBonus = 0.36 + shockRecoil * 0.12;
      tailSpeed = 12.0;
      tailAmp = 0.12;
      tailPitch = 0.26;
      break;
    }
    case 'scared': {
      const shiver = Math.sin(t * 28) * 0.045;
      headX = 0.08;
      headY = Math.sin(t * 6.8) * 0.2;
      headZ = shiver;
      bodyX = 0.12;
      bodyZ = shiver * 0.85;
      bodyPosY = -0.02 + Math.abs(shiver) * 0.5;
      wingFlapAdd = 0.08 + Math.abs(shiver) * 1.4;
      wingSpeed = 16.0;
      jawBonus = 0.18 + Math.abs(shiver) * 1.2;
      tailSpeed = 14.0;
      tailAmp = 0.08;
      tailPitch = -0.12;
      break;
    }
    case 'sleepy': {
      const nod = Math.sin(t * 1.15);
      headX = 0.24 + nod * 0.15;
      headY = Math.sin(t * 0.5) * 0.07;
      headZ = 0.14 + Math.cos(t * 0.85) * 0.07;
      bodyX = 0.08 + nod * 0.03;
      bodyZ = Math.sin(t * 0.85) * 0.035;
      bodyPosY = -0.035;
      wingFlapAdd = -0.03;
      wingSpeed = 1.0;
      jawBonus = 0.05 + Math.max(0, nod) * 0.1;
      tailSpeed = 0.7;
      tailAmp = 0.025;
      tailPitch = -0.14;
      break;
    }
    default:
      break;
  }

  return {
    headX,
    headY,
    headZ,
    bodyX,
    bodyY,
    bodyZ,
    bodyPosY,
    wingFlapAdd,
    wingSpeed,
    jawBonus,
    tailSpeed,
    tailAmp,
    tailPitch,
  };
}

/**
 * Loads an external GLB/GLTF 3D character model and binds ReadyPlayerMe / ARKit /
 * Oculus viseme blendshapes, facial expressions, blinking, eye tracking, and skeletal
 * full-body actions to TALK3D's real-time animation & lip-sync engine.
 */
export async function loadCustomGlbCharacter(url: string): Promise<TalkingRigHandle> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = 'CustomGlbCharacter';
  const model = gltf.scene;

  // Auto-normalize scale & center on ground plane (y = 0)
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 2.02 / maxDim;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.add(model);
  root.updateMatrixWorld(true);

  const disposables: Array<{ dispose: () => void }> = [];
  const stoolProp = createStudioStool(root, disposables, '#38BDF8', 0.34);

  const morphMeshes: THREE.Mesh[] = [];
  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std && 'map' in std && std.map) {
          std.map.anisotropy = Math.max(std.map.anisotropy || 1, 4);
        }
        if (std && 'envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
          std.envMapIntensity = Math.min(std.envMapIntensity, 0.9);
        }
      }
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        morphMeshes.push(mesh);
      }
    }
  });

  // Discover Humanoid / Bip01 / Quadruped / Bird Skeleton Bones after world matrix update
  const hasVisemeAaMorph = morphMeshes.some(
    (m) =>
      m.morphTargetDictionary &&
      (typeof m.morphTargetDictionary.viseme_aa === 'number' ||
        typeof m.morphTargetDictionary.viseme_AA === 'number' ||
        typeof m.morphTargetDictionary.aa === 'number' ||
        typeof m.morphTargetDictionary.A === 'number')
  );
  const hasJawMorph =
    hasVisemeAaMorph ||
    morphMeshes.some(
      (m) =>
        m.morphTargetDictionary &&
        (typeof m.morphTargetDictionary.jawOpen === 'number' ||
          typeof m.morphTargetDictionary.mouthOpen === 'number')
    );

  root.updateMatrixWorld(true);
  const bones = resolveGlbBones(model);
  const rigInfo = classifyGlbRig(model, bones);
  const { rigKind, isQuadruped, isBird, isBipedAnimal, isBirdOrAnimal, isHorizontalTpose, armSideSign, restDropZ, hasWaggingTail } = rigInfo;
  const jawCal = calibrateJawRig(model, bones.jaw, rigKind, hasJawMorph);
  const jawIsBottomLipParent = Boolean(
    bones.jaw && bones.bottomLip && bones.bottomLip.node.parent === bones.jaw.node
  );

  const invModelScale = 1 / Math.max(0.25, scale);
  const headRestWorldPos = new THREE.Vector3();
  const headRestWorldQuat = new THREE.Quaternion();
  const headAnchorParent = (bones.head?.node as THREE.Object3D) ?? model;
  headAnchorParent.getWorldPosition(headRestWorldPos);
  headAnchorParent.getWorldQuaternion(headRestWorldQuat);

  // World-aligned, upright head anchor (cancels Bip01/Mixamo/Blender head bone axis twist!)
  // Inside this group: +X is left/right, +Y is UP, +Z is FORWARD, 1 unit = 1 meter in stage space.
  const headPropAnchor = new THREE.Group();
  headPropAnchor.name = 'GlbHeadPropAnchor';
  headPropAnchor.quaternion.copy(headRestWorldQuat).invert();
  headPropAnchor.scale.setScalar(invModelScale);
  headAnchorParent.add(headPropAnchor);

  // Auto-measure eye midpoint, inter-eye distance & crown height from actual GLB bones
  let eyeY = isBipedAnimal ? 0.12 : isBirdOrAnimal ? 0.08 : 0.1;
  let eyeZ = isBipedAnimal ? 0.15 : isBirdOrAnimal ? 0.16 : 0.12;
  let headPropScale = isBipedAnimal ? 0.56 : isBirdOrAnimal ? 0.34 : 0.42;
  let faceScale = 1.0;

  if (bones.leftEye && bones.rightEye) {
    const lEyeW = new THREE.Vector3();
    const rEyeW = new THREE.Vector3();
    bones.leftEye.node.getWorldPosition(lEyeW);
    bones.rightEye.node.getWorldPosition(rEyeW);
    const rawInterEyeDist = lEyeW.distanceTo(rEyeW);
    // Ignore coincident center-pivot helper bones (e.g. cow_Xtra_Eye_L / cow_Xtra_Eye_R)
    if (rawInterEyeDist > 0.015) {
      const interEyeDist = Math.max(0.03, rawInterEyeDist);
      const midEye = lEyeW.add(rEyeW).multiplyScalar(0.5);
      eyeY = midEye.y - headRestWorldPos.y;
      eyeZ = midEye.z - headRestWorldPos.z + interEyeDist * 0.42;
      headPropScale = THREE.MathUtils.clamp((interEyeDist / 0.32) * 1.48, 0.24, 0.62);
      faceScale = THREE.MathUtils.clamp((interEyeDist * invModelScale) / 0.06, 0.55, 2.6);
    }
  } else if (bones.jaw && isBirdOrAnimal) {
    const jawW = new THREE.Vector3();
    bones.jaw.node.getWorldPosition(jawW);
    const deltaY = jawW.y - headRestWorldPos.y;
    const deltaZ = jawW.z - headRestWorldPos.z;
    eyeY = Math.max(0.04, deltaY + 0.09);
    eyeZ = Math.max(0.11, deltaZ * 0.85);
    headPropScale = 0.36;
  }
  const crownY = isBipedAnimal ? eyeY + 0.085 : eyeY + headPropScale * 0.34;

  // World-aligned, upright right-hand palm anchor so ALL 12 hand-held tools sit cleanly in the palm
  const hasHumanRightHand =
    (rigKind === 'human' || rigKind === 'bipedAnimal') &&
    Boolean(bones.rightHand?.node ?? bones.rightForearm?.node);
  let rightHandPropAnchor: THREE.Group | null = null;
  const handRestWorldQuatInv = new THREE.Quaternion();
  const handBoneNode = hasHumanRightHand ? (bones.rightHand?.node ?? bones.rightForearm?.node ?? null) : null;

  if (handBoneNode) {
    const hPos = new THREE.Vector3();
    const hQuat = new THREE.Quaternion();
    handBoneNode.getWorldPosition(hPos);
    handBoneNode.getWorldQuaternion(hQuat);
    handRestWorldQuatInv.copy(hQuat).invert();

    rightHandPropAnchor = new THREE.Group();
    rightHandPropAnchor.name = 'GlbRightHandPropAnchor';
    // Shift anchor to actual palm center (midpoint between wrist and middle finger)
    if (bones.rightFinger) {
      const fPos = new THREE.Vector3();
      bones.rightFinger.node.getWorldPosition(fPos);
      const palmWorld = hPos.clone().lerp(fPos, 0.55);
      handBoneNode.worldToLocal(palmWorld);
      rightHandPropAnchor.position.copy(palmWorld);
    }
    rightHandPropAnchor.quaternion.copy(handRestWorldQuatInv);
    rightHandPropAnchor.scale.setScalar(invModelScale);
    handBoneNode.add(rightHandPropAnchor);
  }

  const propRig = createCharacterProps({
    headPivot: headPropAnchor,
    bodyPivot: root,
    rightHandPivot: rightHandPropAnchor,
    leftHandPivot: null,
    isAnimal: isBirdOrAnimal,
    handScale: hasHumanRightHand ? 0.82 : 0.72,
    headScale: headPropScale,
    eyeY,
    eyeZ,
    crownY,
  });

  const mixer = new THREE.AnimationMixer(model);

  // Anchor universal 3D reaction VFX in root-space (1:1 meters) so scaled GLB models
  // (like the 4.68x scaled chicken) display crisp, upright, properly sized hearts/tears/steam/stars!
  const vfxAnchor = new THREE.Group();
  vfxAnchor.name = 'GlbReactionVfxAnchor';
  root.add(vfxAnchor);
  const reactionVfx = createUniversalReactionVfx(vfxAnchor, disposables, {
    eyeOffsetX: isBirdOrAnimal ? 0.14 : 0.08,
    eyeY: isBirdOrAnimal ? 0.04 : eyeY,
    faceZ: isBirdOrAnimal ? 0.24 : eyeZ + 0.08,
    orbitRadius: isBirdOrAnimal ? 0.56 : 0.44,
    veinPos: isBirdOrAnimal ? [0.22, 0.26, 0.22] : [0.16, eyeY + 0.12, 0.18],
  });

  const dummyHead = morphMeshes[0] ?? new THREE.Mesh();
  const actionSmoother = createActionSmoother();
  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };
  const smoothedRx: GlbReactionPose = {
    headX: 0,
    headY: 0,
    headZ: 0,
    bodyX: 0,
    bodyY: 0,
    bodyZ: 0,
    bodyPosY: 0,
    wingFlapAdd: 0,
    wingSpeed: 2.2,
    jawBonus: 0,
    tailSpeed: 2.1,
    tailAmp: 0.06,
    tailPitch: 0,
  };
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpParentQuat = new THREE.Quaternion();
  const tmpLocalDelta = new THREE.Quaternion();
  const tmpHipOffset = new THREE.Vector3();
  const tmpPosOffset = new THREE.Vector3();
  const tmpHeadWorldPos = new THREE.Vector3();
  const tmpHandWorldQuat = new THREE.Quaternion();
  const tmpParentWorldQuat = new THREE.Quaternion();

  const hasFacialBones = Boolean(
    bones.bottomLip ||
      bones.upperLip ||
      bones.leftMouthCorner ||
      bones.rightMouthCorner ||
      bones.leftEyeBlinkTop ||
      bones.rightEyeBlinkTop ||
      bones.leftInnerBrow ||
      bones.rightInnerBrow
  );

  // Applies rotation cleanly in character root-space (+X left, +Y up, +Z forward)
  // so GLB models from Blender/Mixamo/Bip01 always bend knees, arms, jaw, and spine correctly!
  const applyBoneAdditiveRot = (rec: BoneRecord | null, rx: number, ry: number, rz: number) => {
    if (!rec) return;
    tmpEuler.set(rx, ry, rz, 'XYZ');
    tmpQuat.setFromEuler(tmpEuler);
    tmpParentQuat.copy(rec.restParentWorldQuatInv).invert();
    tmpLocalDelta
      .copy(rec.restParentWorldQuatInv)
      .multiply(tmpQuat)
      .multiply(tmpParentQuat);
    rec.node.quaternion.copy(tmpLocalDelta).multiply(rec.restQuat);
  };

  // Applies translational offset cleanly in character root-space (+X left, +Y up, +Z forward)
  // so lip, eyelid, and eyebrow bones move accurately on any Z-up/Y-up/Bip01 skeleton.
  const applyBoneAdditivePos = (rec: BoneRecord | null, dx: number, dy: number, dz: number) => {
    if (!rec) return;
    tmpPosOffset.set(dx, dy, dz).applyQuaternion(rec.restParentWorldQuatInv);
    rec.node.position.copy(rec.restPos).add(tmpPosOffset);
  };

  let smoothedEnergy = 0;
  let prevReaction: ReactionType | undefined;
  let shockRecoil = 0;
  let smoothedSmile = 0;
  let smoothedBlink = 0;
  let smoothedBrowAngry = 0;
  let smoothedBrowSad = 0;
  let smoothedBrowUp = 0;

  const HAND_HOLD_POSES: Record<
    string,
    { rArmX: number; rArmZ: number; rElbowX: number; lArmX?: number; lArmZ?: number; lElbowX?: number }
  > = {
    'news-mic': { rArmX: -0.78, rArmZ: 0.24, rElbowX: -1.12 },
    'chai-cup': { rArmX: -0.62, rArmZ: 0.22, rElbowX: -0.96 },
    'spade-fawda': { rArmX: -0.58, rArmZ: 0.26, rElbowX: -0.55 },
    'sickle-hasia': { rArmX: -0.64, rArmZ: 0.24, rElbowX: -0.78 },
    'wood-axe': { rArmX: -0.62, rArmZ: 0.22, rElbowX: -0.72 },
    hammer: { rArmX: -0.68, rArmZ: 0.2, rElbowX: -0.82 },
    'broom-jhadu': { rArmX: -0.52, rArmZ: 0.28, rElbowX: -0.64 },
    'cooking-ladle': { rArmX: -0.65, rArmZ: 0.2, rElbowX: -0.85 },
    'cricket-bat': { rArmX: -0.54, rArmZ: 0.26, rElbowX: -0.58 },
    'walking-stick': { rArmX: -0.34, rArmZ: 0.36, rElbowX: -0.38 },
    'doctor-kit': { rArmX: -0.1, rArmZ: 0.44, rElbowX: -0.14 },
    'wrench-pana': { rArmX: -0.64, rArmZ: 0.22, rElbowX: -0.82 },
  };

  function update(state: TalkingAnimationState, rawDt: number) {
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
    const t = state.timeSec;
    const active = state.isSpeaking;
    const targetEnergy = active ? THREE.MathUtils.clamp(state.energy, 0, 1) : 0;
    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, targetEnergy, 18, dt);

    mixer.update(dt);

    const srcVisemes = active ? state.visemes : ZERO_VISEMES;
    const visemeLambda = active ? 34 : 20;
    (Object.keys(smoothedVisemes) as Array<keyof VisemeWeights>).forEach((k) => {
      smoothedVisemes[k] = THREE.MathUtils.damp(smoothedVisemes[k], srcVisemes[k] ?? 0, visemeLambda, dt);
    });

    const bilabialSeal = THREE.MathUtils.clamp(smoothedVisemes.MBP * 1.2, 0, 1);
    const rawOpen = THREE.MathUtils.clamp(
      smoothedVisemes.AA * 1.0 +
        smoothedVisemes.OH * 0.72 +
        smoothedVisemes.IH * 0.52 +
        smoothedVisemes.EE * 0.38 +
        smoothedVisemes.OU * 0.28,
      0,
      1.0
    );
    // Modulate mouth opening directly by speech energy so whispers stay small, loud syllables open cleanly, and pauses close fully!
    const energyGate = active ? THREE.MathUtils.clamp(0.28 + smoothedEnergy * 0.88, 0, 1.05) : 0;
    const jawVal = active
      ? THREE.MathUtils.clamp(rawOpen * (1 - bilabialSeal * 0.94) * energyGate, 0, 0.92)
      : 0;

    // 1. Drive Lip-Sync Viseme Blendshapes (for RPM / ARKit / Ara 3D Gen GLBs with morph targets)
    for (const mesh of morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (!dict || !influences) continue;

      (Object.keys(VISEME_MORPH_ALIASES) as VisemeName[]).forEach((vKey) => {
        if (vKey === 'rest') return;
        const targetVal = active ? THREE.MathUtils.clamp(smoothedVisemes[vKey] * (vKey === 'MBP' ? 1.0 : energyGate), 0, 0.95) : 0;
        for (const alias of VISEME_MORPH_ALIASES[vKey]) {
          const idx = dict[alias];
          if (typeof idx === 'number') {
            influences[idx] = THREE.MathUtils.damp(influences[idx], targetVal, 26, dt);
          }
        }
      });
    }

    // Prevent viseme_aa + jawOpen double-stacking on ARKit/Oculus rigs while keeping full jaw opening when viseme_aa is absent
    const jawMorphTarget = hasVisemeAaMorph ? jawVal * 0.32 : jawVal * 0.85;
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.jawOpen, jawMorphTarget, 28, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.mouthClose, bilabialSeal, 28, dt);

    // 2. Drive Facial Reactions & Automatic Blinking & Eye Saccades
    const rxW = computeReactionWeights(state.reaction, smoothedEnergy, t);
    const blinkCycle = t % 3.5;
    const blinkWave =
      blinkCycle > 3.34 ? Math.sin(((blinkCycle - 3.34) / 0.16) * Math.PI) : 0;
    const blinkAmt = Math.min(1, Math.max(blinkWave, rxW.extraSquint));

    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.blinkL, blinkAmt, 30, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.blinkR, blinkAmt, 30, dt);
    const smileDuringSpeech = active ? rxW.smile * THREE.MathUtils.clamp(0.55 - jawVal * 0.35, 0.15, 0.55) : rxW.smile;
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.smile, smileDuringSpeech, 12, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.frown, rxW.frown, 12, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.browUp, rxW.browUp, 14, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.browDownL, rxW.browDown, 14, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.browDownR, rxW.browDown, 14, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.happy, rxW.happy, 12, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.sad, rxW.sad, 12, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.angry, rxW.angry, 12, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.surprise, rxW.surprise, 12, dt);

    const gazeX = Math.sin(t * 0.85) * 0.08 + (state.lookAtYaw ?? 0) * 0.25;
    const gazeY = Math.cos(t * 0.65) * 0.04;
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.lookIn, Math.max(0, gazeX), 14, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.lookOut, Math.max(0, -gazeX), 14, dt);
    applyBoneAdditiveRot(bones.leftEye, -gazeY, gazeX, 0);
    applyBoneAdditiveRot(bones.rightEye, -gazeY, gazeX, 0);

    // Compute smooth full-body reaction choreography + shock recoil spike
    const activeReaction: ReactionType = state.reaction ?? 'funny';
    if (activeReaction === 'shocked' && prevReaction !== 'shocked') {
      shockRecoil = 1.0;
    }
    prevReaction = activeReaction;
    shockRecoil = THREE.MathUtils.damp(shockRecoil, 0, 5.2, dt);

    const targetRx = computeGlbReactionPose(state.reaction, t, smoothedEnergy, shockRecoil);
    const rxLambda = activeReaction === 'shocked' || activeReaction === 'scared' ? 18 : 11;
    smoothedRx.headX = THREE.MathUtils.damp(smoothedRx.headX, targetRx.headX, rxLambda, dt);
    smoothedRx.headY = THREE.MathUtils.damp(smoothedRx.headY, targetRx.headY, rxLambda, dt);
    smoothedRx.headZ = THREE.MathUtils.damp(smoothedRx.headZ, targetRx.headZ, rxLambda, dt);
    smoothedRx.bodyX = THREE.MathUtils.damp(smoothedRx.bodyX, targetRx.bodyX, rxLambda, dt);
    smoothedRx.bodyY = THREE.MathUtils.damp(smoothedRx.bodyY, targetRx.bodyY, rxLambda, dt);
    smoothedRx.bodyZ = THREE.MathUtils.damp(smoothedRx.bodyZ, targetRx.bodyZ, rxLambda, dt);
    smoothedRx.bodyPosY = THREE.MathUtils.damp(smoothedRx.bodyPosY, targetRx.bodyPosY, rxLambda, dt);
    smoothedRx.wingFlapAdd = THREE.MathUtils.damp(smoothedRx.wingFlapAdd, targetRx.wingFlapAdd, rxLambda, dt);
    smoothedRx.wingSpeed = targetRx.wingSpeed;
    smoothedRx.jawBonus = THREE.MathUtils.damp(smoothedRx.jawBonus, targetRx.jawBonus, 14, dt);
    smoothedRx.tailSpeed = targetRx.tailSpeed;
    smoothedRx.tailAmp = THREE.MathUtils.damp(smoothedRx.tailAmp, targetRx.tailAmp, rxLambda, dt);
    smoothedRx.tailPitch = THREE.MathUtils.damp(smoothedRx.tailPitch, targetRx.tailPitch, rxLambda, dt);

    // 3. Drive Jaw / Beak Bone + Full Bip01 Facial Bones (lips, eyelids, eyebrows, corners)
    // Keep mouth closed cleanly at rest during normal reactions (e.g. default "funny");
    // only allow subtle reactive jaw motion on shocked / laughing bursts when silent.
    const idleRxJaw =
      !active && activeReaction === 'shocked'
        ? 0.22
        : !active && activeReaction === 'laughing'
          ? Math.max(0, Math.sin(t * 11.2)) * 0.28
          : 0;
    const finalJawAngle = (active ? jawVal : idleRxJaw) * jawCal.jawScale * jawCal.openSign;
    applyBoneAdditiveRot(bones.jaw, finalJawAngle, 0, 0);

    if (hasFacialBones) {
      smoothedSmile = THREE.MathUtils.damp(smoothedSmile, rxW.smile - rxW.frown, 11, dt);
      smoothedBlink = THREE.MathUtils.damp(smoothedBlink, blinkAmt, 28, dt);
      smoothedBrowAngry = THREE.MathUtils.damp(smoothedBrowAngry, rxW.angry, 12, dt);
      smoothedBrowSad = THREE.MathUtils.damp(smoothedBrowSad, rxW.sad, 12, dt);
      smoothedBrowUp = THREE.MathUtils.damp(smoothedBrowUp, rxW.browUp, 14, dt);

      const fs = faceScale;
      const spreadX =
        (smoothedVisemes.EE * 0.008 + smoothedVisemes.IH * 0.003 - smoothedVisemes.OU * 0.0075 - smoothedVisemes.OH * 0.004) * fs;
      const puckerZ = (smoothedVisemes.OU * 0.0075 + smoothedVisemes.OH * 0.005) * fs;
      // Avoid double-dropping lower lip when Bip01_MBottomLip is already parented under Bip01_MJaw
      const lipDropFactor = jawIsBottomLipParent ? 0.0025 : 0.01;
      const bottomLipY =
        (-jawVal * lipDropFactor + bilabialSeal * 0.0055 + smoothedVisemes.FV * 0.0042) * fs;
      const upperLipY =
        (smoothedVisemes.AA * 0.0036 + smoothedVisemes.OH * 0.0026 + smoothedVisemes.FV * 0.0022 - bilabialSeal * 0.0038) * fs;
      const cornerY = (smoothedSmile * 0.005 - jawVal * 0.0018) * fs;
      const cornerOutX = Math.max(-0.008 * fs, Math.min(0.01 * fs, spreadX + Math.max(0, smoothedSmile) * 0.004 * fs));

      applyBoneAdditivePos(bones.bottomLip, 0, bottomLipY, puckerZ);
      applyBoneAdditivePos(bones.leftMouthBottom, 0, bottomLipY * 0.8, puckerZ * 0.7);
      applyBoneAdditivePos(bones.rightMouthBottom, 0, bottomLipY * 0.8, puckerZ * 0.7);
      applyBoneAdditivePos(bones.upperLip, 0, upperLipY, puckerZ);
      applyBoneAdditivePos(bones.leftUpperLip, 0, upperLipY * 0.8, puckerZ * 0.7);
      applyBoneAdditivePos(bones.rightUpperLip, 0, upperLipY * 0.8, puckerZ * 0.7);
      applyBoneAdditivePos(bones.leftMouthCorner, cornerOutX, cornerY, puckerZ * 0.45);
      applyBoneAdditivePos(bones.rightMouthCorner, -cornerOutX, cornerY, puckerZ * 0.45);
      applyBoneAdditivePos(bones.tongue, 0, -jawVal * (jawIsBottomLipParent ? 0.002 : 0.005) * fs, smoothedVisemes.AA * 0.0035 * fs);

      // Eyelids (smooth automatic blinking + reaction squint)
      const lidTopY = -smoothedBlink * 0.0115 * fs;
      const lidBotY = smoothedBlink * 0.0035 * fs;
      const lidFwdZ = smoothedBlink * 0.0022 * fs;
      applyBoneAdditivePos(bones.leftEyeBlinkTop, 0, lidTopY, lidFwdZ);
      applyBoneAdditivePos(bones.rightEyeBlinkTop, 0, lidTopY, lidFwdZ);
      applyBoneAdditivePos(bones.leftEyeBlinkBottom, 0, lidBotY, lidFwdZ * 0.5);
      applyBoneAdditivePos(bones.rightEyeBlinkBottom, 0, lidBotY, lidFwdZ * 0.5);

      // Eyebrows (angry furrow, sad tilt, surprised lift)
      const innerBrowY = (smoothedBrowUp * 0.009 + smoothedBrowSad * 0.0065 - smoothedBrowAngry * 0.0095) * fs;
      const outerBrowY = (smoothedBrowUp * 0.007 - smoothedBrowSad * 0.0055 - smoothedBrowAngry * 0.0035) * fs;
      const midBrowY = (smoothedBrowUp * 0.0085 - smoothedBrowAngry * 0.01) * fs;
      const browInX = smoothedBrowAngry * 0.003 * fs;
      applyBoneAdditivePos(bones.leftInnerBrow, -browInX, innerBrowY, 0);
      applyBoneAdditivePos(bones.rightInnerBrow, browInX, innerBrowY, 0);
      applyBoneAdditivePos(bones.midBrow, 0, midBrowY, 0);
      applyBoneAdditivePos(bones.leftOuterBrow, 0, outerBrowY, 0);
      applyBoneAdditivePos(bones.rightOuterBrow, 0, outerBrowY, 0);
    }

    // 4. Drive Full-Body Skeletal Locomotion & Gestures
    const activeAction: ActionType = state.action ?? 'stand';
    const activeProp = state.prop ?? 'none';
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: isBirdOrAnimal || (state.hideStool ?? hasCustomSeatFurniture(state.backgroundId)),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    const hasCustomMotion = Boolean(state.customPoseOverride);
    const rxBlend = hasCustomMotion ? 0.2 : 1.0;
    const rxBodyYScale = isBirdOrAnimal ? 0.9 : 0.45;

    if (bones.hips) {
      // Transform root-space (+Y up, +Z forward) body offset into hips parent local space
      // so Z-up/Bip01 skeletons bounce vertically instead of shifting sideways.
      const totalBodyY = ap.bodyY + smoothedRx.bodyPosY * rxBlend * rxBodyYScale;
      tmpHipOffset
        .set(0, totalBodyY * invModelScale, ap.bodyZ * invModelScale)
        .applyQuaternion(bones.hips.restParentWorldQuatInv);
      bones.hips.node.position.copy(bones.hips.restPos).add(tmpHipOffset);
      applyBoneAdditiveRot(
        bones.hips,
        ap.bodyRotX + smoothedRx.bodyX * rxBlend * (isQuadruped ? 0.5 : 0.75),
        ap.bodyRotY + smoothedRx.bodyY * rxBlend * (isQuadruped ? 0.4 : 0.75),
        ap.bodyRotZ + smoothedRx.bodyZ * rxBlend * (isQuadruped ? 0.35 : 0.7)
      );
    }

    const headTalkPitch = active ? Math.sin(t * 5.2) * smoothedEnergy * (hasCustomMotion ? 0.045 : 0.08) : 0;
    const headIdleYaw = hasCustomMotion ? (state.lookAtYaw ?? 0) : Math.sin(t * 1.1) * 0.07 + (state.lookAtYaw ?? 0);
    const headTiltZ = hasCustomMotion ? 0 : Math.sin(t * 1.4) * 0.025;

    // Gentle spine & chest counter-motion brings walk/run/dance/reactions to life on humans & biped animals
    if (!isQuadruped && !isBird) {
      applyBoneAdditiveRot(
        bones.spine,
        smoothedRx.bodyX * 0.28 * rxBlend + headTalkPitch * 0.14,
        -ap.bodyRotY * 0.32 + smoothedRx.bodyY * 0.2 * rxBlend,
        smoothedRx.bodyZ * 0.25 * rxBlend
      );
      applyBoneAdditiveRot(
        bones.chest,
        smoothedRx.bodyX * 0.22 * rxBlend + headTalkPitch * 0.12,
        -ap.bodyRotY * 0.22 + headIdleYaw * 0.12,
        -smoothedRx.bodyZ * 0.16 * rxBlend
      );
    }

    if ((isBird || isQuadruped) && bones.neck) {
      applyBoneAdditiveRot(
        bones.neck,
        headTalkPitch * 0.45 + smoothedRx.headX * 0.42 * rxBlend + (active ? smoothedEnergy * 0.05 : Math.sin(t * 1.8) * 0.02),
        headIdleYaw * 0.28 + smoothedRx.headY * 0.35 * rxBlend,
        smoothedRx.headZ * 0.3 * rxBlend
      );
    }
    if ((isBird || isQuadruped) && bones.neck2) {
      applyBoneAdditiveRot(
        bones.neck2,
        headTalkPitch * 0.3 + smoothedRx.headX * 0.3 * rxBlend,
        headIdleYaw * 0.2 + smoothedRx.headY * 0.25 * rxBlend,
        smoothedRx.headZ * 0.22 * rxBlend
      );
    }

    applyBoneAdditiveRot(
      bones.head,
      ap.headAddX + headTalkPitch + smoothedRx.headX * (isBirdOrAnimal ? 0.65 : 0.55) * rxBlend,
      ap.headAddY + headIdleYaw + smoothedRx.headY * (isBirdOrAnimal ? 0.65 : 0.55) * rxBlend,
      ap.headAddZ + headTiltZ + smoothedRx.headZ * (isBirdOrAnimal ? 0.65 : 0.55) * rxBlend
    );

    if (hasWaggingTail && bones.tail) {
      const tailFreq = active ? Math.max(smoothedRx.tailSpeed, 6.2) : smoothedRx.tailSpeed;
      const tailAmp = active ? Math.max(smoothedRx.tailAmp, 0.14 + smoothedEnergy * 0.14) : smoothedRx.tailAmp;
      const tailYaw = Math.sin(t * tailFreq) * tailAmp;
      const tailPitch = smoothedRx.tailPitch + Math.sin(t * 3.1) * 0.045 + (active ? smoothedEnergy * 0.08 : 0);
      applyBoneAdditiveRot(bones.tail, tailPitch, tailYaw, 0);
    }

    // Lively tall animal ears (e.g. Donkey EarL/EarR, Cow Ear_L/Ear_R, Fox EarL/EarR) react to voice & emotion!
    if (bones.leftEar || bones.rightEar) {
      const earDroop = activeReaction === 'sad' || activeReaction === 'crying' || activeReaction === 'sleepy' ? 0.3 : 0;
      const earPerk = activeReaction === 'shocked' || activeReaction === 'angry' ? -0.14 : 0;
      const earBounce = (active ? smoothedEnergy * 0.15 : 0.04) * Math.sin(t * (active ? 6.4 : 2.1));
      applyBoneAdditiveRot(bones.leftEar, earPerk + earDroop * 0.6 + earBounce * 0.5, 0, (-earDroop - earBounce) * armSideSign);
      applyBoneAdditiveRot(bones.rightEar, earPerk + earDroop * 0.6 - earBounce * 0.5, 0, (earDroop + earBounce) * armSideSign);
    }

    if (isQuadruped) {
      // Diagonal 4-legged locomotion for Cow, Bull, Camel, Deer (never flap front legs like wings!)
      if (activeAction === 'walk' || activeAction === 'run') {
        const isRun = activeAction === 'run';
        const qFreq = isRun ? 8.8 : 5.0;
        const amp = isRun ? 0.58 : 0.38;
        const qStride = Math.sin(t * qFreq) * amp;
        const qCos = Math.cos(t * qFreq);
        const fKneeBend = Math.max(0, -qCos) * (isRun ? 0.55 : 0.34);
        const rKneeBend = Math.max(0, qCos) * (isRun ? 0.55 : 0.34);

        // Front-left paired with Back-right; Front-right paired with Back-left
        applyBoneAdditiveRot(bones.leftArm, -qStride, 0, 0);
        applyBoneAdditiveRot(bones.rightArm, qStride, 0, 0);
        applyBoneAdditiveRot(bones.leftForearm, -fKneeBend, 0, 0);
        applyBoneAdditiveRot(bones.rightForearm, -rKneeBend, 0, 0);

        applyBoneAdditiveRot(bones.leftUpLeg, qStride, 0, 0);
        applyBoneAdditiveRot(bones.rightUpLeg, -qStride, 0, 0);
        applyBoneAdditiveRot(bones.leftLowLeg, rKneeBend, 0, 0);
        applyBoneAdditiveRot(bones.rightLowLeg, fKneeBend, 0, 0);
      } else if (activeAction === 'sit' || activeAction === 'lie-relax') {
        applyBoneAdditiveRot(bones.leftArm, -0.18, 0, 0);
        applyBoneAdditiveRot(bones.rightArm, -0.18, 0, 0);
        applyBoneAdditiveRot(bones.leftForearm, 0.25, 0, 0);
        applyBoneAdditiveRot(bones.rightForearm, 0.25, 0, 0);
        applyBoneAdditiveRot(bones.leftUpLeg, -0.62, 0, 0);
        applyBoneAdditiveRot(bones.rightUpLeg, -0.62, 0, 0);
        applyBoneAdditiveRot(bones.leftLowLeg, 0.72, 0, 0);
        applyBoneAdditiveRot(bones.rightLowLeg, 0.72, 0, 0);
      } else if (activeAction === 'jump') {
        const lift = Math.max(0, ap.bodyY * 2.1);
        applyBoneAdditiveRot(bones.leftArm, -0.45 * lift, 0, 0);
        applyBoneAdditiveRot(bones.rightArm, -0.45 * lift, 0, 0);
        applyBoneAdditiveRot(bones.leftForearm, -0.35 * lift, 0, 0);
        applyBoneAdditiveRot(bones.rightForearm, -0.35 * lift, 0, 0);
        applyBoneAdditiveRot(bones.leftUpLeg, 0.35 * lift, 0, 0);
        applyBoneAdditiveRot(bones.rightUpLeg, 0.35 * lift, 0, 0);
        applyBoneAdditiveRot(bones.leftLowLeg, 0.4 * lift, 0, 0);
        applyBoneAdditiveRot(bones.rightLowLeg, 0.4 * lift, 0, 0);
      } else if (activeAction === 'wave') {
        const w = Math.sin(t * 7.5) * 0.22;
        applyBoneAdditiveRot(bones.leftArm, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightArm, -0.65 + w * 0.5, 0, 0);
        applyBoneAdditiveRot(bones.leftForearm, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightForearm, -0.45 + w, 0, 0);
        applyBoneAdditiveRot(bones.leftUpLeg, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightUpLeg, 0, 0, 0);
        applyBoneAdditiveRot(bones.leftLowLeg, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightLowLeg, 0, 0, 0);
      } else {
        const breathe = Math.sin(t * 2.0) * 0.025;
        applyBoneAdditiveRot(bones.leftArm, breathe, 0, 0);
        applyBoneAdditiveRot(bones.rightArm, breathe, 0, 0);
        applyBoneAdditiveRot(bones.leftForearm, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightForearm, 0, 0, 0);
        applyBoneAdditiveRot(bones.leftUpLeg, -breathe * 0.5, 0, 0);
        applyBoneAdditiveRot(bones.rightUpLeg, -breathe * 0.5, 0, 0);
        applyBoneAdditiveRot(bones.leftLowLeg, 0, 0, 0);
        applyBoneAdditiveRot(bones.rightLowLeg, 0, 0, 0);
      }
    } else {
      applyBoneAdditiveRot(bones.leftUpLeg, ap.leftHipX, 0, 0);
      applyBoneAdditiveRot(bones.rightUpLeg, ap.rightHipX, 0, 0);
      applyBoneAdditiveRot(bones.leftLowLeg, ap.leftKneeX, 0, 0);
      applyBoneAdditiveRot(bones.rightLowLeg, ap.rightKneeX, 0, 0);

      if (isBird) {
        const energeticFlap =
          activeAction === 'jump' || activeAction === 'dance' || activeAction === 'wave' || activeAction === 'run';
        const flapSpeed = energeticFlap ? Math.max(12.0, smoothedRx.wingSpeed) : active ? Math.max(7.2, smoothedRx.wingSpeed) : smoothedRx.wingSpeed;
        const baseFlapAmp = energeticFlap
          ? 0.34
          : active
            ? 0.07 + smoothedEnergy * 0.16
            : 0.015;
        const flapAmp = Math.max(0, baseFlapAmp + Math.max(0, smoothedRx.wingFlapAdd) * 0.7 * rxBlend);
        const flap = Math.abs(Math.sin(t * flapSpeed)) * flapAmp;
        applyBoneAdditiveRot(bones.leftArm, 0, 0, flap * armSideSign);
        applyBoneAdditiveRot(bones.rightArm, 0, 0, -flap * armSideSign);
        applyBoneAdditiveRot(bones.leftForearm, 0, 0, flap * 0.3 * armSideSign);
        applyBoneAdditiveRot(bones.rightForearm, 0, 0, -flap * 0.3 * armSideSign);
      } else {
        const propPose = HAND_HOLD_POSES[activeProp];
        const idleArmWave = active ? smoothedEnergy * 0.16 * Math.sin(t * 4.2) : Math.sin(t * 1.4) * 0.025;
        const hasOverride = ap.armOverrideBlend > 0.05;

        // Universal arm-side-aware rest drop:
        // Works seamlessly for +X=Left (Bip01/Ara/Kavya/Donkey) AND mirrored -X=Left (talk3d_*_rigged/aarav)!
        const baseLArmX = -0.08 - idleArmWave;
        const baseLArmZ = -restDropZ * armSideSign;
        const baseLElbowX = active ? -0.26 - smoothedEnergy * 0.18 : -0.14;

        const baseRArmX = propPose ? propPose.rArmX + idleArmWave * 0.45 : -0.08 + idleArmWave;
        const baseRArmZ = propPose
          ? (restDropZ - propPose.rArmZ * 0.65) * armSideSign
          : restDropZ * armSideSign;
        const baseRElbowX = propPose ? propPose.rElbowX : active ? -0.24 - smoothedEnergy * 0.18 : -0.14;

        const b = ap.armOverrideBlend;
        const overrideLArmZ = (-restDropZ - ap.leftArmAddZ) * armSideSign;
        const overrideRArmZ = (restDropZ - ap.rightArmAddZ) * armSideSign;

        const lArmX = hasOverride ? THREE.MathUtils.lerp(baseLArmX, ap.leftArmAddX, b) : baseLArmX;
        const lArmZ = hasOverride ? THREE.MathUtils.lerp(baseLArmZ, overrideLArmZ, b) : baseLArmZ;
        const lElbowX = hasOverride ? THREE.MathUtils.lerp(baseLElbowX, ap.leftElbowAddX, b) : baseLElbowX;

        const rArmX = hasOverride ? THREE.MathUtils.lerp(baseRArmX, ap.rightArmAddX, b) : baseRArmX;
        const rArmZ = hasOverride ? THREE.MathUtils.lerp(baseRArmZ, overrideRArmZ, b) : baseRArmZ;
        const rElbowX = hasOverride ? THREE.MathUtils.lerp(baseRElbowX, ap.rightElbowAddX, b) : baseRElbowX;

        applyBoneAdditiveRot(bones.leftArm, lArmX, 0, lArmZ);
        applyBoneAdditiveRot(bones.rightArm, rArmX, 0, rArmZ);
        if (isHorizontalTpose) {
          // In horizontal T-pose rigs (arms along ±X), bending around local Y bends forearms forward (+Z) instead of twisting lengthwise around X.
          applyBoneAdditiveRot(bones.leftForearm, 0, lElbowX * armSideSign, 0);
          applyBoneAdditiveRot(bones.rightForearm, 0, -rElbowX * armSideSign, 0);
        } else {
          applyBoneAdditiveRot(bones.leftForearm, lElbowX, 0, 0);
          applyBoneAdditiveRot(bones.rightForearm, rElbowX, 0, 0);
        }
      }
    }

    // Keep hand-held prop upright in character root-space even while the arm raises/waves/talks!
    root.updateMatrixWorld(true);
    if (rightHandPropAnchor && handBoneNode && activeProp !== 'none') {
      handBoneNode.getWorldQuaternion(tmpParentWorldQuat);
      root.getWorldQuaternion(tmpHandWorldQuat);
      rightHandPropAnchor.quaternion.copy(tmpParentWorldQuat).invert().multiply(tmpHandWorldQuat);
    }

    // Track head position in root space for upright, properly-scaled universal 3D reaction VFX
    if (bones.head) {
      bones.head.node.getWorldPosition(tmpHeadWorldPos);
      root.worldToLocal(tmpHeadWorldPos);
      vfxAnchor.position.copy(tmpHeadWorldPos);
    } else {
      vfxAnchor.position.set(0, 1.55, 0);
    }
    reactionVfx.update(activeReaction, t, smoothedEnergy, shockRecoil);

    propRig.update(activeProp, t, smoothedEnergy);

    if (ap.stoolScale > 0.02) {
      stoolProp.visible = true;
      stoolProp.scale.setScalar(ap.stoolScale);
    } else {
      stoolProp.visible = false;
    }
  }

  function dispose() {
    mixer.stopAllAction();
    propRig.dispose();
    disposables.forEach((d) => d.dispose());
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      }
    });
  }

  return {
    root,
    mixer,
    headMorphMesh: dummyHead,
    update,
    dispose,
  };
}

export interface GlbThumbnailHandle {
  root: THREE.Group;
  dispose: () => void;
}

/**
 * Lightweight GLB loader strictly for static 3D card thumbnails.
 * Skips studio stool, props, reaction VFX, bone resolution, and AnimationMixer
 * so mobile browsers render thumbnails dramatically faster with minimal memory.
 */
export async function loadGlbModelForThumbnail(url: string): Promise<GlbThumbnailHandle> {
  await MeshoptDecoder.ready;
  const loader = new GLTFLoader();
  loader.setCrossOrigin('anonymous');
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url);

  const root = new THREE.Group();
  root.name = 'GlbThumbnailModel';
  const model = gltf.scene;

  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = 2.02 / maxDim;
  model.scale.setScalar(scale);
  model.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
  root.add(model);
  root.updateMatrixWorld(true);

  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        const std = mat as THREE.MeshStandardMaterial;
        if (std && 'envMapIntensity' in std && typeof std.envMapIntensity === 'number') {
          std.envMapIntensity = Math.min(std.envMapIntensity, 0.9);
        }
      }
    }
  });

  function dispose() {
    model.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => {
          const std = m as THREE.MeshStandardMaterial;
          std?.map?.dispose?.();
          m?.dispose();
        });
      }
    });
  }

  return { root, dispose };
}

/**
 * Exports any procedural TALK3D character group into a standard binary .glb asset
 * so characters are genuinely portable GLB models.
 */
export function exportCharacterToGlb(group: THREE.Object3D): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          const json = JSON.stringify(result);
          resolve(new Blob([json], { type: 'model/gltf+json' }));
        }
      },
      (error) => reject(error),
      { binary: true }
    );
  });
}
