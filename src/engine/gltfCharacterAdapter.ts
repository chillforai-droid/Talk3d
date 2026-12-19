import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { hasCustomSeatFurniture } from '../config/appConfig';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import type { ActionType, ReactionType, VisemeName, VisemeWeights } from '../types/talk3d';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';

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

function findBoneByNames(root: THREE.Object3D, patterns: RegExp[]): BoneRecord | null {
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

/**
 * Loads an external GLB/GLTF 3D character model and binds ReadyPlayerMe / ARKit /
 * Oculus viseme blendshapes, facial expressions, blinking, eye tracking, and skeletal
 * full-body actions to TALK3D's real-time animation & lip-sync engine.
 */
export async function loadCustomGlbCharacter(url: string): Promise<TalkingRigHandle> {
  const loader = new GLTFLoader();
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
      if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
        morphMeshes.push(mesh);
      }
    }
  });

  // Discover Humanoid Skeleton Bones after world matrix is updated for accurate rest-space axes
  const bones = {
    hips: findBoneByNames(model, [/^hips$/i, /mixamorigHips/i, /pelvis/i]),
    spine: findBoneByNames(model, [/^spine$/i, /mixamorigSpine$/i]),
    chest: findBoneByNames(model, [/^chest$/i, /upperChest/i, /spine2/i]),
    neck: findBoneByNames(model, [/^neck$/i, /mixamorigNeck/i]),
    head: findBoneByNames(model, [/^head$/i, /mixamorigHead/i]),
    jaw: findBoneByNames(model, [/^jaw$/i, /chin/i]),
    leftEye: findBoneByNames(model, [/^lefteye$/i, /eye_l/i]),
    rightEye: findBoneByNames(model, [/^righteye$/i, /eye_r/i]),
    leftArm: findBoneByNames(model, [/^leftupperarm$/i, /upperarm_l/i, /mixamorigLeftArm/i]),
    leftForearm: findBoneByNames(model, [/^leftforearm$/i, /forearm_l/i, /mixamorigLeftForeArm/i]),
    leftHand: findBoneByNames(model, [/^lefthand$/i, /hand_l/i, /mixamorigLeftHand/i]),
    rightArm: findBoneByNames(model, [/^rightupperarm$/i, /upperarm_r/i, /mixamorigRightArm/i]),
    rightForearm: findBoneByNames(model, [/^rightforearm$/i, /forearm_r/i, /mixamorigRightForeArm/i]),
    rightHand: findBoneByNames(model, [/^righthand$/i, /hand_r/i, /mixamorigRightHand/i]),
    leftUpLeg: findBoneByNames(model, [/^leftupperleg$/i, /upleg_l/i, /mixamorigLeftUpLeg/i]),
    leftLowLeg: findBoneByNames(model, [/^leftlowerleg$/i, /leg_l/i, /mixamorigLeftLeg/i]),
    rightUpLeg: findBoneByNames(model, [/^rightupperleg$/i, /upleg_r/i, /mixamorigRightUpLeg/i]),
    rightLowLeg: findBoneByNames(model, [/^rightlowerleg$/i, /leg_r/i, /mixamorigRightLeg/i]),
  };

  const propRig = createCharacterProps({
    headPivot: (bones.head?.node as THREE.Group) ?? model,
    bodyPivot: (bones.hips?.node as THREE.Group) ?? model,
    rightHandPivot: bones.rightHand?.node ?? bones.rightForearm?.node ?? null,
    leftHandPivot: bones.leftHand?.node ?? bones.leftForearm?.node ?? null,
    isAnimal: false,
    handScale: 0.78 / Math.max(0.25, scale),
    headScale: 0.24 / Math.max(0.25, scale),
    eyeY: 0.05,
    eyeZ: 0.14,
    crownY: 0.18,
  });

  const mixer = new THREE.AnimationMixer(model);

  const dummyHead = morphMeshes[0] ?? new THREE.Mesh();
  const actionSmoother = createActionSmoother();
  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };
  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const tmpParentQuat = new THREE.Quaternion();
  const tmpLocalDelta = new THREE.Quaternion();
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

    // 3. Drive Jaw Bone synced to speech energy & surprise
    const surpriseJaw = state.reaction === 'shocked' && !active ? 0.14 : 0;
    applyBoneAdditiveRot(bones.jaw, Math.max(jawVal * 0.28, surpriseJaw), 0, 0);

    // 4. Drive Full-Body Skeletal Locomotion & Gestures
    const activeAction: ActionType = state.action ?? 'stand';
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    if (bones.hips) {
      bones.hips.node.position.y = bones.hips.restPos.y + ap.bodyY * invModelScale;
      bones.hips.node.position.z = bones.hips.restPos.z + ap.bodyZ * invModelScale;
      applyBoneAdditiveRot(bones.hips, ap.bodyRotX, ap.bodyRotY, ap.bodyRotZ);
    }

    const hasCustomMotion = Boolean(state.customPoseOverride);
    const headTalkPitch = active ? Math.sin(t * 5.2) * smoothedEnergy * (hasCustomMotion ? 0.045 : 0.08) : 0;
    const headIdleYaw = hasCustomMotion ? (state.lookAtYaw ?? 0) : Math.sin(t * 1.1) * 0.07 + (state.lookAtYaw ?? 0);
    const headTiltZ = hasCustomMotion
      ? 0
      : state.reaction === 'love'
        ? 0.1
        : state.reaction === 'sad'
          ? -0.08
          : Math.sin(t * 1.4) * 0.03;

    applyBoneAdditiveRot(
      bones.head,
      ap.headAddX + headTalkPitch,
      ap.headAddY + headIdleYaw,
      ap.headAddZ + headTiltZ
    );

    applyBoneAdditiveRot(bones.leftUpLeg, ap.leftHipX, 0, 0);
    applyBoneAdditiveRot(bones.rightUpLeg, ap.rightHipX, 0, 0);
    applyBoneAdditiveRot(bones.leftLowLeg, ap.leftKneeX, 0, 0);
    applyBoneAdditiveRot(bones.rightLowLeg, ap.rightKneeX, 0, 0);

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
