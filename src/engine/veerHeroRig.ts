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

interface VeerReactionPose {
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
const BASE_MOUTH_Y = -0.118;

// Exact proven open/closed eyelid angles matching studioCharacterRig.ts:
// upperLid: -1.0..-1.28 = wide-open bright eyes, 0.04 = closed blink
// lowerLid: 0.44..0.92 = tucked cleanly below eye, 0.14 = closed blink
const VEER_REACTIONS: Record<ReactionType, VeerReactionPose> = {
  funny: {
    upperLid: -1.16,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.012,
    browYR: BASE_BROW_Y + 0.022,
    browRotZL: -0.06,
    browRotZR: 0.12,
    headTiltX: -0.04,
    headTiltZ: 0.06,
    mouthScaleX: 1.02,
    mouthScaleY: 0.92,
    mouthPosY: BASE_MOUTH_Y + 0.004,
    mouthRotZ: 0.05,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1.12,
  },
  laughing: {
    upperLid: -0.18,
    lowerLid: 0.22,
    browYL: BASE_BROW_Y + 0.026,
    browYR: BASE_BROW_Y + 0.026,
    browRotZL: 0.1,
    browRotZR: -0.1,
    headTiltX: -0.08,
    headTiltZ: 0.04,
    mouthScaleX: 1.16,
    mouthScaleY: 1.12,
    mouthPosY: BASE_MOUTH_Y + 0.006,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1.1,
  },
  love: {
    upperLid: -0.96,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y + 0.014,
    browYR: BASE_BROW_Y + 0.014,
    browRotZL: 0.12,
    browRotZR: -0.12,
    headTiltX: 0.04,
    headTiltZ: 0.1,
    mouthScaleX: 0.98,
    mouthScaleY: 0.85,
    mouthPosY: BASE_MOUTH_Y + 0.005,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 1.18,
  },
  party: {
    upperLid: -1.18,
    lowerLid: 0.72,
    browYL: BASE_BROW_Y + 0.024,
    browYR: BASE_BROW_Y + 0.024,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: -0.04,
    headTiltZ: 0.05,
    mouthScaleX: 1.1,
    mouthScaleY: 1.0,
    mouthPosY: BASE_MOUTH_Y + 0.005,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: 1.1,
  },
  shocked: {
    upperLid: -1.32,
    lowerLid: 0.94,
    browYL: BASE_BROW_Y + 0.042,
    browYR: BASE_BROW_Y + 0.042,
    browRotZL: 0.06,
    browRotZR: -0.06,
    headTiltX: -0.06,
    headTiltZ: 0,
    mouthScaleX: 0.7,
    mouthScaleY: 1.15,
    mouthPosY: BASE_MOUTH_Y - 0.008,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -0.5,
  },
  scared: {
    upperLid: -1.28,
    lowerLid: 0.9,
    browYL: BASE_BROW_Y + 0.03,
    browYR: BASE_BROW_Y + 0.03,
    browRotZL: 0.24,
    browRotZR: -0.24,
    headTiltX: 0.08,
    headTiltZ: -0.04,
    mouthScaleX: 0.8,
    mouthScaleY: 0.98,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: false,
    closedFlipY: -0.85,
  },
  angry: {
    upperLid: -0.66,
    lowerLid: 0.42,
    browYL: BASE_BROW_Y - 0.02,
    browYR: BASE_BROW_Y - 0.02,
    browRotZL: -0.32,
    browRotZR: 0.32,
    headTiltX: 0.1,
    headTiltZ: 0,
    mouthScaleX: 0.92,
    mouthScaleY: 0.7,
    mouthPosY: BASE_MOUTH_Y - 0.01,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: -1.08,
  },
  sad: {
    upperLid: -0.78,
    lowerLid: 0.56,
    browYL: BASE_BROW_Y + 0.014,
    browYR: BASE_BROW_Y + 0.014,
    browRotZL: 0.28,
    browRotZR: -0.28,
    headTiltX: 0.12,
    headTiltZ: -0.06,
    mouthScaleX: 0.84,
    mouthScaleY: 0.55,
    mouthPosY: BASE_MOUTH_Y - 0.014,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: -1.12,
  },
  crying: {
    upperLid: -0.46,
    lowerLid: 0.28,
    browYL: BASE_BROW_Y + 0.022,
    browYR: BASE_BROW_Y + 0.022,
    browRotZL: 0.32,
    browRotZR: -0.32,
    headTiltX: 0.14,
    headTiltZ: 0.02,
    mouthScaleX: 0.9,
    mouthScaleY: 0.92,
    mouthPosY: BASE_MOUTH_Y - 0.016,
    mouthRotZ: 0,
    cavityOpen: true,
    teethVisible: true,
    tongueVisible: true,
    closedFlipY: -1.15,
  },
  sleepy: {
    upperLid: -0.34,
    lowerLid: 0.34,
    browYL: BASE_BROW_Y - 0.006,
    browYR: BASE_BROW_Y - 0.006,
    browRotZL: 0.08,
    browRotZR: -0.08,
    headTiltX: 0.14,
    headTiltZ: 0.08,
    mouthScaleX: 0.68,
    mouthScaleY: 0.65,
    mouthPosY: BASE_MOUTH_Y - 0.006,
    mouthRotZ: 0,
    cavityOpen: false,
    teethVisible: false,
    tongueVisible: false,
    closedFlipY: 0.45,
  },
};

function createTeeGraphicTexture(accentHex: string, anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#F7F3EC';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.03)';
  for (let y = 0; y < size; y += 6) {
    ctx.fillRect(0, y, size, 1.5);
  }

  const cx = size * 0.5;
  const cy = size * 0.38;
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.roundRect(cx - 38, cy - 28, 76, 56, 16);
  ctx.fill();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.moveTo(cx + 4, cy - 18);
  ctx.lineTo(cx - 12, cy + 2);
  ctx.lineTo(cx - 1, cy + 2);
  ctx.lineTo(cx - 5, cy + 18);
  ctx.lineTo(cx + 14, cy - 4);
  ctx.lineTo(cx + 2, cy - 4);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#14B8A6';
  ctx.fillRect(cx - 22, cy + 36, 44, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createDenimJeansTexture(anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#2B4266';
  ctx.fillRect(0, 0, size, size);

  // Subtle diagonal cotton denim twill weave
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size, size);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(10, 18, 34, 0.14)';
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i + 2, 0);
    ctx.lineTo(i + 2 - size, size);
    ctx.stroke();
  }

  // Soft vertical indigo fade wash down the center of the fabric
  const wash = ctx.createLinearGradient(0, 0, size, 0);
  wash.addColorStop(0, 'rgba(12, 22, 42, 0.18)');
  wash.addColorStop(0.5, 'rgba(120, 158, 210, 0.14)');
  wash.addColorStop(1, 'rgba(12, 22, 42, 0.18)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = anisotropy;
  return tex;
}

function createSmartwatchFaceTexture(accentHex: string, anisotropy: number): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0B1220';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#14B8A6';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 46, -Math.PI * 0.65, Math.PI * 0.72);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 34, -Math.PI * 0.5, Math.PI * 0.35);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 24px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('3D', size / 2, size / 2 + 1);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createSculptedHeroHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.25, 42, 34);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.25;
    const nz = z / 0.25;

    if (ny > 0.14) {
      x *= 1.03 + (ny - 0.14) * 0.04;
      z *= 1.0;
    } else if (ny < -0.12) {
      const t = Math.min(1, (-ny - 0.12) / 0.88);
      x *= 1.0 - t * 0.22;
      z *= 1.0 - t * 0.08;
      if (nz > 0.2) {
        z += Math.pow(t, 1.45) * 0.018 * nz;
      }
    }

    // Gentle Pixar cheek fullness below the eyes
    const cheekBand = Math.exp(-Math.pow((ny + 0.17) / 0.26, 2));
    const cheekSide = Math.exp(-Math.pow((Math.abs(x) - 0.135) / 0.08, 2));
    if (nz > 0.2) {
      const puff = cheekBand * cheekSide * nz * 0.018;
      x += Math.sign(x) * puff * 0.45;
      z += puff;
    }

    // Soft recess behind eye sockets so eyeballs hug face naturally
    const eyeBand = Math.exp(-Math.pow((ny - 0.11) / 0.22, 2));
    const eyeSide = Math.exp(-Math.pow((Math.abs(x) - 0.09) / 0.056, 2));
    if (nz > 0.35) {
      z -= eyeBand * eyeSide * 0.014;
    }

    z *= 0.96;
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function createTaperedHairLockGeometry(
  curvePoints: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  tubularSegments = 18,
  radialSegments = 10
): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geo.attributes.position;
  const center = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const ringCount = tubularSegments + 1;
  const ringVerts = radialSegments + 1;

  for (let i = 0; i < ringCount; i++) {
    const u = i / tubularSegments;
    curve.getPointAt(u, center);
    const profile =
      THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(u, 1.3)) *
      (0.92 + Math.sin(u * Math.PI) * 0.22);
    for (let j = 0; j < ringVerts; j++) {
      const idx = i * ringVerts + j;
      dir.fromBufferAttribute(pos, idx).sub(center);
      dir.multiplyScalar(profile);
      pos.setXYZ(idx, center.x + dir.x, center.y + dir.y * 0.78, center.z + dir.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

interface ArticulatedHand {
  root: THREE.Group;
  fingers: THREE.Group[];
  thumb: THREE.Group;
}

function buildArticulatedHand(
  side: -1 | 1,
  skinMat: THREE.Material,
  nailMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T
): ArticulatedHand {
  const root = new THREE.Group();
  root.name = side < 0 ? 'veer_left_hand' : 'veer_right_hand';

  const palmPadGeo = track(new THREE.SphereGeometry(0.036, 14, 12));
  const palm = new THREE.Mesh(palmPadGeo, skinMat);
  palm.scale.set(0.95, 0.98, 0.56);
  palm.position.set(0, -0.032, 0);
  palm.castShadow = true;
  root.add(palm);

  const fingerGeo = track(new THREE.CapsuleGeometry(0.0085, 0.031, 6, 10));
  const tipGeo = track(new THREE.SphereGeometry(0.008, 8, 8));
  const fingerX = [-0.022, -0.007, 0.008, 0.022];
  const fingerLen = [0.92, 1.06, 0.98, 0.78];
  const fingers: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const fPivot = new THREE.Group();
    fPivot.position.set(fingerX[i] * side, -0.058, 0.002);
    const seg = new THREE.Mesh(fingerGeo, skinMat);
    seg.scale.set(1, fingerLen[i], 1);
    seg.position.y = -0.02 * fingerLen[i];
    seg.castShadow = true;
    fPivot.add(seg);

    const nail = new THREE.Mesh(tipGeo, nailMat);
    nail.scale.set(0.75, 0.65, 0.55);
    nail.position.set(0, -0.037 * fingerLen[i], 0.006);
    fPivot.add(nail);

    root.add(fPivot);
    fingers.push(fPivot);
  }

  const thumb = new THREE.Group();
  thumb.position.set(-0.03 * side, -0.028, 0.01);
  thumb.rotation.z = side * 0.55;
  const thumbGeo = track(new THREE.CapsuleGeometry(0.0098, 0.025, 6, 10));
  const thumbMesh = new THREE.Mesh(thumbGeo, skinMat);
  thumbMesh.position.y = -0.015;
  thumbMesh.castShadow = true;
  thumb.add(thumbMesh);
  root.add(thumb);

  return { root, fingers, thumb };
}

function buildChunkySneaker(
  side: -1 | 1,
  coralMat: THREE.Material,
  navyMat: THREE.Material,
  whiteMat: THREE.Material,
  soleMat: THREE.Material,
  tealGlowMat: THREE.Material,
  track: <T extends { dispose: () => void }>(res: T) => T
): THREE.Group {
  const shoe = new THREE.Group();
  shoe.name = side < 0 ? 'veer_left_sneaker' : 'veer_right_sneaker';

  // Outsole bottom flush at local y = -0.13 (ankle at y = 0.13 => world y = 0.00)
  const treadGeo = track(new THREE.BoxGeometry(0.118, 0.022, 0.235));
  const tread = new THREE.Mesh(treadGeo, soleMat);
  tread.position.set(0, -0.119, 0.038);
  tread.castShadow = true;
  tread.receiveShadow = true;
  shoe.add(tread);

  const midGeo = track(new THREE.BoxGeometry(0.122, 0.034, 0.242));
  const mid = new THREE.Mesh(midGeo, whiteMat);
  mid.position.set(0, -0.092, 0.04);
  mid.castShadow = true;
  shoe.add(mid);

  const airGeo = track(new THREE.BoxGeometry(0.126, 0.016, 0.056));
  const air = new THREE.Mesh(airGeo, tealGlowMat);
  air.position.set(0, -0.092, -0.042);
  shoe.add(air);

  const upperGeo = track(new THREE.SphereGeometry(0.068, 18, 14));
  const upper = new THREE.Mesh(upperGeo, coralMat);
  upper.scale.set(0.84, 0.66, 1.32);
  upper.position.set(0, -0.046, 0.015);
  upper.castShadow = true;
  shoe.add(upper);

  const toeGeo = track(new THREE.SphereGeometry(0.056, 16, 12));
  const toe = new THREE.Mesh(toeGeo, navyMat);
  toe.scale.set(0.98, 0.62, 1.32);
  toe.position.set(0, -0.056, 0.092);
  toe.castShadow = true;
  shoe.add(toe);

  const cuffGeo = track(new THREE.CylinderGeometry(0.056, 0.054, 0.055, 16));
  const cuff = new THREE.Mesh(cuffGeo, navyMat);
  cuff.position.set(0, -0.004, -0.012);
  cuff.castShadow = true;
  shoe.add(cuff);

  const tongueGeo = track(new THREE.BoxGeometry(0.064, 0.06, 0.02));
  const tongue = new THREE.Mesh(tongueGeo, coralMat);
  tongue.position.set(0, -0.016, 0.044);
  tongue.rotation.x = -0.35;
  shoe.add(tongue);

  const laceGeo = track(new THREE.BoxGeometry(0.068, 0.009, 0.014));
  for (let i = 0; i < 3; i++) {
    const lace = new THREE.Mesh(laceGeo, whiteMat);
    lace.position.set(0, -0.04 + i * 0.015, 0.068 - i * 0.014);
    lace.rotation.x = -0.32;
    shoe.add(lace);
  }

  return shoe;
}

/**
 * Builds Veer — TALK3D's signature original stylized 3D cartoon street-creator hero.
 * Uses wide-open glossy Pixar eyes (matching studioCharacterRig lid kinematics),
 * sculpted button-bridge nose with warm shading, cohesive D-shaped viseme mouth cavity +
 * curved closed smile line, glossy espresso swept hair, rounded bomber silhouette,
 * resting neck headphones, smartwatch, chunky air-bubble sneakers & 5-finger hands.
 */
export function buildVeerHeroCharacter(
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
  root.name = 'talk3d_veer_hero';

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'veer_body_pivot';
  root.add(bodyPivot);

  const shadowGeo = track(new THREE.CircleGeometry(0.45, 28));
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

  // Warm Indian golden-wheatish skin tone (avoids washed-out pale look)
  const skinHex = config.skinColor || '#D8956E';
  const skinMap = getSharedSkinColorTexture(skinHex, config.cheekColor || '#D45B52', 0.34, maxAnisotropy);
  const skinBump = getSharedSkinBumpTexture(maxAnisotropy);
  const hairBump = getSharedHairBumpTexture(maxAnisotropy);
  const fabricBump = getSharedFabricBumpTexture(maxAnisotropy);
  const eyeMap = getSharedSoulfulEyeTexture(config.eyeColor || '#522914', maxAnisotropy);

  const teeTex = createTeeGraphicTexture(config.outfitColor || '#FF5A36', maxAnisotropy);
  if (teeTex) track(teeTex);
  const denimTex = createDenimJeansTexture(maxAnisotropy);
  if (denimTex) track(denimTex);
  const watchTex = createSmartwatchFaceTexture(config.outfitColor || '#FF5A36', maxAnisotropy);
  if (watchTex) track(watchTex);

  // ---------------- PBR MATERIALS (clean conditional texture spreads = zero warnings) ----------------
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: skinMap ? 0xffffff : new THREE.Color(skinHex),
      ...(skinMap ? { map: skinMap } : {}),
      ...(skinBump ? { bumpMap: skinBump, bumpScale: 0.003 } : {}),
      roughness: 0.58,
      metalness: 0.0,
      sheen: 0.25,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#FF9E80'),
    })
  );
  // Subtle warmer tint for nose tip & inner ear so nose reads clearly from straight-on
  const noseMat = track(
    new THREE.MeshStandardMaterial({
      color: '#C97F58',
      roughness: 0.56,
      metalness: 0.0,
    })
  );
  const nailMat = track(
    new THREE.MeshStandardMaterial({
      color: '#ECC0A6',
      roughness: 0.36,
      metalness: 0.02,
    })
  );
  const hairMat = track(
    new THREE.MeshStandardMaterial({
      color: '#191213',
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.01 } : {}),
      roughness: 0.34,
      metalness: 0.08,
    })
  );
  const hairHighlightMat = track(
    new THREE.MeshStandardMaterial({
      color: '#2B1F1E',
      ...(hairBump ? { bumpMap: hairBump, bumpScale: 0.009 } : {}),
      roughness: 0.3,
      metalness: 0.12,
    })
  );
  const lashMat = track(
    new THREE.MeshStandardMaterial({
      color: '#140E0E',
      roughness: 0.55,
      metalness: 0.0,
    })
  );
  const bomberMat = track(
    new THREE.MeshPhysicalMaterial({
      color: config.outfitColor || '#FF5A36',
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.44,
      metalness: 0.06,
      clearcoat: 0.18,
      clearcoatRoughness: 0.62,
    })
  );
  const navyMat = track(
    new THREE.MeshStandardMaterial({
      color: config.outfitAccent || '#172038',
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.009 } : {}),
      roughness: 0.86,
      metalness: 0.0,
    })
  );
  const joggerMat = track(
    new THREE.MeshStandardMaterial({
      color: denimTex ? 0xffffff : '#2B4266',
      ...(denimTex ? { map: denimTex } : {}),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.011 } : {}),
      roughness: 0.86,
      metalness: 0.0,
    })
  );
  const denimCuffMat = track(
    new THREE.MeshStandardMaterial({
      color: '#3C5680',
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.008 } : {}),
      roughness: 0.88,
      metalness: 0.0,
    })
  );
  const jeanStitchMat = track(
    new THREE.MeshStandardMaterial({
      color: '#D89A48',
      roughness: 0.65,
      metalness: 0.05,
    })
  );
  const darkSeamMat = track(
    new THREE.MeshStandardMaterial({
      color: '#17253D',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const teeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      ...(teeTex ? { map: teeTex } : {}),
      ...(fabricBump ? { bumpMap: fabricBump, bumpScale: 0.006 } : {}),
      roughness: 0.84,
      metalness: 0.0,
    })
  );
  const creamWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F5F6F8',
      roughness: 0.48,
      metalness: 0.02,
    })
  );
  const soleMat = track(
    new THREE.MeshStandardMaterial({
      color: '#334155',
      roughness: 0.92,
      metalness: 0.0,
    })
  );
  const goldMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: '#F5C451',
      roughness: 0.22,
      metalness: 0.9,
    })
  );
  const brushedSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: '#94A3B8',
      roughness: 0.26,
      metalness: 0.88,
    })
  );
  const graphiteMat = track(
    new THREE.MeshStandardMaterial({
      color: '#1F2937',
      roughness: 0.44,
      metalness: 0.32,
    })
  );
  const tealGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: '#14B8A6',
      emissive: '#0D9488',
      emissiveIntensity: 0.72,
      roughness: 0.2,
      metalness: 0.1,
    })
  );
  const lipMat = track(
    new THREE.MeshStandardMaterial({
      color: '#9D4644',
      roughness: 0.48,
      metalness: 0.0,
    })
  );
  const cavityMat = track(
    new THREE.MeshStandardMaterial({
      color: '#45121E',
      roughness: 0.9,
      metalness: 0.0,
    })
  );
  const teethMat = track(
    new THREE.MeshPhysicalMaterial({
      color: '#FFFFFF',
      roughness: 0.14,
      clearcoat: 0.7,
    })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({
      color: '#E36B73',
      roughness: 0.55,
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

  // ---------------- SLIM STRAIGHT-LEG MALE DENIM JEANS (flush at y = 0, visible front zip!) ----------------
  // Trim flat-front male pelvis (no outward balloon/diaper puff below waist)
  const pelvisProfile = [
    new THREE.Vector2(0.001, -0.092),
    new THREE.Vector2(0.118, -0.086),
    new THREE.Vector2(0.138, -0.052),
    new THREE.Vector2(0.148, -0.01),
    new THREE.Vector2(0.151, 0.045),
    new THREE.Vector2(0.152, 0.095),
    new THREE.Vector2(0.15, 0.118),
    new THREE.Vector2(0.001, 0.122),
  ];
  const pelvisGeo = track(new THREE.LatheGeometry(pelvisProfile, 28));
  const pelvis = new THREE.Mesh(pelvisGeo, joggerMat);
  pelvis.scale.set(1.0, 1.0, 0.7);
  pelvis.position.y = 0.76;
  pelvis.castShadow = true;
  pelvis.receiveShadow = true;
  bodyPivot.add(pelvis);

  // Fitted denim waistband matching pelvis width & depth cleanly
  const waistbandGeo = track(new THREE.CylinderGeometry(0.154, 0.154, 0.044, 28));
  const waistband = new THREE.Mesh(waistbandGeo, joggerMat);
  waistband.scale.set(1.0, 1.0, 0.71);
  waistband.position.y = 0.856;
  waistband.castShadow = true;
  bodyPivot.add(waistband);

  // Subtle amber-gold top & bottom waistband stitch seams
  const waistSeamGeo = track(new THREE.TorusGeometry(0.155, 0.0022, 6, 32));
  waistSeamGeo.rotateX(Math.PI / 2);
  const waistSeamTop = new THREE.Mesh(waistSeamGeo, jeanStitchMat);
  waistSeamTop.scale.set(1.0, 1.0, 0.715);
  waistSeamTop.position.y = 0.871;
  bodyPivot.add(waistSeamTop);
  const waistSeamBot = new THREE.Mesh(waistSeamGeo, jeanStitchMat);
  waistSeamBot.scale.set(1.0, 1.0, 0.715);
  waistSeamBot.position.y = 0.838;
  bodyPivot.add(waistSeamBot);

  // 5 denim belt loops hugging the waistband around the waist
  const loopGeo = track(new THREE.BoxGeometry(0.013, 0.048, 0.009));
  const loopAngles = [-0.46, 0.46, -1.52, 1.52, Math.PI];
  for (const ang of loopAngles) {
    const loop = new THREE.Mesh(loopGeo, denimCuffMat);
    loop.position.set(Math.sin(ang) * 0.156, 0.856, Math.cos(ang) * 0.156 * 0.72);
    loop.rotation.y = ang;
    bodyPivot.add(loop);
  }

  // Front jeans button (shiny brass rivet right at top center of waistband)
  const buttonGeo = track(new THREE.CylinderGeometry(0.012, 0.012, 0.007, 16));
  buttonGeo.rotateX(Math.PI / 2);
  const jeanButton = new THREE.Mesh(buttonGeo, goldMetalMat);
  jeanButton.position.set(0, 0.848, 0.114);
  bodyPivot.add(jeanButton);

  // Front jeans fly placket + recessed dark seam + visible metallic zipper teeth & pull tab!
  const flyPlacketGeo = track(new THREE.BoxGeometry(0.036, 0.126, 0.009));
  const flyPlacket = new THREE.Mesh(flyPlacketGeo, denimCuffMat);
  flyPlacket.position.set(0, 0.77, 0.106);
  flyPlacket.rotation.x = 0.035;
  bodyPivot.add(flyPlacket);

  const zipSlotGeo = track(new THREE.BoxGeometry(0.0075, 0.108, 0.006));
  const zipSlot = new THREE.Mesh(zipSlotGeo, darkSeamMat);
  zipSlot.position.set(0, 0.772, 0.11);
  zipSlot.rotation.x = 0.035;
  bodyPivot.add(zipSlot);

  // Gleaming metallic zipper teeth along the open front seam (11 crisp teeth via InstancedMesh)
  const toothGeo = track(new THREE.BoxGeometry(0.009, 0.004, 0.005));
  const teethInst = track(new THREE.InstancedMesh(toothGeo, brushedSteelMat, 11));
  const toothDummy = new THREE.Object3D();
  for (let i = 0; i < 11; i++) {
    const ty = 0.724 + i * 0.009;
    toothDummy.position.set(i % 2 === 0 ? -0.0014 : 0.0014, ty, 0.112 + (ty - 0.772) * -0.035);
    toothDummy.rotation.set(0.035, 0, 0);
    toothDummy.updateMatrix();
    teethInst.setMatrixAt(i, toothDummy.matrix);
  }
  teethInst.instanceMatrix.needsUpdate = true;
  teethInst.computeBoundingSphere();
  bodyPivot.add(teethInst);

  // Metallic zipper slider & dangling pull tab at top of fly
  const sliderGeo = track(new THREE.BoxGeometry(0.014, 0.014, 0.008));
  const slider = new THREE.Mesh(sliderGeo, brushedSteelMat);
  slider.position.set(0, 0.822, 0.115);
  bodyPivot.add(slider);

  const pullTabGeo = track(new THREE.BoxGeometry(0.008, 0.022, 0.005));
  const pullTab = new THREE.Mesh(pullTabGeo, brushedSteelMat);
  pullTab.position.set(0, 0.805, 0.118);
  pullTab.rotation.x = -0.14;
  bodyPivot.add(pullTab);

  // Classic amber-gold J-stitch curving cleanly around the right side of the zipper fly
  const jStitchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.022, 0.834, 0.109),
    new THREE.Vector3(0.022, 0.742, 0.109),
    new THREE.Vector3(0.016, 0.715, 0.107),
    new THREE.Vector3(0.0, 0.704, 0.104),
  ]);
  bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(jStitchCurve, 14, 0.0022, 6, false)), jeanStitchMat));

  // Center crotch seam continuing cleanly downward between the thighs
  const inseamCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.0, 0.704, 0.104),
    new THREE.Vector3(0.0, 0.678, 0.088),
    new THREE.Vector3(0.0, 0.668, 0.0),
  ]);
  bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(inseamCurve, 10, 0.0028, 6, false)), darkSeamMat));

  // Classic curved front jeans pockets + copper corner rivets (flat & tailored, zero side bulge!)
  const rivetGeo = track(new THREE.SphereGeometry(0.0052, 8, 8));
  for (const side of [-1, 1] as const) {
    const pocketCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.068, 0.834, 0.097),
      new THREE.Vector3(side * 0.098, 0.798, 0.082),
      new THREE.Vector3(side * 0.132, 0.778, 0.052),
    ]);
    bodyPivot.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(pocketCurve, 10, 0.0026, 6, false)), jeanStitchMat)
    );
    const rivet = new THREE.Mesh(rivetGeo, goldMetalMat);
    rivet.position.set(side * 0.068, 0.83, 0.099);
    bodyPivot.add(rivet);
  }

  // Subtle watch/coin pocket stitch on right front hip (classic 5-pocket men's jeans detail)
  const coinCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.078, 0.822, 0.092),
    new THREE.Vector3(0.112, 0.818, 0.074),
  ]);
  bodyPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(coinCurve, 6, 0.0022, 6, false)), jeanStitchMat));

  // Slim straight-leg LatheGeometry thigh (tapers cleanly from pelvis with zero balloon puff)
  const thighProfile = [
    new THREE.Vector2(0.056, -0.315),
    new THREE.Vector2(0.061, -0.24),
    new THREE.Vector2(0.068, -0.14),
    new THREE.Vector2(0.074, -0.04),
    new THREE.Vector2(0.075, 0.035),
    new THREE.Vector2(0.001, 0.06),
  ];
  const thighGeo = track(new THREE.LatheGeometry(thighProfile, 24));

  // Slim straight-leg LatheGeometry shin down into folded denim hem
  const shinProfile = [
    new THREE.Vector2(0.05, -0.265),
    new THREE.Vector2(0.053, -0.2),
    new THREE.Vector2(0.058, -0.11),
    new THREE.Vector2(0.056, -0.02),
    new THREE.Vector2(0.054, 0.022),
    new THREE.Vector2(0.001, 0.03),
  ];
  const shinGeo = track(new THREE.LatheGeometry(shinProfile, 24));

  // Smooth inner joint blend spheres (hidden inside slim leg contour)
  const hipBlendGeo = track(new THREE.SphereGeometry(0.074, 18, 14));
  const kneeBlendGeo = track(new THREE.SphereGeometry(0.056, 18, 14));
  const jeanCuffGeo = track(new THREE.CylinderGeometry(0.055, 0.053, 0.034, 20));
  const kneeStitchGeo = track(new THREE.BoxGeometry(0.064, 0.003, 0.006));

  const sneakerUpperMat = track(bomberMat.clone());
  const sneakerAccentMat = track(navyMat.clone());
  const sneakerWhiteMat = track(creamWhiteMat.clone());

  const buildLeg = (side: -1 | 1) => {
    const hip = new THREE.Group();
    hip.name = side < 0 ? 'veer_left_hip' : 'veer_right_hip';
    // Straight confident male stance flush with slim pelvis
    hip.position.set(side * 0.078, 0.72, 0);
    hip.rotation.z = side * 0.018;

    const hipBlend = new THREE.Mesh(hipBlendGeo, joggerMat);
    hipBlend.scale.set(0.96, 0.92, 0.86);
    hipBlend.position.set(0, 0.01, 0);
    hip.add(hipBlend);

    const thigh = new THREE.Mesh(thighGeo, joggerMat);
    thigh.scale.set(0.98, 1.0, 0.89);
    thigh.castShadow = true;
    thigh.receiveShadow = true;
    hip.add(thigh);

    // Subtle vertical outer denim seam line
    const outSeam = new THREE.Mesh(track(new THREE.BoxGeometry(0.004, 0.3, 0.004)), jeanStitchMat);
    outSeam.position.set(side * 0.066, -0.14, 0.0);
    hip.add(outSeam);

    const knee = new THREE.Group();
    knee.name = side < 0 ? 'veer_left_knee' : 'veer_right_knee';
    knee.position.set(0, -0.31, 0);
    hip.add(knee);

    const kneeCap = new THREE.Mesh(kneeBlendGeo, joggerMat);
    kneeCap.scale.set(0.96, 1.0, 0.9);
    kneeCap.position.set(0, 0.002, 0.003);
    knee.add(kneeCap);

    const shin = new THREE.Mesh(shinGeo, joggerMat);
    shin.scale.set(0.98, 1.0, 0.94);
    shin.position.set(0, 0, -0.002);
    shin.castShadow = true;
    shin.receiveShadow = true;
    knee.add(shin);

    // Crisp subtle crease whisker above sneaker cuff
    const hemStitch = new THREE.Mesh(kneeStitchGeo, jeanStitchMat);
    hemStitch.position.set(0, -0.228, 0.049);
    knee.add(hemStitch);

    // Clean folded straight-cut denim hem cuff (replaces puffy jogger elastic band)
    const cuff = new THREE.Mesh(jeanCuffGeo, denimCuffMat);
    cuff.scale.set(1.0, 1.0, 0.96);
    cuff.position.y = -0.248;
    knee.add(cuff);

    const ankle = new THREE.Group();
    ankle.position.set(0, -0.28, 0);
    // Cancel hip splay so shoe sole sits 100% flat on y = 0 + natural outward toe-out
    ankle.rotation.z = side * -0.018;
    ankle.rotation.y = side * 0.1;
    ankle.add(buildChunkySneaker(side, sneakerUpperMat, sneakerAccentMat, sneakerWhiteMat, soleMat, tealGlowMat, track));
    knee.add(ankle);

    bodyPivot.add(hip);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // ---------------- ORGANIC ROUNDED TORSO: GRAPHIC TEE + BOMBER JACKET ----------------
  const torsoGroup = new THREE.Group();
  torsoGroup.name = 'veer_torso';
  torsoGroup.position.set(0, 0.87, 0);
  bodyPivot.add(torsoGroup);

  // Softly tapered rounded graphic tee core (sits neatly above jeans waistband button & zip!)
  const teeGeo = track(new THREE.CylinderGeometry(0.184, 0.156, 0.43, 28));
  const teeMesh = new THREE.Mesh(teeGeo, teeMat);
  teeMesh.scale.set(1.0, 1.0, 0.72);
  teeMesh.position.set(0, 0.215, 0.002);
  teeMesh.castShadow = true;
  torsoGroup.add(teeMesh);

  // Rounded open bomber shell (fitted cleanly to slim waist — zero skirt flare!)
  const shellGeo = track(
    new THREE.CylinderGeometry(0.204, 0.168, 0.41, 32, 1, false, 0.46, Math.PI * 2 - 0.92)
  );
  const shellMesh = new THREE.Mesh(shellGeo, bomberMat);
  shellMesh.scale.set(1.09, 1.0, 0.78);
  shellMesh.position.set(0, 0.215, -0.004);
  shellMesh.castShadow = true;
  torsoGroup.add(shellMesh);

  // Smooth rounded shoulder yoke dome (open front arc so white graphic tee stays completely clear!)
  const yokeDomeGeo = track(
    new THREE.SphereGeometry(0.204, 28, 18, Math.PI * 0.5 + 0.52, Math.PI * 2 - 1.04, 0, Math.PI * 0.48)
  );
  const yokeDome = new THREE.Mesh(yokeDomeGeo, bomberMat);
  yokeDome.scale.set(1.11, 0.54, 0.79);
  yokeDome.position.set(0, 0.362, -0.004);
  yokeDome.castShadow = true;
  torsoGroup.add(yokeDome);

  // Sleek flush open ribbed bomber hem (hugs slim jeans waistband smoothly!)
  const waistRibGeo = track(
    new THREE.CylinderGeometry(0.172, 0.165, 0.044, 32, 1, false, 0.46, Math.PI * 2 - 0.92)
  );
  const waistRib = new THREE.Mesh(waistRibGeo, navyMat);
  waistRib.scale.set(1.09, 1.0, 0.78);
  waistRib.position.set(0, 0.012, -0.004);
  torsoGroup.add(waistRib);

  const collarGeo = track(new THREE.TorusGeometry(0.112, 0.03, 12, 24, Math.PI * 1.38));
  const collar = new THREE.Mesh(collarGeo, navyMat);
  collar.rotation.x = Math.PI / 2;
  collar.rotation.z = Math.PI * 0.81;
  collar.position.set(0, 0.455, -0.006);
  torsoGroup.add(collar);

  // Sleek curved zipper trims hugging the fitted front jacket edges
  const zipCurveL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.083, 0.04, 0.118),
    new THREE.Vector3(-0.09, 0.22, 0.128),
    new THREE.Vector3(-0.096, 0.398, 0.138),
  ]);
  const zipL = new THREE.Mesh(track(new THREE.TubeGeometry(zipCurveL, 12, 0.008, 8, false)), goldMetalMat);
  torsoGroup.add(zipL);

  const zipCurveR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.083, 0.04, 0.118),
    new THREE.Vector3(0.09, 0.22, 0.128),
    new THREE.Vector3(0.096, 0.398, 0.138),
  ]);
  const zipR = new THREE.Mesh(track(new THREE.TubeGeometry(zipCurveR, 12, 0.008, 8, false)), goldMetalMat);
  torsoGroup.add(zipR);

  // ---------------- ICONIC RESTING NECK HEADPHONES ----------------
  const hpGroup = new THREE.Group();
  hpGroup.name = 'veer_neck_headphones';
  hpGroup.position.set(0, 0.458, 0.015);
  hpGroup.rotation.x = 0.24;

  const hpBandGeo = track(new THREE.TorusGeometry(0.14, 0.016, 10, 26, Math.PI * 1.15));
  const hpBand = new THREE.Mesh(hpBandGeo, graphiteMat);
  hpBand.rotation.x = Math.PI / 2;
  hpBand.rotation.z = Math.PI * 0.92;
  hpGroup.add(hpBand);

  const cupGeo = track(new THREE.CylinderGeometry(0.054, 0.054, 0.04, 20));
  cupGeo.rotateZ(Math.PI / 2);
  const cupRingGeo = track(new THREE.TorusGeometry(0.04, 0.0065, 8, 20));
  cupRingGeo.rotateY(Math.PI / 2);

  for (const s of [-1, 1] as const) {
    const cup = new THREE.Mesh(cupGeo, graphiteMat);
    cup.position.set(s * 0.128, -0.016, 0.076);
    cup.rotation.y = s * -0.42;
    cup.castShadow = true;
    hpGroup.add(cup);

    const ring = new THREE.Mesh(cupRingGeo, tealGlowMat);
    ring.position.set(s * 0.148, -0.016, 0.08);
    ring.rotation.y = s * -0.42;
    hpGroup.add(ring);

    const yokeGeo = track(new THREE.BoxGeometry(0.014, 0.036, 0.022));
    const yoke = new THREE.Mesh(yokeGeo, brushedSteelMat);
    yoke.position.set(s * 0.132, 0.012, 0.06);
    hpGroup.add(yoke);
  }
  torsoGroup.add(hpGroup);

  // ---------------- SMOOTH ROUNDED ARMS + 5-FINGER HANDS + SMARTWATCH ----------------
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.058, 0.165, 8, 16));
  const forearmGeo = track(new THREE.CapsuleGeometry(0.048, 0.155, 8, 16));
  const sleeveCuffGeo = track(new THREE.CylinderGeometry(0.052, 0.046, 0.044, 16));
  const stripeBandGeo = track(new THREE.TorusGeometry(0.056, 0.009, 8, 18));
  stripeBandGeo.rotateX(Math.PI / 2);

  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.name = side < 0 ? 'veer_left_shoulder' : 'veer_right_shoulder';
    shoulder.position.set(side * 0.226, 0.375, -0.005);

    const sCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 16, 14)), bomberMat);
    sCap.castShadow = true;
    shoulder.add(sCap);

    const uArm = new THREE.Mesh(upperArmGeo, bomberMat);
    uArm.position.y = -0.105;
    uArm.castShadow = true;
    shoulder.add(uArm);

    // Flush white varsity sleeve bands wrapping naturally around the arm (zero boxy protrusion!)
    const band1 = new THREE.Mesh(stripeBandGeo, creamWhiteMat);
    band1.position.y = -0.09;
    shoulder.add(band1);
    const band2 = new THREE.Mesh(stripeBandGeo, creamWhiteMat);
    band2.position.y = -0.125;
    shoulder.add(band2);

    const elbow = new THREE.Group();
    elbow.name = side < 0 ? 'veer_left_elbow' : 'veer_right_elbow';
    elbow.position.set(0, -0.22, 0);
    shoulder.add(elbow);

    const fArm = new THREE.Mesh(forearmGeo, bomberMat);
    fArm.position.y = -0.098;
    fArm.castShadow = true;
    elbow.add(fArm);

    const sCuff = new THREE.Mesh(sleeveCuffGeo, navyMat);
    sCuff.position.y = -0.19;
    elbow.add(sCuff);

    const wristSkin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.032, 0.03, 0.044, 12)), skinMat);
    wristSkin.position.y = -0.222;
    elbow.add(wristSkin);

    if (side === -1) {
      const bandGeo = track(new THREE.TorusGeometry(0.035, 0.008, 8, 16));
      bandGeo.rotateX(Math.PI / 2);
      const band = new THREE.Mesh(bandGeo, graphiteMat);
      band.position.y = -0.216;
      elbow.add(band);

      const wCase = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.042, 0.015)), brushedSteelMat);
      wCase.position.set(-0.002, -0.216, 0.034);
      elbow.add(wCase);

      const dialMat = track(
        new THREE.MeshBasicMaterial({
          color: watchTex ? 0xffffff : '#14B8A6',
          ...(watchTex ? { map: watchTex } : {}),
        })
      );
      const dial = new THREE.Mesh(track(new THREE.PlaneGeometry(0.03, 0.032)), dialMat);
      dial.position.set(-0.002, -0.216, 0.042);
      elbow.add(dial);
    }

    const hand = buildArticulatedHand(side, skinMat, nailMat, track);
    hand.root.position.set(0, -0.238, 0);
    elbow.add(hand.root);

    torsoGroup.add(shoulder);
    return { shoulder, elbow, hand };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // ---------------- NECK & SCULPTED HEAD ----------------
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.072, 0.088, 0.145, 18)), skinMat);
  neck.position.set(0, 0.5, -0.004);
  neck.castShadow = true;
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.name = 'veer_head';
  headGroup.position.set(0, 0.725, 0.01);
  torsoGroup.add(headGroup);

  const headGeo = track(createSculptedHeroHeadGeometry());
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headGroup.add(headMesh);

  // Sculpted outer ears + subtle gold hoop on left ear
  const earGeo = track(new THREE.SphereGeometry(0.052, 16, 14));
  const innerEarGeo = track(new THREE.SphereGeometry(0.028, 12, 10));
  for (const s of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.46, 1.04, 0.74);
    ear.position.set(s * 0.244, 0.0, -0.018);
    ear.rotation.z = s * -0.14;
    ear.castShadow = true;
    headGroup.add(ear);

    const innerEar = new THREE.Mesh(innerEarGeo, noseMat);
    innerEar.scale.set(0.3, 0.82, 0.58);
    innerEar.position.set(s * 0.254, 0.0, -0.006);
    headGroup.add(innerEar);
  }
  const earring = new THREE.Mesh(track(new THREE.TorusGeometry(0.013, 0.004, 8, 16)), goldMetalMat);
  earring.position.set(-0.254, -0.048, -0.014);
  earring.rotation.y = Math.PI / 2;
  headGroup.add(earring);

  // ---------------- CUTE SCULPTED PIXAR NOSE (clear read from straight-on!) ----------------
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.028, 0.236);
  const noseTipGeo = track(new THREE.SphereGeometry(0.032, 20, 16));
  noseTipGeo.scale(1.06, 0.82, 1.04);
  const noseTip = new THREE.Mesh(noseTipGeo, noseMat);
  noseTip.castShadow = true;
  noseGroup.add(noseTip);

  const noseBridge = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.017, 0.044, 6, 12)), skinMat);
  noseBridge.position.set(0, 0.028, -0.014);
  noseBridge.rotation.x = -0.34;
  noseGroup.add(noseBridge);

  const nostrilGeo = track(new THREE.SphereGeometry(0.015, 10, 10));
  for (const s of [-1, 1] as const) {
    const nostril = new THREE.Mesh(nostrilGeo, noseMat);
    nostril.scale.set(0.95, 0.72, 0.82);
    nostril.position.set(s * 0.022, -0.008, -0.006);
    noseGroup.add(nostril);
  }
  headGroup.add(noseGroup);

  // ---------------- BIG BRIGHT WIDE-OPEN PIXAR EYES (exact studioCharacterRig angles!) ----------------
  const eyeBallGeo = track(new THREE.SphereGeometry(0.061, 36, 28));
  eyeBallGeo.rotateY(-Math.PI * 0.5); // Rotate UV (0.5, 0.5) iris directly forward (+Z)!

  const upperLidGeo = track(new THREE.SphereGeometry(0.065, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  const lowerLidGeo = track(
    new THREE.SphereGeometry(0.0645, 26, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
  );
  const lashArcGeo = track(new THREE.TorusGeometry(0.063, 0.0058, 8, 26, Math.PI * 0.78));

  const createEyeUnit = (side: -1 | 1) => {
    const socket = new THREE.Group();
    socket.position.set(side * 0.088, 0.036, 0.184);

    const eyePivot = new THREE.Group();
    const eyeBall = new THREE.Mesh(eyeBallGeo, eyeMat);
    eyePivot.add(eyeBall);
    socket.add(eyePivot);

    // Upper eyelid tilted cleanly UP behind brow (-1.16 to -1.32 rad = wide open & bright!)
    const upperLid = new THREE.Group();
    upperLid.add(new THREE.Mesh(upperLidGeo, skinMat));
    const lash = new THREE.Mesh(lashArcGeo, lashMat);
    lash.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.11);
    lash.position.set(0, -0.005, 0.003);
    upperLid.add(lash);
    upperLid.rotation.x = -1.16;
    socket.add(upperLid);

    // Lower eyelid tucked cleanly below iris
    const lowerLid = new THREE.Group();
    lowerLid.add(new THREE.Mesh(lowerLidGeo, skinMat));
    lowerLid.rotation.x = 0.72;
    socket.add(lowerLid);

    headGroup.add(socket);
    return { eyePivot, upperLid, lowerLid };
  };

  const leftEye = createEyeUnit(-1);
  const rightEye = createEyeUnit(1);

  // ---------------- EXPRESSIVE TAPERED EYEBROWS (reused studio geometry) ----------------
  const browGeo = track(createEyebrowGeometry(0.1, 0.025, 0.02));
  const createBrow = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.09, BASE_BROW_Y, 0.228);
    const mesh = new THREE.Mesh(browGeo, hairMat);
    if (side === -1) mesh.scale.x = -1;
    mesh.castShadow = true;
    group.add(mesh);
    headGroup.add(group);
    return group;
  };
  const leftBrow = createBrow(-1);
  const rightBrow = createBrow(1);

  // ---------------- COHESIVE PIXAR D-SMILE MOUTH (ZERO floating pink ring!) ----------------
  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'veer_mouth';
  mouthGroup.position.set(0, BASE_MOUTH_Y, 0.226);
  headGroup.add(mouthGroup);

  const mouthCavityGroup = new THREE.Group();
  mouthCavityGroup.scale.setScalar(0.84);
  mouthGroup.add(mouthCavityGroup);

  const cavityMesh = new THREE.Mesh(track(createSmileCavityGeometry()), cavityMat);
  mouthCavityGroup.add(cavityMesh);

  const upperTeethMesh = new THREE.Mesh(track(createUpperTeethGeometry()), teethMat);
  upperTeethMesh.position.z = 0.004;
  mouthCavityGroup.add(upperTeethMesh);

  const tongueMesh = new THREE.Mesh(track(createTongueGeometry()), tongueMat);
  tongueMesh.position.z = 0.004;
  mouthCavityGroup.add(tongueMesh);

  // Crisp closed lip curve for silent / smirk / love / sad poses
  const closedCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.064, 0.007, -0.006),
    new THREE.Vector3(0.0, -0.011, 0.011),
    new THREE.Vector3(0.064, 0.007, -0.006),
  ]);
  const closedMouthLine = new THREE.Mesh(track(new THREE.TubeGeometry(closedCurve, 18, 0.0085, 10, false)), lipMat);
  mouthGroup.add(closedMouthLine);

  // ---------------- 11-LOCK GLOSSY ESPRESSO SWEPT QUIFF HAIR ----------------
  const hairGroup = new THREE.Group();
  hairGroup.name = 'veer_sculpted_hair';
  headGroup.add(hairGroup);

  // Keep cap strictly behind/above forehead so zero dark patch clips across skin or brows!
  const capGeo = track(new THREE.SphereGeometry(0.256, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.42));
  const capMesh = new THREE.Mesh(capGeo, hairMat);
  capMesh.scale.set(1.02, 1.0, 0.99);
  capMesh.position.set(0, 0.04, -0.03);
  capMesh.rotation.x = -0.44;
  capMesh.castShadow = false;
  hairGroup.add(capMesh);

  const napeGeo = track(
    new THREE.SphereGeometry(0.242, 24, 16, Math.PI * 0.14, Math.PI * 0.72, Math.PI * 0.36, Math.PI * 0.42)
  );
  const napeMesh = new THREE.Mesh(napeGeo, hairMat);
  napeMesh.rotation.y = Math.PI;
  napeMesh.position.set(0, -0.018, -0.03);
  hairGroup.add(napeMesh);

  const lockSpecs: Array<{ pts: [number, number, number][]; r0: number; r1: number; hi?: boolean }> = [
    { pts: [[-0.08, 0.19, 0.12], [-0.02, 0.29, 0.19], [0.09, 0.32, 0.15], [0.19, 0.27, 0.07]], r0: 0.072, r1: 0.018 },
    { pts: [[-0.14, 0.18, 0.08], [-0.07, 0.29, 0.16], [0.04, 0.34, 0.11], [0.15, 0.31, 0.01]], r0: 0.068, r1: 0.016, hi: true },
    { pts: [[-0.02, 0.21, 0.15], [0.08, 0.29, 0.2], [0.19, 0.26, 0.13], [0.24, 0.19, 0.03]], r0: 0.062, r1: 0.015 },
    { pts: [[-0.16, 0.16, -0.02], [-0.1, 0.31, 0.03], [0.02, 0.34, -0.03], [0.14, 0.29, -0.1]], r0: 0.068, r1: 0.018 },
    { pts: [[0.0, 0.2, -0.08], [0.06, 0.33, -0.06], [0.15, 0.28, -0.14], [0.18, 0.18, -0.2]], r0: 0.066, r1: 0.018, hi: true },
    { pts: [[-0.18, 0.19, 0.06], [-0.16, 0.23, 0.15], [-0.11, 0.21, 0.2], [-0.05, 0.19, 0.21]], r0: 0.042, r1: 0.012, hi: true },
    { pts: [[0.14, 0.18, 0.11], [0.22, 0.2, 0.1], [0.26, 0.14, 0.03], [0.25, 0.06, -0.04]], r0: 0.054, r1: 0.014 },
    { pts: [[-0.19, 0.13, 0.04], [-0.25, 0.14, 0.01], [-0.25, 0.06, -0.06]], r0: 0.05, r1: 0.014 },
    { pts: [[-0.232, 0.08, 0.042], [-0.238, 0.02, 0.03], [-0.228, -0.032, 0.02]], r0: 0.024, r1: 0.008 },
    { pts: [[0.232, 0.08, 0.042], [0.238, 0.02, 0.03], [0.228, -0.032, 0.02]], r0: 0.024, r1: 0.008 },
    { pts: [[0.0, 0.12, -0.2], [0.02, 0.16, -0.28], [0.0, 0.08, -0.29]], r0: 0.054, r1: 0.016 },
  ];

  for (const spec of lockSpecs) {
    const geo = track(
      createTaperedHairLockGeometry(
        spec.pts.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
        spec.r0,
        spec.r1
      )
    );
    const mesh = new THREE.Mesh(geo, spec.hi ? hairHighlightMat : hairMat);
    mesh.castShadow = true;
    hairGroup.add(mesh);
  }

  // ---------------- STUDIO STOOL, PROPS & REACTION VFX ----------------
  const stool = createStudioStool(root, disposables, config.outfitAccent || '#172038', 0.34);
  stool.scale.setScalar(0.0001);
  stool.visible = false;

  const props = createCharacterProps({
    headPivot: headGroup,
    bodyPivot,
    rightHandPivot: rightArm.hand.root,
    leftHandPivot: leftArm.hand.root,
    isAnimal: false,
    eyeY: 0.036,
    eyeZ: 0.25,
    crownY: 0.32,
    headScale: 0.72,
    handScale: 0.68,
  });

  const vfx = createUniversalReactionVfx(headGroup, disposables, {
    eyeOffsetX: 0.09,
    eyeY: 0.02,
    faceZ: 0.25,
    orbitRadius: 0.44,
    veinPos: [0.16, 0.19, 0.22],
  });

  const customOv = config.appearanceOverride;
  if (customOv?.bottomColor) {
    joggerMat.map = null;
    denimCuffMat.color.set(customOv.bottomColor).offsetHSL(0, 0, 0.08);
    darkSeamMat.color.set(customOv.bottomColor).offsetHSL(0, 0, -0.14);
  }
  if (customOv?.skinColor) {
    skinMat.map = null;
    skinMat.color.set(customOv.skinColor);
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
      eyeY: 0.036,
      eyeZ: 0.25,
      crownY: 0.32,
      headScale: 0.72,
      earX: 0.25,
      neckY: 0.44,
      neckZ: 0.05,
      bottomMats: [joggerMat],
      shoeMats: [soleMat, sneakerUpperMat, sneakerWhiteMat, sneakerAccentMat],
      outfitMats: [bomberMat],
      accentMats: [navyMat],
      skinMats: [skinMat],
      hairMats: [hairMat, hairHighlightMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const speechTracker = createSpeechMotionTracker(1);
  const mixer = new THREE.AnimationMixer(root);

  let blinkTimer = 1.8 + Math.random() * 2.2;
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
        personality: 'lively',
        hasCustomMotion,
        hasRightProp: Boolean(state.prop && state.prop !== 'none'),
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

      const breath = Math.sin(t * 2.15) * 0.012 + sm.breathBoost;
      torsoGroup.scale.set(
        (1 + breath * 0.3) * customFit.torsoX,
        (1 + breath * 0.48) * customFit.torsoY,
        (1 + breath * 0.55) * customFit.torsoZ
      );

      const pose = VEER_REACTIONS[activeReaction] ?? VEER_REACTIONS.funny;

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

      // Natural auto blink using exact studioCharacterRig lid orientation
      blinkTimer -= safeDt;
      if (blinkTimer <= 0 && blinkPhase <= 0) {
        blinkPhase = 0.16;
        blinkTimer = 2.4 + Math.random() * 2.6;
      }
      let blinkWeight = 0;
      if (blinkPhase > 0) {
        blinkPhase -= safeDt;
        blinkWeight = Math.sin((1 - Math.max(0, blinkPhase / 0.16)) * Math.PI);
      }

      const closedUpper = 0.04;
      const openUpperTarget = pose.upperLid - sm.eyeWiden * 0.16;
      leftEye.upperLid.rotation.x = THREE.MathUtils.damp(
        leftEye.upperLid.rotation.x,
        THREE.MathUtils.lerp(openUpperTarget, closedUpper, blinkWeight),
        22,
        safeDt
      );
      rightEye.upperLid.rotation.x = THREE.MathUtils.damp(
        rightEye.upperLid.rotation.x,
        THREE.MathUtils.lerp(openUpperTarget, closedUpper, blinkWeight),
        22,
        safeDt
      );
      leftEye.lowerLid.rotation.x = THREE.MathUtils.damp(
        leftEye.lowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid, 0.16, blinkWeight),
        22,
        safeDt
      );
      rightEye.lowerLid.rotation.x = THREE.MathUtils.damp(
        rightEye.lowerLid.rotation.x,
        THREE.MathUtils.lerp(pose.lowerLid, 0.16, blinkWeight),
        22,
        safeDt
      );

      const gazeY = THREE.MathUtils.clamp((state.lookAtYaw ?? 0) * 0.42 + sm.gazeYaw, -0.22, 0.22);
      leftEye.eyePivot.rotation.y = THREE.MathUtils.damp(leftEye.eyePivot.rotation.y, gazeY, 14, safeDt);
      rightEye.eyePivot.rotation.y = THREE.MathUtils.damp(rightEye.eyePivot.rotation.y, gazeY, 14, safeDt);
      leftEye.eyePivot.rotation.x = THREE.MathUtils.damp(leftEye.eyePivot.rotation.x, sm.gazePitch, 14, safeDt);
      rightEye.eyePivot.rotation.x = THREE.MathUtils.damp(rightEye.eyePivot.rotation.x, sm.gazePitch, 14, safeDt);

      leftBrow.position.y = THREE.MathUtils.damp(leftBrow.position.y, pose.browYL + sm.browLift, 14, safeDt);
      rightBrow.position.y = THREE.MathUtils.damp(rightBrow.position.y, pose.browYR + sm.browLift * 0.92, 14, safeDt);
      leftBrow.rotation.z = THREE.MathUtils.damp(leftBrow.rotation.z, pose.browRotZL + sm.browAsym, 14, safeDt);
      rightBrow.rotation.z = THREE.MathUtils.damp(rightBrow.rotation.z, pose.browRotZR - sm.browAsym * 0.85, 14, safeDt);

      // Cohesive D-shaped smile cavity + teeth + tongue OR crisp closed smile line
      const jawOpen = THREE.MathUtils.clamp(
        vis.AA * 1.05 + vis.OH * 0.85 + vis.EE * 0.45 + vis.IH * 0.35 + vis.OU * 0.55 + (state.isSpeaking ? energy * 0.22 : 0) - vis.MBP * 0.65,
        0,
        1.22
      );
      const smileSpread = THREE.MathUtils.clamp(
        vis.EE * 0.28 + vis.IH * 0.18 - vis.OH * 0.2 - vis.OU * 0.32 - vis.MBP * 0.24,
        -0.38,
        0.34
      );
      const showOpenMouth = pose.cavityOpen || (state.isSpeaking && jawOpen > 0.11);
      mouthCavityGroup.visible = showOpenMouth;
      closedMouthLine.visible = !showOpenMouth;
      mouthGroup.position.y = THREE.MathUtils.damp(mouthGroup.position.y, pose.mouthPosY, 14, safeDt);
      mouthGroup.rotation.z = THREE.MathUtils.damp(mouthGroup.rotation.z, pose.mouthRotZ, 14, safeDt);

      if (showOpenMouth) {
        const sX = THREE.MathUtils.clamp(pose.mouthScaleX + smileSpread, 0.48, 1.28) * 0.84;
        const sY =
          THREE.MathUtils.clamp(
            pose.cavityOpen ? Math.max(pose.mouthScaleY, jawOpen * 1.05) : jawOpen * 1.12,
            0.24,
            1.28
          ) * 0.84;
        mouthCavityGroup.scale.x = THREE.MathUtils.damp(mouthCavityGroup.scale.x, sX, 20, safeDt);
        mouthCavityGroup.scale.y = THREE.MathUtils.damp(mouthCavityGroup.scale.y, sY, 20, safeDt);
        upperTeethMesh.visible = pose.teethVisible || jawOpen > 0.2;
        tongueMesh.visible = pose.tongueVisible || jawOpen > 0.36;
      } else {
        closedMouthLine.scale.set(pose.mouthScaleX, pose.closedFlipY, 1.0);
      }

      // Expressive creator arms & 5-finger phrase-driven conversational gestures
      const idleBreath = Math.sin(t * 1.45) * 0.02;
      const idleLShX = 0.04 + idleBreath + sm.leftShoulderAddX;
      const idleLShZ = -0.14 - Math.sin(t * 1.3) * 0.02 + sm.leftShoulderAddZ;
      const idleLElX = -0.28 + idleBreath * 0.5 + sm.leftElbowAddX;

      const idleRShX = -0.14 + idleBreath + sm.rightShoulderAddX;
      const idleRShZ = 0.16 + Math.sin(t * 1.6) * 0.02 + sm.rightShoulderAddZ;
      const idleRElX = -0.36 + idleBreath * 0.5 + sm.rightElbowAddX;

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
        THREE.MathUtils.lerp(sm.leftWristAddX * 0.75, 0, armBlend),
        armK,
        safeDt
      );
      leftArm.hand.root.rotation.z = THREE.MathUtils.damp(
        leftArm.hand.root.rotation.z,
        THREE.MathUtils.lerp(sm.leftWristAddZ * 0.75, 0, armBlend),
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
        THREE.MathUtils.lerp(sm.rightWristAddX * 0.75, 0, armBlend),
        armK,
        safeDt
      );
      rightArm.hand.root.rotation.z = THREE.MathUtils.damp(
        rightArm.hand.root.rotation.z,
        THREE.MathUtils.lerp(sm.rightWristAddZ * 0.75, 0, armBlend),
        armK,
        safeDt
      );

      const baseCurl = THREE.MathUtils.clamp(0.28 + sm.fingerCurlDelta, 0.06, 0.85);
      leftArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl + idx * 0.05, 10, safeDt);
      });
      rightArm.hand.fingers.forEach((f, idx) => {
        f.rotation.x = THREE.MathUtils.damp(f.rotation.x, baseCurl * 0.85 + idx * 0.06, 10, safeDt);
      });
      leftArm.hand.thumb.rotation.z = THREE.MathUtils.damp(leftArm.hand.thumb.rotation.z, -0.45, 10, safeDt);
      rightArm.hand.thumb.rotation.z = THREE.MathUtils.damp(rightArm.hand.thumb.rotation.z, 0.45, 10, safeDt);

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
