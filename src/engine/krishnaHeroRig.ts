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

interface KrishnaReactionPose {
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

const BASE_BROW_Y = 0.116;
const BASE_MOUTH_Y = -0.11;

const KRISHNA_REACTIONS: Record<ReactionType, KrishnaReactionPose> = {
  love: {
    upperLid: -1.12,
    lowerLid: 0.68,
    browYL: BASE_BROW_Y + 0.008,
    browYR: BASE_BROW_Y + 0.008,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: -0.02,
    headTiltZ: 0.055,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthScaleX: 1.06,
    mouthScaleY: 0.88,
    closedFlipY: 1.08,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.42,
  },
  funny: {
    upperLid: -1.2,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.022,
    browRotZL: -0.04,
    browRotZR: 0.12,
    headTiltX: -0.03,
    headTiltZ: 0.07,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthScaleX: 1.08,
    mouthScaleY: 0.96,
    closedFlipY: 1.12,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.4,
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
    mouthScaleX: 1.14,
    mouthScaleY: 1.18,
    closedFlipY: 1.15,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    cheekOpacity: 0.5,
  },
  party: {
    upperLid: -1.22,
    lowerLid: 0.74,
    browYL: BASE_BROW_Y + 0.018,
    browYR: BASE_BROW_Y + 0.018,
    browRotZL: -0.04,
    browRotZR: 0.04,
    headTiltX: -0.04,
    headTiltZ: 0.06,
    mouthPosY: BASE_MOUTH_Y + 0.005,
    mouthScaleX: 1.1,
    mouthScaleY: 1.02,
    closedFlipY: 1.12,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.44,
  },
  sad: {
    upperLid: -0.68,
    lowerLid: 0.46,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.18,
    browRotZR: -0.18,
    headTiltX: 0.1,
    headTiltZ: -0.04,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthScaleX: 0.88,
    mouthScaleY: 0.75,
    closedFlipY: -0.78,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.16,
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
    cheekOpacity: 0.24,
  },
  angry: {
    upperLid: -0.76,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y - 0.018,
    browYR: BASE_BROW_Y - 0.018,
    browRotZL: -0.2,
    browRotZR: 0.2,
    headTiltX: 0.06,
    headTiltZ: 0,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthScaleX: 0.92,
    mouthScaleY: 0.8,
    closedFlipY: -0.65,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.18,
  },
  shocked: {
    upperLid: -1.32,
    lowerLid: 0.92,
    browYL: BASE_BROW_Y + 0.038,
    browYR: BASE_BROW_Y + 0.038,
    browRotZL: -0.02,
    browRotZR: 0.02,
    headTiltX: -0.06,
    headTiltZ: 0,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthScaleX: 0.82,
    mouthScaleY: 1.24,
    closedFlipY: 0.5,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    cheekOpacity: 0.16,
  },
  scared: {
    upperLid: -1.26,
    lowerLid: 0.84,
    browYL: BASE_BROW_Y + 0.028,
    browYR: BASE_BROW_Y + 0.028,
    browRotZL: 0.2,
    browRotZR: -0.2,
    headTiltX: 0.04,
    headTiltZ: 0.03,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthScaleX: 0.86,
    mouthScaleY: 0.9,
    closedFlipY: -0.7,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.14,
  },
  sleepy: {
    upperLid: -0.32,
    lowerLid: 0.34,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: 0.09,
    headTiltZ: 0.08,
    mouthPosY: BASE_MOUTH_Y - 0.006,
    mouthScaleX: 0.88,
    mouthScaleY: 0.72,
    closedFlipY: 0.65,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    cheekOpacity: 0.3,
  },
};

function createPeacockFeatherTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // Outer lush emerald feather vane
  const outerG = ctx.createRadialGradient(w * 0.5, h * 0.34, 8, w * 0.5, h * 0.48, h * 0.48);
  outerG.addColorStop(0, '#14B8A6');
  outerG.addColorStop(0.55, '#059669');
  outerG.addColorStop(0.92, '#065F46');
  outerG.addColorStop(1, 'rgba(6,95,70,0)');
  ctx.fillStyle = outerG;
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.44, 54, 108, 0, 0, Math.PI * 2);
  ctx.fill();

  // Golden bronze halo ring
  ctx.fillStyle = '#FACC15';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.34, 34, 48, 0, 0, Math.PI * 2);
  ctx.fill();

  // Vibrant turquoise eye ring
  ctx.fillStyle = '#06B6D4';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.34, 24, 34, 0, 0, Math.PI * 2);
  ctx.fill();

  // Deep royal sapphire core eye
  ctx.fillStyle = '#1E3A8A';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.35, 14, 20, 0, 0, Math.PI * 2);
  ctx.fill();

  // Delicate center rachis shaft
  ctx.strokeStyle = '#FDE68A';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h * 0.98);
  ctx.lineTo(w * 0.5, h * 0.25);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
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
  grad.addColorStop(0, 'rgba(255, 237, 150, 0.85)');
  grad.addColorStop(0.45, 'rgba(251, 191, 36, 0.55)');
  grad.addColorStop(0.75, 'rgba(245, 158, 11, 0.16)');
  grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle divine sun-ray spokes
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i++) {
    ctx.rotate((Math.PI * 2) / 16);
    ctx.fillStyle = 'rgba(255, 248, 200, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-6, 46);
    ctx.lineTo(0, 120);
    ctx.lineTo(6, 46);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSculptedKrishnaHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.246, 44, 34);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.246;
    if (ny < -0.1) {
      const t = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1.0 - t * 0.16;
      z *= 1.0 - t * 0.08;
      if (z > 0.02) z += Math.pow(t, 1.3) * 0.015;
    }
    if (ny > -0.35 && ny < 0.05 && z > 0.04) {
      const cheek = Math.exp(-Math.pow((ny + 0.08) / 0.22, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.13) / 0.09, 2));
      z += cheek * 0.018;
      x += Math.sign(x) * cheek * 0.01;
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
  root.name = side === -1 ? 'krishna_hand_l' : 'krishna_hand_r';

  const wrist = new THREE.Mesh(track(new THREE.SphereGeometry(0.03, 14, 12)), skinMat);
  wrist.scale.set(0.96, 1.0, 0.72);
  root.add(wrist);

  const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.0365, 18, 14)), skinMat);
  palm.scale.set(0.96, 1.04, 0.56);
  palm.position.set(0, -0.03, 0.002);
  palm.castShadow = true;
  root.add(palm);

  const knuckle = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.016, 0.036, 6, 10)), skinMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.scale.set(1.0, 1.0, 0.68);
  knuckle.position.set(0, -0.056, 0.002);
  root.add(knuckle);

  const fingers: THREE.Group[] = [];
  const fConfigs = [
    { x: 0.022, len: 0.042, r: 0.0078, fan: 0.08, curl: 0.24 },
    { x: 0.0075, len: 0.048, r: 0.008, fan: 0.02, curl: 0.3 },
    { x: -0.0075, len: 0.044, r: 0.0077, fan: -0.04, curl: 0.36 },
    { x: -0.022, len: 0.035, r: 0.007, fan: -0.1, curl: 0.42 },
  ];
  for (const fc of fConfigs) {
    const fPivot = new THREE.Group();
    fPivot.position.set(fc.x * side, -0.056, 0.003);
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
  thumb.position.set(0.029 * side, -0.026, 0.008);
  thumb.rotation.set(-0.22, 0, side * 0.56);
  const thumbMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0086, 0.031, 6, 10)), skinMat);
  thumbMesh.position.y = -0.018;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}

/**
 * Original TALK3D flagship Lord Krishna 3D Hero rig ("Krishna · श्री कृष्ण").
 * Built 100% in code with radiant Megh-Shyam sky-blue skin, serene Vaishnava tilak,
 * glowing rotating golden Prabhamandal halo, royal golden Mukut crown with iridescent Mor Pankh
 * (peacock feather), curly glossy midnight hair, Makarakundal earrings, Vaijayanti lotus garland,
 * saffron-gold Pitambar dhoti, flowing royal uttariya shawl, golden Bansuri flute with tassel,
 * seamless arms with bajuband & kangan, grounded bare feet with payal, and full universal customization.
 */
export function buildKrishnaHeroCharacter(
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
  root.name = `talk3d_krishna_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'krishna_body_pivot';
  root.add(bodyPivot);

  // Soft golden floor aura glow ring grounded at y = 0
  const shadowGeo = track(new THREE.CircleGeometry(0.48, 36));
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

  // Iconic Colors
  const skinHex = config.skinColor || '#4A90E2';
  const dhotiHex = config.outfitColor || '#F59E0B';
  const shawlHex = config.outfitAccent || '#E11D48';
  const hairHex = config.hairColor || '#131624';
  const eyeHex = config.eyeColor || '#2C1810';

  const skinBump = getSharedSkinBumpTexture(maxAnisotropy) ?? undefined;
  const hairBump = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const skinMap = getSharedSkinColorTexture(skinHex, '#F472B6', 0.22, maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;
  const featherTex = createPeacockFeatherTexture(maxAnisotropy);
  if (featherTex) track(featherTex);
  const haloTex = createHaloAuraTexture(maxAnisotropy);
  if (haloTex) track(haloTex);

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinMap ? 0xffffff : new THREE.Color(skinHex),
      ...(skinMap ? { map: skinMap } : {}),
      ...(skinBump ? { bumpMap: skinBump, bumpScale: 0.002 } : {}),
      roughness: 0.5,
      metalness: 0.02,
      sheen: 0.38,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#BAE6FD'),
    })
  );
  const dhotiMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(dhotiHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.44,
      metalness: 0.08,
      sheen: 0.65,
      sheenColor: new THREE.Color('#FEF08A'),
    })
  );
  const shawlMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(shawlHex),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.005 } : {}),
      roughness: 0.48,
      metalness: 0.06,
      sheen: 0.6,
      sheenColor: new THREE.Color('#FDA4AF'),
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F6C945',
      roughness: 0.2,
      metalness: 0.88,
      emissive: '#92400E',
      emissiveIntensity: 0.14,
    })
  );
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(hairHex),
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.006 } : {}),
      roughness: 0.36,
      metalness: 0.1,
      clearcoat: 0.55,
      clearcoatRoughness: 0.26,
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
  const lashMat = track(new THREE.MeshStandardMaterial({ color: '#0F172A', roughness: 0.42 }));
  const rubyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E11D48',
      roughness: 0.14,
      metalness: 0.4,
      emissive: '#9F1239',
      emissiveIntensity: 0.25,
    })
  );
  const emeraldMat = track(
    new THREE.MeshStandardMaterial({
      color: '#10B981',
      roughness: 0.16,
      metalness: 0.42,
    })
  );
  const pearlMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFBEB',
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.9,
    })
  );
  const tilakWhiteMat = track(new THREE.MeshStandardMaterial({ color: '#FFFFFF', roughness: 0.4 }));
  const tilakRedMat = track(
    new THREE.MeshStandardMaterial({
      color: '#DC2626',
      emissive: '#7F1D1D',
      emissiveIntensity: 0.25,
      roughness: 0.25,
    })
  );
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#F472B6',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    })
  );
  const lipMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#D95B7A',
      roughness: 0.34,
      clearcoat: 0.5,
    })
  );
  const cavityMat = track(new THREE.MeshStandardMaterial({ color: '#45121E', roughness: 0.92 }));
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.2,
      clearcoat: 0.6,
    })
  );
  const tongueMat = track(new THREE.MeshStandardMaterial({ color: '#E36B73', roughness: 0.52 }));
  const bansuriMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D99B26',
      roughness: 0.28,
      metalness: 0.65,
    })
  );

  // ---------------- FULL FLOOR-LENGTH PITAMBAR DHOTI (Legs completely covered!) ----------------
  const dhotiProfile = [
    new THREE.Vector2(0.001, 0.012), // closed underside so legs never peek from low angles
    new THREE.Vector2(0.282, 0.012), // floor-grazing royal flare
    new THREE.Vector2(0.276, 0.1),
    new THREE.Vector2(0.264, 0.28),
    new THREE.Vector2(0.246, 0.5),
    new THREE.Vector2(0.218, 0.7),
    new THREE.Vector2(0.168, 0.86),
  ];
  const dhotiGeo = track(new THREE.LatheGeometry(dhotiProfile, 42));
  const dhotiMesh = new THREE.Mesh(dhotiGeo, dhotiMat);
  dhotiMesh.name = 'krishna_pitambar_dhoti';
  dhotiMesh.scale.set(1.04, 1.0, 0.86);
  dhotiMesh.castShadow = true;
  dhotiMesh.receiveShadow = true;
  bodyPivot.add(dhotiMesh);

  // Center front draped silk pleat & golden zari border flush along exact outer dhoti curve
  const pleatCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.148),
    new THREE.Vector3(0, 0.7, 0.191),
    new THREE.Vector3(0, 0.5, 0.216),
    new THREE.Vector3(0, 0.28, 0.231),
    new THREE.Vector3(0, 0.036, 0.246),
  ]);
  const pleat = new THREE.Mesh(track(new THREE.TubeGeometry(pleatCurve, 26, 0.026, 10, false)), dhotiMat);
  pleat.castShadow = true;
  bodyPivot.add(pleat);

  const borderCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.855, 0.172),
    new THREE.Vector3(0, 0.7, 0.215),
    new THREE.Vector3(0, 0.5, 0.24),
    new THREE.Vector3(0, 0.28, 0.255),
    new THREE.Vector3(0, 0.036, 0.27),
  ]);
  const pleatBorder = new THREE.Mesh(track(new THREE.TubeGeometry(borderCurve, 26, 0.009, 8, false)), goldMat);
  bodyPivot.add(pleatBorder);

  // Gleaming golden kamarbandh waist belt
  const kamarGeo = track(new THREE.TorusGeometry(0.172, 0.017, 10, 36));
  kamarGeo.rotateX(Math.PI / 2);
  const kamar = new THREE.Mesh(kamarGeo, goldMat);
  kamar.position.y = 0.865;
  kamar.scale.set(1.04, 1.0, 0.86);
  bodyPivot.add(kamar);

  // Double royal golden zari borders hugging bottom floor hem
  const hemGoldGeo = track(new THREE.TorusGeometry(0.28, 0.015, 10, 42));
  hemGoldGeo.rotateX(Math.PI / 2);
  const hemGold = new THREE.Mesh(hemGoldGeo, goldMat);
  hemGold.position.y = 0.026;
  hemGold.scale.set(1.04, 1.0, 0.86);
  bodyPivot.add(hemGold);

  const hemGoldUpperGeo = track(new THREE.TorusGeometry(0.276, 0.008, 8, 42));
  hemGoldUpperGeo.rotateX(Math.PI / 2);
  const hemGoldUpper = new THREE.Mesh(hemGoldUpperGeo, goldMat);
  hemGoldUpper.position.y = 0.088;
  hemGoldUpper.scale.set(1.04, 1.0, 0.86);
  bodyPivot.add(hemGoldUpper);

  // Hidden internal leg anchors (keeps walk/dance rig contract while fully covered by Pitambar)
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

  // ---------------- LUMINOUS SKY-BLUE TORSO, GARLAND & FLOWING SHAWL ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'krishna_torso';
  torsoGroup.position.set(0, 0.865, 0);
  bodyPivot.add(torsoGroup);

  const torsoProfile = [
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.158, 0.14),
    new THREE.Vector2(0.178, 0.3),
    new THREE.Vector2(0.172, 0.42),
    new THREE.Vector2(0.088, 0.465),
  ];
  const torsoMesh = new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, 32)), skinMat);
  torsoMesh.scale.set(1.02, 1.0, 0.78);
  torsoMesh.castShadow = true;
  torsoMesh.receiveShadow = true;
  torsoGroup.add(torsoMesh);

  // Golden sacred Kanthi choker necklace + gleaming center pendant
  const kanthi = new THREE.Mesh(track(new THREE.TorusGeometry(0.118, 0.011, 10, 32)), goldMat);
  kanthi.rotation.x = Math.PI * 0.46;
  kanthi.position.set(0, 0.442, 0.028);
  torsoGroup.add(kanthi);
  const gemCenter = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.022, 0)), rubyMat);
  gemCenter.position.set(0, 0.392, 0.128);
  torsoGroup.add(gemCenter);

  // Iconic Vaijayanti Mala (lotus garland) draping gracefully over chest
  const malaCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.088, 0.44, 0.078),
    new THREE.Vector3(-0.1, 0.24, 0.145),
    new THREE.Vector3(0, 0.06, 0.165),
    new THREE.Vector3(0.1, 0.24, 0.145),
    new THREE.Vector3(0.088, 0.44, 0.078),
  ]);
  const malaColors = [pearlMat, goldMat, rubyMat, emeraldMat];
  for (let i = 0; i <= 18; i++) {
    const p = malaCurve.getPoint(i / 18);
    const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 10, 8)), malaColors[i % malaColors.length]);
    bead.position.copy(p);
    torsoGroup.add(bead);
  }

  // Flowing royal Uttariya (shoulder shawl) draped smoothly behind shoulders
  const shawlCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.22, -0.1, 0.12),
    new THREE.Vector3(-0.2, 0.22, 0.08),
    new THREE.Vector3(-0.15, 0.435, 0.02),
    new THREE.Vector3(0.0, 0.44, -0.14),
    new THREE.Vector3(0.15, 0.435, 0.02),
    new THREE.Vector3(0.2, 0.22, 0.08),
    new THREE.Vector3(0.22, -0.1, 0.12),
  ]);
  const shawlMesh = new THREE.Mesh(track(new THREE.TubeGeometry(shawlCurve, 34, 0.044, 10, false)), shawlMat);
  shawlMesh.scale.set(1.0, 1.0, 0.56);
  shawlMesh.castShadow = true;
  torsoGroup.add(shawlMesh);

  // ---------------- SEAMLESS ARMS, BAJUBAND, KANGAN & GOLDEN BANSURI FLUTE ----------------
  const upperArmProfile = [
    new THREE.Vector2(0.039, -0.225),
    new THREE.Vector2(0.042, -0.17),
    new THREE.Vector2(0.046, -0.1),
    new THREE.Vector2(0.048, -0.02),
    new THREE.Vector2(0.001, 0.01),
  ];
  const upperArmGeo = track(new THREE.LatheGeometry(upperArmProfile, 22));
  const elbowJointGeo = track(new THREE.SphereGeometry(0.039, 16, 14));
  const foreArmProfile = [
    new THREE.Vector2(0.03, -0.205),
    new THREE.Vector2(0.033, -0.155),
    new THREE.Vector2(0.038, -0.095),
    new THREE.Vector2(0.04, -0.04),
    new THREE.Vector2(0.039, 0.0),
    new THREE.Vector2(0.001, 0.01),
  ];
  const foreArmGeo = track(new THREE.LatheGeometry(foreArmProfile, 22));

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.185, 0.398, 0);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 16, 14)), skinMat);
    sCap.castShadow = true;
    shoulder.add(sCap);

    const uArm = new THREE.Mesh(upperArmGeo, skinMat);
    uArm.castShadow = true;
    shoulder.add(uArm);

    // Golden Bajuband (royal armlet)
    const bajuband = new THREE.Mesh(track(new THREE.TorusGeometry(0.046, 0.0085, 8, 22)), goldMat);
    bajuband.rotation.x = Math.PI / 2;
    bajuband.position.y = -0.095;
    shoulder.add(bajuband);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.225, 0);
    shoulder.add(elbow);

    elbow.add(new THREE.Mesh(elbowJointGeo, skinMat));
    const fArm = new THREE.Mesh(foreArmGeo, skinMat);
    fArm.castShadow = true;
    elbow.add(fArm);

    // Golden Kangan bracelets flush on wrist
    const kangan1 = new THREE.Mesh(track(new THREE.TorusGeometry(0.0325, 0.006, 8, 20)), goldMat);
    kangan1.rotation.x = Math.PI / 2;
    kangan1.position.y = -0.175;
    elbow.add(kangan1);
    const kangan2 = new THREE.Mesh(track(new THREE.TorusGeometry(0.0315, 0.0055, 8, 20)), goldMat);
    kangan2.rotation.x = Math.PI / 2;
    kangan2.position.y = -0.19;
    elbow.add(kangan2);

    const hand = createDivineHand(side, skinMat, track);
    hand.root.position.set(0, -0.205, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Iconic Golden Flute (Bansuri) with peacock-teal silk tassel mounted gracefully in right hand
  const bansuriGroup = new THREE.Group();
  bansuriGroup.name = 'krishna_bansuri';
  const fluteBody = new THREE.Mesh(track(new THREE.CylinderGeometry(0.015, 0.0135, 0.46, 16)), bansuriMat);
  fluteBody.rotation.z = Math.PI * 0.42;
  fluteBody.position.set(-0.08, -0.02, 0.035);
  fluteBody.castShadow = true;
  bansuriGroup.add(fluteBody);
  for (let h = 0; h < 5; h++) {
    const hole = new THREE.Mesh(track(new THREE.SphereGeometry(0.005, 8, 6)), lashMat);
    hole.position.set(-0.14 + h * 0.035, -0.036 + h * 0.009, 0.049);
    bansuriGroup.add(hole);
  }
  const tassel = new THREE.Mesh(track(new THREE.ConeGeometry(0.018, 0.068, 10)), emeraldMat);
  tassel.position.set(0.14, -0.025, 0.035);
  bansuriGroup.add(tassel);
  rightArm.hand.root.add(bansuriGroup);

  // ---------------- NECK, DIVINE HALO, SCULPTED FACE, TILAK, MUKUT & PEACOCK FEATHER ----------------
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.06, 0.074, 0.14, 18)), skinMat);
  neck.position.set(0, 0.505, -0.002);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'krishna_head';
  headGroup.position.set(0, 0.72, 0.014);
  torsoGroup.add(headGroup);

  // Radiant golden Prabhamandal (divine aura halo) rotating gently behind Krishna's head!
  const haloMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(haloTex ? { map: haloTex } : { color: '#FDE68A' }),
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const haloMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.96, 0.96)), haloMat);
  haloMesh.name = 'krishna_divine_halo';
  haloMesh.position.set(0, 0.06, -0.29);
  headGroup.add(haloMesh);

  const headMesh = new THREE.Mesh(track(createSculptedKrishnaHeadGeometry()), skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Rosy warm cheeks
  const blushGeo = track(new THREE.CircleGeometry(0.046, 18));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.2, 0.76, 1);
    blush.position.set(s * 0.136, -0.048, 0.194);
    blush.rotation.y = s * 0.42;
    headGroup.add(blush);
  }

  // Iconic Vaishnava Tilak (white U + crimson streak) crisp on spotless forehead!
  const tilakGroup = new THREE.Group();
  tilakGroup.position.set(0, 0.132, 0.236);
  const tilakU = new THREE.Mesh(track(new THREE.TorusGeometry(0.022, 0.0055, 8, 18, Math.PI)), tilakWhiteMat);
  tilakU.rotation.z = Math.PI;
  tilakGroup.add(tilakU);
  for (const s of [-1, 1] as const) {
    const arm = new THREE.Mesh(track(new THREE.BoxGeometry(0.009, 0.044, 0.006)), tilakWhiteMat);
    arm.position.set(s * 0.022, 0.022, 0);
    tilakGroup.add(arm);
  }
  const tilakCenter = new THREE.Mesh(track(new THREE.BoxGeometry(0.0095, 0.048, 0.007)), tilakRedMat);
  tilakCenter.position.set(0, 0.022, 0.002);
  tilakGroup.add(tilakCenter);
  headGroup.add(tilakGroup);

  // Ears & gleaming golden Makarakundal earrings
  const earGeo = track(new THREE.SphereGeometry(0.048, 16, 14));
  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.42, 1.0, 0.72);
    ear.position.set(s * 0.236, -0.004, -0.012);
    ear.rotation.z = s * -0.14;
    headGroup.add(ear);

    const kundal = new THREE.Mesh(track(new THREE.TorusGeometry(0.024, 0.0075, 10, 20)), goldMat);
    kundal.position.set(s * 0.244, -0.056, -0.004);
    kundal.rotation.y = Math.PI * 0.42;
    headGroup.add(kundal);
  }

  // Petite sculpted nose
  const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.025, 18, 14)), skinMat);
  nose.scale.set(1.04, 0.82, 1.06);
  nose.position.set(0, -0.026, 0.234);
  headGroup.add(nose);

  // Serene soulful lotus Pixar eyes
  const eyeBallGeo = track(new THREE.SphereGeometry(0.062, 36, 28));
  eyeBallGeo.rotateY(-Math.PI * 0.5);
  const upperLidGeo = track(new THREE.SphereGeometry(0.066, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(new THREE.SphereGeometry(0.0655, 26, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48));
  const lashArcGeo = track(new THREE.TorusGeometry(0.064, 0.0068, 8, 28, Math.PI * 0.82));

  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.088, 0.032, 0.184);

    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(eyeBallGeo, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, skinMat));
    const lash = new THREE.Mesh(lashArcGeo, lashMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.09);
    lash.position.set(0, -0.005, 0.003);
    upperLid.add(lash);
    upperLid.rotation.x = -1.16;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, skinMat));
    lowerLid.rotation.x = 0.72;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Graceful arched brows
  const browGeo = track(createEyebrowGeometry(0.098, 0.02, 0.017));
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

  // Serene smiling mouth + viseme lip-sync
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'krishna_mouth';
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
    new THREE.Vector3(0, -0.012, 0.014),
    new THREE.Vector3(0.056, 0.008, 0),
  ]);
  const closedMouthLine = new THREE.Mesh(track(new THREE.TubeGeometry(closedCurve, 18, 0.0095, 10, false)), lipMat);
  mouthGroup.add(closedMouthLine);

  // Glossy curly midnight hair (cleanly behind forehead!)
  const hairGroup = new THREE.Group();
  hairGroup.name = 'krishna_hair';
  headGroup.add(hairGroup);

  const crownBack = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.256, 36, 22, 0, Math.PI * 2, 0, Math.PI * 0.44)),
    hairMat
  );
  crownBack.scale.set(1.03, 1.04, 1.02);
  crownBack.rotation.x = -0.44;
  crownBack.position.set(0, 0.068, -0.064);
  hairGroup.add(crownBack);

  // Sculpted flowing curly temple & back locks framing face beautifully
  const curlGeo = track(new THREE.SphereGeometry(0.068, 16, 12));
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.65 + (i / 8) * Math.PI * 1.7;
    const curl = new THREE.Mesh(curlGeo, hairMat);
    curl.position.set(Math.sin(a) * 0.235, -0.02 - (i % 2) * 0.035, Math.cos(a) * 0.22 - 0.06);
    curl.castShadow = true;
    hairGroup.add(curl);
  }
  for (const s of [-1, 1] as const) {
    const sideLock = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.05, 0.22, 8, 12)), hairMat);
    sideLock.position.set(s * 0.238, -0.08, -0.02);
    sideLock.rotation.z = s * 0.14;
    hairGroup.add(sideLock);
  }

  // Gleaming Royal Golden Mukut (Crown) studded with jewels + Peacock Feather (Mor Pankh)!
  const mukutGroup = new THREE.Group();
  mukutGroup.name = 'krishna_mukut';
  mukutGroup.position.set(0, 0.215, 0.01);
  mukutGroup.rotation.x = -0.08;
  const crownBase = new THREE.Mesh(track(new THREE.CylinderGeometry(0.195, 0.232, 0.11, 28)), goldMat);
  crownBase.castShadow = true;
  mukutGroup.add(crownBase);
  const crownTier = new THREE.Mesh(track(new THREE.CylinderGeometry(0.115, 0.185, 0.14, 24)), goldMat);
  crownTier.position.y = 0.115;
  crownTier.castShadow = true;
  mukutGroup.add(crownTier);
  const crownFinial = new THREE.Mesh(track(new THREE.SphereGeometry(0.058, 18, 14)), goldMat);
  crownFinial.position.y = 0.205;
  mukutGroup.add(crownFinial);
  const crownRuby = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.034, 0)), rubyMat);
  crownRuby.position.set(0, 0.025, 0.222);
  mukutGroup.add(crownRuby);
  for (const s of [-1, 1] as const) {
    const em = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 10, 10)), emeraldMat);
    em.position.set(s * 0.11, 0.015, 0.195);
    mukutGroup.add(em);
  }
  const crownBand = new THREE.Mesh(track(new THREE.TorusGeometry(0.232, 0.014, 8, 30)), goldMat);
  crownBand.rotation.x = Math.PI / 2;
  crownBand.position.y = -0.05;
  mukutGroup.add(crownBand);

  // Iridescent Peacock Feather (Mor Pankh) gracefully angled on right side of Mukut!
  const featherMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      ...(featherTex ? { map: featherTex } : { color: '#10B981' }),
      transparent: true,
      side: THREE.DoubleSide,
    })
  );
  const featherMesh = new THREE.Mesh(track(new THREE.PlaneGeometry(0.19, 0.34)), featherMat);
  featherMesh.name = 'krishna_mor_pankh';
  featherMesh.position.set(0.145, 0.24, 0.02);
  featherMesh.rotation.z = -0.42;
  featherMesh.rotation.y = 0.24;
  mukutGroup.add(featherMesh);
  headGroup.add(mukutGroup);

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
    crownY: 0.34,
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
      crownY: 0.225,
      headScale: 0.72,
      earX: 0.24,
      neckY: 0.45,
      neckZ: 0.04,
      outfitMats: [dhotiMat],
      accentMats: [shawlMat],
      bottomMats: [dhotiMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechTracker = createSpeechMotionTracker(2);
  const mixer = new THREE.AnimationMixer(root);
  let blinkTimer = 2.6;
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

      // Show Bansuri when no conflicting prop is selected
      bansuriGroup.visible = !state.prop || state.prop === 'none';

      // Serene rotating golden Prabhamandal aura
      haloMesh.rotation.z = t * 0.18;
      haloMesh.scale.setScalar(0.98 + Math.sin(t * 1.8) * 0.03);

      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY * 0.5, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX * 0.7,
        ap.bodyRotY + sm.bodyTwistY * 0.7,
        ap.bodyRotZ + sm.bodySwayZ * 0.8
      );

      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX * 0.6 + sm.leftHipAddX * 0.3, 10, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX * 0.6 + sm.rightHipAddX * 0.3, 10, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ * 0.3, 10, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ * 0.3, 10, safeDt);
      leftLeg.knee.rotation.x = THREE.MathUtils.damp(leftLeg.knee.rotation.x, ap.leftKneeX * 0.6 + sm.leftKneeAddX * 0.3, 10, safeDt);
      rightLeg.knee.rotation.x = THREE.MathUtils.damp(rightLeg.knee.rotation.x, ap.rightKneeX * 0.6 + sm.rightKneeAddX * 0.3, 10, safeDt);

      const breath = Math.sin(t * 1.9) * 0.012 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.28) * customFit.torsoX,
        (1 + breath * 0.42) * customFit.torsoY,
        (1 + breath * 0.42) * customFit.torsoZ
      );

      const pose = KRISHNA_REACTIONS[activeReaction] ?? KRISHNA_REACTIONS.love;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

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
        blinkTimer = 2.8 + Math.random() * 2.2;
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
        ? Math.min(1, vis.AA * 0.94 + vis.OH * 0.78 + vis.EE * 0.5 + vis.IH * 0.45 + vis.OU * 0.48 + energy * 0.34)
        : 0;
      const mouthOpenActive = (state.isSpeaking && jawOpen > 0.12) || pose.cavityOpen;
      mouthCavityGroup.visible = mouthOpenActive;
      closedMouthLine.visible = !mouthOpenActive;
      upperTeethMesh.visible = mouthOpenActive && (pose.teethVisible || vis.EE > 0.25 || vis.IH > 0.25 || jawOpen > 0.42);
      tongueMesh.visible = mouthOpenActive && (pose.tongueVisible || vis.AA > 0.3);

      mouthGroup.position.y = THREE.MathUtils.damp(mouthGroup.position.y, pose.mouthPosY, 12, safeDt);
      if (mouthOpenActive) {
        mouthCavityGroup.scale.set(
          THREE.MathUtils.damp(mouthCavityGroup.scale.x, 0.8 * pose.mouthScaleX * (0.9 + vis.EE * 0.2), 16, safeDt),
          THREE.MathUtils.damp(mouthCavityGroup.scale.y, 0.76 * pose.mouthScaleY * Math.max(0.55, 0.5 + jawOpen * 0.88), 16, safeDt),
          0.9
        );
      } else {
        closedMouthLine.scale.set(pose.mouthScaleX, pose.closedFlipY, 1);
      }

      // Graceful serene arm pose holding golden Bansuri flute + natural blessing gestures
      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;
      const idleSway = Math.sin(t * 1.4) * 0.016;

      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(leftArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.12 + idleSway + sm.leftShoulderAddX, ap.leftArmAddX, armBlend), armK, safeDt);
      leftArm.shoulder.rotation.z = THREE.MathUtils.damp(leftArm.shoulder.rotation.z, THREE.MathUtils.lerp(-0.16 + sm.leftShoulderAddZ, ap.leftArmAddZ, armBlend), armK, safeDt);
      leftArm.elbow.rotation.x = THREE.MathUtils.damp(leftArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.46 + idleSway * 0.5 + sm.leftElbowAddX, (ap.leftElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);
      leftArm.hand.root.rotation.x = THREE.MathUtils.damp(leftArm.hand.root.rotation.x, THREE.MathUtils.lerp(sm.leftWristAddX * 0.65, 0, armBlend), armK, safeDt);
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(leftArm.hand.root.rotation.z, THREE.MathUtils.lerp(sm.leftWristAddZ * 0.65, 0, armBlend), armK, safeDt);

      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(rightArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.36 + idleSway + sm.rightShoulderAddX, ap.rightArmAddX, armBlend), armK, safeDt);
      rightArm.shoulder.rotation.z = THREE.MathUtils.damp(rightArm.shoulder.rotation.z, THREE.MathUtils.lerp(0.18 + sm.rightShoulderAddZ, ap.rightArmAddZ, armBlend), armK, safeDt);
      rightArm.elbow.rotation.x = THREE.MathUtils.damp(rightArm.elbow.rotation.x, THREE.MathUtils.lerp(-0.68 + idleSway * 0.5 + sm.rightElbowAddX, (ap.rightElbowAddX ?? 0) - 0.3, armBlend), armK, safeDt);

      const baseCurl = THREE.MathUtils.clamp(0.24 + sm.fingerCurlDelta, 0.08, 0.72);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.05, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl * 0.9 + idx * 0.055, 10, safeDt);
      });
      leftArm.hand.thumb.rotation.z = THREE.MathUtils.damp(leftArm.hand.thumb.rotation.z, -0.52, 10, safeDt);
      rightArm.hand.thumb.rotation.z = THREE.MathUtils.damp(rightArm.hand.thumb.rotation.z, 0.52, 10, safeDt);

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
