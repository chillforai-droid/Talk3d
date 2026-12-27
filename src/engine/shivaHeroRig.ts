import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { hasCustomSeatFurniture } from '../config/appConfig';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import {
  createEyebrowGeometry,
  createSmileCavityGeometry,
  createTongueGeometry,
  createUpperTeethGeometry,
} from './charStudio/geometry';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSkinColorTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { applyUniversalCustomization } from './universalCustomizer';

interface ShivaReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  mouthPosY: number;
  mouthScaleX: number;
  mouthScaleY: number;
  closedFlipY: number;
  cavityOpen: boolean;
  teethVisible: boolean;
  tongueVisible: boolean;
  trinetraGlow: number;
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

const BASE_BROW_Y = 0.112;
const BASE_MOUTH_Y = -0.112;

const SHIVA_REACTIONS: Record<ReactionType, ShivaReactionPose> = {
  love: {
    upperLid: -1.1,
    lowerLid: 0.66,
    browYL: BASE_BROW_Y + 0.008,
    browYR: BASE_BROW_Y + 0.008,
    browRotZL: 0.05,
    browRotZR: -0.05,
    headTiltX: -0.02,
    headTiltZ: 0.04,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthScaleX: 1.04,
    mouthScaleY: 0.88,
    closedFlipY: 1.06,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.4,
  },
  funny: {
    upperLid: -1.18,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.02,
    browRotZL: -0.04,
    browRotZR: 0.12,
    headTiltX: -0.03,
    headTiltZ: 0.055,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthScaleX: 1.08,
    mouthScaleY: 0.96,
    closedFlipY: 1.1,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.35,
  },
  laughing: {
    upperLid: -0.34,
    lowerLid: 0.28,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.06,
    headTiltZ: 0.03,
    mouthPosY: BASE_MOUTH_Y + 0.006,
    mouthScaleX: 1.12,
    mouthScaleY: 1.16,
    closedFlipY: 1.15,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    trinetraGlow: 0.55,
  },
  party: {
    upperLid: -1.2,
    lowerLid: 0.74,
    browYL: BASE_BROW_Y + 0.016,
    browYR: BASE_BROW_Y + 0.016,
    browRotZL: -0.04,
    browRotZR: 0.04,
    headTiltX: -0.04,
    headTiltZ: 0.05,
    mouthPosY: BASE_MOUTH_Y + 0.005,
    mouthScaleX: 1.08,
    mouthScaleY: 1.02,
    closedFlipY: 1.1,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    trinetraGlow: 0.65,
  },
  sad: {
    upperLid: -0.68,
    lowerLid: 0.44,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.16,
    browRotZR: -0.16,
    headTiltX: 0.09,
    headTiltZ: -0.04,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthScaleX: 0.88,
    mouthScaleY: 0.76,
    closedFlipY: -0.78,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.2,
  },
  crying: {
    upperLid: -0.36,
    lowerLid: 0.24,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.22,
    browRotZR: -0.22,
    headTiltX: 0.12,
    headTiltZ: 0.02,
    mouthPosY: BASE_MOUTH_Y - 0.012,
    mouthScaleX: 0.9,
    mouthScaleY: 0.96,
    closedFlipY: -0.92,
    cavityOpen: true,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.22,
  },
  angry: {
    upperLid: -0.74,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y - 0.022,
    browYR: BASE_BROW_Y - 0.022,
    browRotZL: -0.24,
    browRotZR: 0.24,
    headTiltX: 0.06,
    headTiltZ: 0,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthScaleX: 0.92,
    mouthScaleY: 0.8,
    closedFlipY: -0.65,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 1.15,
  },
  shocked: {
    upperLid: -1.32,
    lowerLid: 0.92,
    browYL: BASE_BROW_Y + 0.036,
    browYR: BASE_BROW_Y + 0.036,
    browRotZL: -0.02,
    browRotZR: 0.02,
    headTiltX: -0.06,
    headTiltZ: 0,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthScaleX: 0.84,
    mouthScaleY: 1.2,
    closedFlipY: 0.5,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    trinetraGlow: 0.9,
  },
  scared: {
    upperLid: -1.24,
    lowerLid: 0.82,
    browYL: BASE_BROW_Y + 0.026,
    browYR: BASE_BROW_Y + 0.026,
    browRotZL: 0.18,
    browRotZR: -0.18,
    headTiltX: 0.04,
    headTiltZ: 0.03,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthScaleX: 0.88,
    mouthScaleY: 0.9,
    closedFlipY: -0.7,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.35,
  },
  sleepy: {
    upperLid: -0.26,
    lowerLid: 0.3,
    browYL: BASE_BROW_Y - 0.006,
    browYR: BASE_BROW_Y - 0.006,
    browRotZL: 0.05,
    browRotZR: -0.05,
    headTiltX: 0.08,
    headTiltZ: 0.06,
    mouthPosY: BASE_MOUTH_Y - 0.006,
    mouthScaleX: 0.88,
    mouthScaleY: 0.72,
    closedFlipY: 0.65,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    trinetraGlow: 0.3,
  },
};

function createTigerStripeTexture(baseHex: string, anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#1F1308';
  for (let i = 0; i < 14; i++) {
    const y = (i / 14) * h + 6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(w * 0.25, y + 10, w * 0.45, y - 4);
    ctx.quadraticCurveTo(w * 0.25, y + 2, 0, y + 12);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(w, y + 8);
    ctx.quadraticCurveTo(w * 0.72, y + 18, w * 0.54, y + 4);
    ctx.quadraticCurveTo(w * 0.72, y + 10, w, y + 20);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1.5);
  tex.anisotropy = anisotropy;
  return tex;
}

function createHaloAuraTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cx = size / 2;
  const cy = size / 2;
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, size * 0.5);
  grad.addColorStop(0, 'rgba(224, 242, 254, 0.85)');
  grad.addColorStop(0.42, 'rgba(125, 211, 252, 0.52)');
  grad.addColorStop(0.75, 'rgba(56, 189, 248, 0.16)');
  grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-6, 48);
    ctx.lineTo(0, 122);
    ctx.lineTo(6, 48);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSculptedShivaHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.246, 44, 34);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.246;
    if (ny < -0.1) {
      const t = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1.0 - t * 0.14;
      z *= 1.0 - t * 0.06;
      if (z > 0.02) z += Math.pow(t, 1.3) * 0.016;
    }
    if (ny > -0.35 && ny < 0.05 && z > 0.04) {
      const cheek = Math.exp(-Math.pow((ny + 0.08) / 0.22, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.13) / 0.09, 2));
      z += cheek * 0.016;
      x += Math.sign(x) * cheek * 0.008;
    }
    if (ny > 0.1 && ny < 0.42 && z > 0.04) {
      z -= 0.008;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createDivineHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const root = new THREE.Group();
  root.name = side === -1 ? 'shiva_hand_l' : 'shiva_hand_r';

  const wrist = new THREE.Mesh(track(new THREE.SphereGeometry(0.031, 14, 12)), skinMat);
  wrist.scale.set(0.96, 1.0, 0.72);
  root.add(wrist);

  const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.038, 18, 14)), skinMat);
  palm.scale.set(0.96, 1.04, 0.56);
  palm.position.set(0, -0.031, 0.002);
  palm.castShadow = true;
  root.add(palm);

  const knuckle = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0165, 0.038, 6, 10)), skinMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.scale.set(1.0, 1.0, 0.68);
  knuckle.position.set(0, -0.058, 0.002);
  root.add(knuckle);

  const fingers: THREE.Group[] = [];
  const fConfigs = [
    { x: 0.023, len: 0.044, r: 0.008, fan: 0.08, curl: 0.24 },
    { x: 0.0075, len: 0.05, r: 0.0082, fan: 0.02, curl: 0.3 },
    { x: -0.0075, len: 0.046, r: 0.0078, fan: -0.04, curl: 0.36 },
    { x: -0.023, len: 0.036, r: 0.0072, fan: -0.1, curl: 0.42 },
  ];
  for (const fc of fConfigs) {
    const fPivot = new THREE.Group();
    fPivot.position.set(fc.x * side, -0.058, 0.003);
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
  thumb.position.set(0.03 * side, -0.028, 0.008);
  thumb.rotation.set(-0.22, 0, side * 0.56);
  const thumbMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0088, 0.032, 6, 10)), skinMat);
  thumbMesh.position.y = -0.018;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}

/**
 * Original TALK3D flagship Lord Shiva 3D Hero rig ("Shiva · भगवान शिव").
 * Built 100% in code with serene ash-blue Neelkanth skin, rotating icy-divine Prabhamandal aura,
 * spotless forehead with Tripundra Bhasma & glowing Trinetra (third eye), Jata top-knot with silver
 * Crescent Moon (Chandra) & Ganga stream, coiled sacred Vasuki cobra around neck, Rudraksha mala,
 * full floor-length tiger-stripe Vyaghra Charm dhoti (legs completely covered), seamless arms,
 * golden Trishul with Damru, and full universal live customization support.
 */
export function buildShivaHeroCharacter(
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
  root.name = `talk3d_shiva_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'shiva_body_pivot';
  root.add(bodyPivot);

  // Ground shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.5, 36));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0b1228,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.004;
  bodyPivot.add(shadowMesh);

  // Iconic colors & procedural PBR textures
  const skinHex = config.skinColor || '#7DA8C9';
  const dhotiHex = config.outfitColor || '#D97706';
  const snakeHex = config.outfitAccent || '#16A34A';
  const hairHex = config.hairColor || '#1E1B24';
  const eyeHex = config.eyeColor || '#1E293B';

  const skinBump = getSharedSkinBumpTexture(maxAnisotropy) ?? undefined;
  const hairBump = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const skinMap = getSharedSkinColorTexture(skinHex, '#93C5FD', 0.16, maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;
  const tigerTex = createTigerStripeTexture(dhotiHex, maxAnisotropy);
  if (tigerTex) track(tigerTex);
  const haloTex = createHaloAuraTexture(maxAnisotropy);
  if (haloTex) track(haloTex);

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinMap ? 0xffffff : new THREE.Color(skinHex),
      ...(skinMap ? { map: skinMap } : {}),
      ...(skinBump ? { bumpMap: skinBump, bumpScale: 0.002 } : {}),
      roughness: 0.54,
      metalness: 0.02,
      sheen: 0.36,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color('#E0F2FE'),
    })
  );
  const dhotiMat = track(
    new THREE.MeshPhysicalMaterial({
      color: tigerTex ? 0xffffff : new THREE.Color(dhotiHex),
      ...(tigerTex ? { map: tigerTex } : {}),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.007 } : {}),
      roughness: 0.68,
      metalness: 0.02,
    })
  );
  const snakeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(snakeHex),
      roughness: 0.32,
      metalness: 0.12,
      clearcoat: 0.55,
    })
  );
  const rudrakshaMat = track(
    new THREE.MeshStandardMaterial({
      color: '#5C2C16',
      roughness: 0.72,
      metalness: 0.08,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F5C451',
      roughness: 0.22,
      metalness: 0.86,
      emissive: '#92400E',
      emissiveIntensity: 0.1,
    })
  );
  const moonMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      emissive: '#BAE6FD',
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.4,
    })
  );
  const gangaMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#38BDF8',
      emissive: '#0284C7',
      emissiveIntensity: 0.25,
      roughness: 0.14,
      transparent: true,
      opacity: 0.85,
    })
  );
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hairHex),
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.007 } : {}),
      roughness: 0.44,
      metalness: 0.08,
      clearcoat: 0.42,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    })
  );
  const lashMat = track(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.44 }));
  const bhasmaMat = track(new THREE.MeshStandardMaterial({ color: '#F8FAFC', roughness: 0.6 }));
  const trinetraMat = track(
    new THREE.MeshStandardMaterial({
      color: '#EF4444',
      emissive: '#DC2626',
      emissiveIntensity: 0.4,
      roughness: 0.2,
    })
  );
  const lipMat = track(new THREE.MeshPhysicalMaterial({ color: '#9D6B7D', roughness: 0.4 }));
  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#45121E', roughness: 0.92 }));
  const teethMat = track(new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', roughness: 0.2, clearcoat: 0.6 }));
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: '#E36B73', roughness: 0.52 }));
  const damruMat = track(new THREE.MeshStandardMaterial({ color: '#B45309', roughness: 0.55 }));

  // ---------------- FULL FLOOR-LENGTH VYAGHRA CHARM DHOTI (Legs completely covered!) ----------------
  const dhotiProfile = [
    new THREE.Vector2(0.001, 0.012),
    new THREE.Vector2(0.282, 0.012),
    new THREE.Vector2(0.276, 0.12),
    new THREE.Vector2(0.264, 0.32),
    new THREE.Vector2(0.244, 0.52),
    new THREE.Vector2(0.218, 0.7),
    new THREE.Vector2(0.17, 0.86),
  ];
  const dhotiMesh = new THREE.Mesh(track(new THREE.LatheGeometry(dhotiProfile, 42)), dhotiMat);
  dhotiMesh.name = 'shiva_dhoti';
  dhotiMesh.scale.set(1.04, 1.0, 0.86);
  dhotiMesh.castShadow = true;
  dhotiMesh.receiveShadow = true;
  bodyPivot.add(dhotiMesh);

  // Waistband Rudraksha belt + golden edge hem
  const waistBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.172, 0.016, 10, 34)), rudrakshaMat);
  waistBand.rotation.x = Math.PI / 2;
  waistBand.position.y = 0.865;
  waistBand.scale.set(1.04, 0.86, 1.0);
  bodyPivot.add(waistBand);

  const hemTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.28, 0.014, 10, 42)), goldMat);
  hemTrim.rotation.x = Math.PI / 2;
  hemTrim.position.y = 0.026;
  hemTrim.scale.set(1.04, 0.86, 1.0);
  bodyPivot.add(hemTrim);

  // Hidden internal leg anchors (keeps walk/dance contract while cleanly covered)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.088, 0.78, 0);
    hip.visible = false;
    const knee = new THREE.Group();
    knee.position.set(0, -0.34, 0);
    hip.add(knee);
    bodyPivot.add(hip);
    return { hip, knee };
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---------------- SERENE ASH-BLUE TORSO, RUDRAKSHA MALA & SACRED VASUKI COBRA ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'shiva_torso';
  torsoGroup.position.set(0, 0.865, 0);
  bodyPivot.add(torsoGroup);

  const torsoProfile = [
    new THREE.Vector2(0.148, 0.0),
    new THREE.Vector2(0.165, 0.14),
    new THREE.Vector2(0.188, 0.3),
    new THREE.Vector2(0.182, 0.42),
    new THREE.Vector2(0.092, 0.465),
  ];
  const torsoMesh = new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, 32)), skinMat);
  torsoMesh.scale.set(1.04, 1.0, 0.78);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Subtle Neelkanth (indigo throat) tint collar
  const throatTint = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.068, 18, 14)),
    track(new THREE.MeshBasicMaterial({ color: '#1E3A8A', transparent: true, opacity: 0.28, depthWrite: false }))
  );
  throatTint.scale.set(1.0, 0.65, 0.65);
  throatTint.position.set(0, 0.468, 0.036);
  torsoGroup.add(throatTint);

  // Sacred Rudraksha Mala necklace draping across chest
  const malaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, 0.44, 0.075),
    new THREE.Vector3(-0.105, 0.25, 0.148),
    new THREE.Vector3(0, 0.09, 0.168),
    new THREE.Vector3(0.105, 0.25, 0.148),
    new THREE.Vector3(0.095, 0.44, 0.075),
  ]);
  for (let i = 0; i <= 18; i++) {
    const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 10, 8)), rudrakshaMat);
    bead.position.copy(malaCurve.getPoint(i / 18));
    torsoGroup.add(bead);
  }

  // Coiled protective Vasuki Nag (sacred serpent) around Shiva's neck!
  const nagPivot = new THREE.Group();
  nagPivot.name = 'shiva_vasuki_nag';
  nagPivot.position.set(0, 0.455, 0.012);
  const nagCoil = new THREE.Mesh(track(new THREE.TorusGeometry(0.132, 0.022, 10, 32)), snakeMat);
  nagCoil.rotation.x = Math.PI * 0.48;
  nagCoil.castShadow = true;
  nagPivot.add(nagCoil);
  // Subtle raised hood & serpent head resting on left shoulder side
  const nagNeck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.02, 0.022, 0.12, 12)), snakeMat);
  nagNeck.position.set(0.135, 0.055, 0.065);
  nagNeck.rotation.z = -0.18;
  nagPivot.add(nagNeck);
  const nagHood = new THREE.Mesh(track(new THREE.SphereGeometry(0.044, 14, 12)), snakeMat);
  nagHood.scale.set(1.1, 1.25, 0.45);
  nagHood.position.set(0.145, 0.115, 0.072);
  nagPivot.add(nagHood);
  const nagHead = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 12, 10)), snakeMat);
  nagHead.scale.set(1.0, 0.72, 1.28);
  nagHead.position.set(0.145, 0.125, 0.092);
  nagPivot.add(nagHead);
  torsoGroup.add(nagPivot);

  // ---------------- SEAMLESS ARMS, RUDRAKSHA BANDS & GOLDEN TRISHUL + DAMRU ----------------
  const upperArmProfile = [
    new THREE.Vector2(0.041, -0.225),
    new THREE.Vector2(0.044, -0.17),
    new THREE.Vector2(0.048, -0.1),
    new THREE.Vector2(0.05, -0.02),
    new THREE.Vector2(0.001, 0.01),
  ];
  const upperArmGeo = track(new THREE.LatheGeometry(upperArmProfile, 22));
  const elbowJointGeo = track(new THREE.SphereGeometry(0.041, 16, 14));
  const foreArmProfile = [
    new THREE.Vector2(0.031, -0.205),
    new THREE.Vector2(0.034, -0.155),
    new THREE.Vector2(0.04, -0.095),
    new THREE.Vector2(0.042, -0.04),
    new THREE.Vector2(0.041, 0.0),
    new THREE.Vector2(0.001, 0.01),
  ];
  const foreArmGeo = track(new THREE.LatheGeometry(foreArmProfile, 22));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.194, 0.398, 0);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.054, 16, 14)), skinMat);
    sCap.castShadow = true;
    shoulder.add(sCap);
    shoulder.add(new THREE.Mesh(upperArmGeo, skinMat));

    const armBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.048, 0.0085, 8, 22)), rudrakshaMat);
    armBand.rotation.x = Math.PI / 2;
    armBand.position.y = -0.095;
    shoulder.add(armBand);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.225, 0);
    shoulder.add(elbow);
    elbow.add(new THREE.Mesh(elbowJointGeo, skinMat));
    elbow.add(new THREE.Mesh(foreArmGeo, skinMat));

    const wristBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.033, 0.0065, 8, 20)), rudrakshaMat);
    wristBand.rotation.x = Math.PI / 2;
    wristBand.position.y = -0.18;
    elbow.add(wristBand);

    const hand = createDivineHand(side, skinMat, track);
    hand.root.position.set(0, -0.205, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Iconic Golden Trishul (Trident) + tied Damru drum held gracefully in right hand!
  const trishulGroup = new THREE.Group();
  trishulGroup.name = 'shiva_trishul';
  trishulGroup.position.set(0.03, 0.08, 0.03);
  trishulGroup.rotation.z = -0.12;
  const shaft = new THREE.Mesh(track(new THREE.CylinderGeometry(0.014, 0.012, 1.38, 12)), goldMat);
  shaft.position.y = 0.02;
  shaft.castShadow = true;
  trishulGroup.add(shaft);
  // Center spearhead
  const centerProng = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.24, 10)), goldMat);
  centerProng.position.y = 0.78;
  trishulGroup.add(centerProng);
  // Left & right curved trident prongs
  for (const s of [-1, 1] as const) {
    const prongCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.56, 0),
      new THREE.Vector3(s * 0.095, 0.58, 0),
      new THREE.Vector3(s * 0.11, 0.72, 0),
    ]);
    const prong = new THREE.Mesh(track(new THREE.TubeGeometry(prongCurve, 14, 0.013, 8, false)), goldMat);
    trishulGroup.add(prong);
    const tip = new THREE.Mesh(track(new THREE.ConeGeometry(0.02, 0.08, 8)), goldMat);
    tip.position.set(s * 0.11, 0.75, 0);
    trishulGroup.add(tip);
  }
  // Tied hourglass Damru drum near upper shaft
  const damruGroup = new THREE.Group();
  damruGroup.position.set(0.055, 0.42, 0.01);
  damruGroup.rotation.z = 0.4;
  const drumTop = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.055, 14)), damruMat);
  drumTop.rotation.x = Math.PI;
  drumTop.position.y = 0.025;
  damruGroup.add(drumTop);
  const drumBot = new THREE.Mesh(track(new THREE.ConeGeometry(0.044, 0.055, 14)), damruMat);
  drumBot.position.y = -0.025;
  damruGroup.add(drumBot);
  trishulGroup.add(damruGroup);
  rightArm.hand.root.add(trishulGroup);

  // ---------------- HEAD, DIVINE AURA, TRIPUNDRA, TRINETRA, JATA, CHANDRA & GANGA ----------------
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.064, 0.078, 0.14, 18)), skinMat);
  neck.position.set(0, 0.505, -0.002);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'shiva_head';
  headGroup.position.set(0, 0.72, 0.014);
  torsoGroup.add(headGroup);

  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(haloTex ? { map: haloTex } : { color: '#7DD3FC' }),
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.98, 0.98)), haloMat);
  haloMesh.name = 'shiva_divine_halo';
  haloMesh.position.set(0, 0.06, -0.29);
  headGroup.add(haloMesh);

  const headMesh = new THREE.Mesh(track(createSculptedShivaHeadGeometry()), skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Iconic Bhasma Tripundra (three horizontal white sacred ash stripes) on clean forehead
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.115 - i * 0.01, 0.0085, 0.008)), bhasmaMat);
    stripe.position.set(0, 0.138 + i * 0.018, 0.232 - i * 0.004);
    headGroup.add(stripe);
  }
  // Glowing Third Eye (Trinetra) centered vertically on forehead
  const trinetraMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 12, 10)), trinetraMat);
  trinetraMesh.scale.set(0.55, 1.35, 0.45);
  trinetraMesh.position.set(0, 0.156, 0.234);
  headGroup.add(trinetraMesh);

  // Ears
  const earGeo = track(new THREE.SphereGeometry(0.048, 16, 14));
  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.42, 1.0, 0.72);
    ear.position.set(s * 0.236, -0.004, -0.012);
    ear.rotation.z = s * -0.14;
    headGroup.add(ear);
  }

  // Sculpted nose
  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.025, 18, 14)), skinMat);
  nose.scale.set(1.04, 0.82, 1.06);
  nose.position.set(0, -0.026, 0.234);
  headGroup.add(nose);

  // Serene eyes
  const eyeBallGeo = track(new THREE.SphereGeometry(0.06, 34, 26));
  eyeBallGeo.rotateY(-Math.PI * 0.5);
  const upperLidGeo = track(new THREE.SphereGeometry(0.064, 26, 14, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(new THREE.SphereGeometry(0.0635, 24, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48));
  const lashArcGeo = track(new THREE.TorusGeometry(0.062, 0.0065, 8, 26, Math.PI * 0.8));

  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.088, 0.032, 0.184);
    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(eyeBallGeo, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, skinMat));
    const lash = new THREE.Mesh(lashArcGeo, lashMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.1);
    lash.position.set(0, -0.005, 0.003);
    upperLid.add(lash);
    upperLid.rotation.x = -1.12;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, skinMat));
    lowerLid.rotation.x = 0.68;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Calm strong eyebrows
  const browGeo = track(createEyebrowGeometry(0.098, 0.022, 0.018));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.09, BASE_BROW_Y, 0.228);
    const mesh = new THREE.Mesh(browGeo, hairMat);
    if (side === -1) mesh.scale.x = -1;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // Peaceful smiling mouth + viseme lip-sync
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'shiva_mouth';
  mouthGroup.position.set(0, BASE_MOUTH_Y, 0.226);
  headGroup.add(mouthGroup);

  const mouthCavityGroup = new THREE.Group();
  mouthCavityGroup.scale.setScalar(0.8);
  mouthGroup.add(mouthCavityGroup);
  mouthCavityGroup.add(new THREE.Mesh(track(createSmileCavityGeometry()), cavityMat));
  const upperTeethMesh = new THREE.Mesh(track(createUpperTeethGeometry()), teethMat);
  upperTeethMesh.position.z = 0.004;
  mouthCavityGroup.add(upperTeethMesh);
  const tongueMesh = new THREE.Mesh(track(createTongueGeometry()), tongueMat);
  tongueMesh.position.set(0, -0.02, 0.005);
  mouthCavityGroup.add(tongueMesh);

  const closedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.056, 0.008, 0),
    new THREE.Vector3(0, -0.01, 0.014),
    new THREE.Vector3(0.056, 0.008, 0),
  ]);
  const closedMouthLine = new THREE.Mesh(track(new THREE.TubeGeometry(closedCurve, 18, 0.0095, 10, false)), lipMat);
  mouthGroup.add(closedMouthLine);

  // Flowing Jata hair (strictly behind forehead!) + high coiled Jata top-knot + Chandra Moon + Ganga stream!
  const hairGroup = new THREE.Group();
  hairGroup.name = 'shiva_jata_hair';
  headGroup.add(hairGroup);

  const crownBack = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.256, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.44)),
    hairMat
  );
  crownBack.scale.set(1.03, 1.04, 1.02);
  crownBack.rotation.x = -0.44;
  crownBack.position.set(0, 0.068, -0.064);
  hairGroup.add(crownBack);

  for (const s of [-1, 1] as const) {
    const lock = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.052, 0.34, 8, 12)), hairMat);
    lock.position.set(s * 0.24, -0.1, -0.035);
    lock.rotation.z = s * 0.12;
    lock.castShadow = true;
    hairGroup.add(lock);
  }

  // Tall Jata ascetic top-knot bun
  const jataBun = new THREE.Mesh(track(new THREE.SphereGeometry(0.135, 22, 18)), hairMat);
  jataBun.name = 'shiva_jata_bun';
  jataBun.scale.set(0.95, 1.24, 0.92);
  jataBun.position.set(0, 0.335, -0.025);
  jataBun.castShadow = true;
  hairGroup.add(jataBun);

  // Gleaming Crescent Moon (Chandra) resting cleanly on side of Jata bun
  const chandra = new THREE.Mesh(track(new THREE.TorusGeometry(0.072, 0.015, 10, 26, Math.PI * 1.2)), moonMat);
  chandra.name = 'shiva_chandra';
  chandra.position.set(0.095, 0.34, 0.04);
  chandra.rotation.z = 0.55;
  hairGroup.add(chandra);

  // Gentle flowing holy Ganga water arc springing upward from top of Jata bun
  const gangaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.02, 0.45, -0.02),
    new THREE.Vector3(-0.09, 0.54, -0.04),
    new THREE.Vector3(-0.18, 0.42, -0.08),
    new THREE.Vector3(-0.24, 0.22, -0.12),
  ]);
  const gangaMesh = new THREE.Mesh(track(new THREE.TubeGeometry(gangaCurve, 18, 0.016, 8, false)), gangaMat);
  hairGroup.add(gangaMesh);

  // ---------------- STUDIO STOOL, PROPS, VFX & UNIVERSAL CUSTOMIZER ----------------
  const stool = createStudioStool(root, disposables, dhotiHex, 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightArm.hand.root,
    leftHandPivot: leftArm.hand.root,
    isAnimal: false,
    eyeY: 0.032,
    eyeZ: 0.248,
    crownY: 0.38,
    headScale: 0.72,
    handScale: 0.66,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.09,
    eyeY: 0.02,
    faceZ: 0.25,
    orbitRadius: 0.48,
    veinPos: [0.16, 0.19, 0.22],
  });

  const ov = config.appearanceOverride;
  if (ov?.outfitColor) {
    dhotiMat.map = null;
    dhotiMat.color.set(ov.outfitColor);
  }
  if (ov?.skinColor) {
    skinMat.map = null;
    skinMat.color.set(ov.skinColor);
  }
  const customFit = applyUniversalCustomization(
    config,
    {
      root,
      headPivot: headGroup,
      bodyPivot,
      torsoGroup,
      leftHandPivot: leftArm.hand.root,
      rightHandPivot: rightArm.hand.root,
      eyeY: 0.032,
      eyeZ: 0.248,
      crownY: 0.36,
      headScale: 0.72,
      earX: 0.24,
      neckY: 0.45,
      neckZ: 0.04,
      outfitMats: [dhotiMat],
      accentMats: [snakeMat],
      bottomMats: [dhotiMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechTracker = createSpeechMotionTracker(3);
  const mixer = new THREE.AnimationMixer(root);
  let blinkTimer = 3.0;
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
      const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'love';
      const activeAction: ActionType = state.action ?? 'stand';
      const hasCustomMotion = Boolean(state.customPoseOverride);

      const ap = updateActionPose(actionSmoother, activeAction, t, energy, safeDt, {
        hideStool: state.hideStool,
        customPoseOverride: state.customPoseOverride,
      });
      const sm = updateNaturalSpeechMotion(speechTracker, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality: 'divine',
        hasCustomMotion,
        hasRightProp: true,
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });
      const hideStool = Boolean(state.hideStool) || hasCustomSeatFurniture(state.backgroundId);
      stool.visible = !hideStool && ap.stoolScale > 0.02;
      if (stool.visible) stool.scale.setScalar(ap.stoolScale);

      // Show Trishul when no conflicting prop is active
      trishulGroup.visible = !state.prop || state.prop === 'none';

      haloMesh.rotation.z = t * 0.16;
      haloMesh.scale.setScalar(0.98 + Math.sin(t * 1.6) * 0.03);
      nagPivot.rotation.z = Math.sin(t * 1.8) * 0.025;

      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY * 0.45, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX * 0.65,
        ap.bodyRotY + sm.bodyTwistY * 0.65,
        ap.bodyRotZ + sm.bodySwayZ * 0.75
      );

      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX * 0.4 + sm.leftHipAddX * 0.55, 10, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX * 0.4 + sm.rightHipAddX * 0.55, 10, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ * 0.55, 10, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ * 0.55, 10, safeDt);

      const breath = Math.sin(t * 1.8) * 0.012 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.28) * customFit.torsoX,
        (1 + breath * 0.42) * customFit.torsoY,
        (1 + breath * 0.42) * customFit.torsoZ
      );

      const pose = SHIVA_REACTIONS[activeReaction] ?? SHIVA_REACTIONS.love;
      trinetraMat.emissiveIntensity = THREE.MathUtils.damp(trinetraMat.emissiveIntensity, pose.trinetraGlow, 6, safeDt);

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + sm.headYaw;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, pose.headTiltX + sm.headPitch + ap.headAddX, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, pose.headTiltZ + sm.headRoll + ap.headAddZ, 9, safeDt);
      }

      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 1;
        blinkTimer = 3.0 + Math.random() * 2.4;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += safeDt * 12;
        blinkAmount = blinkPhase < 2 ? blinkPhase - 1 : Math.max(0, 3 - blinkPhase);
        if (blinkPhase >= 3) blinkPhase = 0;
      }

      const targetUpper = THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden * 0.12, 0.04, blinkAmount);
      const targetLower = THREE.MathUtils.lerp(pose.lowerLid, 0.14, blinkAmount);
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(leftEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(rightEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(leftEye.lowerLid.rotation.x, targetLower, 16, safeDt);
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(rightEye.lowerLid.rotation.x, targetLower, 16, safeDt);

      leftEye.eyePivot.rotation.y = THREE.MathUtils.damp(leftEye.eyePivot.rotation.y, THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.3 + sm.gazeYaw, -0.2, 0.2), 12, safeDt);
      rightEye.eyePivot.rotation.y = THREE.MathUtils.damp(rightEye.eyePivot.rotation.y, THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.3 + sm.gazeYaw, -0.2, 0.2), 12, safeDt);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift, 11, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift * 0.9, 11, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym, 11, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR - sm.browAsym * 0.8, 11, safeDt);

      const jawOpen = state.isSpeaking
        ? Math.min(1, vis.AA * 0.92 + vis.OH * 0.78 + vis.EE * 0.48 + vis.IH * 0.42 + vis.OU * 0.46 + energy * 0.34)
        : 0;
      const mouthOpenActive = (state.isSpeaking && jawOpen > 0.12) || pose.cavityOpen;
      mouthCavityGroup.visible = mouthOpenActive;
      closedMouthLine.visible = !mouthOpenActive;
      upperTeethMesh.visible = mouthOpenActive && (pose.teethVisible || vis.EE > 0.25 || jawOpen > 0.44);
      tongueMesh.visible = mouthOpenActive && (pose.tongueVisible || vis.AA > 0.3);

      mouthGroup.position.y = THREE.MathUtils.damp(mouthGroup.position.y, pose.mouthPosY, 12, safeDt);
      if (mouthOpenActive) {
        mouthCavityGroup.scale.set(
          THREE.MathUtils.damp(mouthCavityGroup.scale.x, 0.8 * pose.mouthScaleX, 16, safeDt),
          THREE.MathUtils.damp(mouthCavityGroup.scale.y, 0.76 * pose.mouthScaleY * Math.max(0.55, 0.5 + jawOpen * 0.86), 16, safeDt),
          0.9
        );
      } else {
        closedMouthLine.scale.set(pose.mouthScaleX, pose.closedFlipY, 1);
      }

      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;
      const idleSway = Math.sin(t * 1.2) * 0.014;

      // Left arm poised gently in blessing / Abhaya mudra + natural speech gesture
      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(leftArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.22 + idleSway + sm.leftShoulderAddX, ap.leftArmAddX, armBlend), armK, safeDt);
      leftArm.shoulder.rotation.z = THREE.MathUtils.damp(leftArm.shoulder.rotation.z, THREE.MathUtils.lerp(-0.16 + sm.leftShoulderAddZ, ap.leftArmAddZ, armBlend), armK, safeDt);
      leftArm.elbow.rotation.x = THREE.MathUtils.damp(leftArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.52 + idleSway * 0.5 + sm.leftElbowAddX, (ap.leftElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      leftArm.hand.root.rotation.x = THREE.MathUtils.damp(leftArm.hand.root.rotation.x, THREE.MathUtils.lerp(sm.leftWristAddX * 0.65, 0, armBlend), armK, safeDt);
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(leftArm.hand.root.rotation.z, THREE.MathUtils.lerp(sm.leftWristAddZ * 0.65, 0, armBlend), armK, safeDt);

      // Right arm serenely holding the golden Trishul
      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(rightArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.14 + idleSway + sm.rightShoulderAddX, ap.rightArmAddX, armBlend), armK, safeDt);
      rightArm.shoulder.rotation.z = THREE.MathUtils.damp(rightArm.shoulder.rotation.z, THREE.MathUtils.lerp(0.22 + sm.rightShoulderAddZ, ap.rightArmAddZ, armBlend), armK, safeDt);
      rightArm.elbow.rotation.x = THREE.MathUtils.damp(rightArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.48 + sm.rightElbowAddX * 0.5, (ap.rightElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);

      const baseCurl = THREE.MathUtils.clamp(0.24 + sm.fingerCurlDelta, 0.08, 0.72);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.05, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, 0.58 + idx * 0.04, 10, safeDt);
      });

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
