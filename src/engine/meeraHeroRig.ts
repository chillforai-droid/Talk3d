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

interface MeeraReactionPose {
  upperLid: number;
  lowerLid: number;
  browYL: number;
  browYR: number;
  browRotZL: number;
  browRotZR: number;
  headTiltX: number;
  headTiltZ: number;
  mouthScaleX: number;
  mouthScaleY: number;
  mouthPosY: number;
  mouthRotZ: number;
  cavityOpen: boolean;
  teethVisible: boolean;
  tongueVisible: boolean;
  closedFlipY: number;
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

const BASE_BROW_Y = 0.118;
const BASE_MOUTH_Y = -0.112;

// Exact proven open/closed eyelid angles matching veerHeroRig & studioCharacterRig:
// upperLid: -1.0..-1.28 = wide-open bright soulful eyes, 0.04 = closed blink
// lowerLid: 0.44..0.92 = tucked cleanly below eye, 0.14 = closed blink
const MEERA_REACTIONS: Record<ReactionType, MeeraReactionPose> = {
  funny: {
    upperLid: -1.16,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.022,
    browRotZL: -0.06,
    browRotZR: 0.12,
    headTiltX: -0.03,
    headTiltZ: 0.06,
    mouthScaleX: 1.0,
    mouthScaleY: 0.94,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthRotZ: 0.04,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1.16,
    cheekOpacity: 0.44,
  },
  laughing: {
    upperLid: -0.22,
    lowerLid: 0.24,
    browYL: BASE_BROW_Y + 0.026,
    browYR: BASE_BROW_Y + 0.026,
    browRotZL: 0.1,
    browRotZR: -0.1,
    headTiltX: -0.07,
    headTiltZ: 0.04,
    mouthScaleX: 1.14,
    mouthScaleY: 1.12,
    mouthPosY: BASE_MOUTH_Y + 0.006,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1.15,
    cheekOpacity: 0.62,
  },
  love: {
    upperLid: -0.96,
    lowerLid: 0.58,
    browYL: BASE_BROW_Y + 0.016,
    browYR: BASE_BROW_Y + 0.016,
    browRotZL: 0.14,
    browRotZR: -0.14,
    headTiltX: 0.03,
    headTiltZ: 0.11,
    mouthScaleX: 0.98,
    mouthScaleY: 0.88,
    mouthPosY: BASE_MOUTH_Y + 0.005,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1.24,
    cheekOpacity: 0.66,
  },
  party: {
    upperLid: -1.16,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: -0.03,
    headTiltZ: 0.05,
    mouthScaleX: 1.1,
    mouthScaleY: 1.04,
    mouthPosY: BASE_MOUTH_Y + 0.006,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1.18,
    cheekOpacity: 0.54,
  },
  sad: {
    upperLid: -0.68,
    lowerLid: 0.48,
    browYL: BASE_BROW_Y - 0.008,
    browYR: BASE_BROW_Y - 0.008,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.14,
    headTiltZ: -0.05,
    mouthScaleX: 0.86,
    mouthScaleY: 0.86,
    mouthPosY: BASE_MOUTH_Y - 0.014,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: -0.82,
    cheekOpacity: 0.28,
  },
  crying: {
    upperLid: -0.4,
    lowerLid: 0.34,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.3,
    browRotZR: -0.3,
    headTiltX: 0.16,
    headTiltZ: -0.04,
    mouthScaleX: 0.96,
    mouthScaleY: 1.04,
    mouthPosY: BASE_MOUTH_Y - 0.014,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: false,
    tongueVisible: true,
    closedFlipY: -0.95,
    cheekOpacity: 0.48,
  },
  angry: {
    upperLid: -0.66,
    lowerLid: 0.54,
    browYL: BASE_BROW_Y - 0.022,
    browYR: BASE_BROW_Y - 0.022,
    browRotZL: -0.3,
    browRotZR: 0.3,
    headTiltX: 0.08,
    headTiltZ: 0,
    mouthScaleX: 0.92,
    mouthScaleY: 0.72,
    mouthPosY: BASE_MOUTH_Y - 0.012,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: -0.56,
    cheekOpacity: 0.52,
  },
  shocked: {
    upperLid: -1.32,
    lowerLid: 0.9,
    browYL: BASE_BROW_Y + 0.042,
    browYR: BASE_BROW_Y + 0.042,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.08,
    headTiltZ: 0,
    mouthScaleX: 0.72,
    mouthScaleY: 1.18,
    mouthPosY: BASE_MOUTH_Y - 0.012,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 0.3,
    cheekOpacity: 0.36,
  },
  scared: {
    upperLid: -1.26,
    lowerLid: 0.8,
    browYL: BASE_BROW_Y + 0.032,
    browYR: BASE_BROW_Y + 0.032,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: -0.04,
    headTiltZ: -0.06,
    mouthScaleX: 0.82,
    mouthScaleY: 0.96,
    mouthPosY: BASE_MOUTH_Y - 0.012,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -0.4,
    cheekOpacity: 0.22,
  },
  sleepy: {
    upperLid: -0.34,
    lowerLid: 0.34,
    browYL: BASE_BROW_Y - 0.01,
    browYR: BASE_BROW_Y - 0.01,
    browRotZL: 0.04,
    browRotZR: -0.04,
    headTiltX: 0.14,
    headTiltZ: 0.12,
    mouthScaleX: 0.68,
    mouthScaleY: 0.6,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 0.24,
    cheekOpacity: 0.36,
  },
};

function createZariFabricTexture(
  baseHex: string,
  goldHex: string,
  isSkirt: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle woven silk vertical luster stripes
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  for (let x = 0; x < w; x += 12) {
    ctx.fillRect(x, 0, 3, h);
  }
  if (isSkirt) {
    // Vertical soft lehenga pleat shading
    const pleatCount = 16;
    const pw = w / pleatCount;
    for (let i = 0; i < pleatCount; i++) {
      const grad = ctx.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
      grad.addColorStop(0, 'rgba(0,0,0,0.16)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0.07)');
      grad.addColorStop(1, 'rgba(0,0,0,0.16)');
      ctx.fillStyle = grad;
      ctx.fillRect(i * pw, 0, pw, h);
    }

    // Scattered delicate gold buti motifs
    ctx.fillStyle = goldHex;
    ctx.globalAlpha = 0.72;
    for (let row = 0; row < 5; row++) {
      const y = 64 + row * 68;
      for (let col = 0; col < 8; col++) {
        const x = col * 64 + (row % 2 === 0 ? 16 : 48);
        ctx.beginPath();
        ctx.ellipse(x, y, 5, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y - 9, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    // Rich wide golden zari hem border at bottom of skirt UV
    ctx.fillStyle = goldHex;
    ctx.fillRect(0, h - 76, w, 76);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, h - 66, w, 6);
    ctx.fillRect(0, h - 22, w, 5);
    ctx.fillStyle = 'rgba(255,248,214,0.88)';
    for (let x = 8; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, h - 42);
      ctx.lineTo(x + 8, h - 54);
      ctx.lineTo(x + 16, h - 42);
      ctx.lineTo(x + 8, h - 30);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Delicate gold embroidery dots on choli / blouse
    ctx.fillStyle = goldHex;
    ctx.globalAlpha = 0.55;
    for (let y = 32; y < h; y += 44) {
      for (let x = 24; x < w; x += 44) {
        ctx.beginPath();
        ctx.arc(x + ((y / 44) % 2) * 18, y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Lower golden hem line on choli
    ctx.fillStyle = goldHex;
    ctx.fillRect(0, h - 34, w, 26);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createSculptedFemaleHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.242, 40, 32);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.242;
    // Soft heart-oval feminine face contour
    y *= 1.07;
    if (ny < -0.15) {
      const t = Math.min(1, (-ny - 0.15) / 0.85);
      const jawTaper = 1 - t * 0.24;
      x *= jawTaper;
      z *= 1 - t * 0.1;
      if (z > 0.04) {
        // Delicate tapered chin
        z += t * 0.012;
      }
    }
    if (ny > -0.25 && ny < 0.12 && Math.abs(x) > 0.08 && z > 0.02) {
      // Gentle plump Pixar cheek apples
      const cheek = Math.exp(-Math.pow((ny + 0.08) / 0.2, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.13) / 0.09, 2));
      z += cheek * 0.018;
      x += Math.sign(x) * cheek * 0.01;
    }
    if (ny > 0.1 && ny < 0.4 && z > 0.04) {
      // Smooth clean forehead (never bulbous)
      z -= 0.008;
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createGracefulHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  track: <T extends { dispose: () => void }>(item: T) => T
) {
  const root = new THREE.Group();
  root.name = side === -1 ? 'meera_hand_l' : 'meera_hand_r';

  // Seamless rounded wrist-to-palm blend sphere (zero step/gap at wrist!)
  const wristJoint = new THREE.Mesh(track(new THREE.SphereGeometry(0.0285, 14, 12)), skinMat);
  wristJoint.scale.set(0.96, 1.0, 0.72);
  wristJoint.castShadow = true;
  root.add(wristJoint);

  // Softly cupped rounded Pixar palm slightly tapered toward wrist & wider at knuckles
  const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.0355, 18, 14)), skinMat);
  palm.scale.set(0.96, 1.04, 0.56);
  palm.position.set(0, -0.03, 0.002);
  palm.castShadow = true;
  root.add(palm);

  // Soft rounded knuckle pad connecting palm seamlessly to finger roots
  const knuckle = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0155, 0.034, 6, 10)), skinMat);
  knuckle.rotation.z = Math.PI / 2;
  knuckle.scale.set(1.0, 1.0, 0.68);
  knuckle.position.set(0, -0.056, 0.002);
  root.add(knuckle);

  // Anatomically ordered fingers for palm facing +Z:
  // thumb is on outer (+side) edge, so index is next to thumb (+0.021*side) and pinky is inner (-0.021*side)
  const fingers: THREE.Group[] = [];
  const fConfigs = [
    { x: 0.021, len: 0.042, r: 0.0076, fan: 0.08, curl: 0.24 },  // index
    { x: 0.007, len: 0.048, r: 0.0078, fan: 0.02, curl: 0.3 },   // middle
    { x: -0.007, len: 0.044, r: 0.0075, fan: -0.04, curl: 0.36 }, // ring
    { x: -0.021, len: 0.034, r: 0.0068, fan: -0.1, curl: 0.44 },  // pinky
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

    // Subtle delicate oval painted nail flush on fingertip
    const nail = new THREE.Mesh(track(new THREE.SphereGeometry(fc.r * 0.66, 8, 8)), nailMat);
    nail.scale.set(0.92, 1.12, 0.42);
    nail.position.set(0, -fc.len - 0.003, fc.r * 0.68);
    fPivot.add(nail);

    root.add(fPivot);
    fingers.push(fPivot);
  }

  // Natural opposable thumb anchored smoothly inside palm side edge
  const thumb = new THREE.Group();
  thumb.position.set(0.028 * side, -0.026, 0.008);
  thumb.rotation.set(-0.22, 0, side * 0.56);
  const thumbBase = new THREE.Mesh(track(new THREE.SphereGeometry(0.014, 10, 8)), skinMat);
  thumbBase.scale.set(0.95, 1.15, 0.8);
  thumb.add(thumbBase);
  const thumbMesh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.0084, 0.03, 6, 10)), skinMat);
  thumbMesh.position.y = -0.018;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  const thumbNail = new THREE.Mesh(track(new THREE.SphereGeometry(0.0056, 8, 8)), nailMat);
  thumbNail.scale.set(0.9, 1.1, 0.4);
  thumbNail.position.set(0, -0.033, 0.0056);
  thumb.add(thumbNail);
  root.add(thumb);

  return { root, fingers, thumb };
}

/**
 * Original TALK3D flagship Indian female cartoon 3D hero rig ("Meera · मीरा").
 * Built 100% in code with soft golden-wheatish sculpted face, wide-open kajal eyes,
 * maang-tikka, crimson bindi, swinging jhumka earrings, gold rani haar, glossy wavy hair
 * with jasmine gajra bun, embroidered silk choli, flared pleated lehenga with zari border,
 * sheer diagonal dupatta pallu, glass bangles, embroidered juttis, and full live customizer support.
 */
export function buildMeeraHeroCharacter(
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
  root.name = `talk3d_meera_hero_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'meera_body_pivot';
  root.add(bodyPivot);

  // Soft floor contact shadow grounded at y = 0
  const shadowGeo = track(new THREE.CircleGeometry(0.46, 32));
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
  root.add(shadowMesh);

  // ---------------- COLORS & PBR TEXTURES ----------------
  const skinHex = config.skinColor || '#E2A882';
  const choliHex = config.outfitColor || '#E11D48';
  const dupattaHex = config.outfitAccent || '#0F766E';
  const skirtHex = config.appearanceOverride?.bottomColor || choliHex;
  const shoeHex = config.appearanceOverride?.shoeColor || '#D97706';
  const hairHex = config.hairColor || '#171115';
  const eyeHex = config.eyeColor || '#3B1E10';
  const goldHex = '#F5C451';

  const skinBump = getSharedSkinBumpTexture(maxAnisotropy) ?? undefined;
  const hairBump = getSharedHairBumpTexture(maxAnisotropy) ?? undefined;
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy) ?? undefined;
  const skinMap = getSharedSkinColorTexture(skinHex, '#E06C75', 0.34, maxAnisotropy) ?? undefined;
  const eyeMap = getSharedSoulfulEyeTexture(eyeHex, maxAnisotropy) ?? undefined;
  const choliTex = createZariFabricTexture(choliHex, goldHex, false, maxAnisotropy);
  if (choliTex) track(choliTex);
  const skirtTex = createZariFabricTexture(skirtHex, goldHex, true, maxAnisotropy);
  if (skirtTex) track(skirtTex);

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinMap ? 0xffffff : new THREE.Color(skinHex),
      ...(skinMap ? { map: skinMap } : {}),
      ...(skinBump ? { bumpMap: skinBump, bumpScale: 0.002 } : {}),
      roughness: 0.56,
      metalness: 0.0,
      sheen: 0.32,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#FFD2B8'),
    })
  );
  const noseMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(skinHex).offsetHSL(0, 0.04, -0.05),
      roughness: 0.48,
      metalness: 0.0,
    })
  );
  const lipMat = track(
    new THREE.MeshStandardMaterial({
      color: '#B83355',
      roughness: 0.34,
      metalness: 0.05,
    })
  );
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: config.cheekColor || '#F472B6',
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    })
  );
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: hairHex,
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.01 } : {}),
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.42,
      clearcoatRoughness: 0.32,
    })
  );
  const lashMat = track(
    new THREE.MeshStandardMaterial({
      color: '#0D0A0E',
      roughness: 0.45,
      metalness: 0.02,
    })
  );
  const choliMat = track(
    new THREE.MeshPhysicalMaterial({
      color: choliTex ? 0xffffff : new THREE.Color(choliHex),
      ...(choliTex ? { map: choliTex } : {}),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.005 } : {}),
      roughness: 0.42,
      metalness: 0.08,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#FFE4EC'),
    })
  );
  const skirtMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skirtTex ? 0xffffff : new THREE.Color(skirtHex),
      ...(skirtTex ? { map: skirtTex } : {}),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.007 } : {}),
      roughness: 0.44,
      metalness: 0.1,
      sheen: 0.58,
      sheenRoughness: 0.58,
      sheenColor: new THREE.Color('#FEF08A'),
      side: THREE.DoubleSide,
    })
  );
  const dupattaMat = track(
    new THREE.MeshPhysicalMaterial({
      color: dupattaHex,
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.004 } : {}),
      roughness: 0.38,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
      sheen: 0.65,
      sheenRoughness: 0.46,
      side: THREE.DoubleSide,
    })
  );
  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: goldHex,
      roughness: 0.18,
      metalness: 0.92,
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
  const rubyMat = track(
    new THREE.MeshStandardMaterial({
      color: '#DC2626',
      emissive: '#7F1D1D',
      emissiveIntensity: 0.32,
      roughness: 0.14,
      metalness: 0.2,
    })
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: shoeHex,
      roughness: 0.32,
      metalness: 0.55,
    })
  );
  const soleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#451A03',
      roughness: 0.82,
      metalness: 0.04,
    })
  );
  const gajraMat = track(
    new THREE.MeshStandardMaterial({
      color: '#FFFDF7',
      roughness: 0.68,
      metalness: 0.0,
    })
  );
  const eyeMat = track(
    new THREE.MeshPhysicalMaterial({
      color: eyeMap ? 0xffffff : '#FFFFFF',
      ...(eyeMap ? { map: eyeMap } : {}),
      roughness: 0.06,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
    })
  );
  const cavityMat = track(
    new THREE.MeshStandardMaterial({
      color: '#45121E',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.2,
      metalness: 0.02,
      clearcoat: 0.6,
    })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E36B73',
      roughness: 0.54,
      metalness: 0.0,
    })
  );
  const nailMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E11D48',
      roughness: 0.28,
      metalness: 0.08,
    })
  );

  // ---------------- LEHENGA SKIRT & GROUNDED JUTTI SHOES ----------------
  // Graceful flared LatheGeometry bell silhouette (no boxy cylinder!)
  const skirtPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.145, 0.88), // fitted high waistband
    new THREE.Vector2(0.188, 0.78), // smooth hips
    new THREE.Vector2(0.245, 0.6),
    new THREE.Vector2(0.315, 0.39),
    new THREE.Vector2(0.39, 0.16),
    new THREE.Vector2(0.425, 0.078), // wide regal flare above ankles
  ];
  const skirtGeo = track(new THREE.LatheGeometry(skirtPoints, 42));
  const skirtMesh = new THREE.Mesh(skirtGeo, skirtMat);
  skirtMesh.name = 'meera_lehenga_skirt';
  skirtMesh.castShadow = true;
  skirtMesh.receiveShadow = true;
  bodyPivot.add(skirtMesh);

  // Golden embroidered waistband belt (kamarbandh)
  const kamarbandhGeo = track(new THREE.TorusGeometry(0.148, 0.015, 10, 36));
  kamarbandhGeo.rotateX(Math.PI / 2);
  const kamarbandh = new THREE.Mesh(kamarbandhGeo, goldMat);
  kamarbandh.position.y = 0.885;
  kamarbandh.scale.set(1.0, 1.0, 0.84);
  bodyPivot.add(kamarbandh);

  // Hanging gold kamarbandh pearl drops at waist center
  for (let i = -2; i <= 2; i++) {
    const drop = new THREE.Mesh(track(new THREE.SphereGeometry(0.01, 8, 8)), pearlMat);
    drop.position.set(i * 0.028, 0.862 - Math.abs(i) * 0.004, 0.128 - Math.abs(i) * 0.005);
    bodyPivot.add(drop);
  }

  // Sparkling gold zari hem torus
  const zariHemGeo = track(new THREE.TorusGeometry(0.422, 0.012, 8, 42));
  zariHemGeo.rotateX(Math.PI / 2);
  const zariHem = new THREE.Mesh(zariHemGeo, goldMat);
  zariHem.position.y = 0.088;
  bodyPivot.add(zariHem);

  // Subtle internal hip/leg anchors grounded cleanly with embroidered Indian juttis (y = 0!)
  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.088, 0.82, 0);

    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.056, 0.28, 8, 12)), skinMat);
    thigh.position.y = -0.18;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.36, 0);
    hip.add(knee);

    const calf = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.044, 0.28, 8, 12)), skinMat);
    calf.position.y = -0.19;
    knee.add(calf);

    // Golden anklet (payal)
    const payal = new THREE.Mesh(track(new THREE.TorusGeometry(0.045, 0.006, 8, 20)), goldMat);
    payal.rotation.x = Math.PI / 2;
    payal.position.y = -0.36;
    knee.add(payal);

    // Embroidered Indian Jutti / curved toe block heel resting flush at y = 0
    const footGroup = new THREE.Group();
    footGroup.position.set(0, -0.46, 0.036);
    const sole = new THREE.Mesh(track(new THREE.BoxGeometry(0.092, 0.022, 0.19)), soleMat);
    sole.position.set(0, 0.011, 0.02);
    sole.castShadow = true;
    footGroup.add(sole);

    const upper = new THREE.Mesh(track(new THREE.SphereGeometry(0.048, 14, 12)), shoeMat);
    upper.scale.set(0.95, 0.62, 1.85);
    upper.position.set(0, 0.034, 0.02);
    upper.castShadow = true;
    footGroup.add(upper);

    const curledTip = new THREE.Mesh(track(new THREE.ConeGeometry(0.024, 0.05, 10)), goldMat);
    curledTip.rotation.x = -0.65;
    curledTip.position.set(0, 0.048, 0.112);
    footGroup.add(curledTip);

    knee.add(footGroup);
    bodyPivot.add(hip);
    return { hip, knee };
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---------------- TORSO, MIDRIFF & SCULPTED SILK CHOLI ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'meera_torso';
  torsoGroup.position.set(0, 0.885, 0);
  bodyPivot.add(torsoGroup);

  // Tasteful slender midriff skin band above lehenga waist
  const midriffGeo = track(new THREE.CylinderGeometry(0.116, 0.138, 0.15, 28));
  const midriff = new THREE.Mesh(midriffGeo, skinMat);
  midriff.scale.set(1.02, 1.0, 0.8);
  midriff.position.y = 0.072;
  midriff.castShadow = true;
  torsoGroup.add(midriff);

  // Sculpted fitted silk choli / blouse with smooth natural bust curvature
  const choliPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.118, 0.14),
    new THREE.Vector2(0.136, 0.24),
    new THREE.Vector2(0.148, 0.34),
    new THREE.Vector2(0.142, 0.42),
    new THREE.Vector2(0.088, 0.455),
  ];
  const choliGeo = track(new THREE.LatheGeometry(choliPoints, 36));
  const cPos = choliGeo.attributes.position as THREE.BufferAttribute;
  const chestScale = THREE.MathUtils.clamp(config.appearanceOverride?.chestSize ?? 1.0, 0.72, 1.48);
  for (let i = 0; i < cPos.count; i++) {
    let x = cPos.getX(i);
    const y = cPos.getY(i);
    let z = cPos.getZ(i);
    z *= 0.82;
    if (z > 0.01 && y > 0.18 && y < 0.39) {
      const bustBand = Math.exp(-Math.pow((y - 0.29) / 0.078, 2));
      const dome = Math.exp(-Math.pow((Math.abs(x) - 0.068) / 0.065, 2));
      z += bustBand * dome * (0.042 + (chestScale - 1.0) * 0.055);
    }
    cPos.setXYZ(i, x, y, z);
  }
  choliGeo.computeVertexNormals();
  const choliMesh = new THREE.Mesh(choliGeo, choliMat);
  choliMesh.name = 'meera_choli';
  choliMesh.castShadow = true;
  choliMesh.receiveShadow = true;
  torsoGroup.add(choliMesh);

  // Golden sweetheart neckline trim
  const neckTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.102, 0.011, 8, 28, Math.PI * 1.1)), goldMat);
  neckTrim.position.set(0, 0.435, 0.048);
  neckTrim.rotation.x = Math.PI * 0.48;
  neckTrim.rotation.z = -Math.PI * 0.05;
  torsoGroup.add(neckTrim);

  // Gold Rani Haar / bridal choker necklace with ruby pendant
  const raniHaar = new THREE.Mesh(track(new THREE.TorusGeometry(0.118, 0.01, 10, 32)), goldMat);
  raniHaar.rotation.x = Math.PI * 0.46;
  raniHaar.position.set(0, 0.452, 0.032);
  torsoGroup.add(raniHaar);
  const pendant = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.024, 0)), rubyMat);
  pendant.position.set(0, 0.398, 0.132);
  torsoGroup.add(pendant);
  const pendantPearl = new THREE.Mesh(track(new THREE.SphereGeometry(0.012, 8, 8)), pearlMat);
  pendantPearl.position.set(0, 0.368, 0.135);
  torsoGroup.add(pendantPearl);

  // Flowing pleated sheer dupatta drape tucked cleanly across shoulder without clipping arm
  const palluCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.095, 0.04, 0.125),
    new THREE.Vector3(0.01, 0.24, 0.142),
    new THREE.Vector3(-0.115, 0.422, 0.068),
    new THREE.Vector3(-0.148, 0.405, -0.092),
    new THREE.Vector3(-0.165, 0.14, -0.155),
    new THREE.Vector3(-0.195, -0.24, -0.18),
  ]);
  const palluGeo = track(new THREE.TubeGeometry(palluCurve, 30, 0.064, 12, false));
  palluGeo.scale(1.0, 1.0, 0.42);
  const palluMesh = new THREE.Mesh(palluGeo, dupattaMat);
  palluMesh.name = 'meera_dupatta_pallu';
  palluMesh.castShadow = true;
  torsoGroup.add(palluMesh);

  // Subtle gold trim strip along dupatta shoulder drape
  const palluTrimGeo = track(new THREE.TubeGeometry(palluCurve, 26, 0.0095, 6, false));
  palluTrimGeo.scale(1.0, 1.0, 0.46);
  const palluTrim = new THREE.Mesh(palluTrimGeo, goldMat);
  palluTrim.position.set(0.038, 0, 0.016);
  torsoGroup.add(palluTrim);

  // ---------------- SEAMLESS PIXAR ARMS, SNUG BANGLES & 5-FINGER HANDS ----------------
  // Smooth continuous LatheGeometry profiles matching exact elbow & wrist joint radii (zero puppet seam!)
  const upperArmProfile = [
    new THREE.Vector2(0.0355, -0.215),
    new THREE.Vector2(0.037, -0.17),
    new THREE.Vector2(0.0395, -0.11),
    new THREE.Vector2(0.0425, -0.05),
    new THREE.Vector2(0.041, -0.01),
    new THREE.Vector2(0.001, 0.0),
  ];
  const upperArmGeo = track(new THREE.LatheGeometry(upperArmProfile, 24));

  const foreArmProfile = [
    new THREE.Vector2(0.0285, -0.198),
    new THREE.Vector2(0.0305, -0.155),
    new THREE.Vector2(0.0345, -0.1),
    new THREE.Vector2(0.0365, -0.045),
    new THREE.Vector2(0.0355, 0.0),
    new THREE.Vector2(0.001, 0.008),
  ];
  const foreArmGeo = track(new THREE.LatheGeometry(foreArmProfile, 24));
  const elbowJointGeo = track(new THREE.SphereGeometry(0.0355, 18, 16));
  const sleeveCapGeo = track(new THREE.SphereGeometry(0.056, 20, 16));
  const sleeveTrimGeo = track(new THREE.TorusGeometry(0.0425, 0.0068, 10, 24));
  sleeveTrimGeo.rotateX(Math.PI / 2);

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side === -1 ? 'meera_left_shoulder' : 'meera_right_shoulder';
    // Tucked snugly into the choli shoulder seam so sleeve never floats off torso
    shoulder.position.set(side * 0.162, 0.392, 0);

    // Short puffed embroidered silk sleeve hugging upper shoulder smoothly
    const sleeveCap = new THREE.Mesh(sleeveCapGeo, choliMat);
    sleeveCap.scale.set(0.98, 1.06, 0.94);
    sleeveCap.position.set(side * 0.004, -0.018, 0);
    sleeveCap.castShadow = true;
    shoulder.add(sleeveCap);

    // Snug gold zari sleeve cuff flush against the upper arm (zero gap!)
    const sleeveTrim = new THREE.Mesh(sleeveTrimGeo, goldMat);
    sleeveTrim.position.y = -0.068;
    shoulder.add(sleeveTrim);

    // Continuous sculpted upper arm skin
    const upperArm = new THREE.Mesh(upperArmGeo, skinMat);
    upperArm.castShadow = true;
    upperArm.receiveShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.name = side === -1 ? 'meera_left_elbow' : 'meera_right_elbow';
    elbow.position.set(0, -0.215, 0);
    shoulder.add(elbow);

    // Exact-radius seamless elbow blend sphere (prevents pinch/crease when arm bends)
    const elbowCap = new THREE.Mesh(elbowJointGeo, skinMat);
    elbowCap.castShadow = true;
    elbow.add(elbowCap);

    const foreArm = new THREE.Mesh(foreArmGeo, skinMat);
    foreArm.castShadow = true;
    foreArm.receiveShadow = true;
    elbow.add(foreArm);

    // Traditional stacked gold & matching silk-color bangles (chudiyan) fitted FLUSH on wrist taper
    const bangleSpecs = [
      { y: -0.15, r: 0.0326 },
      { y: -0.162, r: 0.032 },
      { y: -0.174, r: 0.0314 },
      { y: -0.186, r: 0.0308 },
    ];
    bangleSpecs.forEach((bs, b) => {
      const bangle = new THREE.Mesh(
        track(new THREE.TorusGeometry(bs.r, 0.0052, 8, 22)),
        b % 2 === 0 ? goldMat : choliMat
      );
      bangle.rotation.x = Math.PI / 2;
      bangle.position.y = bs.y;
      elbow.add(bangle);
    });

    const hand = createGracefulHand(side, skinMat, nailMat, track);
    hand.root.position.set(0, -0.198, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---------------- NECK, SCULPTED HEAD, KAJAL EYES & INDIAN JEWELRY ----------------
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.056, 0.07, 0.135, 18)), skinMat);
  neck.position.set(0, 0.505, -0.002);
  neck.castShadow = true;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'meera_head';
  headGroup.position.set(0, 0.72, 0.012);
  torsoGroup.add(headGroup);

  const headGeo = track(createSculptedFemaleHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Rosy cheekbone blush patches
  const blushGeo = track(new THREE.CircleGeometry(0.048, 18));
  for (const s of [-1, 1] as const) {
    const blush = new THREE.Mesh(blushGeo, blushMat);
    blush.scale.set(1.22, 0.78, 1);
    blush.position.set(s * 0.138, -0.048, 0.194);
    blush.rotation.y = s * 0.42;
    headGroup.add(blush);
  }

  // Iconic crimson bindi centered on forehead
  const bindiMat = track(
    new THREE.MeshStandardMaterial({
      color: '#B91C1C',
      emissive: '#7F1D1D',
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.2,
    })
  );
  const bindi = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 14, 12)), bindiMat);
  bindi.scale.set(0.95, 1.28, 0.36);
  bindi.position.set(0, 0.118, 0.238);
  headGroup.add(bindi);

  // Delicate golden maang-tikka perched on center hair parting
  const tikkaChain = new THREE.Mesh(track(new THREE.CylinderGeometry(0.004, 0.004, 0.095, 8)), goldMat);
  tikkaChain.position.set(0, 0.215, 0.205);
  tikkaChain.rotation.x = 0.56;
  headGroup.add(tikkaChain);
  const tikkaDrop = new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 14, 12)), goldMat);
  tikkaDrop.scale.set(0.92, 1.15, 0.45);
  tikkaDrop.position.set(0, 0.172, 0.232);
  headGroup.add(tikkaDrop);
  const tikkaGem = new THREE.Mesh(track(new THREE.SphereGeometry(0.011, 10, 10)), rubyMat);
  tikkaGem.position.set(0, 0.172, 0.24);
  headGroup.add(tikkaGem);

  // Ears & swinging golden Jhumka earrings
  const jhumkaPivots: THREE.Group[] = [];
  const earGeo = track(new THREE.SphereGeometry(0.048, 16, 14));
  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.42, 1.0, 0.72);
    ear.position.set(s * 0.232, -0.004, -0.012);
    ear.rotation.z = s * -0.14;
    ear.castShadow = true;
    headGroup.add(ear);

    const jPivot = new THREE.Group();
    jPivot.position.set(s * 0.246, -0.046, -0.006);
    const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.016, 10, 10)), goldMat);
    jPivot.add(stud);
    const bell = new THREE.Mesh(track(new THREE.ConeGeometry(0.028, 0.042, 16)), goldMat);
    bell.position.y = -0.036;
    jPivot.add(bell);
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.007, 8, 8)), pearlMat);
      bead.position.set(Math.cos(a) * 0.024, -0.06, Math.sin(a) * 0.024);
      jPivot.add(bead);
    }
    headGroup.add(jPivot);
    jhumkaPivots.push(jPivot);
  }

  // Petite sculpted nose + shimmering gold nose pin (laung)
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.026, 0.232);
  const noseTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 18, 14)), noseMat);
  noseTip.scale.set(1.02, 0.8, 1.04);
  noseGroup.add(noseTip);
  const noseBridge = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.012, 0.038, 6, 10)), skinMat);
  noseBridge.position.set(0, 0.024, -0.012);
  noseBridge.rotation.x = -0.34;
  noseGroup.add(noseBridge);
  const nosePin = new THREE.Mesh(track(new THREE.SphereGeometry(0.0075, 10, 10)), goldMat);
  nosePin.position.set(-0.022, -0.002, 0.008);
  noseGroup.add(nosePin);
  headGroup.add(noseGroup);

  // ---------------- WIDE-OPEN EXPRESSIVE KAJAL PIXAR EYES ----------------
  const eyeBallGeo = track(new THREE.SphereGeometry(0.062, 36, 28));
  eyeBallGeo.rotateY(-Math.PI * 0.5);

  const upperLidGeo = track(new THREE.SphereGeometry(0.066, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(
    new THREE.SphereGeometry(0.0655, 26, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
  );
  const lashArcGeo = track(new THREE.TorusGeometry(0.064, 0.0072, 8, 28, Math.PI * 0.84));

  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.088, 0.032, 0.184);

    const eyePivot = new THREE.Group();
    eyePivot.add(new THREE.Mesh(eyeBallGeo, eyeMat));
    socket.add(eyePivot);

    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, skinMat));
    const lash = new THREE.Mesh(lashArcGeo, lashMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.08);
    lash.position.set(0, -0.005, 0.003);
    upperLid.add(lash);

    // Winged kajal eyeliner flick on outer corner
    const wing = new THREE.Mesh(track(new THREE.ConeGeometry(0.009, 0.034, 8)), lashMat);
    wing.position.set(side * 0.068, 0.014, 0.008);
    wing.rotation.z = side * -1.18;
    upperLid.add(wing);

    upperLid.rotation.x = -1.16;
    socket.add(upperLid);

    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, skinMat));
    // Subtle lower kajal rim
    const lowerKajal = new THREE.Mesh(track(new THREE.TorusGeometry(0.063, 0.004, 6, 22, Math.PI * 0.65)), lashMat);
    lowerKajal.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.175);
    lowerKajal.position.set(0, 0.004, 0.002);
    lowerLid.add(lowerKajal);
    lowerLid.rotation.x = 0.72;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };
  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // Graceful arched eyebrows
  const browGeo = track(createEyebrowGeometry(0.098, 0.019, 0.016));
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

  // ---------------- COHESIVE PIXAR D-SMILE MOUTH ----------------
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'meera_mouth';
  mouthGroup.position.set(0, BASE_MOUTH_Y, 0.224);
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
    new THREE.Vector3(-0.052, 0.008, 0),
    new THREE.Vector3(0, -0.014, 0.014),
    new THREE.Vector3(0.052, 0.008, 0),
  ]);
  const closedMouthLine = new THREE.Mesh(track(new THREE.TubeGeometry(closedCurve, 18, 0.01, 10, false)), lipMat);
  mouthGroup.add(closedMouthLine);

  // ---------------- GLOSSY INDIAN HAIR, SIDE WAVES & JASMINE GAJRA BUN ----------------
  const hairGroup = new THREE.Group();
  hairGroup.name = 'meera_hair';
  headGroup.add(hairGroup);

  // Clean smooth crown dome pulled strictly behind/above forehead so brows & bindi stay 100% spotless!
  const crownGeo = track(new THREE.SphereGeometry(0.256, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.44));
  const crown = new THREE.Mesh(crownGeo, hairMat);
  crown.scale.set(1.03, 1.04, 1.02);
  crown.rotation.x = -0.44;
  crown.position.set(0, 0.068, -0.064);
  crown.castShadow = true;
  hairGroup.add(crown);

  // Graceful center-parted front sweeping curtains framing cheeks
  for (const s of [-1, 1] as const) {
    const waveCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.018, 0.24, 0.13),
      new THREE.Vector3(s * 0.16, 0.205, 0.155),
      new THREE.Vector3(s * 0.235, 0.075, 0.085),
      new THREE.Vector3(s * 0.255, -0.1, 0.025),
      new THREE.Vector3(s * 0.22, -0.26, -0.055),
    ]);
    const wave = new THREE.Mesh(track(new THREE.TubeGeometry(waveCurve, 22, 0.056, 12, false)), hairMat);
    wave.castShadow = true;
    hairGroup.add(wave);
  }

  // Voluminous traditional low braided bun behind head
  const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.145, 24, 18)), hairMat);
  bun.scale.set(1.08, 0.96, 0.92);
  bun.position.set(0, -0.04, -0.285);
  bun.castShadow = true;
  hairGroup.add(bun);

  // Jasmine flower gajra ring hugging the bun!
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const flower = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 8, 8)), gajraMat);
    flower.position.set(Math.cos(a) * 0.132, -0.04 + Math.sin(a) * 0.125, -0.218);
    hairGroup.add(flower);
  }

  // ---------------- STUDIO STOOL, PROPS, VFX & UNIVERSAL CUSTOMIZER ----------------
  const stool = createStudioStool(root, disposables, dupattaHex, 0.34);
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
    crownY: 0.3,
    headScale: 0.72,
    handScale: 0.66,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.09,
    eyeY: 0.02,
    faceZ: 0.25,
    orbitRadius: 0.44,
    veinPos: [0.16, 0.19, 0.22],
  });

  const ov = config.appearanceOverride;
  if (ov?.outfitColor) {
    choliMat.map = null;
    choliMat.color.set(ov.outfitColor);
  }
  if (ov?.bottomColor) {
    skirtMat.map = null;
    skirtMat.color.set(ov.bottomColor);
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
      crownY: 0.3,
      headScale: 0.72,
      earX: 0.24,
      neckY: 0.45,
      neckZ: 0.04,
      outfitMats: [choliMat],
      accentMats: [dupattaMat],
      bottomMats: [skirtMat],
      shoeMats: [shoeMat],
      skinMats: [skinMat, noseMat],
      hairMats: [hairMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechTracker = createSpeechMotionTracker(0);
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
      const sm = updateNaturalSpeechMotion(speechTracker, {
        timeSec: t,
        dt: safeDt,
        isSpeaking: state.isSpeaking,
        energy,
        onsetStrength: state.onsetStrength ?? 0,
        reaction: activeReaction,
        action: activeAction,
        intensity: state.talkingMotionIntensity,
        personality: 'graceful',
        hasCustomMotion,
        hasRightProp: Boolean(state.prop && state.prop !== 'none'),
        variationIndex: state.actingCue?.variationIndex,
        isNeutral: state.actingCue?.isNeutral,
        isNamaste: state.actingCue?.isNamaste,
        isQuestion: state.actingCue?.isQuestion,
        isSentenceEnd: state.actingCue?.isSentenceEnd,
        isStressed: state.actingCue?.isStressed,
      });

      // Clean per-frame reset (zero cumulative drift)
      bodyPivot.position.set(0, ap.bodyY + sm.bodyBounceY * 0.7, ap.bodyZ);
      bodyPivot.rotation.set(
        ap.bodyRotX + sm.bodyLeanX,
        ap.bodyRotY + sm.bodyTwistY,
        ap.bodyRotZ + sm.bodySwayZ
      );

      const stoolScale = state.hideStool ? 0 : ap.stoolScale;
      stool.visible = stoolScale > 0.02 && !hasCustomSeatFurniture(undefined);
      stool.scale.setScalar(Math.max(0.0001, stoolScale));

      leftLeg.hip.rotation.x = THREE.MathUtils.damp(leftLeg.hip.rotation.x, ap.leftHipX + sm.leftHipAddX, 11, safeDt);
      rightLeg.hip.rotation.x = THREE.MathUtils.damp(rightLeg.hip.rotation.x, ap.rightHipX + sm.rightHipAddX, 11, safeDt);
      leftLeg.hip.rotation.z = THREE.MathUtils.damp(leftLeg.hip.rotation.z, sm.leftHipAddZ, 10, safeDt);
      rightLeg.hip.rotation.z = THREE.MathUtils.damp(rightLeg.hip.rotation.z, sm.rightHipAddZ, 10, safeDt);
      leftLeg.knee.rotation.x = THREE.MathUtils.damp(leftLeg.knee.rotation.x, ap.leftKneeX + sm.leftKneeAddX, 11, safeDt);
      rightLeg.knee.rotation.x = THREE.MathUtils.damp(rightLeg.knee.rotation.x, ap.rightKneeX + sm.rightKneeAddX, 11, safeDt);

      // Gentle graceful lehenga skirt sway on dance/walk/talk
      const swayAmp = activeAction === 'dance' ? 0.095 : activeAction === 'walk' || activeAction === 'run' ? 0.055 : 0.012;
      const talkSkirtSway = activeAction === 'dance' || activeAction === 'walk' || activeAction === 'run' ? 0 : sm.bodySwayZ * 0.7;
      skirtMesh.rotation.z = Math.sin(t * (activeAction === 'dance' ? 6.2 : 2.1)) * swayAmp + talkSkirtSway;
      palluMesh.rotation.z = Math.sin(t * 2.4 + 0.6) * 0.025;

      const breath = Math.sin(t * 2.05) * 0.012 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.3) * customFit.torsoX,
        (1 + breath * 0.48) * customFit.torsoY,
        (1 + breath * 0.55) * customFit.torsoZ
      );

      const pose = MEERA_REACTIONS[activeReaction] ?? MEERA_REACTIONS.funny;
      blushMat.opacity = THREE.MathUtils.damp(blushMat.opacity, pose.cheekOpacity, 8, safeDt);

      // Swinging Jhumka earring physics
      const jhumkaSwing = Math.sin(t * 4.2) * (state.isSpeaking ? 0.14 : 0.04) + headGroup.rotation.z * 0.6;
      for (const jp of jhumkaPivots) {
        jp.rotation.z = THREE.MathUtils.damp(jp.rotation.z, jhumkaSwing, 10, safeDt);
      }

      if (hasCustomMotion) {
        headGroup.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
      } else {
        const headYaw = (state.lookAtYaw ?? 0) + sm.headYaw;
        const headPitch = pose.headTiltX + sm.headPitch + ap.headAddX;
        const headRoll = pose.headTiltZ + sm.headRoll + ap.headAddZ;
        headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, headYaw, 9, safeDt);
        headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, headPitch, 9, safeDt);
        headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, headRoll, 9, safeDt);
      }

      // Natural auto blink
      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase === 0) {
        blinkPhase = 1;
        blinkTimer = 2.6 + Math.random() * 2.2;
      }
      let blinkAmount = 0;
      if (blinkPhase > 0) {
        blinkPhase += safeDt * 12;
        blinkAmount = blinkPhase < 2 ? blinkPhase - 1 : Math.max(0, 3 - blinkPhase);
        if (blinkPhase >= 3) blinkPhase = 0;
      }

      const targetUpper = THREE.MathUtils.lerp(pose.upperLid - sm.eyeWiden * 0.14, 0.04, blinkAmount);
      const targetLower = THREE.MathUtils.lerp(pose.lowerLid, 0.14, blinkAmount);
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(leftEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(rightEye.upperLid.rotation.x, targetUpper, 16, safeDt);
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(leftEye.lowerLid.rotation.x, targetLower, 16, safeDt);
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(rightEye.lowerLid.rotation.x, targetLower, 16, safeDt);

      const eyeGazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.35 + sm.gazeYaw, -0.22, 0.22);
      leftEye.eyePivot.rotation.y = THREE.MathUtils.damp(leftEye.eyePivot.rotation.y, eyeGazeY, 12, safeDt);
      rightEye.eyePivot.rotation.y = THREE.MathUtils.damp(rightEye.eyePivot.rotation.y, eyeGazeY, 12, safeDt);
      leftEye.eyePivot.rotation.x = THREE.MathUtils.damp(leftEye.eyePivot.rotation.x, sm.gazePitch, 12, safeDt);
      rightEye.eyePivot.rotation.x = THREE.MathUtils.damp(rightEye.eyePivot.rotation.x, sm.gazePitch, 12, safeDt);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift, 11, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift * 0.92, 11, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym, 11, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR - sm.browAsym * 0.8, 11, safeDt);

      // Smooth audio viseme lip-sync
      const jawOpen = state.isSpeaking
        ? Math.min(1, vis.AA * 0.95 + vis.OH * 0.8 + vis.EE * 0.52 + vis.IH * 0.45 + vis.OU * 0.5 + energy * 0.35)
        : 0;
      const mouthOpenActive = (state.isSpeaking && jawOpen > 0.12) || pose.cavityOpen;
      mouthCavityGroup.visible = mouthOpenActive;
      closedMouthLine.visible = !mouthOpenActive;
      upperTeethMesh.visible = mouthOpenActive && (pose.teethVisible || vis.EE > 0.25 || vis.IH > 0.25 || jawOpen > 0.42);
      tongueMesh.visible = mouthOpenActive && (pose.tongueVisible || vis.AA > 0.3);

      mouthGroup.position.y = THREE.MathUtils.damp(mouthGroup.position.y, pose.mouthPosY, 12, safeDt);
      mouthGroup.rotation.z = THREE.MathUtils.damp(mouthGroup.rotation.z, pose.mouthRotZ, 12, safeDt);
      if (mouthOpenActive) {
        mouthCavityGroup.scale.set(
          THREE.MathUtils.damp(mouthCavityGroup.scale.x, 0.82 * pose.mouthScaleX * (0.9 + vis.EE * 0.22 - vis.OU * 0.18), 16, safeDt),
          THREE.MathUtils.damp(mouthCavityGroup.scale.y, 0.78 * pose.mouthScaleY * Math.max(0.55, 0.5 + jawOpen * 0.92), 16, safeDt),
          0.9
        );
      } else {
        closedMouthLine.scale.set(pose.mouthScaleX, pose.closedFlipY, 1);
      }

      // Graceful expressive Indian arm pose + natural phrase-driven conversational gestures
      const armBlend = hasCustomMotion ? 1.0 : THREE.MathUtils.clamp(ap.armOverrideBlend ?? 0, 0, 1);
      const armK = hasCustomMotion ? 16 : 9;
      const idleBreath = Math.sin(t * 1.4) * 0.018;

      const idleLShX = 0.04 + idleBreath + sm.leftShoulderAddX;
      const idleLShZ = -0.15 + sm.leftShoulderAddZ;
      const idleLElX = -0.34 + idleBreath * 0.6 + sm.leftElbowAddX;

      const idleRShX = -0.14 + idleBreath + sm.rightShoulderAddX;
      const idleRShZ = 0.16 + sm.rightShoulderAddZ;
      const idleRElX = -0.44 + idleBreath * 0.6 + sm.rightElbowAddX;

      leftArm.shoulder.rotation.x = THREE.MathUtils.damp(
        leftArm.shoulder.rotation.x,
        THREE.MathUtils.lerp(idleLShX, ap.leftArmAddX, armBlend),
        armK,
        safeDt
      );
      leftArm.shoulder.rotation.y = THREE.MathUtils.damp(
        leftArm.shoulder.rotation.y,
        THREE.MathUtils.lerp(sm.leftShoulderAddY, 0, armBlend),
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
        THREE.MathUtils.lerp(idleLElX, (ap.leftElbowAddX ?? 0) - 0.3, armBlend),
        armK,
        safeDt
      );
      leftArm.elbow.rotation.z = THREE.MathUtils.damp(
        leftArm.elbow.rotation.z,
        THREE.MathUtils.lerp(sm.leftElbowAddZ, 0, armBlend),
        armK,
        safeDt
      );
      leftArm.hand.root.rotation.x = THREE.MathUtils.damp(
        leftArm.hand.root.rotation.x,
        THREE.MathUtils.lerp(sm.leftWristAddX * 0.7, 0, armBlend),
        armK,
        safeDt
      );
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(
        leftArm.hand.root.rotation.z,
        THREE.MathUtils.lerp(sm.leftWristAddZ * 0.7, 0, armBlend),
        armK,
        safeDt
      );

      rightArm.shoulder.rotation.x = THREE.MathUtils.damp(
        rightArm.shoulder.rotation.x,
        THREE.MathUtils.lerp(idleRShX, ap.rightArmAddX, armBlend),
        armK,
        safeDt
      );
      rightArm.shoulder.rotation.y = THREE.MathUtils.damp(
        rightArm.shoulder.rotation.y,
        THREE.MathUtils.lerp(sm.rightShoulderAddY, 0, armBlend),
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
        THREE.MathUtils.lerp(idleRElX, (ap.rightElbowAddX ?? 0) - 0.3, armBlend),
        armK,
        safeDt
      );
      rightArm.elbow.rotation.z = THREE.MathUtils.damp(
        rightArm.elbow.rotation.z,
        THREE.MathUtils.lerp(sm.rightElbowAddZ, 0, armBlend),
        armK,
        safeDt
      );
      rightArm.hand.root.rotation.x = THREE.MathUtils.damp(
        rightArm.hand.root.rotation.x,
        THREE.MathUtils.lerp(sm.rightWristAddX * 0.7, 0, armBlend),
        armK,
        safeDt
      );
      rightArm.hand.root.rotation.z = THREE.MathUtils.damp(
        rightArm.hand.root.rotation.z,
        THREE.MathUtils.lerp(sm.rightWristAddZ * 0.7, 0, armBlend),
        armK,
        safeDt
      );

      // Gentle graceful finger curl animation while speaking or resting
      const baseCurl = THREE.MathUtils.clamp(0.24 + sm.fingerCurlDelta, 0.05, 0.8);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.06, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl * 0.9 + idx * 0.065, 10, safeDt);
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
