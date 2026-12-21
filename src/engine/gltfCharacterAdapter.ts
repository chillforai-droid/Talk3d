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
  AA: ['viseme_aa', 'viseme_AA', 'jawOpen', 'mouthOpen', 'A', 'aa'],
  EE: ['viseme_E', 'viseme_EE', 'E', 'ee'],
  IH: ['viseme_I', 'viseme_IH', 'I', 'ih'],
  OH: ['viseme_O', 'viseme_OH', 'mouthFunnel', 'O', 'oh'],
  OU: ['viseme_U', 'viseme_OU', 'mouthPucker', 'U', 'ou'],
  FV: ['viseme_FF', 'viseme_FV', 'mouthLowerDownLeft', 'F', 'fv'],
  MBP: ['viseme_PP', 'viseme_MBP', 'mouthClose', 'mouthPressLeft', 'M', 'mbp'],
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
  jaw: [/^jaw$/i, /chin/i, /(^|[\s_:-])(jaw|mouth|beak|chin)$/i],
  tail: [/(^|[\s_:-])tail$/i],
  leftEye: [/^lefteye$/i, /eye_l/i, /(^|[\s_:-])(lefteye|eye_l|l_eye)$/i],
  rightEye: [/^righteye$/i, /eye_r/i, /(^|[\s_:-])(righteye|eye_r|r_eye)$/i],
  leftArm: [
    /^leftupperarm$/i,
    /upperarm_l/i,
    /mixamorigLeftArm/i,
    /(^|[\s_:-])(leftupperarm|upperarm_l|l_upperarm|l_arm)$/i,
  ],
  leftForearm: [
    /^leftforearm$/i,
    /forearm_l/i,
    /mixamorigLeftForeArm/i,
    /(^|[\s_:-])(leftforearm|forearm_l|l_forearm)$/i,
  ],
  leftHand: [
    /^lefthand$/i,
    /hand_l/i,
    /mixamorigLeftHand/i,
    /(^|[\s_:-])(lefthand|hand_l|l_hand)$/i,
  ],
  rightArm: [
    /^rightupperarm$/i,
    /upperarm_r/i,
    /mixamorigRightArm/i,
    /(^|[\s_:-])(rightupperarm|upperarm_r|r_upperarm|r_arm)$/i,
  ],
  rightForearm: [
    /^rightforearm$/i,
    /forearm_r/i,
    /mixamorigRightForeArm/i,
    /(^|[\s_:-])(rightforearm|forearm_r|r_forearm)$/i,
  ],
  rightHand: [
    /^righthand$/i,
    /hand_r/i,
    /mixamorigRightHand/i,
    /(^|[\s_:-])(righthand|hand_r|r_hand)$/i,
  ],
  leftUpLeg: [
    /^leftupperleg$/i,
    /upleg_l/i,
    /mixamorigLeftUpLeg/i,
    /(^|[\s_:-])(leftupperleg|upleg_l|l_thigh|l_upleg)$/i,
  ],
  leftLowLeg: [
    /^leftlowerleg$/i,
    /leg_l/i,
    /mixamorigLeftLeg/i,
    /(^|[\s_:-])(leftlowerleg|leg_l|l_calf|l_shin|l_lowerleg)$/i,
  ],
  rightUpLeg: [
    /^rightupperleg$/i,
    /upleg_r/i,
    /mixamorigRightUpLeg/i,
    /(^|[\s_:-])(rightupperleg|upleg_r|r_thigh|r_upleg)$/i,
  ],
  rightLowLeg: [
    /^rightlowerleg$/i,
    /leg_r/i,
    /mixamorigRightLeg/i,
    /(^|[\s_:-])(rightlowerleg|leg_r|r_calf|r_shin|r_lowerleg)$/i,
  ],
} as const;

const ANIMAL_BONE_NAME_RX =
  /(chicken|rooster|hen|bird|parrot|duck|eagle|crow|cat|dog|cow|goat|lion|tiger|bear|rabbit|monkey|horse|elephant|animal|beak|tail|wing)/i;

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
    tail: findBoneByNames(model, GLB_BONE_PATTERNS.tail),
    leftEye: findBoneByNames(model, GLB_BONE_PATTERNS.leftEye),
    rightEye: findBoneByNames(model, GLB_BONE_PATTERNS.rightEye),
    leftArm: findBoneByNames(model, GLB_BONE_PATTERNS.leftArm),
    leftForearm: findBoneByNames(model, GLB_BONE_PATTERNS.leftForearm),
    leftHand: findBoneByNames(model, GLB_BONE_PATTERNS.leftHand),
    rightArm: findBoneByNames(model, GLB_BONE_PATTERNS.rightArm),
    rightForearm: findBoneByNames(model, GLB_BONE_PATTERNS.rightForearm),
    rightHand: findBoneByNames(model, GLB_BONE_PATTERNS.rightHand),
    leftUpLeg: findBoneByNames(model, GLB_BONE_PATTERNS.leftUpLeg),
    leftLowLeg: findBoneByNames(model, GLB_BONE_PATTERNS.leftLowLeg),
    rightUpLeg: findBoneByNames(model, GLB_BONE_PATTERNS.rightUpLeg),
    rightLowLeg: findBoneByNames(model, GLB_BONE_PATTERNS.rightLowLeg),
  };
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
  let hasAnimalNamedNode = false;
  model.traverse((obj) => {
    if (!hasAnimalNamedNode && ANIMAL_BONE_NAME_RX.test(obj.name)) {
      hasAnimalNamedNode = true;
    }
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

  // Discover Humanoid / Bip01 / Animal Skeleton Bones after world matrix update
  const bones = resolveGlbBones(model);
  const isBirdOrAnimal = Boolean(bones.tail) || hasAnimalNamedNode;

  const propRig = createCharacterProps({
    headPivot: (bones.head?.node as THREE.Group) ?? model,
    bodyPivot: (bones.hips?.node as THREE.Group) ?? model,
    rightHandPivot: isBirdOrAnimal ? null : (bones.rightHand?.node ?? bones.rightForearm?.node ?? null),
    leftHandPivot: isBirdOrAnimal ? null : (bones.leftHand?.node ?? bones.leftForearm?.node ?? null),
    isAnimal: isBirdOrAnimal,
    handScale: 0.78 / Math.max(0.25, scale),
    headScale: 0.24 / Math.max(0.25, scale),
    eyeY: 0.05,
    eyeZ: 0.14,
    crownY: 0.18,
  });

  const mixer = new THREE.AnimationMixer(model);

  // Anchor universal 3D reaction VFX in root-space (1:1 meters) so scaled GLB models
  // (like the 4.68x scaled chicken) display crisp, upright, properly sized hearts/tears/steam/stars!
  const vfxAnchor = new THREE.Group();
  vfxAnchor.name = 'GlbReactionVfxAnchor';
  root.add(vfxAnchor);
  const reactionVfx = createUniversalReactionVfx(vfxAnchor, disposables, {
    eyeOffsetX: isBirdOrAnimal ? 0.14 : 0.11,
    eyeY: isBirdOrAnimal ? 0.04 : 0.06,
    faceZ: isBirdOrAnimal ? 0.24 : 0.26,
    orbitRadius: isBirdOrAnimal ? 0.56 : 0.58,
    veinPos: isBirdOrAnimal ? [0.22, 0.26, 0.22] : [0.2, 0.24, 0.22],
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
  const tmpHeadWorldPos = new THREE.Vector3();
  const invModelScale = 1 / Math.max(0.25, scale);

  // Applies rotation cleanly in character root-space (+X right, +Y up, +Z forward)
  // so GLB models from Blender/Mixamo always bend knees, arms, and spine correctly!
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

  let smoothedEnergy = 0;
  let prevReaction: ReactionType | undefined;
  let shockRecoil = 0;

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

    const bilabialSeal = THREE.MathUtils.clamp(smoothedVisemes.MBP * 1.15, 0, 1);
    const rawOpen = THREE.MathUtils.clamp(
      smoothedVisemes.AA * 1.05 +
        smoothedVisemes.OH * 0.78 +
        smoothedVisemes.IH * 0.52 +
        smoothedVisemes.EE * 0.36 +
        smoothedVisemes.OU * 0.3,
      0,
      1.0
    );
    const jawVal = rawOpen * (1 - bilabialSeal * 0.92);

    // 1. Drive Lip-Sync Viseme Blendshapes
    for (const mesh of morphMeshes) {
      const dict = mesh.morphTargetDictionary;
      const influences = mesh.morphTargetInfluences;
      if (!dict || !influences) continue;

      (Object.keys(VISEME_MORPH_ALIASES) as VisemeName[]).forEach((vKey) => {
        if (vKey === 'rest') return;
        const targetVal = active ? smoothedVisemes[vKey] : 0;
        for (const alias of VISEME_MORPH_ALIASES[vKey]) {
          const idx = dict[alias];
          if (typeof idx === 'number') {
            influences[idx] = THREE.MathUtils.damp(influences[idx], targetVal, 24, dt);
          }
        }
      });
    }

    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.jawOpen, jawVal, 28, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.mouthClose, bilabialSeal, 28, dt);

    // 2. Drive Facial Reactions & Automatic Blinking & Eye Saccades
    const rxW = computeReactionWeights(state.reaction, smoothedEnergy, t);
    const blinkCycle = t % 3.5;
    const blinkWave =
      blinkCycle > 3.34 ? Math.sin(((blinkCycle - 3.34) / 0.16) * Math.PI) : 0;
    const blinkAmt = Math.min(1, Math.max(blinkWave, rxW.extraSquint));

    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.blinkL, blinkAmt, 30, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.blinkR, blinkAmt, 30, dt);
    dampMorphGroup(morphMeshes, EXPRESSION_MORPH_ALIASES.smile, active ? rxW.smile * 0.55 : rxW.smile, 12, dt);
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

    // 3. Drive Jaw / Beak Bone synced to speech energy & active reaction
    const hasNoMorphs = morphMeshes.length === 0;
    const surpriseJaw = state.reaction === 'shocked' && !active ? (isBirdOrAnimal ? 0.22 : 0.14) : 0;
    const reactionJaw = isBirdOrAnimal || hasNoMorphs ? smoothedRx.jawBonus : surpriseJaw;
    const jawScale = isBirdOrAnimal && hasNoMorphs ? 0.44 : 0.28;
    applyBoneAdditiveRot(bones.jaw, Math.max(jawVal * jawScale, reactionJaw), 0, 0);

    // 4. Drive Full-Body Skeletal Locomotion & Gestures
    const activeAction: ActionType = state.action ?? 'stand';
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: isBirdOrAnimal || (state.hideStool ?? hasCustomSeatFurniture(state.backgroundId)),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    const hasCustomMotion = Boolean(state.customPoseOverride);
    const rxBlend = hasCustomMotion ? 0.2 : 1.0;

    if (bones.hips) {
      // Transform root-space (+Y up, +Z forward) body offset into hips parent local space
      // so Z-up/Bip01 skeletons bounce vertically instead of shifting sideways.
      const totalBodyY = ap.bodyY + (isBirdOrAnimal || hasNoMorphs ? smoothedRx.bodyPosY * rxBlend : 0);
      tmpHipOffset
        .set(0, totalBodyY * invModelScale, ap.bodyZ * invModelScale)
        .applyQuaternion(bones.hips.restParentWorldQuatInv);
      bones.hips.node.position.copy(bones.hips.restPos).add(tmpHipOffset);
      applyBoneAdditiveRot(
        bones.hips,
        ap.bodyRotX + smoothedRx.bodyX * rxBlend,
        ap.bodyRotY + smoothedRx.bodyY * rxBlend,
        ap.bodyRotZ + smoothedRx.bodyZ * rxBlend
      );
    }

    const headTalkPitch = active ? Math.sin(t * 5.2) * smoothedEnergy * (hasCustomMotion ? 0.045 : 0.08) : 0;
    const headIdleYaw = hasCustomMotion ? (state.lookAtYaw ?? 0) : Math.sin(t * 1.1) * 0.07 + (state.lookAtYaw ?? 0);
    const headTiltZ = hasCustomMotion ? 0 : Math.sin(t * 1.4) * 0.025;

    if (isBirdOrAnimal && bones.neck) {
      applyBoneAdditiveRot(
        bones.neck,
        headTalkPitch * 0.45 + smoothedRx.headX * 0.45 * rxBlend + (active ? smoothedEnergy * 0.05 : Math.sin(t * 1.8) * 0.02),
        headIdleYaw * 0.25 + smoothedRx.headY * 0.35 * rxBlend,
        smoothedRx.headZ * 0.35 * rxBlend
      );
    }
    if (isBirdOrAnimal && bones.neck2) {
      applyBoneAdditiveRot(
        bones.neck2,
        headTalkPitch * 0.3 + smoothedRx.headX * 0.35 * rxBlend,
        headIdleYaw * 0.2 + smoothedRx.headY * 0.25 * rxBlend,
        smoothedRx.headZ * 0.25 * rxBlend
      );
    }

    applyBoneAdditiveRot(
      bones.head,
      ap.headAddX + headTalkPitch + smoothedRx.headX * (isBirdOrAnimal ? 0.65 : 0.8) * rxBlend,
      ap.headAddY + headIdleYaw + smoothedRx.headY * (isBirdOrAnimal ? 0.65 : 0.8) * rxBlend,
      ap.headAddZ + headTiltZ + smoothedRx.headZ * (isBirdOrAnimal ? 0.7 : 0.85) * rxBlend
    );

    if (isBirdOrAnimal && bones.tail) {
      const tailFreq = active ? Math.max(smoothedRx.tailSpeed, 6.2) : smoothedRx.tailSpeed;
      const tailAmp = active ? Math.max(smoothedRx.tailAmp, 0.14 + smoothedEnergy * 0.14) : smoothedRx.tailAmp;
      const tailYaw = Math.sin(t * tailFreq) * tailAmp;
      const tailPitch = smoothedRx.tailPitch + Math.sin(t * 3.1) * 0.045 + (active ? smoothedEnergy * 0.08 : 0);
      applyBoneAdditiveRot(bones.tail, tailPitch, tailYaw, 0);
    }

    applyBoneAdditiveRot(bones.leftUpLeg, ap.leftHipX, 0, 0);
    applyBoneAdditiveRot(bones.rightUpLeg, ap.rightHipX, 0, 0);
    applyBoneAdditiveRot(bones.leftLowLeg, ap.leftKneeX, 0, 0);
    applyBoneAdditiveRot(bones.rightLowLeg, ap.rightKneeX, 0, 0);

    if (isBirdOrAnimal) {
      const energeticFlap =
        activeAction === 'jump' || activeAction === 'dance' || activeAction === 'wave' || activeAction === 'run';
      const flapSpeed = energeticFlap ? Math.max(12.5, smoothedRx.wingSpeed) : active ? Math.max(7.5, smoothedRx.wingSpeed) : smoothedRx.wingSpeed;
      const baseFlapAmp = energeticFlap
        ? 0.42
        : active
          ? 0.09 + smoothedEnergy * 0.22
          : 0.025;
      const flapAmp = Math.max(0, baseFlapAmp + Math.max(0, smoothedRx.wingFlapAdd) * rxBlend);
      const flap = Math.abs(Math.sin(t * flapSpeed)) * flapAmp + Math.max(-0.08, Math.min(0.4, smoothedRx.wingFlapAdd * 0.55 * rxBlend));
      applyBoneAdditiveRot(bones.leftArm, 0, 0, flap);
      applyBoneAdditiveRot(bones.rightArm, 0, 0, -flap);
      applyBoneAdditiveRot(bones.leftForearm, 0, 0, flap * 0.35);
      applyBoneAdditiveRot(bones.rightForearm, 0, 0, -flap * 0.35);
    } else {
      const idleArmWave = active ? smoothedEnergy * 0.18 * Math.sin(t * 4.2) : 0;
      const lArmX = ap.armOverrideBlend > 0.01 ? ap.leftArmAddX * ap.armOverrideBlend : -0.14 - idleArmWave;
      const rArmX = ap.armOverrideBlend > 0.01 ? ap.rightArmAddX * ap.armOverrideBlend : -0.18 + idleArmWave;
      const lArmZ = ap.armOverrideBlend > 0.01 ? ap.leftArmAddZ * ap.armOverrideBlend : -0.12;
      const rArmZ = ap.armOverrideBlend > 0.01 ? ap.rightArmAddZ * ap.armOverrideBlend : 0.12;

      applyBoneAdditiveRot(bones.leftArm, lArmX, 0, lArmZ);
      applyBoneAdditiveRot(bones.rightArm, rArmX, 0, rArmZ);
      applyBoneAdditiveRot(
        bones.leftForearm,
        ap.armOverrideBlend > 0.01 ? ap.leftElbowAddX * ap.armOverrideBlend : ap.leftElbowAddX - 0.18,
        0,
        0
      );
      applyBoneAdditiveRot(
        bones.rightForearm,
        ap.armOverrideBlend > 0.01 ? ap.rightElbowAddX * ap.armOverrideBlend : ap.rightElbowAddX - 0.18,
        0,
        0
      );
    }

    // Track head position in root space for upright, properly-scaled universal 3D reaction VFX
    if (bones.head) {
      root.updateMatrixWorld(true);
      bones.head.node.getWorldPosition(tmpHeadWorldPos);
      root.worldToLocal(tmpHeadWorldPos);
      vfxAnchor.position.copy(tmpHeadWorldPos);
    } else {
      vfxAnchor.position.set(0, 1.55, 0);
    }
    reactionVfx.update(activeReaction, t, smoothedEnergy, shockRecoil);

    propRig.update(state.prop ?? 'none', t, smoothedEnergy);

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
