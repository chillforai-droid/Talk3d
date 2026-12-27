import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createEyebrowGeometry } from './charStudio/geometry';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { applyUniversalCustomization } from './universalCustomizer';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';

interface MonkeyReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  earWiggleAmp: number;
  jawBias: number;
  mouthOpenDefault: boolean;
  teethVisible: boolean;
  tongueVisible: boolean;
  cheekOpacity: number;
}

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

const BASE_BROW_Y = 0.165;

const MONKEY_REACTIONS: Record<ReactionType, MonkeyReactionPose> = {
  funny: {
    upperLid: -1.2,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.032,
    browRotZL: -0.08,
    browRotZR: 0.2,
    headTiltX: -0.04,
    headTiltZ: 0.09,
    earWiggleAmp: 0.09,
    jawBias: 0.16,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.45,
  },
  laughing: {
    upperLid: -0.18,
    lowerLid: 0.22,
    browYL: BASE_BROW_Y + 0.034,
    browYR: BASE_BROW_Y + 0.034,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: -0.12,
    headTiltZ: 0.06,
    earWiggleAmp: 0.16,
    jawBias: 0.64,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.64,
  },
  love: {
    upperLid: -0.96,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y + 0.02,
    browYR: BASE_BROW_Y + 0.02,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: -0.05,
    headTiltZ: 0.11,
    earWiggleAmp: 0.07,
    jawBias: 0.04,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.7,
  },
  party: {
    upperLid: -1.24,
    lowerLid: 0.76,
    browYL: BASE_BROW_Y + 0.028,
    browYR: BASE_BROW_Y + 0.028,
    browRotZL: -0.06,
    browRotZR: 0.06,
    headTiltX: -0.06,
    headTiltZ: 0.1,
    earWiggleAmp: 0.18,
    jawBias: 0.36,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.54,
  },
  sad: {
    upperLid: -0.58,
    lowerLid: 0.4,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.14,
    headTiltZ: -0.06,
    earWiggleAmp: 0.02,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.16,
  },
  crying: {
    upperLid: -0.28,
    lowerLid: 0.22,
    browYL: BASE_BROW_Y - 0.012,
    browYR: BASE_BROW_Y - 0.012,
    browRotZL: 0.32,
    browRotZR: -0.32,
    headTiltX: 0.16,
    headTiltZ: 0.04,
    earWiggleAmp: 0.03,
    jawBias: 0.48,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.28,
  },
  angry: {
    upperLid: -0.68,
    lowerLid: 0.5,
    browYL: BASE_BROW_Y - 0.024,
    browYR: BASE_BROW_Y - 0.024,
    browRotZL: -0.28,
    browRotZR: 0.28,
    headTiltX: 0.08,
    headTiltZ: 0,
    earWiggleAmp: 0.06,
    jawBias: 0.28,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.14,
  },
  shocked: {
    upperLid: -1.34,
    lowerLid: 0.94,
    browYL: BASE_BROW_Y + 0.052,
    browYR: BASE_BROW_Y + 0.052,
    browRotZL: -0.04,
    browRotZR: 0.04,
    headTiltX: -0.1,
    headTiltZ: 0,
    earWiggleAmp: 0.14,
    jawBias: 0.72,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.1,
  },
  scared: {
    upperLid: -1.28,
    lowerLid: 0.88,
    browYL: BASE_BROW_Y + 0.036,
    browYR: BASE_BROW_Y + 0.036,
    browRotZL: 0.26,
    browRotZR: -0.26,
    headTiltX: 0.06,
    headTiltZ: 0.05,
    earWiggleAmp: 0.1,
    jawBias: 0.34,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.12,
  },
  sleepy: {
    upperLid: -0.22,
    lowerLid: 0.26,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: 0.14,
    headTiltZ: 0.14,
    earWiggleAmp: 0.015,
    jawBias: 0.12,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.32,
  },
};

function createMonkeyHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  padMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const root = new THREE.Group();
  root.name = side === -1 ? 'bantu_hand_l' : 'bantu_hand_r';

  const wrist = new THREE.Mesh(track(new THREE.SphereGeometry(0.034, 14, 12)), skinMat);
  wrist.scale.set(0.98, 1.0, 0.76);
  root.add(wrist);

  const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 18, 14)), skinMat);
  palm.scale.set(0.98, 1.04, 0.58);
  palm.position.set(0, -0.034, 0.002);
  palm.castShadow = true;
  root.add(palm);

  const palmPad = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 12, 10)), padMat);
  palmPad.scale.set(1.0, 0.96, 0.35);
  palmPad.position.set(0, -0.036, 0.02);
  root.add(palmPad);

  const knuckle = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.018, 0.042, 6, 10)), skinMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.scale.set(1.0, 1.0, 0.7);
  knuckle.position.set(0, -0.064, 0.002);
  root.add(knuckle);

  // Anatomically ordered fingers for palm facing +Z: index (+0.026*side) beside outer thumb
  const fingers: THREE.Group[] = [];
  const fConfigs = [
    { x: 0.025, len: 0.048, r: 0.0094, fan: 0.1, curl: 0.28 },
    { x: 0.0085, len: 0.056, r: 0.0098, fan: 0.02, curl: 0.32 },
    { x: -0.0085, len: 0.05, r: 0.0094, fan: -0.05, curl: 0.38 },
    { x: -0.025, len: 0.038, r: 0.0084, fan: -0.12, curl: 0.44 },
  ];
  for (const fc of fConfigs) {
    const fPivot = new THREE.Group();
    fPivot.position.set(fc.x * side, -0.064, 0.003);
    fPivot.rotation.z = fc.fan * side;
    fPivot.rotation.x = fc.curl;
    const fMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(fc.r, fc.len, 6, 10)), skinMat);
    fMesh.position.y = -fc.len * 0.5 - 0.003;
    fMesh.castShadow = true;
    fPivot.add(fMesh);
    root.add(fPivot);
    fingers.push(fPivot);
  }

  const thumb = new THREE.Group();
  thumb.position.set(0.036 * side, -0.03, 0.01);
  thumb.rotation.set(-0.22, 0, side * 0.58);
  const thumbMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0102, 0.034, 6, 10)), skinMat);
  thumbMesh.position.y = -0.018;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}

/**
 * Original TALK3D flagship Funny Monkey 3D Hero rig ("Bantu · बंटू").
 * Built 100% in code with warm plush chocolate fur, peach heart-shaped face mask,
 * big wiggling round monkey ears, mischievous crown hair tuft, goofy wide-open Pixar eyes,
 * hinged talking jaw with goofy grin teeth & animated pink tongue, orange comedy vest,
 * blue denim shorts, seamless LatheGeometry arms & legs, bouncy curled tail,
 * and full universal live customization support.
 */
export function buildMonkeyHeroCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const maxAnisotropy = isSoftwareGl ? 1 : 4;
  const root = new THREE.Group();
  root.name = `talk3d_monkey_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bantu_body_pivot';
  root.add(bodyPivot);

  // Floor contact shadow grounded at y = 0
  const shadowGeo = track(new THREE.CircleGeometry(0.48, 36));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x050816,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  bodyPivot.add(shadowMesh);

  // Colors & shared cached PBR textures
  const furHex = config.skinColor || '#7C4A26';
  const maskHex = config.outfitAccent || '#F4CAA0';
  const vestHex = config.outfitColor || '#F97316';
  const shortsHex = config.appearanceOverride?.bottomColor || '#1D4ED8';
  const hairHex = config.hairColor || '#3B2314';
  const eyeHex = config.eyeColor || '#451A03';

  const furBump = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;

  const furMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(furHex),
      ...(furBump ? { bumpMap: furBump, bumpScale: 0.009 } : {}),
      roughness: 0.84,
      metalness: 0.0,
      sheen: 0.5,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#D99B66'),
    })
  );
  const maskMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(maskHex),
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.32,
      sheenColor: new THREE.Color('#FFE4C4'),
    })
  );
  const pinkInnerMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F48FB1',
      roughness: 0.68,
      metalness: 0.0,
    })
  );
  const vestMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(vestHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.72,
      metalness: 0.02,
      sheen: 0.4,
      sheenColor: new THREE.Color('#FED7AA'),
    })
  );
  const shortsMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(shortsHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.007 } : {}),
      roughness: 0.78,
      metalness: 0.02,
    })
  );
  const tuftMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(hairHex),
      ...(furBump ? { bumpMap: furBump, bumpScale: 0.008 } : {}),
      roughness: 0.65,
      metalness: 0.04,
    })
  );
  const noseMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2A1810',
      roughness: 0.28,
      metalness: 0.12,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.05,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    })
  );
  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#450A1B', roughness: 0.92 }));
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.18,
      metalness: 0.02,
      clearcoat: 0.65,
    })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FB7185',
      roughness: 0.48,
      metalness: 0.0,
    })
  );
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#F472B6',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
  );
  const trimGoldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FBBF24',
      roughness: 0.36,
      metalness: 0.45,
    })
  );

  // ---------------- PELVIS SHORTS, SEAMLESS LEGS, MONKEY FEET & BOUNCY TAIL ----------------
  const pelvis = new THREE.Mesh(track(new THREE.SphereGeometry(0.2, 24, 18)), shortsMat);
  pelvis.scale.set(1.06, 0.72, 0.88);
  pelvis.position.set(0, 0.66, 0);
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  const beltTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.195, 0.016, 8, 32)), trimGoldMat);
  beltTrim.rotation.x = Math.PI / 2;
  beltTrim.scale.set(1.06, 0.88, 1.0);
  beltTrim.position.y = 0.725;
  bodyPivot.add(beltTrim);

  // Bouncy mischievous curled monkey tail anchored behind pelvis
  const tailPivot = new THREE.Group();
  tailPivot.name = 'bantu_tail';
  tailPivot.position.set(0, 0.63, -0.15);
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.06, 0.08, -0.22),
    new THREE.Vector3(0.2, 0.28, -0.34),
    new THREE.Vector3(0.28, 0.56, -0.28),
    new THREE.Vector3(0.14, 0.74, -0.2),
    new THREE.Vector3(0.05, 0.64, -0.22),
  ]);
  const tailMesh = new THREE.Mesh(track(new THREE.TubeGeometry(tailCurve, 28, 0.036, 12, false)), furMat);
  tailMesh.castShadow = true;
  tailPivot.add(tailMesh);
  const tailTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 10, 10)), furMat);
  tailTip.position.set(0.05, 0.64, -0.22);
  tailPivot.add(tailTip);
  bodyPivot.add(tailPivot);

  const thighProfile = [
    new THREE.Vector2(0.056, -0.24),
    new THREE.Vector2(0.064, -0.17),
    new THREE.Vector2(0.072, -0.09),
    new THREE.Vector2(0.074, -0.02),
    new THREE.Vector2(0.001, 0.02),
  ];
  const thighGeo = track(new THREE.LatheGeometry(thighProfile, 22));
  const kneeCapGeo = track(new THREE.SphereGeometry(0.055, 16, 14));
  const calfProfile = [
    new THREE.Vector2(0.044, -0.23),
    new THREE.Vector2(0.048, -0.16),
    new THREE.Vector2(0.056, -0.08),
    new THREE.Vector2(0.055, 0.0),
    new THREE.Vector2(0.001, 0.015),
  ];
  const calfGeo = track(new THREE.LatheGeometry(calfProfile, 22));

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side === -1 ? 'bantu_left_hip' : 'bantu_right_hip';
    hip.position.set(side * 0.112, 0.62, 0);

    const shortLeg = new THREE.Mesh(track(new THREE.CylinderGeometry(0.082, 0.074, 0.18, 18)), shortsMat);
    shortLeg.position.y = -0.08;
    shortLeg.castShadow = true;
    hip.add(shortLeg);

    const thigh = new THREE.Mesh(thighGeo, furMat);
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.24, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(kneeCapGeo, furMat);
    knee.add(kneeCap);

    const calf = new THREE.Mesh(calfGeo, furMat);
    calf.castShadow = true;
    knee.add(calf);

    // Cute barefoot grounded monkey feet resting flat at y = 0 (0.62 - 0.24 - 0.38 = 0)
    const footGroup = new THREE.Group();
    footGroup.position.set(0, -0.34, 0.04);
    const footBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 18, 14)), maskMat);
    footBody.scale.set(1.06, 0.56, 1.55);
    footBody.position.set(0, -0.002, 0.032);
    footBody.castShadow = true;
    footBody.receiveShadow = true;
    footGroup.add(footBody);

    for (let t = -1; t <= 1; t++) {
      const toe = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 10, 8)), maskMat);
      toe.scale.set(0.9, 0.72, 1.2);
      toe.position.set(t * 0.026, -0.015, 0.118 - Math.abs(t) * 0.008);
      footGroup.add(toe);
    }
    knee.add(footGroup);
    bodyPivot.add(hip);
    return { hip, knee };
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---------------- PLUSH TORSO, FUNNY ORANGE VEST & SEAMLESS ARMS ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'bantu_torso';
  torsoGroup.position.set(0, 0.72, 0);
  bodyPivot.add(torsoGroup);

  const bellyGeo = track(new THREE.SphereGeometry(0.225, 28, 22));
  const torsoMesh = new THREE.Mesh(bellyGeo, furMat);
  torsoMesh.scale.set(1.04, 1.15, 0.88);
  torsoMesh.position.set(0, 0.23, 0);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Cute round orange sleeveless comedy vest wrapping over plush torso
  const vestProfile = [
    new THREE.Vector2(0.198, 0.02),
    new THREE.Vector2(0.238, 0.14),
    new THREE.Vector2(0.234, 0.28),
    new THREE.Vector2(0.192, 0.41),
    new THREE.Vector2(0.112, 0.465),
  ];
  const vestGeo = track(new THREE.LatheGeometry(vestProfile, 30));
  const vestMesh = new THREE.Mesh(vestGeo, vestMat);
  vestMesh.scale.set(1.04, 1.0, 0.9);
  vestMesh.castShadow = true;
  vestMesh.receiveShadow = true;
  torsoGroup.add(vestMesh);

  // Soft cream tummy patch peeking cleanly at front center
  const tummyPatch = new THREE.Mesh(track(new THREE.SphereGeometry(0.138, 20, 16)), maskMat);
  tummyPatch.scale.set(0.86, 1.24, 0.42);
  tummyPatch.position.set(0, 0.21, 0.184);
  torsoGroup.add(tummyPatch);

  // Playful yellow banana-button detail on chest vest!
  for (let b = 0; b < 2; b++) {
    const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.018, 10, 10)), trimGoldMat);
    btn.position.set(0.088, 0.34 - b * 0.095, 0.195);
    torsoGroup.add(btn);
  }

  // Seamless LatheGeometry monkey arms (zero elbow crease!)
  const upperArmProfile = [
    new THREE.Vector2(0.044, -0.23),
    new THREE.Vector2(0.048, -0.17),
    new THREE.Vector2(0.052, -0.09),
    new THREE.Vector2(0.054, -0.015),
    new THREE.Vector2(0.001, 0.01),
  ];
  const upperArmGeo = track(new THREE.LatheGeometry(upperArmProfile, 22));
  const elbowJointGeo = track(new THREE.SphereGeometry(0.044, 16, 14));
  const foreArmProfile = [
    new THREE.Vector2(0.034, -0.215),
    new THREE.Vector2(0.038, -0.155),
    new THREE.Vector2(0.044, -0.08),
    new THREE.Vector2(0.044, 0.0),
    new THREE.Vector2(0.001, 0.01),
  ];
  const foreArmGeo = track(new THREE.LatheGeometry(foreArmProfile, 22));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side === -1 ? 'bantu_left_shoulder' : 'bantu_right_shoulder';
    shoulder.position.set(side * 0.21, 0.385, 0);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 16, 14)), furMat);
    sCap.castShadow = true;
    shoulder.add(sCap);

    const uArm = new THREE.Mesh(upperArmGeo, furMat);
    uArm.castShadow = true;
    shoulder.add(uArm);

    const elbow = new THREE.Group();
    elbow.name = side === -1 ? 'bantu_left_elbow' : 'bantu_right_elbow';
    elbow.position.set(0, -0.23, 0);
    shoulder.add(elbow);

    const elbowCap = new THREE.Mesh(elbowJointGeo, furMat);
    elbow.add(elbowCap);

    const fArm = new THREE.Mesh(foreArmGeo, furMat);
    fArm.castShadow = true;
    elbow.add(fArm);

    const hand = createMonkeyHand(side, maskMat, pinkInnerMat, track);
    hand.root.position.set(0, -0.215, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---------------- HEAD, HEART FACE MASK, WIGGLING EARS & GOOFY HINGED JAW ----------------
  const headGroup = new THREE.Group();
  headGroup.name = 'bantu_head';
  headGroup.position.set(0, 0.72, 0.025);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.288, 36, 28)), furMat);
  headMesh.scale.set(1.06, 0.96, 1.0);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Soft cream heart-shaped monkey face mask framing eyes & forehead cleanly
  for (const s of [-1, 1] as const) {
    const browLobe = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 24, 18)), maskMat);
    browLobe.scale.set(0.95, 1.04, 0.48);
    browLobe.position.set(s * 0.095, 0.058, 0.215);
    headGroup.add(browLobe);
  }
  const cheekMask = new THREE.Mesh(track(new THREE.SphereGeometry(0.215, 26, 20)), maskMat);
  cheekMask.scale.set(1.1, 0.74, 0.44);
  cheekMask.position.set(0, -0.048, 0.21);
  headGroup.add(cheekMask);

  // Mischievous curled hair tuft on TOP/BACK crown (never touches forehead!)
  const tuftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.26, -0.02),
    new THREE.Vector3(0.02, 0.34, 0.0),
    new THREE.Vector3(0.08, 0.37, 0.04),
    new THREE.Vector3(0.1, 0.32, 0.06),
  ]);
  const tuft = new THREE.Mesh(track(new THREE.TubeGeometry(tuftCurve, 16, 0.032, 10, false)), tuftMat);
  tuft.castShadow = true;
  headGroup.add(tuft);
  const tuft2 = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.11, 10)), tuftMat);
  tuft2.position.set(-0.04, 0.31, -0.03);
  tuft2.rotation.z = 0.42;
  headGroup.add(tuft2);

  // Big round wiggling monkey ears with soft pink inner cups!
  const earPivots: THREE.Group[] = [];
  for (const s of [-1, 1] as const) {
    const earPivot = new THREE.Group();
    earPivot.position.set(s * 0.315, 0.025, -0.015);
    const outerEar = new THREE.Mesh(track(new THREE.SphereGeometry(0.118, 22, 16)), furMat);
    outerEar.scale.set(0.46, 1.0, 0.96);
    outerEar.castShadow = true;
    earPivot.add(outerEar);
    const innerEar = new THREE.Mesh(track(new THREE.SphereGeometry(0.082, 18, 14)), pinkInnerMat);
    innerEar.scale.set(0.32, 0.88, 0.82);
    innerEar.position.set(s * -0.014, 0, 0.028);
    earPivot.add(innerEar);
    headGroup.add(earPivot);
    earPivots.push(earPivot);
  }

  // Rosy cheek blush
  const blushGeo = track(new THREE.CircleGeometry(0.048, 18));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.25, 0.72, 1);
    blush.position.set(s * 0.175, -0.048, 0.256);
    blush.rotation.y = s * 0.56;
    headGroup.add(blush);
  }

  // Wide-open hilarious glossy Pixar eyes
  const eyeBallGeo = track(new THREE.SphereGeometry(0.072, 34, 26));
  eyeBallGeo.rotateY(-Math.PI * 0.5);
  const upperLidGeo = track(new THREE.SphereGeometry(0.076, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(
    new THREE.SphereGeometry(0.0755, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
  );
  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.095, 0.056, 0.242);

    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(eyeBallGeo, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, maskMat));
    upperLid.rotation.x = -1.2;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, maskMat));
    lowerLid.rotation.x = 0.72;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Expressive goofy eyebrows
  const browGeo = track(createEyebrowGeometry(0.106, 0.025, 0.02));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.098, BASE_BROW_Y, 0.258);
    const mesh = new THREE.Mesh(browGeo, tuftMat);
    if (side === -1) mesh.scale.x = -1;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // Wide goofy sculpted muzzle, nostrils & hinged talking jaw with bright buck teeth!
  const muzzleGroup = new THREE.Group();
  muzzleGroup.name = 'bantu_muzzle';
  muzzleGroup.position.set(0, -0.068, 0.268);
  headGroup.add(muzzleGroup);

  const upperSnout = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 26, 20)), maskMat);
  upperSnout.scale.set(1.28, 0.68, 0.8);
  upperSnout.position.set(0, 0.012, 0.015);
  upperSnout.castShadow = true;
  muzzleGroup.add(upperSnout);

  for (const s of [-1, 1] as const) {
    const nostril = new THREE.Mesh(track(new THREE.SphereGeometry(0.015, 10, 8)), noseMat);
    nostril.scale.set(0.95, 0.75, 0.52);
    nostril.position.set(s * 0.028, 0.044, 0.108);
    muzzleGroup.add(nostril);
  }

  const mouthInterior = new THREE.Group();
  mouthInterior.position.set(0, -0.024, 0.056);
  muzzleGroup.add(mouthInterior);

  const cavityMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.088, 20, 14)), cavityMat);
  cavityMesh.scale.set(1.18, 0.68, 0.64);
  mouthInterior.add(cavityMesh);

  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.1, 0.026, 0.018)), teethMat);
  upperTeeth.position.set(0, 0.028, 0.036);
  mouthInterior.add(upperTeeth);

  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.042, 14, 10)), tongueMat);
  tongue.scale.set(1.2, 0.54, 1.05);
  tongue.position.set(0, -0.028, 0.026);
  mouthInterior.add(tongue);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'bantu_jaw_pivot';
  jawPivot.position.set(0, -0.028, -0.01);
  const chinMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 22, 16)), maskMat);
  chinMesh.scale.set(1.12, 0.5, 0.84);
  chinMesh.position.set(0, -0.036, 0.046);
  chinMesh.castShadow = true;
  jawPivot.add(chinMesh);
  muzzleGroup.add(jawPivot);

  // ---------------- STUDIO STOOL, PROPS, VFX & UNIVERSAL CUSTOMIZER ----------------
  const stool = createStudioStool(root, disposables, vestHex, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightArm.hand.root,
    leftHandPivot: leftArm.hand.root,
    isAnimal: true,
    eyeY: 0.056,
    eyeZ: 0.295,
    crownY: 0.29,
    headScale: 0.82,
    handScale: 0.72,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.1,
    eyeY: 0.05,
    faceZ: 0.295,
    orbitRadius: 0.5,
    veinPos: [0.19, 0.22, 0.25],
  });

  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: headGroup,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftArm.hand.root,
      rightHandPivot: rightArm.hand.root,
      eyeY: 0.056,
      eyeZ: 0.295,
      crownY: 0.282,
      headScale: 0.84,
      earX: 0.315,
      neckY: 0.44,
      neckZ: 0.06,
      outfitMats: [vestMat],
      accentMats: [maskMat],
      bottomMats: [shortsMat],
      skinMats: [furMat],
      hairMats: [tuftMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(5);
  const mixer = new THREE.AnimationMixer(root);
  let blinkTimer = 2.0;
  let blinkPhase = 0;

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update(state: TalkingAnimationState, dt: number) {
      const safeDt = Math.min(0.05, Math.max(0.001, dt));
      const t = state.timeSec;
      const energy = THREE.MathUtils.clamp(state.energy ?? 0, 0, 1);
      const vis = state.visemes ?? ZERO_VISEMES;
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'funny';
      const activeAction: ActionType = state.action ?? 'stand';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });
      const hideStool = Boolean(state.hideStool) || hasCustomSeatFurniture(state.backgroundId);
      stool.visible = !hideStool && ap.stoolScale > 0.02;
      if (stool.visible) stool.scale.setScalar(ap.stoolScale);

      const sm = updateNaturalSpeechMotion(speechMotion, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality: 'lively',
        hasCustomMotion,
        hasRightProp: Boolean(state.prop && state.prop !== 'none'),
        seedOffset: 5.3,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      const hop = Math.abs(Math.sin(t * (activeAction === 'dance' ? 6.0 : 2.1))) * (activeAction === 'dance' ? 0.045 : 0.012);
      bodyPivot.position.set(0, ap.bodyY + hop + sm.bodyBounceY, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        ap.bodyRotZ + sm.bodySwayZ
      );

      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX + sm.leftHipAddX, 11, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX + sm.rightHipAddX, 11, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ, 10, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ, 10, safeDt);
      leftLeg.knee.rotation.x = THREE.MathUtils.damp(leftLeg.knee.rotation.x, ap.leftKneeX + sm.leftKneeAddX, 11, safeDt);
      rightLeg.knee.rotation.x = THREE.MathUtils.damp(rightLeg.knee.rotation.x, ap.rightKneeX + sm.rightKneeAddX, 11, safeDt);

      const breath = Math.sin(t * 2.2) * 0.018 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.3) * customFit.torsoX,
        (1 + breath * 0.45) * customFit.torsoY,
        (1 + breath * 0.45) * customFit.torsoZ
      );

      // Mischievous wagging monkey tail!
      tailPivot.rotation.z = Math.sin(t * (state.isSpeaking ? 5.2 : 2.6)) * (0.24 + sm.speakPresence * 0.08);
      tailPivot.rotation.x = Math.cos(t * 1.9) * 0.08;

      const pose = MONKEY_REACTIONS[activeReaction] ?? MONKEY_REACTIONS.funny;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

      earPivots.forEach((ep, idx) => {
        const s = idx === 0 ? -1 : 1;
        ep.rotation.z = s * Math.sin(t * 5.2 + idx * 0.6) * (pose.earWiggleAmp + sm.beatAccent * 0.08);
      });

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + Math.sin(t * 0.85) * 0.05 + sm.headYaw;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, pose.headTiltX + sm.headPitch + ap.headAddX, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, pose.headTiltZ + Math.sin(t * 1.3) * 0.028 + sm.headRoll + ap.headAddZ, 9, safeDt);
      }

      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 1;
        blinkTimer = 2.2 + Math.random() * 2.2;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += safeDt * 12;
        blinkAmount = blinkPhase < 2 ? blinkPhase - 1 : Math.max(0, 3 - blinkPhase);
        if (blinkPhase >= 3) blinkPhase = 0;
      }

      const targetUpper = THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, 0.04, blinkAmount);
      const targetLower = THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.25, 0.14, blinkAmount);
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(leftEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(rightEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(leftEye.lowerLid.rotation.x, targetLower, 16, safeDt);
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(rightEye.lowerLid.rotation.x, targetLower, 16, safeDt);

      const eyeGazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.38 + sm.gazeYaw, -0.24, 0.24);
      leftEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);
      rightEye.eyePivot.rotation.set(sm.gazePitch, eyeGazeY, 0);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift + sm.browAsym * 0.018, 10, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift - sm.browAsym * 0.018, 10, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym * 0.45, 10, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR + sm.browAsym * 0.45, 10, safeDt);

      const jawOpen = state.isSpeaking
        ? Math.min(1, vis.AA * 0.96 + vis.OH * 0.86 + vis.EE * 0.54 + vis.OU * 0.52 + energy * 0.42)
        : pose.jawBias;
      jawPivot.rotation.x = THREE.MathUtils.damp(jawPivot.rotation.x, jawOpen * 0.52, 16, safeDt);
      mouthInterior.visible = jawOpen > 0.08 || pose.mouthOpenDefault;
      upperTeeth.visible = mouthInterior.visible && (pose.teethVisible || jawOpen > 0.25);
      tongue.visible = mouthInterior.visible && (pose.tongueVisible || vis.AA > 0.3);

      // Playful cheeky monkey arms & finger curl!
      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;

      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(leftArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.18 + sm.leftShoulderAddX, ap.leftArmAddX, armBlend), armK, safeDt);
      leftArm.shoulder.rotation.y = THREE.MathUtils.damp(leftArm.shoulder.rotation.y, sm.leftShoulderAddY * (1 - armBlend), armK, safeDt);
      leftArm.shoulder.rotation.z = THREE.MathUtils.damp(leftArm.shoulder.rotation.z, THREE.MathUtils.lerp(-0.24 + sm.leftShoulderAddZ, ap.leftArmAddZ, armBlend), armK, safeDt);
      leftArm.elbow.rotation.x = THREE.MathUtils.damp(leftArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.56 + sm.leftElbowAddX, (ap.leftElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      leftArm.elbow.rotation.z = THREE.MathUtils.damp(leftArm.elbow.rotation.z, sm.leftElbowAddZ * (1 - armBlend), armK, safeDt);
      leftArm.hand.root.rotation.x = THREE.MathUtils.damp(leftArm.hand.root.rotation.x, sm.leftWristAddX * (1 - armBlend), armK, safeDt);
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(leftArm.hand.root.rotation.z, sm.leftWristAddZ * (1 - armBlend), armK, safeDt);

      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(rightArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.34 + sm.rightShoulderAddX, ap.rightArmAddX, armBlend), armK, safeDt);
      rightArm.shoulder.rotation.y = THREE.MathUtils.damp(rightArm.shoulder.rotation.y, sm.rightShoulderAddY * (1 - armBlend), armK, safeDt);
      rightArm.shoulder.rotation.z = THREE.MathUtils.damp(rightArm.shoulder.rotation.z, THREE.MathUtils.lerp(0.26 + sm.rightShoulderAddZ, ap.rightArmAddZ, armBlend), armK, safeDt);
      rightArm.elbow.rotation.x = THREE.MathUtils.damp(rightArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.78 + sm.rightElbowAddX, (ap.rightElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      rightArm.elbow.rotation.z = THREE.MathUtils.damp(rightArm.elbow.rotation.z, sm.rightElbowAddZ * (1 - armBlend), armK, safeDt);
      rightArm.hand.root.rotation.x = THREE.MathUtils.damp(rightArm.hand.root.rotation.x, sm.rightWristAddX * (1 - armBlend), armK, safeDt);
      rightArm.hand.root.rotation.z = THREE.MathUtils.damp(rightArm.hand.root.rotation.z, sm.rightWristAddZ * (1 - armBlend), armK, safeDt);

      const baseCurl = THREE.MathUtils.clamp(0.32 + sm.fingerCurlDelta, 0.1, 0.85);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.06, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl * 0.92 + idx * 0.06, 10, safeDt);
      });
      leftArm.hand.thumb.rotation.z = THREE.MathUtils.damp(leftArm.hand.thumb.rotation.z, -0.56, 10, safeDt);
      rightArm.hand.thumb.rotation.z = THREE.MathUtils.damp(rightArm.hand.thumb.rotation.z, 0.56, 10, safeDt);

      props.update(state.prop ?? 'none', t, energy);
      vfx.update(activeReaction, t, energy, state.onsetStrength ?? 0);
    },
    dispose() {
      props.dispose();
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      disposables.forEach((d) => d.dispose());
    },
  };
}
