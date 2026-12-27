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

interface PandaReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  earWiggleAmp: number;
  smileScaleX: number;
  smileFlipY: number;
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

const BASE_BROW_Y = 0.168;

// Exact proven open/closed eyelid angles matching studioCharacterRig.ts & veerHeroRig.ts:
// upperLid: -1.0..-1.32 = bright wide-open eyes, 0.04 = closed blink
// lowerLid: 0.44..0.94 = tucked cleanly below eye, 0.16 = closed blink
const PANDA_REACTIONS: Record<ReactionType, PandaReactionPose> = {
  funny: {
    upperLid: -1.18,
    lowerLid: 0.74,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: -0.06,
    browRotZR: 0.14,
    headTiltX: -0.03,
    headTiltZ: 0.06,
    earWiggleAmp: 0.045,
    smileScaleX: 1.04,
    smileFlipY: 1.15,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.42,
  },
  laughing: {
    upperLid: -0.18,
    lowerLid: 0.22,
    browYL: BASE_BROW_Y + 0.028,
    browYR: BASE_BROW_Y + 0.028,
    browRotZL: 0.1,
    browRotZR: -0.1,
    headTiltX: -0.08,
    headTiltZ: 0.04,
    earWiggleAmp: 0.09,
    smileScaleX: 1.18,
    smileFlipY: 1.1,
    jawBias: 0.56,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.62,
  },
  love: {
    upperLid: -0.96,
    lowerLid: 0.58,
    browYL: BASE_BROW_Y + 0.015,
    browYR: BASE_BROW_Y + 0.015,
    browRotZL: 0.14,
    browRotZR: -0.14,
    headTiltX: 0.04,
    headTiltZ: 0.1,
    earWiggleAmp: 0.035,
    smileScaleX: 1.0,
    smileFlipY: 1.24,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.72,
  },
  party: {
    upperLid: -1.2,
    lowerLid: 0.76,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.04,
    headTiltZ: 0.06,
    earWiggleAmp: 0.11,
    smileScaleX: 1.12,
    smileFlipY: 1.12,
    jawBias: 0.42,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.55,
  },
  shocked: {
    upperLid: -1.34,
    lowerLid: 0.96,
    browYL: BASE_BROW_Y + 0.044,
    browYR: BASE_BROW_Y + 0.044,
    browRotZL: 0.05,
    browRotZR: -0.05,
    headTiltX: -0.06,
    headTiltZ: 0,
    earWiggleAmp: 0.02,
    smileScaleX: 0.76,
    smileFlipY: -0.4,
    jawBias: 0.62,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.25,
  },
  scared: {
    upperLid: -1.3,
    lowerLid: 0.92,
    browYL: BASE_BROW_Y + 0.032,
    browYR: BASE_BROW_Y + 0.032,
    browRotZL: 0.26,
    browRotZR: -0.26,
    headTiltX: 0.08,
    headTiltZ: -0.04,
    earWiggleAmp: 0.06,
    smileScaleX: 0.82,
    smileFlipY: -0.82,
    jawBias: 0.34,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.2,
  },
  angry: {
    upperLid: -0.68,
    lowerLid: 0.42,
    browYL: BASE_BROW_Y - 0.024,
    browYR: BASE_BROW_Y - 0.024,
    browRotZL: -0.34,
    browRotZR: 0.34,
    headTiltX: 0.1,
    headTiltZ: 0,
    earWiggleAmp: 0.03,
    smileScaleX: 0.92,
    smileFlipY: -1.06,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.32,
  },
  sad: {
    upperLid: -0.78,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.012,
    browRotZL: 0.28,
    browRotZR: -0.28,
    headTiltX: 0.12,
    headTiltZ: -0.06,
    earWiggleAmp: 0.015,
    smileScaleX: 0.82,
    smileFlipY: -1.12,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.24,
  },
  crying: {
    upperLid: -0.44,
    lowerLid: 0.26,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.34,
    browRotZR: -0.34,
    headTiltX: 0.14,
    headTiltZ: 0.02,
    earWiggleAmp: 0.04,
    smileScaleX: 0.9,
    smileFlipY: -1.16,
    jawBias: 0.48,
    mouthOpenDefault: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.35,
  },
  sleepy: {
    upperLid: -0.34,
    lowerLid: 0.34,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: 0.14,
    headTiltZ: 0.08,
    earWiggleAmp: 0.012,
    smileScaleX: 0.72,
    smileFlipY: 0.5,
    jawBias: 0,
    mouthOpenDefault: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.38,
  },
};

function createSoftPlushTexture(
  baseHex: string,
  accentHex: string,
  anisotropy: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle plush fur micro-strokes for cozy tactile look
  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 1.6;
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 6 + rand() * 10;
    const drift = (rand() - 0.5) * 4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + drift, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = anisotropy;
  return tex;
}

function createPandaHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.32, 44, 34);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.32;
    const nz = z / 0.32;

    // Adorable slightly wide panda silhouette with plush rounded cheeks
    x *= 1.12;
    y *= 0.94;
    z *= 0.96;

    // Soft full lower-cheek chubbiness (classic Pixar panda appeal)
    const cheekBand = Math.exp(-Math.pow((ny + 0.24) / 0.34, 2));
    const cheekSide = Math.exp(-Math.pow((Math.abs(x) - 0.2) / 0.14, 2));
    x += Math.sign(x) * cheekBand * cheekSide * 0.044;
    if (nz > 0.1) {
      z += cheekBand * cheekSide * nz * 0.022;
    }

    // Slightly flatter crown between ears
    if (ny > 0.55) {
      y -= (ny - 0.55) * 0.045;
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildPandaPaw(
  side: -1 | 1,
  blackFurMat: THREE.Material,
  pinkPadMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T
): THREE.Group {
  const paw = new THREE.Group();
  paw.name = side < 0 ? 'bobo_left_paw' : 'bobo_right_paw';

  const palmGeo = track(new THREE.SphereGeometry(0.068, 18, 14));
  const palm = new THREE.Mesh(palmGeo, blackFurMat);
  palm.scale.set(0.96, 1.0, 0.72);
  palm.position.set(0, -0.04, 0);
  palm.castShadow = true;
  paw.add(palm);

  // Cute pink center heart pad on inner front face of paw
  const padGeo = track(new THREE.SphereGeometry(0.032, 12, 10));
  const pad = new THREE.Mesh(padGeo, pinkPadMat);
  pad.scale.set(1.06, 0.88, 0.42);
  pad.position.set(0, -0.048, 0.042);
  paw.add(pad);

  // 4 adorable rounded toe-beans peeking around outer edge
  const toeGeo = track(new THREE.SphereGeometry(0.015, 10, 8));
  const toeOffsets: Array<[number, number]> = [
    [-0.034, -0.015],
    [-0.012, -0.002],
    [0.012, -0.002],
    [0.034, -0.015],
  ];
  for (const [tx, ty] of toeOffsets) {
    const bean = new THREE.Mesh(toeGeo, pinkPadMat);
    bean.scale.set(0.9, 1.05, 0.55);
    bean.position.set(tx * side, -0.08 + ty, 0.038);
    paw.add(bean);
  }

  return paw;
}

function buildPandaFoot(
  side: -1 | 1,
  blackFurMat: THREE.Material,
  pinkPadMat: THREE.Material,
  creamTrimMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T
): THREE.Group {
  const foot = new THREE.Group();
  foot.name = side < 0 ? 'bobo_left_foot' : 'bobo_right_foot';

  // Sole sits flush at local y = -0.105 (ankle at y = 0.105 => world y = 0.00 EXACTLY!)
  const soleGeo = track(new THREE.CylinderGeometry(0.095, 0.102, 0.03, 22));
  const sole = new THREE.Mesh(soleGeo, pinkPadMat);
  sole.scale.set(0.94, 1.0, 1.24);
  sole.position.set(0, -0.09, 0.038);
  sole.castShadow = true;
  sole.receiveShadow = true;
  foot.add(sole);

  const upperGeo = track(new THREE.SphereGeometry(0.102, 22, 16));
  const upper = new THREE.Mesh(upperGeo, blackFurMat);
  upper.scale.set(0.92, 0.68, 1.22);
  upper.position.set(0, -0.044, 0.034);
  upper.castShadow = true;
  foot.add(upper);

  // 3 plush front panda toes peeking forward
  const toeGeo = track(new THREE.SphereGeometry(0.032, 14, 12));
  for (let i = -1; i <= 1; i++) {
    const toe = new THREE.Mesh(toeGeo, blackFurMat);
    toe.scale.set(0.92, 0.78, 1.12);
    toe.position.set(i * 0.044, -0.068, 0.132 - Math.abs(i) * 0.012);
    toe.castShadow = true;
    foot.add(toe);
  }

  // Subtle cream heel fur accent cuff
  const ankleRimGeo = track(new THREE.TorusGeometry(0.072, 0.013, 8, 20));
  ankleRimGeo.rotateX(Math.PI / 2);
  const rim = new THREE.Mesh(ankleRimGeo, creamTrimMat);
  rim.position.set(0, 0.006, -0.004);
  foot.add(rim);

  return foot;
}

/**
 * Builds Bobo — TALK3D's signature original stylized 3D cartoon panda hero.
 * Built 100% in code with soft procedural plush fur, velvety black eye patches,
 * wide-open glossy Pixar eyes (matching studioCharacterRig lid angles),
 * true hinged jaw + teeth + tongue for crisp lip-sync, wiggling panda ears,
 * coral-red hero scarf with gold bell, bamboo leaf backpack, plush rounded paws,
 * and flat grounded feet at y = 0.
 */
export function buildPandaHeroCharacter(
  config: CharacterConfig,
  isSoftwareGl = false
): TalkingRigHandle {
  const maxAnisotropy = isSoftwareGl ? 1 : 4;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(res: T): T => {
    disposables.push(res);
    return res;
  };

  const root = new THREE.Group();
  root.name = 'talk3d_bobo_panda';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bobo_body_pivot';
  root.add(bodyPivot);

  const shadowGeo = track(new THREE.CircleGeometry(0.49, 28));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x050816,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  root.add(shadowMesh);

  // ---------------- PROCEDURAL PLUSH TEXTURES & PBR MATERIALS ----------------
  const creamFurHex = config.skinColor || '#F7F3EA';
  const blackFurHex = config.hairColor || '#1D1E26';
  const scarfHex = config.outfitColor || '#EF4444';
  const accentHex = config.outfitAccent || '#14B8A6';

  const creamFurTex = createSoftPlushTexture(creamFurHex, '#E5DCCB', maxAnisotropy);
  if (creamFurTex) track(creamFurTex);
  const blackFurTex = createSoftPlushTexture(blackFurHex, '#313340', maxAnisotropy);
  if (blackFurTex) track(blackFurTex);

  const hairBump = getSharedHairBumpTexture(maxAnisotropy);
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy);
  const eyeMap = getSharedSoulfulEyeTexture(config.eyeColor || '#4E2A14', maxAnisotropy);

  const whiteFurMat = track(
    new THREE.MeshPhysicalMaterial({
      color: creamFurTex ? 0xffffff : new THREE.Color(creamFurHex),
      ...(creamFurTex ? { map: creamFurTex } : {}),
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.007 } : {}),
      roughness: 0.88,
      metalness: 0.0,
      sheen: 0.55,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color('#FFF8EC'),
    })
  );
  const blackFurMat = track(
    new THREE.MeshPhysicalMaterial({
      color: blackFurTex ? 0xffffff : new THREE.Color(blackFurHex),
      ...(blackFurTex ? { map: blackFurTex } : {}),
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.009 } : {}),
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.42,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#565C73'),
    })
  );
  const patchMat = track(
    new THREE.MeshStandardMaterial({
      color: '#171820',
      roughness: 0.86,
      metalness: 0.0,
    })
  );
  const noseMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#19161A',
      roughness: 0.24,
      metalness: 0.06,
      clearcoat: 0.72,
      clearcoatRoughness: 0.25,
    })
  );
  const pinkPadMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F29DA8',
      roughness: 0.62,
      metalness: 0.0,
    })
  );
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#F472B6',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    })
  );
  const scarfMat = track(
    new THREE.MeshPhysicalMaterial({
      color: scarfHex,
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.008 } : {}),
      roughness: 0.66,
      metalness: 0.04,
      sheen: 0.4,
      sheenRoughness: 0.7,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F5C451',
      roughness: 0.2,
      metalness: 0.92,
    })
  );
  const bambooMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5C9B44',
      roughness: 0.56,
      metalness: 0.02,
    })
  );
  const bambooDarkMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3A6E29',
      roughness: 0.65,
      metalness: 0.0,
    })
  );
  const packLeatherMat = track(
    new THREE.MeshStandardMaterial({
      color: '#8B5A2B',
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.74,
      metalness: 0.04,
    })
  );
  const tealMat = track(
    new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.4,
      metalness: 0.14,
    })
  );
  const lipMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2B2326',
      roughness: 0.6,
      metalness: 0.0,
    })
  );
  const cavityMat = track(
    new THREE.MeshStandardMaterial({
      color: '#4B1220',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.14,
      clearcoat: 0.75,
    })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#EB7180',
      roughness: 0.52,
      metalness: 0.0,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: eyeMap ? 0xffffff : '#FFFFFF',
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
    })
  );

  // ---------------- CHUBBY PLUSH PEAR TORSO & LEGS (flush grounded at y = 0) ----------------
  const legProfile = [
    new THREE.Vector2(0.068, -0.24),
    new THREE.Vector2(0.078, -0.18),
    new THREE.Vector2(0.092, -0.1),
    new THREE.Vector2(0.104, -0.02),
    new THREE.Vector2(0.106, 0.04),
    new THREE.Vector2(0.001, 0.06),
  ];
  const thighGeo = track(new THREE.LatheGeometry(legProfile, 24));
  const shinProfile = [
    new THREE.Vector2(0.066, -0.215),
    new THREE.Vector2(0.074, -0.15),
    new THREE.Vector2(0.082, -0.06),
    new THREE.Vector2(0.078, 0.015),
    new THREE.Vector2(0.001, 0.03),
  ];
  const shinGeo = track(new THREE.LatheGeometry(shinProfile, 24));
  const kneeBlendGeo = track(new THREE.SphereGeometry(0.076, 16, 14));

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'bobo_left_hip' : 'bobo_right_hip';
    hip.position.set(side * 0.14, 0.56, 0);

    const thigh = new THREE.Mesh(thighGeo, blackFurMat);
    thigh.scale.set(1.0, 1.0, 0.96);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'bobo_left_knee' : 'bobo_right_knee';
    knee.position.set(0, -0.24, 0);
    hip.add(knee);

    const kCap = new THREE.Mesh(kneeBlendGeo, blackFurMat);
    knee.add(kCap);

    const shin = new THREE.Mesh(shinGeo, blackFurMat);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.215, 0);
    ankle.rotation.y = side * 0.12;
    ankle.add(buildPandaFoot(side, blackFurMat, pinkPadMat, whiteFurMat, track));
    knee.add(ankle);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Soft plush rounded pear belly
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'bobo_torso';
  torsoGroup.position.set(0, 0.56, 0);
  bodyPivot.add(torsoGroup);

  const bellyProfile = [
    new THREE.Vector2(0.001, -0.09),
    new THREE.Vector2(0.18, -0.08),
    new THREE.Vector2(0.258, -0.015),
    new THREE.Vector2(0.285, 0.085),
    new THREE.Vector2(0.278, 0.21),
    new THREE.Vector2(0.244, 0.34),
    new THREE.Vector2(0.196, 0.44),
    new THREE.Vector2(0.145, 0.49),
    new THREE.Vector2(0.001, 0.5),
  ];
  const bellyGeo = track(new THREE.LatheGeometry(bellyProfile, 32));
  const bellyMesh = new THREE.Mesh(bellyGeo, whiteFurMat);
  bellyMesh.scale.set(1.06, 1.0, 0.92);
  bellyMesh.castShadow = true;
  bellyMesh.receiveShadow = true;
  torsoGroup.add(bellyMesh);

  // Iconic glossy black panda shoulder saddle wrapping upper chest & back smoothly
  const saddleGeo = track(new THREE.SphereGeometry(0.258, 30, 20, 0, Math.PI * 2, 0, Math.PI * 0.48));
  const saddleMesh = new THREE.Mesh(saddleGeo, blackFurMat);
  saddleMesh.scale.set(1.12, 0.72, 0.94);
  saddleMesh.position.set(0, 0.31, -0.005);
  saddleMesh.castShadow = true;
  torsoGroup.add(saddleMesh);

  // Cute plush panda pom-pom tail at lower back
  const tailGeo = track(new THREE.SphereGeometry(0.072, 16, 14));
  const tail = new THREE.Mesh(tailGeo, blackFurMat);
  tail.position.set(0, 0.04, -0.255);
  tail.castShadow = true;
  torsoGroup.add(tail);

  // Signature coral-red hero scarf wrapped smoothly around the neck + gold bell charm
  const scarfCollarGeo = track(new THREE.TorusGeometry(0.188, 0.042, 12, 32));
  scarfCollarGeo.rotateX(Math.PI / 2);
  const scarfCollar = new THREE.Mesh(scarfCollarGeo, scarfMat);
  scarfCollar.scale.set(1.04, 1.0, 0.96);
  scarfCollar.position.set(0, 0.468, 0.004);
  scarfCollar.castShadow = true;
  torsoGroup.add(scarfCollar);

  const scarfKnot = new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 14, 12)), scarfMat);
  scarfKnot.scale.set(1.12, 0.88, 0.78);
  scarfKnot.position.set(0.085, 0.448, 0.175);
  torsoGroup.add(scarfKnot);

  const tailCurve1 = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.085, 0.44, 0.182),
    new THREE.Vector3(0.118, 0.34, 0.228),
    new THREE.Vector3(0.102, 0.24, 0.242),
  ]);
  const scarfTail1 = new THREE.Mesh(track(new THREE.TubeGeometry(tailCurve1, 10, 0.028, 8, false)), scarfMat);
  scarfTail1.scale.set(1.0, 1.0, 0.45);
  scarfTail1.position.z = 0.148;
  torsoGroup.add(scarfTail1);

  const bellRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.018, 0.005, 8, 14)), goldMat);
  bellRing.position.set(0, 0.436, 0.2);
  torsoGroup.add(bellRing);
  const bellBall = new THREE.Mesh(track(new THREE.SphereGeometry(0.032, 16, 14)), goldMat);
  bellBall.position.set(0, 0.41, 0.205);
  bellBall.castShadow = true;
  torsoGroup.add(bellBall);
  const bellSlot = new THREE.Mesh(track(new THREE.BoxGeometry(0.042, 0.008, 0.01)), patchMat);
  bellSlot.position.set(0, 0.398, 0.232);
  torsoGroup.add(bellSlot);

  // Cute leather bamboo backpack tucked neatly on back with fresh green bamboo sprout
  const packGroup = new THREE.Group();
  packGroup.name = 'bobo_bamboo_pack';
  packGroup.position.set(0, 0.275, -0.265);
  const packBody = new THREE.Mesh(track(new THREE.SphereGeometry(0.135, 20, 16)), packLeatherMat);
  packBody.scale.set(1.04, 1.15, 0.56);
  packBody.castShadow = true;
  packGroup.add(packBody);

  const strapGeo = track(new THREE.TorusGeometry(0.245, 0.016, 8, 22, Math.PI * 0.92));
  for (const s of [-1, 1] as const) {
    const strap = new THREE.Mesh(strapGeo, packLeatherMat);
    strap.position.set(s * 0.145, 0.05, 0.2);
    strap.rotation.y = Math.PI * 0.5;
    strap.rotation.z = -Math.PI * 0.42;
    strap.scale.set(0.92, 0.85, 1.0);
    packGroup.add(strap);
  }

  // Fresh green bamboo stalk + 2 crisp leaves peeking above right shoulder!
  const stalk = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.022, 0.32, 10)), bambooMat);
  stalk.position.set(0.095, 0.14, 0.01);
  stalk.rotation.z = -0.26;
  stalk.castShadow = true;
  packGroup.add(stalk);
  for (let i = 0; i < 2; i++) {
    const nodeRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.022, 0.004, 6, 12)), bambooDarkMat);
    nodeRing.rotation.x = Math.PI / 2;
    nodeRing.position.set(0.075 + i * 0.024, 0.08 + i * 0.1, 0.01);
    nodeRing.rotation.y = -0.26;
    packGroup.add(nodeRing);
  }
  const leafGeo = track(new THREE.SphereGeometry(0.045, 10, 8));
  const leaf1 = new THREE.Mesh(leafGeo, bambooMat);
  leaf1.scale.set(1.5, 0.42, 0.22);
  leaf1.position.set(0.18, 0.28, 0.02);
  leaf1.rotation.z = 0.5;
  packGroup.add(leaf1);
  const leaf2 = new THREE.Mesh(leafGeo, bambooDarkMat);
  leaf2.scale.set(1.25, 0.36, 0.2);
  leaf2.position.set(0.11, 0.31, 0.025);
  leaf2.rotation.z = 1.25;
  packGroup.add(leaf2);

  torsoGroup.add(packGroup);

  // ---------------- PLUSH BLACK ARMS + PINK-PAD PAWS ----------------
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.076, 0.165, 8, 16));
  const forearmGeo = track(new THREE.CapsuleGeometry(0.068, 0.15, 8, 16));
  const wristBandGeo = track(new THREE.TorusGeometry(0.064, 0.014, 8, 18));
  wristBandGeo.rotateX(Math.PI / 2);

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'bobo_left_shoulder' : 'bobo_right_shoulder';
    shoulder.position.set(side * 0.265, 0.36, 0.0);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.088, 16, 14)), blackFurMat);
    sCap.castShadow = true;
    shoulder.add(sCap);

    const uArm = new THREE.Mesh(upperArmGeo, blackFurMat);
    uArm.position.y = -0.105;
    uArm.castShadow = true;
    shoulder.add(uArm);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'bobo_left_elbow' : 'bobo_right_elbow';
    elbow.position.set(0, -0.21, 0);
    shoulder.add(elbow);

    const fArm = new THREE.Mesh(forearmGeo, blackFurMat);
    fArm.position.y = -0.095;
    fArm.castShadow = true;
    elbow.add(fArm);

    if (side === -1) {
      const band = new THREE.Mesh(wristBandGeo, tealMat);
      band.position.y = -0.165;
      elbow.add(band);
    }

    const paw = buildPandaPaw(side, blackFurMat, pinkPadMat, track);
    paw.position.set(0, -0.18, 0);
    elbow.add(paw);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, paw };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---------------- SCULPTED BIG EXPRESSIVE PANDA HEAD ----------------
  const headGroup = new THREE.Group();
  headGroup.name = 'bobo_head';
  headGroup.position.set(0, 0.76, 0.025);
  torsoGroup.add(headGroup);

  const headGeo = track(createPandaHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, whiteFurMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Cute round wiggling panda ears with soft pink inner cups
  const earGeo = track(new THREE.SphereGeometry(0.118, 22, 18));
  const earInnerGeo = track(new THREE.SphereGeometry(0.068, 16, 12));
  const createEar = (side: -1 | 1) => {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'bobo_left_ear' : 'bobo_right_ear';
    pivot.position.set(side * 0.25, 0.235, -0.025);
    pivot.rotation.z = side * -0.45;

    const outer = new THREE.Mesh(earGeo, blackFurMat);
    outer.scale.set(1.0, 0.96, 0.56);
    outer.castShadow = true;
    pivot.add(outer);

    const inner = new THREE.Mesh(earInnerGeo, pinkPadMat);
    inner.scale.set(0.88, 0.88, 0.34);
    inner.position.set(0, -0.008, 0.048);
    pivot.add(inner);

    headGroup.add(pivot);
    return pivot;
  };
  const leftEar = createEar(-1);
  const rightEar = createEar(1);

  // Velvety dark teardrop eye patches contoured neatly behind the wide-open eyes
  const patchGeo = track(new THREE.SphereGeometry(0.114, 24, 18));
  for (const s of [-1, 1] as const) {
    const patch = new THREE.Mesh(patchGeo, patchMat);
    patch.scale.set(0.96, 1.18, 0.36);
    patch.position.set(s * 0.125, 0.052, 0.264);
    patch.rotation.z = s * 0.26;
    patch.rotation.y = s * 0.28;
    headGroup.add(patch);
  }

  // Soft rosy pink cheek blush ovals tucked gently under outer eye patches
  const blushGeo = track(new THREE.CircleGeometry(0.056, 20));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.22, 0.72, 1.0);
    blush.position.set(s * 0.215, -0.068, 0.262);
    blush.rotation.y = s * 0.64;
    blush.rotation.x = 0.16;
    headGroup.add(blush);
  }

  // Big bright wide-open glossy Pixar eyes (EXACT proven studioCharacterRig angles!)
  const eyeBallGeo = track(new THREE.SphereGeometry(0.074, 36, 28));
  eyeBallGeo.rotateY(-Math.PI * 0.5);
  const upperLidGeo = track(new THREE.SphereGeometry(0.078, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(
    new THREE.SphereGeometry(0.0775, 26, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
  );
  const lashArcGeo = track(new THREE.TorusGeometry(0.076, 0.0062, 8, 26, Math.PI * 0.78));

  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.12, 0.052, 0.258);

    const eyePivot = new THREE.Group();
    const eyeBall = new THREE.Mesh(eyeBallGeo, eyeMat);
    eyePivot.add(eyeBall);
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, patchMat));
    const lash = new THREE.Mesh(lashArcGeo, noseMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.11);
    lash.position.set(0, -0.005, 0.003);
    upperLid.add(lash);
    upperLid.rotation.x = -1.18;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, patchMat));
    lowerLid.rotation.x = 0.74;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };

  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Expressive tapered eyebrows placed cleanly ABOVE eye patches on white forehead
  const browGeo = track(createEyebrowGeometry(0.115, 0.028, 0.022));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.118, BASE_BROW_Y, 0.252);
    const mesh = new THREE.Mesh(browGeo, patchMat);
    if (side === -1) mesh.scale.x = -1;
    mesh.castShadow = true;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // ---------------- SCULPTED 3D PANDA MUZZLE, BUTTON NOSE & HINGED TALKING JAW ----------------
  const muzzleGroup = new THREE.Group();
  muzzleGroup.name = 'bobo_muzzle';
  muzzleGroup.position.set(0, -0.072, 0.285);
  headGroup.add(muzzleGroup);

  const upperSnoutGeo = track(new THREE.SphereGeometry(0.115, 26, 20));
  const upperSnout = new THREE.Mesh(upperSnoutGeo, whiteFurMat);
  upperSnout.scale.set(1.24, 0.72, 0.78);
  upperSnout.position.set(0, 0.008, 0.01);
  upperSnout.castShadow = true;
  muzzleGroup.add(upperSnout);

  // Glossy adorable rounded oval button nose
  const buttonNose = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 20, 16)), noseMat);
  buttonNose.scale.set(1.28, 0.86, 0.78);
  buttonNose.position.set(0, 0.036, 0.088);
  buttonNose.castShadow = true;
  muzzleGroup.add(buttonNose);

  // Subtle philtrum groove connecting nose to smiling mouth
  const philtrum = new THREE.Mesh(track(new THREE.BoxGeometry(0.012, 0.036, 0.012)), lipMat);
  philtrum.position.set(0, 0.0, 0.094);
  muzzleGroup.add(philtrum);

  // Crisp closed panda W-smile line for silent / idle / smirk poses
  const smileCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.076, 0.004, 0.068),
    new THREE.Vector3(-0.032, -0.018, 0.092),
    new THREE.Vector3(0.0, -0.004, 0.098),
    new THREE.Vector3(0.032, -0.018, 0.092),
    new THREE.Vector3(0.076, 0.004, 0.068),
  ]);
  const closedMouthLine = new THREE.Mesh(track(new THREE.TubeGeometry(smileCurve, 22, 0.0085, 8, false)), lipMat);
  muzzleGroup.add(closedMouthLine);

  // True hinged lower jaw + dark mouth cavity + cute upper/lower teeth + pink tongue!
  const mouthInterior = new THREE.Group();
  mouthInterior.position.set(0, -0.025, 0.052);
  mouthInterior.visible = false;
  muzzleGroup.add(mouthInterior);

  const cavityGeo = track(new THREE.SphereGeometry(0.068, 20, 14));
  const cavityMesh = new THREE.Mesh(cavityGeo, cavityMat);
  cavityMesh.scale.set(1.12, 0.78, 0.65);
  mouthInterior.add(cavityMesh);

  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.078, 0.022, 0.018)), teethMat);
  upperTeeth.position.set(0, 0.026, 0.032);
  mouthInterior.add(upperTeeth);

  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 16, 12)), tongueMat);
  tongue.scale.set(1.18, 0.56, 1.04);
  tongue.position.set(0, -0.026, 0.024);
  mouthInterior.add(tongue);

  const jawPivot = new THREE.Group();
  jawPivot.name = 'bobo_jaw_pivot';
  jawPivot.position.set(0, -0.026, -0.012);
  const chinMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.094, 22, 16)), whiteFurMat);
  chinMesh.scale.set(1.06, 0.56, 0.84);
  chinMesh.position.set(0, -0.032, 0.036);
  chinMesh.castShadow = true;
  jawPivot.add(chinMesh);
  muzzleGroup.add(jawPivot);

  // ---------------- STUDIO STOOL, PROPS & REACTION VFX ----------------
  const stool = createStudioStool(root, disposables, accentHex, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightArm.paw,
    leftHandPivot: leftArm.paw,
    isAnimal: true,
    eyeY: 0.052,
    eyeZ: 0.32,
    crownY: 0.36,
    headScale: 0.92,
    handScale: 0.84,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.12,
    eyeY: 0.04,
    faceZ: 0.34,
    orbitRadius: 0.54,
    veinPos: [0.22, 0.24, 0.26],
  });

  const pandaOv = config.appearanceOverride;
  if (pandaOv?.skinColor) {
    whiteFurMat.map = null;
    whiteFurMat.color.set(pandaOv.skinColor);
  }
  if (pandaOv?.hairColor) {
    blackFurMat.map = null;
    blackFurMat.color.set(pandaOv.hairColor);
    patchMat.color.set(pandaOv.hairColor);
  }
  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: headGroup,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftArm.paw,
      rightHandPivot: rightArm.paw,
      eyeY: 0.052,
      eyeZ: 0.32,
      crownY: 0.36,
      headScale: 0.92,
      earX: 0.32,
      neckY: 0.56,
      neckZ: 0.06,
      isAnimal: true,
      outfitMats: [scarfMat],
      accentMats: [tealMat],
      bottomMats: [packLeatherMat],
      skinMats: [whiteFurMat],
      hairMats: [blackFurMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(7);
  const mixer = new THREE.AnimationMixer(root);

  let blinkTimer = 1.6 + Math.random() * 2.2;
  let blinkPhase = 0;

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update(state: TalkingAnimationState, dt: number) {
      const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
      const t = state.timeSec;
      const energy = THREE.MathUtils.clamp(state.energy, 0, 1);
      const vis = state.visemes ?? ZERO_VISEMES;
      const activeAction: ActionType = state.action ?? 'stand';
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'funny';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });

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
        seedOffset: 7.2,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      // Clean per-frame reset (zero drift / cumulative spin)
      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        ap.bodyRotZ + sm.bodySwayZ
      );

      const stoolScale = state.hideStool ? 0 : ap.stoolScale;
      stool.visible = stoolScale > 0.02 && !hasCustomSeatFurniture(undefined);
      stool.scale.setScalar(Math.max(0.0001, stoolScale));

      const legK = hasCustomMotion ? 16 : 11;
      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX + sm.leftHipAddX, legK, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX + sm.rightHipAddX, legK, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ, legK, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ, legK, safeDt);
      leftLeg.knee.rotation.x = THREE.MathUtils.damp(leftLeg.knee.rotation.x, ap.leftKneeX + sm.leftKneeAddX, legK, safeDt);
      rightLeg.knee.rotation.x = THREE.MathUtils.damp(rightLeg.knee.rotation.x, ap.rightKneeX + sm.rightKneeAddX, legK, safeDt);

      const breath = Math.sin(t * 2.1) * 0.015 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.45) * customFit.torsoX,
        (1 + breath * 0.55) * customFit.torsoY,
        (1 + breath * 0.65) * customFit.torsoZ
      );

      const pose = PANDA_REACTIONS[activeReaction] ?? PANDA_REACTIONS.funny;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + Math.sin(t * 0.72) * 0.03 + sm.headYaw;
        const headPitch = pose.headTiltX + sm.headPitch + Math.sin(t * 1.35) * 0.012 + ap.headAddX;
        const headRoll = pose.headTiltZ + Math.sin(t * 0.92) * 0.016 + sm.headRoll + ap.headAddZ;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, headPitch, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, headRoll, 9, safeDt);
      }

      // Expressive ear wiggles responding to reaction energy, speech & word beats
      const earBeat = Math.sin(t * (state.isSpeaking ? 9.5 : 3.2)) * (pose.earWiggleAmp + sm.beatAccent * 0.08 + (state.isSpeaking ? energy * 0.04 : 0));
      leftEar.rotation.z = 0.45 + earBeat;
      rightEar.rotation.z = -0.45 - earBeat;

      // Natural auto blink using exact studioCharacterRig lid orientation
      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase <= 0) {
        blinkPhase = 0.16;
        blinkTimer = 2.2 + Math.random() * 2.4;
      }
      let blinkWeight = 0;
      if (blinkPhase > 0) {
        blinkPhase -= safeDt;
        blinkWeight = Math.sin((1 - Math.max(0, blinkPhase / 0.16)) * Math.PI);
      }

      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(
        leftEye.upperLid.rotation.x,
        THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, 0.04, blinkWeight),
        22,
        safeDt
      );
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(
        rightEye.upperLid.rotation.x,
        THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden, 0.04, blinkWeight),
        22,
        safeDt
      );
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(
        leftEye.lowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.25, 0.16, blinkWeight),
        22,
        safeDt
      );
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(
        rightEye.lowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid + sm.eyeWiden * 0.25, 0.16, blinkWeight),
        22,
        safeDt
      );

      const gazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.42 + sm.gazeYaw, -0.24, 0.24);
      leftEye.eyePivot.rotation.set(sm.gazePitch, gazeY, 0);
      rightEye.eyePivot.rotation.set(sm.gazePitch, gazeY, 0);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift + sm.browAsym * 0.016, 14, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift - sm.browAsym * 0.016, 14, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym * 0.42, 14, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR + sm.browAsym * 0.42, 14, safeDt);

      // True hinged jaw lip-sync (tightly shut on MBP/rest, wide crisp opening on AA/OH)
      const speechOpen = THREE.MathUtils.clamp(
        vis.AA * 0.92 +
          vis.OH * 0.72 +
          vis.EE * 0.38 +
          vis.IH * 0.28 +
          vis.OU * 0.48 +
          (state.isSpeaking ? energy * 0.2 : 0) -
          vis.MBP * 0.7,
        0,
        0.96
      );
      const targetJaw = pose.mouthOpenDefault ? Math.max(pose.jawBias, speechOpen) : speechOpen;
      const jawOpenAmt = THREE.MathUtils.clamp(targetJaw, 0, 0.98);
      const showOpenMouth = pose.mouthOpenDefault || (state.isSpeaking && jawOpenAmt > 0.09);

      jawPivot.rotation.x = THREE.MathUtils.damp(jawPivot.rotation.x, jawOpenAmt * 0.46, 22, safeDt);
      mouthInterior.visible = showOpenMouth;
      closedMouthLine.visible = !showOpenMouth;

      if (showOpenMouth) {
        const smileSpread = THREE.MathUtils.clamp(
          vis.EE * 0.24 + vis.IH * 0.14 - vis.OH * 0.18 - vis.OU * 0.28,
          -0.3,
          0.26
        );
        mouthInterior.scale.x = THREE.MathUtils.damp(mouthInterior.scale.x, 0.95 + smileSpread, 20, safeDt);
        mouthInterior.scale.y = THREE.MathUtils.damp(mouthInterior.scale.y, 0.45 + jawOpenAmt * 0.88, 20, safeDt);
        upperTeeth.visible = pose.teethVisible || jawOpenAmt > 0.18;
        tongue.visible = pose.tongueVisible || jawOpenAmt > 0.32;
        tongue.position.y = THREE.MathUtils.damp(tongue.position.y, -0.028 + jawOpenAmt * 0.012, 16, safeDt);
      } else {
        closedMouthLine.scale.set(pose.smileScaleX, pose.smileFlipY, 1.0);
      }

      // Expressive waving/talking panda arms (clean override blend for all 15 actions & Motion Mimic)
      const idleLShX = 0.04 + sm.leftShoulderAddX;
      const idleLShZ = -0.2 - Math.sin(t * 1.35) * 0.025 + sm.leftShoulderAddZ;
      const idleLElX = -0.28 + sm.leftElbowAddX;

      const idleRShX = -0.26 + sm.rightShoulderAddX;
      const idleRShZ = 0.24 + Math.sin(t * 1.65) * 0.03 + sm.rightShoulderAddZ;
      const idleRElX = -0.58 + sm.rightElbowAddX;

      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;

      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(
        leftArm.shoulder.rotation.x,
        THREE.MathUtils.lerp(idleLShX, ap.leftArmAddX, armBlend),
        armK,
        safeDt
      );
      leftArm.shoulder.rotation.y = THREE.MathUtils.damp(
        leftArm.shoulder.rotation.y,
        sm.leftShoulderAddY * (1 - armBlend),
        armK,
        safeDt
      );
      leftArm.shoulder.rotation.z = THREE.MathUtils.damp(
        leftArm.shoulder.rotation.z,
        THREE.MathUtils.lerp(idleLShZ, ap.leftArmAddZ, armBlend),
        armK,
        safeDt
      );
      leftArm.elbow.rotation.x = THREE.MathUtils.damp(
        leftArm.elbow.rotation.x,
        THREE.MathUtils.lerp(idleLElX, (ap.leftElbowAddX ?? 0) - 0.28, armBlend),
        armK,
        safeDt
      );
      leftArm.elbow.rotation.z = THREE.MathUtils.damp(
        leftArm.elbow.rotation.z,
        sm.leftElbowAddZ * (1 - armBlend),
        armK,
        safeDt
      );
      leftArm.paw.rotation.x = THREE.MathUtils.damp(leftArm.paw.rotation.x, sm.leftWristAddX * (1 - armBlend), armK, safeDt);
      leftArm.paw.rotation.z = THREE.MathUtils.damp(leftArm.paw.rotation.z, sm.leftWristAddZ * (1 - armBlend), armK, safeDt);

      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(
        rightArm.shoulder.rotation.x,
        THREE.MathUtils.lerp(idleRShX, ap.rightArmAddX, armBlend),
        armK,
        safeDt
      );
      rightArm.shoulder.rotation.y = THREE.MathUtils.damp(
        rightArm.shoulder.rotation.y,
        sm.rightShoulderAddY * (1 - armBlend),
        armK,
        safeDt
      );
      rightArm.shoulder.rotation.z = THREE.MathUtils.damp(
        rightArm.shoulder.rotation.z,
        THREE.MathUtils.lerp(idleRShZ, ap.rightArmAddZ, armBlend),
        armK,
        safeDt
      );
      rightArm.elbow.rotation.x = THREE.MathUtils.damp(
        rightArm.elbow.rotation.x,
        THREE.MathUtils.lerp(idleRElX, (ap.rightElbowAddX ?? 0) - 0.28, armBlend),
        armK,
        safeDt
      );
      rightArm.elbow.rotation.z = THREE.MathUtils.damp(
        rightArm.elbow.rotation.z,
        sm.rightElbowAddZ * (1 - armBlend),
        armK,
        safeDt
      );
      rightArm.paw.rotation.x = THREE.MathUtils.damp(rightArm.paw.rotation.x, sm.rightWristAddX * (1 - armBlend), armK, safeDt);
      rightArm.paw.rotation.z = THREE.MathUtils.damp(rightArm.paw.rotation.z, sm.rightWristAddZ * (1 - armBlend), armK, safeDt);

      props.update(state.prop ?? 'none', t, energy);
      vfx.update(activeReaction, t, energy, state.onsetStrength ?? 0);
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      props.dispose();
      for (const d of disposables) {
        try {
          d.dispose();
        } catch {
          // Ignore already disposed resources
        }
      }
    },
  };
}
