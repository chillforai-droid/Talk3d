import * as THREE from 'three';
import type {
  ActionType,
  CharacterArchetype,
  CharacterConfig,
  PropType,
  ReactionType,
  VisemeWeights,
} from '../types/talk3d';
import { getRealOutfitPreset, hasCustomSeatFurniture, isAnimalArchetype } from '../config/appConfig';
import { buildAnimalCharacter } from './animalRig';
import { buildGeneratedCharacter } from './characterGenerator/characterFactory';
import { buildHeroChassisCharacter } from './characterGenerator/heroChassisBuilder';
import { buildImageTo3dRig } from './imageTo3dRig';
import { buildIronDoomCharacter } from './ironDoomRig';
import { buildFiveStarsCharacter, isFiveStarArchetype } from './fiveStarsRig';
import { isStudioArchetype } from './charStudio/types';
import { buildStudioCharacterRig } from './charStudio/studioCharacterRig';
import { buildVeerHeroCharacter } from './veerHeroRig';
import { buildMeeraHeroCharacter } from './meeraHeroRig';
import { buildKrishnaHeroCharacter } from './krishnaHeroRig';
import { buildShivaHeroCharacter } from './shivaHeroRig';
import { buildHanumanHeroCharacter } from './hanumanHeroRig';
import { buildPandaHeroCharacter } from './pandaHeroRig';
import { buildSnakeHeroCharacter } from './snakeHeroRig';
import { buildMonkeyHeroCharacter } from './monkeyHeroRig';
import { buildCommunityCastCharacter, isCommunityArchetype } from './communityCastRig';
import { buildFunnyViralPackCharacter, isFunnyViralPackArchetype } from './funnyViralPackRig';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { attachRealOutfit3D } from './outfitBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
import type { TalkingMotionIntensity } from '../types/talk3d';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';
import { applyUniversalCustomization } from './universalCustomizer';
import {
  createActionSmoother,
  createStudioStool,
  updateActionPose,
  type ActionPoseOutput,
} from './actionAnimator';

export interface TalkingAnimationState {
  timeSec: number;
  isSpeaking: boolean;
  energy: number;
  onsetStrength: number;
  visemes: VisemeWeights;
  emotionIntensity?: number;
  reaction?: ReactionType;
  action?: ActionType;
  prop?: PropType;
  lookAtYaw?: number;
  backgroundId?: string;
  hideStool?: boolean;
  talkingMotionIntensity?: TalkingMotionIntensity;
  customPoseOverride?: Partial<ActionPoseOutput> | null;
  /** Optional per-sentence acting cues from dialogueReactionEngine */
  actingCue?: {
    variationIndex?: number;
    isNeutral?: boolean;
    isNamaste?: boolean;
    isQuestion?: boolean;
    isSentenceEnd?: boolean;
    isStressed?: boolean;
  };
}

export interface TalkingRigHandle {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  headMorphMesh: THREE.Mesh;
  update: (state: TalkingAnimationState, dt: number) => void;
  dispose: () => void;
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

function createIrisTexture(eyeHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer limbal ring + deep iris gradient
  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, '#070A12');
  grad.addColorStop(0.34, '#090D16');
  grad.addColorStop(0.4, eyeHex);
  grad.addColorStop(0.82, eyeHex);
  grad.addColorStop(0.94, '#111827');
  grad.addColorStop(1, '#090D16');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Layered radial iris fiber striations
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const bright = i % 3 === 0;
    ctx.strokeStyle = bright ? 'rgba(255,255,255,0.26)' : 'rgba(15,23,42,0.22)';
    ctx.lineWidth = bright ? 2.1 : 1.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.39, Math.sin(a) * r * 0.39);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  // Warm inner collarette ring around pupil
  ctx.strokeStyle = 'rgba(255, 226, 173, 0.36)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
  ctx.stroke();

  // Lower bright translucent bounce crescent
  const crescent = ctx.createRadialGradient(cx, cy + r * 0.36, 2, cx, cy + r * 0.36, r * 0.48);
  crescent.addColorStop(0, 'rgba(255,255,255,0.52)');
  crescent.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = crescent;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Subtle upper-lid ambient shadow
  const topShadow = ctx.createLinearGradient(0, 0, 0, size * 0.45);
  topShadow.addColorStop(0, 'rgba(0,0,0,0.45)');
  topShadow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topShadow;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSkinTexture(skinHex: string, archetype: CharacterArchetype): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle subsurface warmth glow gradient (warmer mid-face & nose zone)
  const warmGrad = ctx.createRadialGradient(size * 0.5, size * 0.52, 10, size * 0.5, size * 0.52, size * 0.48);
  warmGrad.addColorStop(0, 'rgba(255, 165, 145, 0.14)');
  warmGrad.addColorStop(0.6, 'rgba(255, 195, 175, 0.05)');
  warmGrad.addColorStop(1, 'rgba(120, 72, 56, 0.08)');
  ctx.fillStyle = warmGrad;
  ctx.fillRect(0, 0, size, size);

  // Soft velvet micro-grain so skin never looks plastic
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(90,45,30,0.03)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Elder subtle texture tones for Grandma & Grandpa
  if (archetype === 'grandma' || archetype === 'grandpa') {
    ctx.strokeStyle = 'rgba(115, 68, 48, 0.13)';
    ctx.lineWidth = 1.5;
    for (let l = 0; l < 4; l++) {
      const y = size * (0.22 + l * 0.035);
      ctx.beginPath();
      ctx.moveTo(size * 0.25, y);
      ctx.quadraticCurveTo(size * 0.5, y - 4, size * 0.75, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createFabricTexture(
  baseHex: string,
  accentHex: string,
  style: 'knit' | 'silk' | 'tweed' | 'varsity'
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (style === 'knit') {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    for (let x = 0; x < size; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    for (let y = 0; y < size; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (style === 'silk') {
    // Subtle luminous ethnic silk weave + fine diamond motif
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 1;
    for (let y = 0; y < size; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.24;
    for (let y = 16; y < size; y += 32) {
      for (let x = 16; x < size; x += 32) {
        const ox = (y / 32) % 2 === 0 ? 0 : 16;
        ctx.beginPath();
        ctx.moveTo(x + ox, y - 4);
        ctx.lineTo(x + ox + 4, y);
        ctx.lineTo(x + ox, y + 4);
        ctx.lineTo(x + ox - 4, y);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  } else if (style === 'tweed') {
    // Tailored Nehru waistcoat linen/tweed weave
    for (let y = 0; y < size; y += 6) {
      for (let x = 0; x < size; x += 6) {
        ctx.fillStyle = (x + y) % 12 === 0 ? 'rgba(255,245,230,0.09)' : 'rgba(0,0,0,0.07)';
        ctx.fillRect(x, y, 3, 3);
      }
    }
  } else {
    // Diagonal athletic varsity weave
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 2;
    for (let i = -size; i < size * 2; i += 10) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

function createHairTexture(hairHex: string, isElder: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 3) {
    const shade = x % 9 === 0;
    if (isElder) {
      ctx.strokeStyle = shade ? 'rgba(255,255,255,0.45)' : 'rgba(120,130,145,0.28)';
    } else {
      ctx.strokeStyle = shade ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.18)';
    }
    ctx.lineWidth = shade ? 1.5 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 2, size * 0.33, x - 2, size * 0.66, x, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

function createTeethTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#F5EFE2');
  grad.addColorStop(0.25, '#FFFEFA');
  grad.addColorStop(1, '#F3EDE2');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical tooth dividers for realistic cartoon detail
  ctx.strokeStyle = 'rgba(180, 165, 145, 0.45)';
  ctx.lineWidth = 2;
  const teethCount = 6;
  for (let i = 1; i < teethCount; i++) {
    const x = (i / teethCount) * w;
    ctx.beginPath();
    ctx.moveTo(x, 4);
    ctx.lineTo(x, h - 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createBlushTexture(colorHex: string): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, colorHex);
  grad.addColorStop(0.52, colorHex + '80');
  grad.addColorStop(1, colorHex + '00');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.48)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a sculpted Pixar/cartoon stylized head BufferGeometry with orbital eye recesses,
 * defined cheekbones, contoured jaw/chin, and 4 genuine morph targets.
 */
function createSculptedHeadGeometry(archetype: CharacterArchetype): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.56, 48, 36);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const basePositions = new Float32Array(pos.array.length);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / 0.56;
    const nx = x / 0.56;
    const nz = z / 0.56;

    // Gentle anatomical cheekbone fullness
    const cheekFactor = Math.exp(-Math.pow((ny + 0.12) * 2.7, 2));
    x *= 1.0 + cheekFactor * 0.085;

    // Subtle orbital eye socket indent so 3D eyes nestle naturally inside the face
    if (nz > 0.35) {
      const leftEyeDist = Math.hypot(nx + 0.36, ny - 0.15);
      const rightEyeDist = Math.hypot(nx - 0.36, ny - 0.15);
      const socketIndent =
        Math.exp(-Math.pow(leftEyeDist * 4.4, 2)) + Math.exp(-Math.pow(rightEyeDist * 4.4, 2));
      z -= socketIndent * 0.042;
    }

    // Subtle brow ridge lift above eyes
    if (nz > 0.42 && ny > 0.24 && ny < 0.56) {
      const browFactor = Math.exp(-Math.pow((ny - 0.38) * 6.5, 2)) * Math.exp(-Math.pow(nx * 1.5, 2));
      z += browFactor * 0.022;
    }

    // Contoured chin & jawline taper
    if (ny < -0.32) {
      const chinT = Math.min(1, (-ny - 0.32) / 0.68);
      x *= 1.0 - chinT * 0.2;
      y -= chinT * 0.045;
      if (nz > 0) z += chinT * 0.036;
    }

    // Archetype-specific anatomical head sculpting
    if (archetype === 'girl') {
      // Delicate oval feminine face & softer narrower jaw
      x *= 0.94;
      y *= 1.03;
      if (ny < -0.15) x *= 0.94;
    } else if (archetype === 'grandma') {
      // Warm soft cheeks & gentle maternal jowl contour
      x *= 1.03;
      y *= 0.99;
      if (ny < -0.12 && ny > -0.58 && nz > 0) {
        const jowl = Math.exp(-Math.pow((ny + 0.32) * 4.2, 2));
        x *= 1.0 + jowl * 0.05;
      }
    } else if (archetype === 'grandpa') {
      // Dignified slightly longer face, broader jaw & stronger brow
      y *= 1.07;
      if (ny < -0.1) x *= 1.04;
      if (nz > 0.4 && ny > 0.25 && ny < 0.5) z += 0.015;
    } else if (archetype === 'angry') {
      if (ny < -0.1) x *= 1.09;
      y *= 1.02;
    } else if (archetype === 'love') {
      x *= 1.0;
      y *= 0.98;
    } else if (archetype === 'shocked') {
      y *= 1.06;
    } else if (archetype === 'funny') {
      if (ny < 0) x *= 1.06;
    }

    pos.setXYZ(i, x, y, z);
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
  }

  geo.computeVertexNormals();

  // Build real morph target attributes
  const jawOpenArr = new Float32Array(basePositions.length);
  const mouthWideArr = new Float32Array(basePositions.length);
  const mouthPuckerArr = new Float32Array(basePositions.length);
  const cheekPuffArr = new Float32Array(basePositions.length);

  for (let i = 0; i < pos.count; i++) {
    const x = basePositions[i * 3];
    const y = basePositions[i * 3 + 1];
    const z = basePositions[i * 3 + 2];

    const lowerFaceMask =
      THREE.MathUtils.smoothstep(-y, 0.06, 0.54) * THREE.MathUtils.smoothstep(z, -0.05, 0.38);
    const mouthAreaMask =
      Math.exp(-Math.pow((y + 0.21) * 5.2, 2)) *
      Math.exp(-Math.pow(x * 3.4, 2)) *
      THREE.MathUtils.smoothstep(z, 0.15, 0.5);
    const cheekMask =
      Math.exp(-Math.pow((y + 0.08) * 4.5, 2)) *
      THREE.MathUtils.smoothstep(Math.abs(x), 0.14, 0.44) *
      THREE.MathUtils.smoothstep(z, 0.02, 0.42);

    // Target 0: jawOpen
    jawOpenArr[i * 3] = x * (1 - lowerFaceMask * 0.055);
    jawOpenArr[i * 3 + 1] = y - lowerFaceMask * 0.115;
    jawOpenArr[i * 3 + 2] = z - lowerFaceMask * 0.02;

    // Target 1: mouthWide (cheeks lift & widen on smile/EE)
    mouthWideArr[i * 3] = x * (1 + (mouthAreaMask * 0.085 + cheekMask * 0.085));
    mouthWideArr[i * 3 + 1] = y + cheekMask * 0.05;
    mouthWideArr[i * 3 + 2] = z + cheekMask * 0.032;

    // Target 2: mouthPucker (OH/OU)
    mouthPuckerArr[i * 3] = x * (1 - (mouthAreaMask * 0.1 + cheekMask * 0.07));
    mouthPuckerArr[i * 3 + 1] = y - mouthAreaMask * 0.02;
    mouthPuckerArr[i * 3 + 2] = z + mouthAreaMask * 0.08;

    // Target 3: cheekPuff
    cheekPuffArr[i * 3] = x * (1 + cheekMask * 0.15);
    cheekPuffArr[i * 3 + 1] = y + cheekMask * 0.02;
    cheekPuffArr[i * 3 + 2] = z + cheekMask * 0.072;
  }

  geo.morphAttributes.position = [
    new THREE.BufferAttribute(jawOpenArr, 3),
    new THREE.BufferAttribute(mouthWideArr, 3),
    new THREE.BufferAttribute(mouthPuckerArr, 3),
    new THREE.BufferAttribute(cheekPuffArr, 3),
  ];

  return geo;
}

function createHeartGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.04);
  shape.bezierCurveTo(0, 0.09, -0.08, 0.09, -0.08, 0.03);
  shape.bezierCurveTo(-0.08, -0.02, 0, -0.06, 0, -0.1);
  shape.bezierCurveTo(0, -0.06, 0.08, -0.02, 0.08, 0.03);
  shape.bezierCurveTo(0.08, 0.09, 0, 0.09, 0, 0.04);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.03,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

function createBoltGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.01, 0.12);
  shape.lineTo(-0.055, 0.01);
  shape.lineTo(0.005, 0.01);
  shape.lineTo(-0.03, -0.11);
  shape.lineTo(0.06, 0.015);
  shape.lineTo(0.0, 0.015);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export function buildTalkingCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  if (config.generatedSpec) {
    if (config.generatedSpec.chassis === 'hero-studio') {
      return buildHeroChassisCharacter(config.generatedSpec, config, isSoftwareGl);
    }
    return buildGeneratedCharacter(config.generatedSpec, config, isSoftwareGl);
  }
  if (config.customRig) {
    return buildImageTo3dRig(config, isSoftwareGl);
  }
  const archetype: CharacterArchetype = config.archetype ?? config.emotion;
  if (archetype === 'panda') {
    return buildPandaHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'snake-hero') {
    return buildSnakeHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'monkey-hero') {
    return buildMonkeyHeroCharacter(config, isSoftwareGl);
  }
  if (isCommunityArchetype(archetype)) {
    return buildCommunityCastCharacter(config, isSoftwareGl);
  }
  if (isFunnyViralPackArchetype(archetype)) {
    return buildFunnyViralPackCharacter(config, isSoftwareGl);
  }
  if (isAnimalArchetype(archetype)) {
    return buildAnimalCharacter(config, isSoftwareGl);
  }
  if (archetype === 'veer') {
    return buildVeerHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'meera') {
    return buildMeeraHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'krishna') {
    return buildKrishnaHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'shiva') {
    return buildShivaHeroCharacter(config, isSoftwareGl);
  }
  if (archetype === 'hanuman') {
    return buildHanumanHeroCharacter(config, isSoftwareGl);
  }
  if (isStudioArchetype(archetype)) {
    return buildStudioCharacterRig(config, isSoftwareGl);
  }
  if (archetype === 'doom') {
    return buildIronDoomCharacter(config, isSoftwareGl);
  }
  if (isFiveStarArchetype(archetype)) {
    return buildFiveStarsCharacter(config, isSoftwareGl);
  }
  const isElder = archetype === 'grandma' || archetype === 'grandpa';
  const isFemale = archetype === 'girl' || archetype === 'grandma' || archetype === 'love';

  const root = new THREE.Group();
  root.name = `Character_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Rich Procedural PBR Textures & Materials (shared cached bump/eye maps never tracked for disposal) ---
  const skinBumpShared = getSharedSkinBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const hairBumpShared = getSharedHairBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const fabricBumpShared = getSharedFabricBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const skinTex = track(createSkinTexture(config.skinColor, archetype));
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      map: skinTex,
      bumpMap: skinBumpShared,
      bumpScale: 0.0014,
      roughness: isElder ? 0.64 : 0.56,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color('#F7A98C'),
      clearcoat: isElder ? 0.02 : 0.05,
      clearcoatRoughness: 0.65,
    })
  );

  // Subtle darker skin tone for inner ear shadows, nostrils & wrinkle lines
  const skinShadowColor = new THREE.Color(config.skinColor).multiplyScalar(0.76);
  const skinShadowMat = track(
    new THREE.MeshStandardMaterial({
      color: skinShadowColor,
      roughness: 0.75,
      metalness: 0.0,
    })
  );

  const fabricStyle =
    archetype === 'girl' || archetype === 'grandma'
      ? 'silk'
      : archetype === 'grandpa'
        ? 'tweed'
        : archetype === 'angry'
          ? 'varsity'
          : 'knit';
  const outfitTex = track(createFabricTexture(config.outfitColor, config.outfitAccent, fabricStyle));
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      map: outfitTex,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0028,
      roughness: fabricStyle === 'silk' ? 0.48 : 0.84,
      metalness: fabricStyle === 'silk' ? 0.08 : 0.02,
      sheen: fabricStyle === 'silk' ? 0.55 : 0.28,
      sheenRoughness: 0.62,
      sheenColor: new THREE.Color(config.outfitAccent),
    })
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.outfitAccent),
      roughness: 0.36,
      metalness: archetype === 'girl' || archetype === 'grandma' ? 0.35 : 0.16,
    })
  );

  const goldMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4c44e,
      roughness: 0.22,
      metalness: 0.88,
    })
  );

  const pearlMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xfffaf0,
      roughness: 0.16,
      metalness: 0.1,
      clearcoat: 1.0,
    })
  );

  const hairTex = track(createHairTexture(config.hairColor, isElder));
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hairTex,
      bumpMap: hairBumpShared,
      bumpScale: 0.0032,
      roughness: isElder ? 0.58 : 0.48,
      metalness: 0.05,
      sheen: 0.45,
      sheenRoughness: 0.48,
      sheenColor: isElder ? new THREE.Color(0xffffff) : new THREE.Color(0x6b7280),
      clearcoat: isFemale && !isElder ? 0.3 : 0.12,
      clearcoatRoughness: 0.38,
    })
  );

  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: isSoftwareGl ? 0.45 : 1.0,
      clearcoatRoughness: 0.05,
    })
  );

  const irisTexShared = getSharedSoulfulEyeTexture(config.eyeColor, isSoftwareGl ? 1 : 4);
  const irisTex = irisTexShared ?? track(createIrisTexture(config.eyeColor));
  const irisMat = track(
    new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: isSoftwareGl ? 0.5 : 1.0,
      clearcoatRoughness: 0.05,
    })
  );

  const catchlightMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lashMat = track(
    new THREE.MeshStandardMaterial({
      color: isElder ? 0x4b5563 : 0x111827,
      roughness: 0.55,
      metalness: 0.05,
    })
  );

  const lipColorHex =
    archetype === 'girl'
      ? 0xd6456b
      : archetype === 'love'
        ? 0xe15b7c
        : archetype === 'grandma'
          ? 0xc46b72
          : archetype === 'grandpa'
            ? 0xb6766c
            : 0xc86464;
  const lipMat = track(
    new THREE.MeshPhysicalMaterial({
      color: lipColorHex,
      roughness: archetype === 'girl' || archetype === 'love' ? 0.24 : 0.42,
      metalness: 0.02,
      clearcoat: archetype === 'girl' || archetype === 'love' ? 0.55 : 0.12,
      clearcoatRoughness: 0.25,
    })
  );

  const mouthCavityMat = track(
    new THREE.MeshStandardMaterial({ color: 0x350914, roughness: 0.92, metalness: 0.0 })
  );
  const teethTex = track(createTeethTexture());
  const teethMat = track(
    new THREE.MeshStandardMaterial({ map: teethTex, roughness: 0.2, metalness: 0.02 })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe66a78, roughness: 0.42, metalness: 0.0 })
  );

  // Subtle grounded contact shadow disc (bottom-center pivot at y = 0)
  const shadowTex = track(createContactShadowTexture());
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.85, 1.85)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.56,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.01;
  root.add(contactShadow);

  // 3D Studio Stool Prop (appears smoothly when character sits or rises!)
  const stoolProp = createStudioStool(root, disposables, config.outfitAccent, 0.34);

  // Scaled full-body actor root so feet sit flush at y = 0 while head stays framed around y = 1.62
  const actorRoot = new THREE.Group();
  actorRoot.scale.setScalar(0.82);
  root.add(actorRoot);

  // Main body rig hierarchy (hips at y = 0.56 inside actorRoot so legs reach y = 0.0 cleanly)
  const BASE_BODY_Y = 0.56;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BASE_BODY_Y, 0);
  actorRoot.add(bodyPivot);

  const realOutfitId = config.realOutfitId ?? 'default';
  const hasRealOutfit = realOutfitId !== 'default';
  const realOutfitPreset = hasRealOutfit ? getRealOutfitPreset(realOutfitId) : null;

  // Articulated 3D Lower Body (Hips + Thighs + Knees + Shins + Shoes/Sandals) for Sit/Walk/Run/Dance/Jump!
  const pantsColorHex = realOutfitPreset
    ? realOutfitPreset.pantsColor
    : archetype === 'girl'
      ? 0xfef3c7
      : archetype === 'grandma'
        ? 0x9d174d
        : archetype === 'grandpa'
          ? 0xfaf5eb
          : archetype === 'love'
            ? 0x4c1d95
            : 0x1e293b;
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: pantsColorHex,
      roughness: 0.78,
      metalness: 0.03,
    })
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: archetype === 'girl' || archetype === 'grandma' ? 0xb45309 : 0x111827,
      roughness: 0.38,
      metalness: 0.14,
    })
  );
  const soleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.72,
      metalness: 0.02,
    })
  );

  function buildHumanLeg(side: -1 | 1) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.19, 0.04, 0);
    bodyPivot.add(hipPivot);

    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.118, 0.19, 8, 14)), pantsMat);
    thigh.position.set(0, -0.14, 0);
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);

    const shin = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.095, 0.17, 8, 14)), pantsMat);
    shin.position.set(0, -0.12, 0);
    shin.castShadow = !isSoftwareGl;
    kneePivot.add(shin);

    const shoe = new THREE.Mesh(track(new THREE.SphereGeometry(0.108, 14, 12)), shoeMat);
    shoe.scale.set(1.02, 0.58, 1.58);
    shoe.position.set(0, -0.24, 0.065);
    shoe.castShadow = !isSoftwareGl;
    kneePivot.add(shoe);

    const sole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.105, 0.11, 0.024, 14)), soleMat);
    sole.scale.set(1.0, 1.0, 1.5);
    sole.position.set(0, -0.29, 0.065);
    kneePivot.add(sole);

    return { hipPivot, kneePivot };
  }

  const leftLeg = buildHumanLeg(-1);
  const rightLeg = buildHumanLeg(1);

  // Sculpted Torso using LatheGeometry (tailored silhouette per archetype!)
  const torsoWidth = archetype === 'girl' ? 0.88 : archetype === 'grandpa' ? 1.04 : 1.0;
  const torsoProfile =
    archetype === 'girl'
      ? [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.45, 0.02),
          new THREE.Vector2(0.42, 0.26),
          new THREE.Vector2(0.37, 0.54),
          new THREE.Vector2(0.39, 0.8),
          new THREE.Vector2(0.26, 0.96),
          new THREE.Vector2(0.16, 1.01),
          new THREE.Vector2(0.0, 1.01),
        ]
      : [
          new THREE.Vector2(0.0, 0.0),
          new THREE.Vector2(0.47, 0.02),
          new THREE.Vector2(0.5, 0.26),
          new THREE.Vector2(0.47, 0.58),
          new THREE.Vector2(0.43, 0.84),
          new THREE.Vector2(0.29, 0.98),
          new THREE.Vector2(0.18, 1.02),
          new THREE.Vector2(0.0, 1.02),
        ];
  const torsoGeo = track(new THREE.LatheGeometry(torsoProfile, 32));
  const torsoMesh = new THREE.Mesh(torsoGeo, outfitMat);
  torsoMesh.scale.set(torsoWidth, 1.0, 0.78);
  torsoMesh.castShadow = !isSoftwareGl;
  torsoMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(torsoMesh);

  // Outfit Collar / Neckline Trim (skip when Real Layered 3D Outfit supplies its own collar/drapes)
  if (hasRealOutfit && realOutfitPreset) {
    attachRealOutfit3D({
      outfitId: realOutfitId,
      bodyPivot,
      torsoScaleX: torsoWidth,
      torsoScaleY: 1.0,
      torsoScaleZ: 0.78,
      primaryColor: config.outfitColor || realOutfitPreset.primaryColor,
      secondaryColor: config.outfitAccent || realOutfitPreset.secondaryColor,
      accentColor: realOutfitPreset.accentColor,
      castShadow: !isSoftwareGl,
      track,
    });
  } else {
    const collarRing = new THREE.Mesh(
      track(new THREE.TorusGeometry(archetype === 'girl' ? 0.21 : 0.24, 0.056, 14, 30)),
      archetype === 'girl' || archetype === 'grandma' ? goldMat : accentMat
    );
    collarRing.rotation.x = Math.PI / 2;
    collarRing.position.set(0, 0.98, 0.02);
    collarRing.scale.set(1.06, 0.9, 1.0);
    bodyPivot.add(collarRing);
  }

  // --- Rich Archetype-Specific Layered Clothing & Micro-Accents ---
  if (!hasRealOutfit && archetype === 'girl') {
    // Embroidered kurti placket + 3 delicate pearl buttons
    const placket = new THREE.Mesh(track(new THREE.BoxGeometry(0.075, 0.34, 0.03)), accentMat);
    placket.position.set(0, 0.78, 0.31);
    bodyPivot.add(placket);

    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.018, 12, 10)), pearlMat);
      btn.position.set(0, 0.87 - b * 0.085, 0.335);
      bodyPivot.add(btn);
    }

    // Draped vibrant magenta silk Dupatta sweeping across left shoulder & chest
    const dupattaMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe11d48,
        roughness: 0.44,
        metalness: 0.08,
        sheen: 0.65,
        sheenColor: new THREE.Color(0xfbbf24),
      })
    );
    const dupattaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.32, 0.14, -0.26),
      new THREE.Vector3(-0.34, 0.65, -0.22),
      new THREE.Vector3(-0.27, 0.98, 0.02),
      new THREE.Vector3(-0.14, 0.76, 0.34),
      new THREE.Vector3(0.08, 0.46, 0.38),
      new THREE.Vector3(0.24, 0.18, 0.34),
    ]);
    const dupattaMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(dupattaCurve, 28, 0.068, 10, false)),
      dupattaMat
    );
    dupattaMesh.scale.set(1.15, 1.0, 0.45);
    bodyPivot.add(dupattaMesh);

    // Golden necklace / delicate chain on collarbone
    const necklace = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.175, 0.011, 10, 28, Math.PI * 1.15)),
      goldMat
    );
    necklace.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI - 0.24);
    necklace.position.set(0, 1.01, 0.06);
    bodyPivot.add(necklace);

    const pendant = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.026, 0)), goldMat);
    pendant.position.set(0, 0.94, 0.245);
    bodyPivot.add(pendant);
  } else if (!hasRealOutfit && archetype === 'grandma') {
    // Traditional Saree pallu draped warmly across chest & left shoulder with golden zari border
    const palluMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.55,
        metalness: 0.14,
        sheen: 0.5,
        sheenColor: new THREE.Color(0xfef08a),
      })
    );
    const palluCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.36, 0.08, -0.28),
      new THREE.Vector3(-0.38, 0.68, -0.22),
      new THREE.Vector3(-0.28, 1.0, 0.02),
      new THREE.Vector3(-0.1, 0.72, 0.39),
      new THREE.Vector3(0.18, 0.38, 0.4),
      new THREE.Vector3(0.36, 0.12, 0.28),
    ]);
    const pallu = new THREE.Mesh(
      track(new THREE.TubeGeometry(palluCurve, 28, 0.092, 10, false)),
      palluMat
    );
    pallu.scale.set(1.2, 1.0, 0.42);
    bodyPivot.add(pallu);

    // Golden zari piping along pallu edge
    const zariTrim = new THREE.Mesh(
      track(new THREE.TubeGeometry(palluCurve, 28, 0.018, 8, false)),
      goldMat
    );
    zariTrim.position.set(0.04, -0.02, 0.03);
    bodyPivot.add(zariTrim);

    // Small gold saree pin brooch on left shoulder
    const pin = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 12, 10)), goldMat);
    pin.position.set(-0.26, 0.94, 0.22);
    bodyPivot.add(pin);

    // Classic gold mangalsutra / pearl bead necklace
    for (let i = -4; i <= 4; i++) {
      const a = (i / 4) * 0.85;
      const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.017, 10, 8)), i % 2 === 0 ? goldMat : pearlMat);
      bead.position.set(Math.sin(a) * 0.19, 0.98 - Math.cos(a) * 0.055, Math.cos(a) * 0.21);
      bodyPivot.add(bead);
    }
  } else if (!hasRealOutfit && archetype === 'grandpa') {
    // Crisp ivory kurta inner collar peeking above Nehru vest
    const kurtaMat = track(
      new THREE.MeshStandardMaterial({ color: 0xfaf5eb, roughness: 0.72, metalness: 0.02 })
    );
    const innerCollar = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.185, 0.21, 0.13, 22)),
      kurtaMat
    );
    innerCollar.position.set(0, 1.02, 0.01);
    bodyPivot.add(innerCollar);

    // Nehru waistcoat center placket & 4 gleaming brass buttons
    const seam = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.016, 0.78, 0.03)),
      track(new THREE.MeshStandardMaterial({ color: 0x451a1a, roughness: 0.8 }))
    );
    seam.position.set(0, 0.56, 0.375);
    bodyPivot.add(seam);

    for (let b = 0; b < 4; b++) {
      const btn = new THREE.Mesh(track(new THREE.CylinderGeometry(0.024, 0.024, 0.018, 14)), goldMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0.04, 0.84 - b * 0.155, 0.385 - b * 0.004);
      bodyPivot.add(btn);
    }

    // Chest pocket welt + folded cream pocket square!
    const pocketWelt = new THREE.Mesh(
      track(new THREE.BoxGeometry(0.14, 0.022, 0.025)),
      track(new THREE.MeshStandardMaterial({ color: 0x451a1a, roughness: 0.75 }))
    );
    pocketWelt.position.set(0.22, 0.72, 0.365);
    pocketWelt.rotation.y = 0.32;
    bodyPivot.add(pocketWelt);

    const pocketSquare = new THREE.Mesh(track(new THREE.ConeGeometry(0.052, 0.085, 4)), kurtaMat);
    pocketSquare.position.set(0.22, 0.765, 0.365);
    pocketSquare.rotation.set(0.1, 0.4, -0.15);
    pocketSquare.scale.set(1.1, 0.9, 0.35);
    bodyPivot.add(pocketSquare);
  } else if (!hasRealOutfit && archetype === 'sad') {
    // Folded 3D hoodie hood resting behind neck + drawstring cords with metallic aglets
    const hoodBack = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.29, 0.095, 14, 24, Math.PI * 1.15)),
      outfitMat
    );
    hoodBack.rotation.set(Math.PI / 2 + 0.35, 0, Math.PI * 0.92);
    hoodBack.position.set(0, 0.97, -0.12);
    bodyPivot.add(hoodBack);

    const tipMat = track(
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.2, metalness: 0.85 })
    );
    for (const side of [-1, 1]) {
      const cord = new THREE.Mesh(track(new THREE.CylinderGeometry(0.013, 0.013, 0.36, 8)), accentMat);
      cord.position.set(side * 0.11, 0.78, 0.365);
      cord.rotation.z = side * 0.07;
      bodyPivot.add(cord);
      const tip = new THREE.Mesh(track(new THREE.CylinderGeometry(0.017, 0.017, 0.055, 10)), tipMat);
      tip.position.set(side * 0.12, 0.6, 0.365);
      bodyPivot.add(tip);
    }
  } else if (!hasRealOutfit && archetype === 'funny') {
    // Crisp white shirt collar tabs + oversized layered comic bowtie
    const shirtMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }));
    for (const side of [-1, 1]) {
      const tab = new THREE.Mesh(track(new THREE.ConeGeometry(0.08, 0.14, 4)), shirtMat);
      tab.position.set(side * 0.13, 0.96, 0.24);
      tab.rotation.set(0.5, 0, side * 0.7);
      tab.scale.set(1, 1, 0.35);
      bodyPivot.add(tab);
    }

    const bowtieGroup = new THREE.Group();
    bowtieGroup.position.set(0, 0.92, 0.31);
    const wingGeo = track(new THREE.ConeGeometry(0.115, 0.23, 14));
    const leftWing = new THREE.Mesh(wingGeo, accentMat);
    leftWing.rotation.z = -Math.PI / 2;
    leftWing.position.x = -0.115;
    leftWing.scale.set(1, 1, 0.55);
    const rightWing = new THREE.Mesh(wingGeo, accentMat);
    rightWing.rotation.z = Math.PI / 2;
    rightWing.position.x = 0.115;
    rightWing.scale.set(1, 1, 0.55);
    const knot = new THREE.Mesh(track(new THREE.SphereGeometry(0.052, 14, 14)), accentMat);
    bowtieGroup.add(leftWing, rightWing, knot);
    bodyPivot.add(bowtieGroup);

    // 2 oversized comic sweater buttons
    for (let b = 0; b < 2; b++) {
      const btn = new THREE.Mesh(track(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 16)), accentMat);
      btn.rotation.x = Math.PI / 2;
      btn.position.set(0, 0.68 - b * 0.22, 0.39);
      bodyPivot.add(btn);
    }
  } else if (!hasRealOutfit && archetype === 'angry') {
    // Varsity jacket metallic zipper track, slider pull & gold chest badge
    const zipMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.2, metalness: 0.88 })
    );
    const zip = new THREE.Mesh(track(new THREE.BoxGeometry(0.032, 0.78, 0.04)), zipMat);
    zip.position.set(0, 0.56, 0.375);
    bodyPivot.add(zip);

    const slider = new THREE.Mesh(track(new THREE.BoxGeometry(0.048, 0.075, 0.055)), zipMat);
    slider.position.set(0, 0.89, 0.385);
    bodyPivot.add(slider);

    const badge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.075, 0.075, 0.024, 18)), zipMat);
    badge.rotation.x = Math.PI / 2;
    badge.position.set(0.21, 0.74, 0.355);
    bodyPivot.add(badge);
  } else if (!hasRealOutfit && archetype === 'love') {
    // Pastel cardigan pearl buttons + glowing heart brooch
    const broochMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffd1dc,
        roughness: 0.22,
        metalness: 0.35,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.16,
      })
    );
    const brooch = new THREE.Mesh(track(createHeartGeometry()), broochMat);
    brooch.scale.setScalar(0.85);
    brooch.position.set(0.18, 0.82, 0.34);
    bodyPivot.add(brooch);

    for (let b = 0; b < 3; b++) {
      const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.022, 12, 10)), pearlMat);
      btn.position.set(0, 0.82 - b * 0.16, 0.38);
      bodyPivot.add(btn);
    }
  } else if (!hasRealOutfit && archetype === 'shocked') {
    // Hood back + crackling lightning chest emblem
    const hoodBack = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.28, 0.09, 12, 22, Math.PI * 1.15)),
      outfitMat
    );
    hoodBack.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI * 0.92);
    hoodBack.position.set(0, 0.97, -0.11);
    bodyPivot.add(hoodBack);

    const emblemMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x1d4ed8,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.22,
        roughness: 0.26,
        metalness: 0.3,
      })
    );
    const emblem = new THREE.Mesh(track(createBoltGeometry()), emblemMat);
    emblem.scale.setScalar(1.22);
    emblem.position.set(0, 0.68, 0.385);
    bodyPivot.add(emblem);
  }

  // --- Shoulders, Articulated Arms & 5-Finger Detailed Hands ---
  const shoulderX = archetype === 'girl' ? 0.41 : 0.46;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-shoulderX, 0.86, 0);
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(shoulderX, 0.86, 0);
  bodyPivot.add(leftShoulder, rightShoulder);

  const sleeveMat =
    archetype === 'grandpa'
      ? track(new THREE.MeshStandardMaterial({ color: 0xfaf5eb, roughness: 0.72, metalness: 0.02 }))
      : archetype === 'angry'
        ? track(new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.52, metalness: 0.1 }))
        : outfitMat;

  const handMat =
    archetype === 'funny'
      ? track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.02 }))
      : skinMat;

  function buildArm(side: -1 | 1, shoulderGroup: THREE.Group) {
    const armRadius = archetype === 'girl' ? 0.095 : 0.112;
    const upperArm = new THREE.Mesh(track(new THREE.CapsuleGeometry(armRadius, 0.28, 8, 16)), sleeveMat);
    upperArm.position.set(side * 0.05, -0.18, 0);
    upperArm.rotation.z = side * 0.18;
    upperArm.castShadow = !isSoftwareGl;
    shoulderGroup.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.1, -0.36, 0.02);
    shoulderGroup.add(elbow);

    // Forearm: bare skin forearm for girl/grandma (3/4 sleeves!) or full sleeve for others
    const isShortSleeve = archetype === 'girl' || archetype === 'grandma';
    const forearm = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(armRadius * 0.82, 0.22, 8, 14)),
      isShortSleeve ? skinMat : sleeveMat
    );
    forearm.position.set(0, -0.14, 0.06);
    forearm.rotation.x = -0.35;
    forearm.castShadow = !isSoftwareGl;
    elbow.add(forearm);

    if (isShortSleeve) {
      // Sleeve border trim at elbow
      const sleeveHem = new THREE.Mesh(
        track(new THREE.TorusGeometry(armRadius * 0.88, 0.018, 10, 20)),
        goldMat
      );
      sleeveHem.rotation.x = Math.PI / 2 - 0.32;
      sleeveHem.position.set(0, -0.02, 0.02);
      elbow.add(sleeveHem);

      // Traditional Bangles (Choodiyan / Gold Kadas) on wrists!
      const bangleCount = archetype === 'girl' ? 3 : 2;
      const bangleColors =
        archetype === 'girl'
          ? [goldMat, track(new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.25, metalness: 0.4 })), goldMat]
          : [goldMat, goldMat];
      for (let b = 0; b < bangleCount; b++) {
        const bangle = new THREE.Mesh(
          track(new THREE.TorusGeometry(armRadius * 0.78, archetype === 'grandma' ? 0.016 : 0.011, 10, 20)),
          bangleColors[b]
        );
        bangle.rotation.x = Math.PI / 2 - 0.35;
        bangle.position.set(0, -0.22 - b * 0.022, 0.095 + b * 0.008);
        elbow.add(bangle);
      }
    } else {
      const cuff = new THREE.Mesh(
        track(new THREE.TorusGeometry(armRadius * 0.86, 0.022, 10, 18)),
        archetype === 'grandpa' ? sleeveMat : accentMat
      );
      cuff.rotation.x = Math.PI / 2 - 0.35;
      cuff.position.set(0, -0.26, 0.11);
      elbow.add(cuff);
    }

    // Grandpa's classic wristwatch on left wrist!
    if (archetype === 'grandpa' && side === -1) {
      const strapMat = track(new THREE.MeshStandardMaterial({ color: 0x3b1e0a, roughness: 0.7 }));
      const strap = new THREE.Mesh(track(new THREE.TorusGeometry(0.088, 0.016, 8, 18)), strapMat);
      strap.rotation.x = Math.PI / 2 - 0.35;
      strap.position.set(0, -0.285, 0.12);
      elbow.add(strap);

      const dialRim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.036, 0.018, 16)), goldMat);
      dialRim.position.set(-0.04, -0.285, 0.185);
      dialRim.rotation.set(Math.PI / 2 - 0.3, 0, 0.35);
      elbow.add(dialRim);

      const dialFace = new THREE.Mesh(
        track(new THREE.CircleGeometry(0.029, 14)),
        track(new THREE.MeshBasicMaterial({ color: 0xfffbeb }))
      );
      dialFace.position.set(-0.042, -0.285, 0.196);
      dialFace.rotation.set(-0.3, -0.35, 0);
      elbow.add(dialFace);
    }

    // Sculpted 5-part cartoon hand (Palm + Thumb + 4 Graduated Fingers!)
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.32, 0.15);
    const palmScale = archetype === 'girl' ? 0.88 : 1.0;
    const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.098 * palmScale, 16, 14)), handMat);
    palm.scale.set(1.04, 0.86, 1.12);
    handGroup.add(palm);

    const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.027 * palmScale, 0.068 * palmScale, 6, 10)), handMat);
    thumb.position.set(-side * 0.082 * palmScale, 0.018, 0.032);
    thumb.rotation.set(0.25, 0, side * 0.74);
    handGroup.add(thumb);

    // 4 fingers (index, middle, ring, pinky) with realistic length curve
    const fingerSpecs = [
      { x: -0.056, len: 0.068, curl: 0.32 },
      { x: -0.019, len: 0.078, curl: 0.36 },
      { x: 0.019, len: 0.072, curl: 0.4 },
      { x: 0.054, len: 0.056, curl: 0.45 },
    ];
    fingerSpecs.forEach(({ x, len, curl }) => {
      const finger = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.02 * palmScale, len * palmScale, 6, 10)),
        handMat
      );
      finger.position.set(x * palmScale, -0.068 * palmScale, 0.056 * palmScale);
      finger.rotation.x = archetype === 'angry' ? 1.12 : curl;
      handGroup.add(finger);
    });

    elbow.add(handGroup);
    return { elbow, handGroup };
  }

  const leftArm = buildArm(-1, leftShoulder);
  const rightArm = buildArm(1, rightShoulder);

  // --- Sculpted Neck & Head Pivot ---
  const neckRadius = archetype === 'girl' ? 0.11 : 0.132;
  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(neckRadius, neckRadius * 1.24, 0.25, 20)),
    skinMat
  );
  neck.position.set(0, 1.07, 0);
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.56, 0.02);
  bodyPivot.add(headPivot);

  // Sculpted Head Mesh with real Morph Targets!
  const headGeo = track(createSculptedHeadGeometry(archetype));
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.name = 'HeadMorphMesh';
  headMesh.castShadow = !isSoftwareGl;
  headMesh.receiveShadow = !isSoftwareGl;
  headMesh.morphTargetDictionary = {
    jawOpen: 0,
    mouthWide: 1,
    mouthPucker: 2,
    cheekPuff: 3,
  };
  headMesh.morphTargetInfluences = [0, 0, 0, 0];
  headPivot.add(headMesh);

  // --- Multi-Part Detailed Ears + Swaying Jewelry ---
  const jhumkaPivots: THREE.Group[] = [];
  const earX = archetype === 'girl' ? 0.53 : 0.56;
  for (const side of [-1, 1] as const) {
    const earGroup = new THREE.Group();
    earGroup.position.set(side * earX, -0.02, -0.02);
    headPivot.add(earGroup);

    // Outer ear shell
    const earShell = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 18, 14)), skinMat);
    earShell.scale.set(0.52, 1.06, 0.84);
    earGroup.add(earShell);

    // Outer helix rim
    const helix = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.088, 0.022, 10, 18, Math.PI * 1.35)),
      skinMat
    );
    helix.rotation.set(0, side * (Math.PI / 2 - 0.18), -0.4);
    helix.position.set(side * 0.018, 0.01, 0.012);
    earGroup.add(helix);

    // Subtle recessed inner concha shadow
    const innerEar = new THREE.Mesh(track(new THREE.SphereGeometry(0.062, 12, 10)), skinShadowMat);
    innerEar.scale.set(0.32, 0.85, 0.65);
    innerEar.position.set(side * 0.036, -0.008, 0.028);
    earGroup.add(innerEar);

    // Girl's dangling golden Jhumka earrings (animated swing!)
    if (archetype === 'girl') {
      const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 12, 10)), goldMat);
      stud.position.set(side * 0.035, -0.105, 0.035);
      earGroup.add(stud);

      const jhumkaPivot = new THREE.Group();
      jhumkaPivot.position.set(side * 0.035, -0.115, 0.035);
      earGroup.add(jhumkaPivot);

      const dome = new THREE.Mesh(track(new THREE.ConeGeometry(0.056, 0.082, 16)), goldMat);
      dome.position.set(0, -0.06, 0);
      jhumkaPivot.add(dome);

      // Tiny pearl fringe beads along bottom of jhumka bell
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2;
        const bead = new THREE.Mesh(track(new THREE.SphereGeometry(0.013, 8, 8)), pearlMat);
        bead.position.set(Math.cos(a) * 0.048, -0.105, Math.sin(a) * 0.048);
        jhumkaPivot.add(bead);
      }
      jhumkaPivots.push(jhumkaPivot);
    }

    // Grandma's classic gold & pearl drop studs
    if (archetype === 'grandma') {
      const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.028, 12, 10)), goldMat);
      stud.position.set(side * 0.032, -0.1, 0.035);
      earGroup.add(stud);
      const pearlDrop = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 12, 10)), pearlMat);
      pearlDrop.position.set(side * 0.032, -0.14, 0.035);
      earGroup.add(pearlDrop);
    }
  }

  // --- Multi-Part Anatomically Sculpted Nose (Bridge + Tip + Wings + Nostrils) ---
  const noseGroup = new THREE.Group();
  noseGroup.position.set(0, -0.035, 0.545);
  headPivot.add(noseGroup);

  const noseScale =
    archetype === 'grandpa'
      ? 1.24
      : archetype === 'grandma'
        ? 1.08
        : archetype === 'girl' || archetype === 'love'
          ? 0.86
          : 1.0;

  const noseBridge = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.032 * noseScale, 0.085 * noseScale, 6, 12)),
    skinMat
  );
  noseBridge.position.set(0, 0.042 * noseScale, -0.01);
  noseBridge.rotation.x = -0.34;
  noseGroup.add(noseBridge);

  const noseTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.056 * noseScale, 16, 14)), skinMat);
  noseTip.scale.set(1.06, 0.88, 1.12);
  noseTip.position.set(0, -0.008 * noseScale, 0.028 * noseScale);
  noseGroup.add(noseTip);

  for (const side of [-1, 1]) {
    const alar = new THREE.Mesh(track(new THREE.SphereGeometry(0.034 * noseScale, 12, 10)), skinMat);
    alar.position.set(side * 0.044 * noseScale, -0.022 * noseScale, 0.008 * noseScale);
    noseGroup.add(alar);

    const nostril = new THREE.Mesh(track(new THREE.SphereGeometry(0.015 * noseScale, 8, 8)), skinShadowMat);
    nostril.scale.set(1.2, 0.55, 0.9);
    nostril.position.set(side * 0.028 * noseScale, -0.042 * noseScale, 0.016 * noseScale);
    noseGroup.add(nostril);
  }

  // --- Traditional Forehead Bindi for Girl & Grandma ---
  if (archetype === 'girl' || archetype === 'grandma') {
    const bindiMat = track(
      new THREE.MeshPhysicalMaterial({
        color: archetype === 'girl' ? 0x9f1239 : 0xb91c1c,
        roughness: 0.25,
        metalness: 0.1,
        clearcoat: 0.8,
      })
    );
    const bindiSize = archetype === 'grandma' ? 0.034 : 0.022;
    const bindi = new THREE.Mesh(track(new THREE.SphereGeometry(bindiSize, 14, 12)), bindiMat);
    bindi.scale.set(1.0, archetype === 'girl' ? 1.32 : 1.0, 0.35);
    bindi.position.set(0, 0.235, 0.538);
    headPivot.add(bindi);
  }

  // --- Sculpted Elder Forehead Wrinkles & Laugh Lines (Grandma & Grandpa) ---
  const foreheadWrinkles: THREE.Mesh[] = [];
  if (isElder) {
    const wrinkleCount = archetype === 'grandpa' ? 3 : 2;
    for (let w = 0; w < wrinkleCount; w++) {
      const wy = 0.315 + w * 0.042;
      const wz = 0.505 - w * 0.02;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.22, wy - 0.012, wz - 0.05),
        new THREE.Vector3(0, wy + 0.006, wz),
        new THREE.Vector3(0.22, wy - 0.012, wz - 0.05),
      ]);
      const lineMesh = new THREE.Mesh(
        track(new THREE.TubeGeometry(curve, 16, 0.0055, 6, false)),
        skinShadowMat
      );
      headPivot.add(lineMesh);
      foreheadWrinkles.push(lineMesh);
    }

    // Subtle warm nasolabial smile folds beside cheeks
    for (const side of [-1, 1]) {
      const smileCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.12, -0.09, 0.525),
        new THREE.Vector3(side * 0.19, -0.19, 0.495),
        new THREE.Vector3(side * 0.18, -0.29, 0.465),
      ]);
      const fold = new THREE.Mesh(
        track(new THREE.TubeGeometry(smileCurve, 12, 0.0065, 6, false)),
        skinShadowMat
      );
      headPivot.add(fold);
    }
  }

  // --- Cheek Blush Pads ---
  const blushTex = track(createBlushTexture(config.cheekColor));
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      map: blushTex,
      transparent: true,
      depthWrite: false,
      opacity:
        archetype === 'love'
          ? 0.78
          : archetype === 'girl'
            ? 0.58
            : archetype === 'grandma'
              ? 0.48
              : archetype === 'angry'
                ? 0.45
                : 0.34,
    })
  );
  const blushGeo = track(new THREE.PlaneGeometry(0.23, 0.15));
  const blushX = archetype === 'girl' ? 0.27 : 0.29;
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.position.set(-blushX, -0.1, 0.495);
  leftBlush.rotation.y = -0.45;
  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.position.set(blushX, -0.1, 0.495);
  rightBlush.rotation.y = 0.45;
  headPivot.add(leftBlush, rightBlush);

  // --- Ultra-Expressive Multi-Part 3D Eyes with Lash Lines & Sculpted Eyelashes ---
  interface EyeParts {
    group: THREE.Group;
    irisPivot: THREE.Group;
    upperLid: THREE.Mesh;
    lowerLid: THREE.Mesh;
  }

  function buildEye(side: -1 | 1): EyeParts {
    const eyeGroup = new THREE.Group();
    const eyeX = archetype === 'girl' ? 0.19 : 0.205;
    eyeGroup.position.set(side * eyeX, 0.088, 0.455);
    headPivot.add(eyeGroup);

    const eyeScale = archetype === 'girl' || archetype === 'love' ? 1.05 : isElder ? 0.94 : 1.0;

    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.132 * eyeScale, 24, 18)), scleraMat);
    sclera.scale.set(1.0, 1.06, 0.85);
    eyeGroup.add(sclera);

    const irisPivot = new THREE.Group();
    eyeGroup.add(irisPivot);

    const irisDisc = new THREE.Mesh(track(new THREE.CircleGeometry(0.086 * eyeScale, 28)), irisMat);
    irisDisc.position.set(0, 0, 0.116 * eyeScale);
    irisPivot.add(irisDisc);

    // Triple Pixar-style glossy specular catchlights!
    const catch1 = new THREE.Mesh(track(new THREE.SphereGeometry(0.021 * eyeScale, 10, 10)), catchlightMat);
    catch1.position.set(0.032 * eyeScale, 0.034 * eyeScale, 0.123 * eyeScale);
    const catch2 = new THREE.Mesh(track(new THREE.SphereGeometry(0.01 * eyeScale, 8, 8)), catchlightMat);
    catch2.position.set(-0.025 * eyeScale, -0.028 * eyeScale, 0.122 * eyeScale);
    const catch3 = new THREE.Mesh(track(new THREE.SphereGeometry(0.007 * eyeScale, 8, 8)), catchlightMat);
    catch3.position.set(-0.034 * eyeScale, 0.026 * eyeScale, 0.121 * eyeScale);
    irisPivot.add(catch1, catch2, catch3);

    // Articulated Upper Eyelid + Curved Lash Rim + Sculpted 3D Lashes
    const upperLidGeo = track(
      new THREE.SphereGeometry(0.142 * eyeScale, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)
    );
    const upperLid = new THREE.Mesh(upperLidGeo, skinMat);
    upperLid.scale.set(1.02, 1.06, 0.9);
    upperLid.rotation.x = -0.82;
    eyeGroup.add(upperLid);

    // Dark eyeliner / lash rim attached directly to upper eyelid so it blinks seamlessly!
    const lashRim = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.141 * eyeScale, isFemale ? 0.011 : 0.007, 8, 22, Math.PI)),
      lashMat
    );
    lashRim.rotation.x = Math.PI / 2;
    lashRim.rotation.z = 0;
    lashRim.position.set(0, -0.008 * eyeScale, 0.004);
    upperLid.add(lashRim);

    // Fanned 3D sculpted eyelashes for Girl, Love & Grandma
    if (isFemale) {
      const lashCount = archetype === 'grandma' ? 3 : 5;
      const lashLen = archetype === 'grandma' ? 0.034 : 0.056;
      for (let l = 0; l < lashCount; l++) {
        const frac = (l / (lashCount - 1)) * 0.85 + 0.12; // outer-leaning fan
        const angle = side === 1 ? frac * 1.15 : Math.PI - frac * 1.15;
        const lash = new THREE.Mesh(
          track(new THREE.ConeGeometry(0.0065, lashLen, 6)),
          lashMat
        );
        lash.position.set(
          Math.cos(angle) * 0.138 * eyeScale,
          -0.012,
          Math.sin(angle) * 0.136 * eyeScale
        );
        lash.rotation.set(0.95, 0, -side * (0.35 + frac * 0.55));
        upperLid.add(lash);
      }
    }

    const lowerLidGeo = track(
      new THREE.SphereGeometry(0.14 * eyeScale, 20, 14, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
    );
    const lowerLid = new THREE.Mesh(lowerLidGeo, skinMat);
    lowerLid.scale.set(1.02, 1.06, 0.9);
    lowerLid.rotation.x = 0.65;
    eyeGroup.add(lowerLid);

    // Subtle under-eye age crease for Grandma & Grandpa
    if (isElder) {
      const bagCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.085, -0.11, 0.07),
        new THREE.Vector3(0, -0.125, 0.115),
        new THREE.Vector3(0.085, -0.11, 0.07),
      ]);
      const underCrease = new THREE.Mesh(
        track(new THREE.TubeGeometry(bagCurve, 12, 0.006, 6, false)),
        skinShadowMat
      );
      eyeGroup.add(underCrease);
    }

    return { group: eyeGroup, irisPivot, upperLid, lowerLid };
  }

  const leftEye = buildEye(-1);
  const rightEye = buildEye(1);

  // --- Sculpted Curved 3D Eyebrows (Tailored Thickness & Arch!) ---
  const browThickness =
    archetype === 'grandpa'
      ? 0.036
      : archetype === 'angry'
        ? 0.033
        : archetype === 'girl' || archetype === 'love'
          ? 0.017
          : 0.025;
  const browArch = archetype === 'girl' || archetype === 'love' ? 0.034 : 0.022;
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, -0.01, -0.025),
    new THREE.Vector3(-0.03, browArch, 0.01),
    new THREE.Vector3(0.04, browArch * 0.85, 0.008),
    new THREE.Vector3(0.095, -0.014, -0.025),
  ]);
  const browGeo = track(new THREE.TubeGeometry(browCurve, 16, browThickness, 10, false));
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.2, 0.255, 0.515);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.2, 0.255, 0.515);
  headPivot.add(leftBrow, rightBrow);

  // --- Articulated 3D Mouth Assembly (Lip-Sync Viseme Rig + Moustache/Beard for Grandpa!) ---
  const mouthAnchor = new THREE.Group();
  mouthAnchor.position.set(0, -0.228, 0.512);
  headPivot.add(mouthAnchor);

  const mouthCavity = new THREE.Mesh(track(new THREE.SphereGeometry(0.122, 20, 14)), mouthCavityMat);
  mouthCavity.scale.set(1.15, 0.15, 0.55);
  mouthCavity.position.set(0, 0, -0.02);
  mouthAnchor.add(mouthCavity);

  // Curved upper & lower teeth arches with subtle tooth divider texture!
  const upperTeeth = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.095, 0.095, 0.038, 16, 1, true, -Math.PI * 0.34, Math.PI * 0.68)),
    teethMat
  );
  upperTeeth.position.set(0, 0.024, -0.055);
  const lowerTeeth = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.088, 0.088, 0.032, 16, 1, true, -Math.PI * 0.3, Math.PI * 0.6)),
    teethMat
  );
  lowerTeeth.position.set(0, -0.028, -0.055);
  mouthAnchor.add(upperTeeth, lowerTeeth);

  const tongue = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 14, 10)), tongueMat);
  tongue.scale.set(1.08, 0.42, 0.9);
  tongue.position.set(0, -0.038, 0.004);
  mouthAnchor.add(tongue);

  // Sculpted Cupid's Bow Upper Lip + Fuller Contoured Lower Lip
  const lipRadius = archetype === 'girl' || archetype === 'love' ? 0.024 : 0.02;
  const lipCurveUpper = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.138, -0.008, -0.036),
    new THREE.Vector3(-0.065, 0.018, 0.018),
    new THREE.Vector3(-0.022, 0.022, 0.03),
    new THREE.Vector3(0, 0.013, 0.034), // Cupid's bow dip!
    new THREE.Vector3(0.022, 0.022, 0.03),
    new THREE.Vector3(0.065, 0.018, 0.018),
    new THREE.Vector3(0.138, -0.008, -0.036),
  ]);
  const upperLipGeo = track(new THREE.TubeGeometry(lipCurveUpper, 24, lipRadius, 10, false));
  const upperLip = new THREE.Mesh(upperLipGeo, lipMat);
  upperLip.position.set(0, 0.012, 0.015);
  mouthAnchor.add(upperLip);

  const lipCurveLower = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.132, 0.006, -0.036),
    new THREE.Vector3(-0.055, -0.022, 0.02),
    new THREE.Vector3(0, -0.027, 0.034),
    new THREE.Vector3(0.055, -0.022, 0.02),
    new THREE.Vector3(0.132, 0.006, -0.036),
  ]);
  const lowerLipGeo = track(new THREE.TubeGeometry(lipCurveLower, 24, lipRadius * 1.12, 10, false));
  const lowerLip = new THREE.Mesh(lowerLipGeo, lipMat);
  lowerLip.position.set(0, -0.012, 0.015);
  mouthAnchor.add(lowerLip);

  // Grandpa's Iconic Animated Handlebar Moustache + Trimmed White Chin Beard!
  let moustacheGroup: THREE.Group | null = null;
  let chinBeard: THREE.Mesh | null = null;
  if (archetype === 'grandpa') {
    moustacheGroup = new THREE.Group();
    moustacheGroup.position.set(0, 0.052, 0.044);
    mouthAnchor.add(moustacheGroup);

    for (const side of [-1, 1]) {
      const stacheCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.01, 0.006, 0.015),
        new THREE.Vector3(side * 0.085, 0.018, 0.012),
        new THREE.Vector3(side * 0.165, -0.012, -0.012),
        new THREE.Vector3(side * 0.225, 0.024, -0.022), // Classic curled handlebar tip!
      ]);
      const stacheHalf = new THREE.Mesh(
        track(new THREE.TubeGeometry(stacheCurve, 20, 0.032, 10, false)),
        hairMat
      );
      moustacheGroup.add(stacheHalf);

      // Tapered curled tip tuft
      const tipCurl = new THREE.Mesh(track(new THREE.SphereGeometry(0.024, 10, 10)), hairMat);
      tipCurl.position.set(side * 0.228, 0.032, -0.022);
      moustacheGroup.add(tipCurl);
    }

    // Trimmed dignified white chin beard / goatee (moves with jaw!)
    chinBeard = new THREE.Mesh(track(new THREE.SphereGeometry(0.125, 16, 14)), hairMat);
    chinBeard.scale.set(1.18, 0.92, 0.72);
    chinBeard.position.set(0, -0.14, -0.015);
    mouthAnchor.add(chinBeard);
  }

  // --- Hairstyles, Spectacles & Signature Animated 3D VFX per Archetype ---
  const hairGroup = new THREE.Group();
  headPivot.add(hairGroup);

  const tearDrops: THREE.Mesh[] = [];
  const steamPuffs: THREE.Mesh[] = [];
  const floatingHearts: THREE.Mesh[] = [];
  const shockBolts: THREE.Mesh[] = [];
  let angerVein: THREE.Group | null = null;

  // Helper to build detailed spectacles with frames, bridge, nose pads & temple arms to ears!
  function buildGlasses(options: {
    frameColor: number;
    radius: number;
    tube: number;
    skewZ?: number;
    y?: number;
    z?: number;
    halfRim?: boolean;
  }) {
    const frameMat = track(
      new THREE.MeshStandardMaterial({
        color: options.frameColor,
        roughness: 0.24,
        metalness: 0.78,
      })
    );
    const lensMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xe0f2fe,
        roughness: 0.06,
        metalness: 0.08,
        transparent: true,
        opacity: 0.2,
        clearcoat: 1.0,
      })
    );

    const g = new THREE.Group();
    g.position.set(0, options.y ?? 0.086, options.z ?? 0.585);
    g.rotation.z = options.skewZ ?? 0;

    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(
        track(
          new THREE.TorusGeometry(
            options.radius,
            options.tube,
            12,
            30,
            options.halfRim ? Math.PI * 1.25 : Math.PI * 2
          )
        ),
        frameMat
      );
      rim.position.x = side * 0.205;
      if (options.halfRim) rim.rotation.z = -Math.PI * 0.125;

      const lens = new THREE.Mesh(track(new THREE.CircleGeometry(options.radius * 0.94, 24)), lensMat);
      lens.position.x = side * 0.205;

      // Temple arm curving cleanly back over each ear!
      const armCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (0.205 + options.radius), 0.01, -0.01),
        new THREE.Vector3(side * 0.54, 0.02, -0.25),
        new THREE.Vector3(side * 0.56, 0.01, -0.56),
        new THREE.Vector3(side * 0.54, -0.06, -0.65),
      ]);
      const arm = new THREE.Mesh(track(new THREE.TubeGeometry(armCurve, 16, options.tube * 0.72, 8, false)), frameMat);
      g.add(rim, lens, arm);
    }

    const bridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.205 + options.radius, 0.01, 0),
      new THREE.Vector3(0, 0.036, 0.018),
      new THREE.Vector3(0.205 - options.radius, 0.01, 0),
    ]);
    const bridge = new THREE.Mesh(
      track(new THREE.TubeGeometry(bridgeCurve, 12, options.tube * 0.78, 8, false)),
      frameMat
    );
    g.add(bridge);
    headPivot.add(g);
    return g;
  }

  // Base hair cap (customized per archetype — grandpa has slightly receding dignified crown!)
  const capAngle = archetype === 'grandpa' ? Math.PI * 0.44 : Math.PI * 0.58;
  const hairCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.586, 32, 24, 0, Math.PI * 2, 0, capAngle)),
    hairMat
  );
  hairCap.rotation.x = archetype === 'grandpa' ? -0.45 : -0.22;
  hairCap.position.set(0, 0.04, archetype === 'grandpa' ? -0.05 : -0.02);
  hairGroup.add(hairCap);

  if (archetype === 'girl') {
    // Rich long flowing wavy hair + sculpted side bangs + cascading shoulder locks + gold clip
    // Back flowing hair curtain
    const backHair = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.46, 0.72, 12, 22)), hairMat);
    backHair.scale.set(1.18, 1.0, 0.58);
    backHair.position.set(0, -0.34, -0.28);
    hairGroup.add(backHair);

    // Sculpted flowing wavy side locks framing both cheeks & shoulders
    for (const side of [-1, 1]) {
      const waveCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.34, 0.44, 0.14),
        new THREE.Vector3(side * 0.53, 0.12, 0.08),
        new THREE.Vector3(side * 0.5, -0.25, 0.12),
        new THREE.Vector3(side * 0.45, -0.62, 0.16),
      ]);
      const sideLock = new THREE.Mesh(track(new THREE.TubeGeometry(waveCurve, 24, 0.118, 12, false)), hairMat);
      hairGroup.add(sideLock);

      const innerWave = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.082, 0.48, 8, 14)),
        hairMat
      );
      innerWave.position.set(side * 0.42, -0.36, -0.14);
      innerWave.rotation.z = side * 0.12;
      hairGroup.add(innerWave);
    }

    // Soft curved side-parted bangs across forehead
    const bangLeft = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.12, 0.56, 0.2),
      new THREE.Vector3(-0.28, 0.46, 0.38),
      new THREE.Vector3(-0.46, 0.25, 0.28),
    ]);
    const bangRight = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.56, 0.22),
      new THREE.Vector3(0.18, 0.48, 0.41),
      new THREE.Vector3(0.44, 0.28, 0.3),
    ]);
    hairGroup.add(
      new THREE.Mesh(track(new THREE.TubeGeometry(bangLeft, 18, 0.082, 10, false)), hairMat),
      new THREE.Mesh(track(new THREE.TubeGeometry(bangRight, 18, 0.088, 10, false)), hairMat)
    );

    // Delicate golden star hair clip on right side
    const clip = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.045, 0)), goldMat);
    clip.scale.set(1.2, 0.8, 0.45);
    clip.position.set(0.37, 0.4, 0.35);
    clip.rotation.set(0.2, 0.4, -0.3);
    hairGroup.add(clip);
  } else if (archetype === 'grandma') {
    // Parted soft silver waves framing face + Classic Back Hair Bun (Juda) + Jasmine Gajra!
    for (const side of [-1, 1]) {
      const waveCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.56, 0.22),
        new THREE.Vector3(side * 0.32, 0.44, 0.32),
        new THREE.Vector3(side * 0.52, 0.16, 0.08),
        new THREE.Vector3(side * 0.42, -0.05, -0.26),
      ]);
      const silverWave = new THREE.Mesh(track(new THREE.TubeGeometry(waveCurve, 20, 0.095, 12, false)), hairMat);
      hairGroup.add(silverWave);
    }

    // Round silver hair bun (Juda) at back of head
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.24, 22, 18)), hairMat);
    bun.position.set(0, 0.06, -0.62);
    hairGroup.add(bun);

    // White Jasmine flower garland (Gajra) circling the bun!
    const jasmineMat = track(new THREE.MeshStandardMaterial({ color: 0xfffef7, roughness: 0.45 }));
    const leafMat = track(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 }));
    for (let f = 0; f < 14; f++) {
      const a = (f / 14) * Math.PI * 2;
      const bud = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 10, 8)), jasmineMat);
      bud.position.set(Math.cos(a) * 0.22, 0.06 + Math.sin(a) * 0.22, -0.49);
      hairGroup.add(bud);
      if (f % 3 === 0) {
        const leaf = new THREE.Mesh(track(new THREE.ConeGeometry(0.022, 0.055, 6)), leafMat);
        leaf.position.set(Math.cos(a) * 0.255, 0.06 + Math.sin(a) * 0.255, -0.49);
        leaf.rotation.z = a - Math.PI / 2;
        hairGroup.add(leaf);
      }
    }

    // Classic Gold Wire-Frame Round Reading Spectacles!
    buildGlasses({
      frameColor: 0xd99b26,
      radius: 0.145,
      tube: 0.013,
      y: 0.072,
      z: 0.58,
    });
  } else if (archetype === 'grandpa') {
    // Dignified side-swept silver hair + temples + sculpted sideburns!
    for (const side of [-1, 1]) {
      const sideHair = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.11, 0.32, 8, 14)), hairMat);
      sideHair.position.set(side * 0.49, 0.16, -0.05);
      sideHair.rotation.set(0.15, 0, side * 0.22);
      hairGroup.add(sideHair);

      // Trim silver sideburns running neatly beside ears
      const sideburn = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.042, 0.15, 6, 10)), hairMat);
      sideburn.position.set(side * 0.515, -0.01, 0.12);
      sideburn.rotation.z = side * 0.06;
      hairGroup.add(sideburn);
    }

    // Soft swept top silver lock
    const topSweep = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.34, 0.42, 0.18),
      new THREE.Vector3(-0.08, 0.58, 0.22),
      new THREE.Vector3(0.28, 0.5, 0.16),
    ]);
    hairGroup.add(new THREE.Mesh(track(new THREE.TubeGeometry(topSweep, 16, 0.072, 10, false)), hairMat));

    // Classic Tortoiseshell / Dark Bronze Half-Rim Spectacles!
    buildGlasses({
      frameColor: 0x451a03,
      radius: 0.148,
      tube: 0.016,
      y: 0.082,
      z: 0.585,
      halfRim: true,
    });
  } else if (archetype === 'sad') {
    // Layered tousled bangs falling softly over forehead
    for (let i = -2; i <= 2; i++) {
      const tuft = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.082, 0.21, 6, 12)), hairMat);
      tuft.position.set(i * 0.13, 0.43 - Math.abs(i) * 0.04, 0.34 - Math.abs(i) * 0.05);
      tuft.rotation.set(0.45, i * 0.18, i * 0.22);
      hairGroup.add(tuft);
    }

    // Glossy glistening lower waterline + falling 3D teardrops!
    const tearMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        roughness: 0.06,
        metalness: 0.05,
        transparent: true,
        opacity: 0.9,
        clearcoat: 1.0,
      })
    );
    for (const side of [-1, 1]) {
      const pool = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.016, 0.095, 6, 10)), tearMat);
      pool.rotation.z = Math.PI / 2;
      pool.position.set(side * 0.2, 0.012, 0.555);
      headPivot.add(pool);
    }
    const tearGeo = track(new THREE.SphereGeometry(0.036, 12, 12));
    for (let i = 0; i < 6; i++) {
      const tear = new THREE.Mesh(tearGeo, tearMat);
      tear.scale.set(0.75, 1.35, 0.75);
      const side = i % 2 === 0 ? -1 : 1;
      tear.userData = { side, phase: (i / 6) * Math.PI * 2 };
      headPivot.add(tear);
      tearDrops.push(tear);
    }
  } else if (archetype === 'funny') {
    // Bouncy curly comic afro-tufts + goofy spring curl on top!
    const puffGeo = track(new THREE.SphereGeometry(0.145, 16, 14));
    const puffOffsets: Array<[number, number, number]> = [
      [-0.32, 0.46, 0.14],
      [-0.14, 0.56, 0.22],
      [0.08, 0.58, 0.24],
      [0.28, 0.48, 0.14],
      [0.0, 0.62, 0.02],
      [-0.24, 0.52, -0.14],
      [0.24, 0.52, -0.14],
    ];
    puffOffsets.forEach(([px, py, pz]) => {
      const puff = new THREE.Mesh(puffGeo, hairMat);
      puff.position.set(px, py, pz);
      hairGroup.add(puff);
    });

    // Goofy oversized round glasses with full temple arms
    buildGlasses({
      frameColor: 0x111827,
      radius: 0.172,
      tube: 0.022,
      skewZ: -0.045,
      y: 0.088,
      z: 0.59,
    });
  } else if (archetype === 'angry') {
    // Sculpted layered faux-hawk spikes
    const spikeGeo = track(new THREE.ConeGeometry(0.11, 0.35, 12));
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(spikeGeo, hairMat);
      spike.position.set(0, 0.62 - i * 0.05, 0.24 - i * 0.14);
      spike.rotation.x = 0.22 - i * 0.2;
      spike.scale.set(1.15, 1.0 - i * 0.08, 1.0);
      hairGroup.add(spike);
    }

    // Popping 3D comic anger vein mark on right temple!
    const veinMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xdc2626,
        emissive: 0xef4444,
        emissiveIntensity: 0.25,
        roughness: 0.35,
      })
    );
    angerVein = new THREE.Group();
    angerVein.position.set(0.32, 0.34, 0.43);
    angerVein.rotation.y = 0.55;
    for (let c = 0; c < 4; c++) {
      const a = (c / 4) * Math.PI * 2 + Math.PI / 4;
      const bar = new THREE.Mesh(track(new THREE.TorusGeometry(0.032, 0.0085, 8, 12, Math.PI * 0.7)), veinMat);
      bar.position.set(Math.cos(a) * 0.036, Math.sin(a) * 0.036, 0);
      bar.rotation.z = a + Math.PI * 0.65;
      angerVein.add(bar);
    }
    headPivot.add(angerVein);

    // Rising animated 3D Steam Puffs from temples
    const steamMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfef2f2,
        roughness: 0.9,
        transparent: true,
        opacity: 0.72,
      })
    );
    const puffGeo = track(new THREE.SphereGeometry(0.075, 12, 12));
    for (let i = 0; i < 8; i++) {
      const puff = new THREE.Mesh(puffGeo, steamMat.clone());
      track(puff.material);
      puff.userData = { side: i % 2 === 0 ? -1 : 1, phase: (i / 8) * Math.PI * 2 };
      headPivot.add(puff);
      steamPuffs.push(puff);
    }
  } else if (archetype === 'love') {
    // Silky curved bob side curtains + sweeping bang + 3D bow clip with ribbon tails
    for (const side of [-1, 1]) {
      const bobSide = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.155, 0.34, 10, 16)), hairMat);
      bobSide.position.set(side * 0.47, 0.06, -0.02);
      bobSide.rotation.z = side * 0.14;
      hairGroup.add(bobSide);
    }
    const bang = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.095, 0.28, 8, 14)), hairMat);
    bang.position.set(-0.14, 0.44, 0.37);
    bang.rotation.set(0.3, 0.25, 1.08);
    hairGroup.add(bang);

    const bowMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.28, metalness: 0.14 })
    );
    const bow = new THREE.Group();
    bow.position.set(0.34, 0.48, 0.22);
    bow.rotation.set(0.1, 0.35, -0.45);
    const loopGeo = track(new THREE.ConeGeometry(0.08, 0.16, 12));
    const l1 = new THREE.Mesh(loopGeo, bowMat);
    l1.rotation.z = -Math.PI / 2;
    l1.position.x = -0.08;
    const l2 = new THREE.Mesh(loopGeo, bowMat);
    l2.rotation.z = Math.PI / 2;
    l2.position.x = 0.08;
    const bowCenter = new THREE.Mesh(track(new THREE.SphereGeometry(0.045, 12, 12)), bowMat);
    const tail1 = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.14, 0.012)), bowMat);
    tail1.position.set(-0.035, -0.09, -0.01);
    tail1.rotation.z = -0.25;
    const tail2 = new THREE.Mesh(track(new THREE.BoxGeometry(0.035, 0.14, 0.012)), bowMat);
    tail2.position.set(0.035, -0.09, -0.01);
    tail2.rotation.z = 0.25;
    bow.add(l1, l2, bowCenter, tail1, tail2);
    hairGroup.add(bow);

    // Floating 3D extruded hearts
    const heartGeo = track(createHeartGeometry());
    const heartMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xff4d79,
        emissive: 0xf43f5e,
        emissiveIntensity: 0.25,
        roughness: 0.22,
        metalness: 0.15,
      })
    );
    for (let i = 0; i < 6; i++) {
      const heart = new THREE.Mesh(heartGeo, heartMat);
      heart.userData = {
        angleOffset: (i / 6) * Math.PI * 2,
        radius: 0.72 + (i % 2) * 0.14,
        speed: 0.75 + (i % 3) * 0.15,
      };
      headPivot.add(heart);
      floatingHearts.push(heart);
    }
  } else if (archetype === 'shocked') {
    const spikeGeo = track(new THREE.ConeGeometry(0.09, 0.38, 10));
    const spikeConfigs: Array<[number, number, number, number, number]> = [
      [-0.42, 0.48, 0.05, 0.0, 0.85],
      [-0.24, 0.62, 0.14, 0.25, 0.42],
      [0.0, 0.68, 0.12, 0.2, 0.0],
      [0.24, 0.62, 0.14, 0.25, -0.42],
      [0.42, 0.48, 0.05, 0.0, -0.85],
      [-0.34, 0.56, -0.18, -0.35, 0.6],
      [0.34, 0.56, -0.18, -0.35, -0.6],
    ];
    spikeConfigs.forEach(([sx, sy, sz, rx, rz]) => {
      const spike = new THREE.Mesh(spikeGeo, hairMat);
      spike.position.set(sx, sy, sz);
      spike.rotation.set(rx, 0, rz);
      hairGroup.add(spike);
    });

    const boltGeo = track(createBoltGeometry());
    const boltMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 0.45,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    for (let i = 0; i < 4; i++) {
      const bolt = new THREE.Mesh(boltGeo, boltMat);
      bolt.userData = { index: i };
      headPivot.add(bolt);
      shockBolts.push(bolt);
    }
  }

  // Universal 10-reaction 3D VFX (activates when user switches reaction on any human character)
  const universalVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.21,
    eyeY: 0.01,
    faceZ: 0.57,
    orbitRadius: 0.74,
    veinPos: [0.24, 0.34, 0.54],
  });

  // 3D Viral Props, Wearables & Hand-Held Tools (anchored inside right hand!)
  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: rightArm.handGroup,
    leftHandPivot: leftArm.handGroup,
    isAnimal: false,
    eyeY: 0.11,
    eyeZ: 0.58,
    crownY: 0.65,
    headScale: 1.04,
  });

  if (config.appearanceOverride?.skinColor) {
    skinMat.map = null;
    skinMat.color.set(config.appearanceOverride.skinColor);
  }
  if (config.appearanceOverride?.outfitColor) {
    outfitMat.map = null;
  }
  applyUniversalCustomization(
    config,
    {
      root,
      headPivot,
      bodyPivot,
      leftHandPivot: leftArm.handGroup,
      rightHandPivot: rightArm.handGroup,
      eyeY: 0.11,
      eyeZ: 0.58,
      crownY: 0.65,
      headScale: 1.04,
      earX: 0.54,
      neckY: 1.56,
      neckZ: 0.08,
      bottomMats: [pantsMat],
      shoeMats: [shoeMat],
      outfitMats: [outfitMat],
      accentMats: [accentMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
    },
    track
  );

  // Three.js AnimationMixer idle breathing clip
  const mixer = new THREE.AnimationMixer(root);
  const breathTimes = [0, 1.4, 2.8];
  const breathScale = [1, 1, 1, 1.022, 1.028, 1.024, 1, 1, 1];
  const breathTrack = new THREE.VectorKeyframeTrack('BodyPivot.scale', breathTimes, breathScale);
  const breathClip = new THREE.AnimationClip('IdleBreathing', 2.8, [breathTrack]);
  const breathAction = mixer.clipAction(breathClip);
  breathAction.loop = THREE.LoopRepeat;
  breathAction.play();

  // Internal smoothed state for frame-rate independent damping
  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };
  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(11);
  let smoothedEnergy = 0;
  let shockRecoil = 0;
  let speechAccent = 0;
  let prevHeadZ = 0;
  let jhumkaVelocity = 0;
  let jhumkaAngle = 0;

  function update(state: TalkingAnimationState, rawDt: number) {
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
    const t = state.timeSec;
    const isSpeaking = state.isSpeaking;
    const activeAction: ActionType = state.action ?? 'stand';
    const targetEnergy = isSpeaking ? THREE.MathUtils.clamp(state.energy, 0, 1) : 0;

    mixer.update(dt);

    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, targetEnergy, 18, dt);
    if (isSpeaking && state.onsetStrength > 0.16) {
      speechAccent = Math.min(1, speechAccent + state.onsetStrength * 0.95);
    }
    speechAccent = THREE.MathUtils.damp(speechAccent, 0, 12, dt);

    if (isSpeaking && state.onsetStrength > 0.35) {
      shockRecoil = Math.min(1, shockRecoil + state.onsetStrength * 0.75);
    }
    shockRecoil = THREE.MathUtils.damp(shockRecoil, 0, 7, dt);

    // Crisp fast-attack lip-sync damping so rapid syllables articulate clearly instead of smearing!
    const srcVisemes = isSpeaking ? state.visemes : ZERO_VISEMES;
    const dampLambda = isSpeaking ? 36 : 22;
    (Object.keys(smoothedVisemes) as Array<keyof VisemeWeights>).forEach((k) => {
      smoothedVisemes[k] = THREE.MathUtils.damp(smoothedVisemes[k], srcVisemes[k] ?? 0, dampLambda, dt);
    });

    const vAA = smoothedVisemes.AA;
    const vEE = smoothedVisemes.EE;
    const vIH = smoothedVisemes.IH;
    const vOH = smoothedVisemes.OH;
    const vOU = smoothedVisemes.OU;
    const vFV = smoothedVisemes.FV;
    const vMBP = smoothedVisemes.MBP;

    // Bilabial closure (P/B/M) clamps jaw strictly shut so lips genuinely press together between syllables!
    const bilabialSeal = THREE.MathUtils.clamp(vMBP * 1.15, 0, 1);
    const rawMouthOpen = THREE.MathUtils.clamp(
      vAA * 1.12 + vOH * 0.82 + vIH * 0.56 + vEE * 0.4 + vOU * 0.36 + vFV * 0.16,
      0,
      1.2
    );
    const mouthOpen = rawMouthOpen * (1 - bilabialSeal * 0.92);
    const mouthWide = THREE.MathUtils.clamp(
      vEE * 1.08 + vIH * 0.54 + vFV * 0.24 - vOU * 0.72 - vOH * 0.44,
      -0.75,
      1.05
    );
    const mouthPucker = THREE.MathUtils.clamp(vOU * 1.1 + vOH * 0.72, 0, 1.1);

    // 1. Apply genuine Three.js morphTargetInfluences on sculpted head mesh (chin drops, cheeks lift!)
    if (headMesh.morphTargetInfluences) {
      headMesh.morphTargetInfluences[0] = THREE.MathUtils.clamp(mouthOpen * 1.05, 0, 1.1); // jawOpen
      const warmSmile =
        archetype === 'funny' || archetype === 'love' || archetype === 'girl' || archetype === 'grandma'
          ? 0.22
          : 0;
      headMesh.morphTargetInfluences[1] = THREE.MathUtils.clamp(
        Math.max(0, mouthWide) * 0.92 + warmSmile + speechAccent * 0.12,
        0,
        1.1
      ); // mouthWide
      headMesh.morphTargetInfluences[2] = THREE.MathUtils.clamp(mouthPucker * 1.05, 0, 1.1); // mouthPucker
      headMesh.morphTargetInfluences[3] =
        bilabialSeal * 0.52 + (archetype === 'angry' || archetype === 'grandpa' ? smoothedEnergy * 0.32 : 0); // cheekPuff
    }

    // 2. Drive articulated 3D lips, curved teeth, dynamic tongue, cavity & Grandpa's moustache/beard!
    const emoSmileBias =
      archetype === 'funny'
        ? 0.24
        : archetype === 'girl' || archetype === 'love' || archetype === 'grandma'
          ? 0.2
          : archetype === 'sad'
            ? -0.22
            : archetype === 'angry'
              ? -0.18
              : archetype === 'grandpa'
                ? 0.06
                : 0;

    // Authentic lip shaping: O-ring pursing (OU/OH), wide smile (EE), tight lip seal (MBP), teeth-on-lip (FV)
    const lipWidthScale = THREE.MathUtils.clamp(
      1.0 + mouthWide * 0.36 - mouthPucker * 0.46 + bilabialSeal * 0.08,
      0.54,
      1.42
    );
    const lipProtrudeZ = 0.015 + mouthPucker * 0.064 - bilabialSeal * 0.016;

    upperLip.position.y = 0.012 + mouthOpen * 0.046 + vFV * 0.014 - bilabialSeal * 0.014;
    upperLip.position.z = lipProtrudeZ + vFV * 0.008;
    upperLip.scale.set(
      lipWidthScale,
      1.0 + mouthPucker * 0.28 - bilabialSeal * 0.26,
      1.0 + mouthPucker * 0.55
    );

    lowerLip.position.y = -0.012 - mouthOpen * 0.148 + bilabialSeal * 0.016 + vFV * 0.022;
    lowerLip.position.z = lipProtrudeZ - vFV * 0.032 - mouthOpen * 0.012;
    lowerLip.scale.set(
      lipWidthScale * (1 - vFV * 0.1),
      1.0 + mouthPucker * 0.32 - bilabialSeal * 0.24,
      1.0 + mouthPucker * 0.52
    );

    if (moustacheGroup) {
      // Grandpa's moustache dynamically rises, widens & wiggles with his speech!
      moustacheGroup.position.y = 0.052 + mouthOpen * 0.044 + speechAccent * 0.012;
      moustacheGroup.position.z = 0.042 + mouthPucker * 0.038;
      moustacheGroup.scale.set(1.0 + mouthWide * 0.14 - mouthPucker * 0.18, 1.0, 1.0);
      moustacheGroup.rotation.z = Math.sin(t * 8.5) * smoothedEnergy * 0.06;
    }
    if (chinBeard) {
      chinBeard.position.y = -0.14 - mouthOpen * 0.135;
    }

    mouthAnchor.rotation.x = -emoSmileBias * 0.14 + mouthOpen * 0.08;
    const idleShockOpen = archetype === 'shocked' && !isSpeaking ? 0.28 : 0;
    const effectiveOpen = Math.max(mouthOpen, idleShockOpen);

    mouthCavity.visible = effectiveOpen > 0.045;
    mouthCavity.scale.set(
      THREE.MathUtils.clamp((0.92 + mouthWide * 0.34 - mouthPucker * 0.42) * 1.08, 0.48, 1.4),
      Math.max(0.09, effectiveOpen * 1.08),
      0.56
    );
    mouthCavity.position.y = -effectiveOpen * 0.048;

    upperTeeth.visible = effectiveOpen > 0.08 || vFV > 0.22;
    upperTeeth.position.y = 0.026 + effectiveOpen * 0.014;
    upperTeeth.position.z = -0.048 + vFV * 0.015;
    lowerTeeth.visible = effectiveOpen > 0.22;
    lowerTeeth.position.y = -0.02 - effectiveOpen * 0.096;

    // Tongue elevates naturally on IH/EE/FV and drops back on open AA/OH!
    tongue.visible = effectiveOpen > 0.14;
    const tongueLift = (vIH * 0.026 + vEE * 0.022 + vFV * 0.018) - vAA * 0.012;
    tongue.position.y = -0.024 - effectiveOpen * 0.062 + tongueLift;
    tongue.position.z = 0.012 + vAA * 0.02 + vIH * 0.024;
    tongue.scale.set(1.06 - mouthPucker * 0.22, 0.42 + vIH * 0.22, 0.92 + vAA * 0.18);

    // 3. Natural periodic blinking + archetype eyelid pose
    const blinkCycle = t % (archetype === 'girl' ? 3.2 : 3.7);
    const blinkWindow = archetype === 'girl' ? 3.04 : 3.54;
    const blinkAmount =
      blinkCycle > blinkWindow ? Math.sin(((blinkCycle - blinkWindow) / 0.16) * Math.PI) : 0;

    let upperLidBase = -0.82;
    let lowerLidBase = 0.65;
    let upperLidZ = 0;
    let pupilScale = 1.0;

    if (archetype === 'sad') {
      upperLidBase = -0.56;
      lowerLidBase = 0.56;
      upperLidZ = 0.24;
    } else if (archetype === 'funny') {
      upperLidBase = -0.86;
      lowerLidBase = 0.44 - smoothedEnergy * 0.12;
    } else if (archetype === 'angry') {
      upperLidBase = -0.48 - smoothedEnergy * 0.1;
      lowerLidBase = 0.46;
      upperLidZ = -0.28;
    } else if (archetype === 'love' || archetype === 'girl') {
      upperLidBase = -0.78;
      lowerLidBase = 0.52 - smoothedEnergy * 0.08;
      pupilScale = 1.12;
    } else if (archetype === 'grandma') {
      upperLidBase = -0.7;
      lowerLidBase = 0.46 - smoothedEnergy * 0.12; // Warm twinkling elder squint!
    } else if (archetype === 'grandpa') {
      upperLidBase = -0.62 - smoothedEnergy * 0.06;
      lowerLidBase = 0.5;
      upperLidZ = -0.1;
    } else if (archetype === 'shocked') {
      upperLidBase = -1.08;
      lowerLidBase = 0.85;
      pupilScale = 0.72 - shockRecoil * 0.12;
    }

    const blinkCloseUpper = THREE.MathUtils.lerp(upperLidBase, 0.02, blinkAmount);
    const blinkCloseLower = THREE.MathUtils.lerp(lowerLidBase, 0.02, blinkAmount * 0.65);

    leftEye.upperLid.rotation.x = blinkCloseUpper;
    rightEye.upperLid.rotation.x = blinkCloseUpper;
    leftEye.upperLid.rotation.z = upperLidZ;
    rightEye.upperLid.rotation.z = -upperLidZ;

    leftEye.lowerLid.rotation.x = blinkCloseLower;
    rightEye.lowerLid.rotation.x = blinkCloseLower;

    // Subtle organic eye saccades
    const gazeX =
      archetype === 'shocked'
        ? Math.sin(t * 14) * 0.02 * (0.4 + shockRecoil)
        : Math.sin(t * 0.9) * 0.055;
    const gazeY =
      archetype === 'sad'
        ? -0.05 + Math.sin(t * 0.6) * 0.02
        : Math.cos(t * 0.7) * 0.035;
    leftEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    rightEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    leftEye.irisPivot.scale.setScalar(pupilScale);
    rightEye.irisPivot.scale.setScalar(pupilScale);

    // 4. Articulated Eyebrows + Elder Forehead Wrinkle Flex
    const speechLift = smoothedEnergy * 0.045;
    if (archetype === 'sad') {
      leftBrow.position.y = 0.255 + Math.sin(t * 1.4) * 0.008;
      rightBrow.position.y = 0.255 + Math.sin(t * 1.4) * 0.008;
      leftBrow.rotation.z = 0.34 + smoothedEnergy * 0.08;
      rightBrow.rotation.z = -0.34 - smoothedEnergy * 0.08;
    } else if (archetype === 'funny') {
      const wiggle = Math.sin(t * 5.2) * (0.02 + smoothedEnergy * 0.03);
      leftBrow.position.y = 0.28 + wiggle + speechLift;
      rightBrow.position.y = 0.28 - wiggle + speechLift;
      leftBrow.rotation.z = 0.1 + wiggle * 2;
      rightBrow.rotation.z = -0.1 + wiggle * 2;
    } else if (archetype === 'angry') {
      leftBrow.position.y = 0.215 - smoothedEnergy * 0.028;
      rightBrow.position.y = 0.215 - smoothedEnergy * 0.028;
      leftBrow.rotation.z = -0.38 - smoothedEnergy * 0.14;
      rightBrow.rotation.z = 0.38 + smoothedEnergy * 0.14;
    } else if (archetype === 'love' || archetype === 'girl') {
      leftBrow.position.y = 0.272 + speechLift * 0.85;
      rightBrow.position.y = 0.272 + speechLift * 0.85;
      leftBrow.rotation.z = 0.1;
      rightBrow.rotation.z = -0.1;
    } else if (archetype === 'grandma') {
      leftBrow.position.y = 0.275 + speechLift * 0.9;
      rightBrow.position.y = 0.275 + speechLift * 0.9;
      leftBrow.rotation.z = 0.12;
      rightBrow.rotation.z = -0.12;
    } else if (archetype === 'grandpa') {
      const emphasis = Math.sin(t * 3.8) * smoothedEnergy * 0.028;
      leftBrow.position.y = 0.245 + speechLift * 0.6 + emphasis;
      rightBrow.position.y = 0.245 + speechLift * 0.6 - emphasis * 0.5;
      leftBrow.rotation.z = -0.14 - smoothedEnergy * 0.06;
      rightBrow.rotation.z = 0.14 + smoothedEnergy * 0.06;
    } else if (archetype === 'shocked') {
      leftBrow.position.y = 0.335 + shockRecoil * 0.055 + speechLift;
      rightBrow.position.y = 0.335 + shockRecoil * 0.055 + speechLift;
      leftBrow.rotation.z = 0.18;
      rightBrow.rotation.z = -0.18;
    }

    if (foreheadWrinkles.length > 0) {
      foreheadWrinkles.forEach((line, idx) => {
        line.position.y = speechLift * (0.35 + idx * 0.15);
      });
    }

    // 5. Cheek Blush & Anger Vein Dynamics
    if (archetype === 'love' || archetype === 'girl') {
      blushMat.opacity = (archetype === 'love' ? 0.68 : 0.52) + Math.sin(t * 2.2) * 0.1 + smoothedEnergy * 0.14;
    } else if (archetype === 'angry') {
      blushMat.opacity = 0.32 + smoothedEnergy * 0.55;
      if (angerVein) {
        const throb = 0.72 + smoothedEnergy * 0.55 + Math.sin(t * 14) * 0.1 * smoothedEnergy;
        angerVein.scale.setScalar(throb);
      }
    }

    // 6. Head, Torso, Shoulder & Hand Gestures per Archetype
    const talkBounce = smoothedEnergy;
    // Always reset torso transform before applying archetype/reaction posture so axes never accumulate across frames
    bodyPivot.position.y = 0.02;
    bodyPivot.rotation.set(0, 0, 0);
    if (archetype === 'girl') {
      // Lively, graceful, charming conversational gestures!
      headPivot.rotation.x = -0.02 + Math.sin(t * 1.8) * 0.04 + talkBounce * 0.06;
      headPivot.rotation.y = Math.sin(t * 1.1) * (0.1 + talkBounce * 0.08);
      headPivot.rotation.z = 0.07 + Math.sin(t * 1.6) * (0.06 + talkBounce * 0.05);
      bodyPivot.rotation.z = Math.sin(t * 1.2) * 0.035;
      bodyPivot.position.y = 0.02 + Math.sin(t * 2.2) * 0.015;
      leftShoulder.rotation.set(-0.35 - Math.sin(t * 3.1) * talkBounce * 0.25, 0.18, -0.14);
      rightShoulder.rotation.set(-0.48 - Math.cos(t * 3.4) * talkBounce * 0.32, -0.22, 0.18);
      leftArm.elbow.rotation.set(-0.82 - talkBounce * 0.2, 0.12, 0.25);
      rightArm.elbow.rotation.set(-1.05 - Math.sin(t * 4.6) * talkBounce * 0.28, -0.12, -0.28);
    } else if (archetype === 'grandma') {
      // Warm affectionate storytelling nods & gentle welcoming hand motions
      headPivot.rotation.x = 0.05 + Math.sin(t * 2.4) * (0.045 + talkBounce * 0.09);
      headPivot.rotation.y = Math.sin(t * 0.95) * (0.1 + talkBounce * 0.07);
      headPivot.rotation.z = Math.sin(t * 1.3) * 0.065;
      bodyPivot.rotation.x = 0.05;
      bodyPivot.rotation.z = Math.sin(t * 1.1) * 0.03;
      bodyPivot.position.y = 0.02 + Math.sin(t * 1.8) * 0.012;
      leftShoulder.rotation.set(-0.42 - talkBounce * 0.22, 0.22, -0.15);
      rightShoulder.rotation.set(-0.5 - Math.sin(t * 3.6) * talkBounce * 0.35, -0.24, 0.22);
      leftArm.elbow.rotation.set(-0.98, 0.15, 0.32);
      rightArm.elbow.rotation.set(-1.08 + Math.cos(t * 4.2) * talkBounce * 0.25, -0.15, -0.32);
    } else if (archetype === 'grandpa') {
      // Wise / emphatic elder gestures — raising hand to make a point while speaking!
      const pointBeat = Math.sin(t * 5.2) * talkBounce;
      headPivot.rotation.x = 0.06 + Math.abs(pointBeat) * 0.09;
      headPivot.rotation.y = Math.sin(t * 1.3) * (0.09 + talkBounce * 0.1);
      headPivot.rotation.z = Math.sin(t * 2.0) * 0.045;
      bodyPivot.rotation.x = 0.06 + talkBounce * 0.04;
      bodyPivot.position.y = 0.02;
      leftShoulder.rotation.set(-0.22, 0.12, -0.12);
      rightShoulder.rotation.set(-0.55 - talkBounce * 0.45 + pointBeat * 0.22, -0.18, 0.24);
      leftArm.elbow.rotation.set(-0.72, 0, 0.22);
      rightArm.elbow.rotation.set(-1.18 + pointBeat * 0.28, 0, -0.24);
    } else if (archetype === 'sad') {
      headPivot.rotation.x = 0.16 + Math.sin(t * 1.1) * 0.04 + talkBounce * 0.05;
      headPivot.rotation.y = Math.sin(t * 0.7) * 0.1;
      headPivot.rotation.z = -0.09 + Math.sin(t * 0.9) * 0.05;
      bodyPivot.rotation.x = 0.07;
      bodyPivot.position.y = 0.02 + Math.sin(t * 1.2) * 0.015;
      leftShoulder.rotation.set(0.18, 0, -0.15);
      rightShoulder.rotation.set(0.18, 0, 0.15);
      leftArm.elbow.rotation.set(-0.55 - talkBounce * 0.2, 0, 0.2);
      rightArm.elbow.rotation.set(-0.55 - talkBounce * 0.2, 0, -0.2);
    } else if (archetype === 'funny') {
      const laughFreq = isSpeaking ? 6.5 : 2.6;
      headPivot.rotation.x = Math.sin(t * laughFreq) * (0.05 + talkBounce * 0.12);
      headPivot.rotation.y = Math.sin(t * 2.2) * (0.12 + talkBounce * 0.16);
      headPivot.rotation.z = Math.cos(t * 3.1) * (0.08 + talkBounce * 0.11);
      bodyPivot.position.y = 0.02 + Math.abs(Math.sin(t * 3.2)) * (0.03 + talkBounce * 0.055);
      bodyPivot.rotation.z = Math.sin(t * 2.2) * 0.05;
      leftShoulder.rotation.set(-0.45 - Math.sin(t * 4.2) * (0.2 + talkBounce * 0.35), 0, -0.35);
      rightShoulder.rotation.set(-0.55 + Math.cos(t * 4.5) * (0.25 + talkBounce * 0.4), 0, 0.4);
      leftArm.elbow.rotation.set(-0.95, 0, 0.25);
      rightArm.elbow.rotation.set(-1.1 + Math.sin(t * 7) * talkBounce * 0.35, 0, -0.25);
    } else if (archetype === 'angry') {
      const jab = Math.sin(t * 7.5) * talkBounce;
      headPivot.rotation.x = 0.1 + Math.abs(jab) * 0.14;
      headPivot.rotation.y = Math.sin(t * 2.5) * (0.08 + talkBounce * 0.1);
      headPivot.rotation.z = Math.sin(t * 9.0) * talkBounce * 0.06;
      bodyPivot.rotation.x = 0.11 + talkBounce * 0.07;
      bodyPivot.position.y = 0.02;
      leftShoulder.rotation.set(-0.6 - talkBounce * 0.5 + jab * 0.25, 0.2, -0.28);
      rightShoulder.rotation.set(-0.75 - talkBounce * 0.6 - jab * 0.3, -0.2, 0.28);
      leftArm.elbow.rotation.set(-1.25, 0, 0.3);
      rightArm.elbow.rotation.set(-1.35 + jab * 0.35, 0, -0.3);
    } else if (archetype === 'love') {
      headPivot.rotation.x = -0.04 + Math.sin(t * 1.4) * 0.04 + talkBounce * 0.05;
      headPivot.rotation.y = Math.sin(t * 0.9) * 0.12;
      headPivot.rotation.z = 0.12 + Math.sin(t * 1.3) * 0.07;
      bodyPivot.rotation.z = Math.sin(t * 1.1) * 0.045;
      bodyPivot.position.y = 0.02 + Math.sin(t * 2.1) * 0.018;
      leftShoulder.rotation.set(-0.62 - talkBounce * 0.14, 0.35, -0.12);
      rightShoulder.rotation.set(-0.62 - talkBounce * 0.14, -0.35, 0.12);
      leftArm.elbow.rotation.set(-1.15, 0.2, 0.45);
      rightArm.elbow.rotation.set(-1.15, -0.2, -0.45);
    } else if (archetype === 'shocked') {
      const jitter = Math.sin(t * 22) * (0.012 + shockRecoil * 0.03);
      headPivot.rotation.x = -0.08 - shockRecoil * 0.14;
      headPivot.rotation.y = jitter;
      headPivot.rotation.z = Math.sin(t * 3.8) * 0.05 + jitter;
      bodyPivot.position.y = 0.02 + shockRecoil * 0.07;
      bodyPivot.rotation.x = -0.06 - shockRecoil * 0.08;
      leftShoulder.rotation.set(-1.05 - shockRecoil * 0.32, 0.25, -0.45);
      rightShoulder.rotation.set(-1.05 - shockRecoil * 0.32, -0.25, 0.45);
      leftArm.elbow.rotation.set(-1.45, 0, 0.38);
      rightArm.elbow.rotation.set(-1.45, 0, -0.38);
    }

    // Secondary spring physics for Girl's dangling Jhumka earrings!
    if (jhumkaPivots.length > 0) {
      const headDeltaZ = headPivot.rotation.z - prevHeadZ;
      prevHeadZ = headPivot.rotation.z;
      const targetSwing = -headPivot.rotation.z * 0.85 - headDeltaZ * 12;
      const springForce = (targetSwing - jhumkaAngle) * 28;
      jhumkaVelocity = (jhumkaVelocity + springForce * dt) * Math.exp(-5.5 * dt);
      jhumkaAngle = THREE.MathUtils.clamp(jhumkaAngle + jhumkaVelocity * dt, -0.45, 0.45);
      jhumkaPivots.forEach((p) => {
        p.rotation.z = jhumkaAngle;
      });
    }

    // 7. Animate Emotion 3D VFX Particles (supports live 10-reaction overrides on all humans!)
    const activeReaction: ReactionType | undefined = state.reaction;
    const defaultHumanReaction: ReactionType = config.defaultReaction ?? config.emotion;
    const isCustomReaction = Boolean(activeReaction && activeReaction !== defaultHumanReaction);

    if (isCustomReaction && activeReaction) {
      // Hide archetype-baked static VFX so universal reaction VFX takes over cleanly
      tearDrops.forEach((m) => {
        m.visible = false;
      });
      steamPuffs.forEach((m) => {
        m.visible = false;
      });
      floatingHearts.forEach((m) => {
        m.visible = false;
      });
      shockBolts.forEach((m) => {
        m.visible = false;
      });
      if (angerVein) angerVein.visible = false;

      // Apply expressive reaction facial & posture override on top of human character
      if (activeReaction === 'sad' || activeReaction === 'crying') {
        const sob = activeReaction === 'crying' ? Math.sin(t * 11) * 0.045 : 0;
        leftEye.upperLid.rotation.x = activeReaction === 'crying' ? -0.34 : -0.54;
        rightEye.upperLid.rotation.x = activeReaction === 'crying' ? -0.34 : -0.54;
        leftEye.upperLid.rotation.z = 0.28;
        rightEye.upperLid.rotation.z = -0.28;
        leftBrow.position.y = 0.25;
        rightBrow.position.y = 0.25;
        leftBrow.rotation.z = 0.38;
        rightBrow.rotation.z = -0.38;
        headPivot.rotation.x = 0.16 + sob;
        headPivot.rotation.z = -0.09 + Math.sin(t * 0.9) * 0.04;
      } else if (activeReaction === 'laughing' || activeReaction === 'party') {
        const bob = Math.sin(t * (activeReaction === 'party' ? 7.2 : 11.0));
        leftEye.lowerLid.rotation.x = 0.26;
        rightEye.lowerLid.rotation.x = 0.26;
        leftBrow.position.y = 0.305 + Math.abs(bob) * 0.02;
        rightBrow.position.y = 0.305 + Math.abs(bob) * 0.02;
        headPivot.rotation.x = (activeReaction === 'laughing' ? -0.14 : 0) + bob * 0.12;
        headPivot.rotation.z = bob * 0.12;
        bodyPivot.position.y = 0.02 + Math.abs(bob) * 0.06;
        if (activeReaction === 'party') {
          leftShoulder.rotation.set(-0.7 + bob * 0.35, 0.2, -0.55);
          rightShoulder.rotation.set(-0.7 - bob * 0.35, -0.2, 0.55);
        }
      } else if (activeReaction === 'angry') {
        leftEye.upperLid.rotation.x = -0.46;
        rightEye.upperLid.rotation.x = -0.46;
        leftEye.upperLid.rotation.z = -0.3;
        rightEye.upperLid.rotation.z = 0.3;
        leftBrow.position.y = 0.21;
        rightBrow.position.y = 0.21;
        leftBrow.rotation.z = -0.42;
        rightBrow.rotation.z = 0.42;
        blushMat.opacity = 0.52 + smoothedEnergy * 0.35;
        headPivot.rotation.x = 0.11 + Math.abs(Math.sin(t * 7.5)) * 0.08;
      } else if (activeReaction === 'love') {
        leftEye.irisPivot.scale.setScalar(1.16);
        rightEye.irisPivot.scale.setScalar(1.16);
        blushMat.opacity = 0.72 + Math.sin(t * 2.2) * 0.1;
        headPivot.rotation.z = 0.12 + Math.sin(t * 1.4) * 0.06;
      } else if (activeReaction === 'shocked' || activeReaction === 'scared') {
        const shiver = activeReaction === 'scared' ? Math.sin(t * 26) * 0.032 : 0;
        leftEye.upperLid.rotation.x = -1.08;
        rightEye.upperLid.rotation.x = -1.08;
        leftEye.irisPivot.scale.setScalar(0.72);
        rightEye.irisPivot.scale.setScalar(0.72);
        leftBrow.position.y = 0.34;
        rightBrow.position.y = 0.34;
        leftBrow.rotation.z = activeReaction === 'scared' ? 0.32 : 0.18;
        rightBrow.rotation.z = activeReaction === 'scared' ? -0.32 : -0.18;
        headPivot.rotation.x = activeReaction === 'shocked' ? -0.1 : 0.04;
        headPivot.rotation.z = shiver;
      } else if (activeReaction === 'sleepy') {
        leftEye.upperLid.rotation.x = -0.26 + Math.sin(t * 1.2) * 0.06;
        rightEye.upperLid.rotation.x = -0.26 + Math.sin(t * 1.2) * 0.06;
        headPivot.rotation.x = 0.16 + Math.sin(t * 1.15) * 0.1;
        headPivot.rotation.z = 0.1 + Math.cos(t * 0.8) * 0.05;
      } else if (activeReaction === 'funny') {
        const wiggle = Math.sin(t * 5.2) * 0.028;
        leftBrow.position.y = 0.29 + wiggle;
        rightBrow.position.y = 0.29 - wiggle;
        headPivot.rotation.z = Math.cos(t * 3.1) * 0.1;
        bodyPivot.position.y = 0.02 + Math.abs(Math.sin(t * 3.4)) * 0.04;
      }

      universalVfx.group.visible = true;
      universalVfx.update(activeReaction, t, smoothedEnergy, shockRecoil);
    } else {
      universalVfx.group.visible = false;
      if (angerVein) angerVein.visible = true;

      if (tearDrops.length > 0) {
        tearDrops.forEach((tear) => {
          tear.visible = true;
          const side = tear.userData.side as number;
          const phase = tear.userData.phase as number;
          const progress = ((t * (0.75 + smoothedEnergy * 0.45) + phase) % (Math.PI * 2)) / (Math.PI * 2);
          const startY = 0.01;
          const dropY = startY - progress * 0.48;
          const outX = side * (0.21 + progress * 0.08);
          const frontZ = 0.57 - Math.pow(progress - 0.35, 2) * 0.14;
          tear.position.set(outX, dropY, frontZ);
          const s = Math.sin(progress * Math.PI);
          tear.scale.set(0.65 * s, 1.35 * s, 0.65 * s);
        });
      }

      if (steamPuffs.length > 0) {
        steamPuffs.forEach((puff) => {
          puff.visible = true;
          const side = puff.userData.side as number;
          const phase = puff.userData.phase as number;
          const speed = 1.15 + smoothedEnergy * 1.4;
          const progress = ((t * speed + phase) % (Math.PI * 2)) / (Math.PI * 2);
          puff.position.set(
            side * (0.62 + progress * 0.28),
            0.12 + progress * 0.62,
            -0.04 + Math.sin(progress * 6) * 0.04
          );
          const s = (0.4 + progress * 1.1) * (0.55 + smoothedEnergy * 0.65);
          puff.scale.setScalar(s);
          const mat = puff.material as THREE.MeshStandardMaterial;
          mat.opacity = Math.sin(progress * Math.PI) * (0.35 + smoothedEnergy * 0.55);
        });
      }

      if (floatingHearts.length > 0) {
        floatingHearts.forEach((heart) => {
          heart.visible = true;
          const angle = (heart.userData.angleOffset as number) + t * (heart.userData.speed as number);
          const r = heart.userData.radius as number;
          const bob = ((t * 0.35 + (heart.userData.angleOffset as number)) % 1.0) * 0.85;
          heart.position.set(
            Math.cos(angle) * r,
            -0.1 + bob,
            Math.sin(angle) * 0.35 - 0.1
          );
          heart.rotation.y = Math.sin(t * 2 + angle) * 0.4;
          const pulse =
            (0.65 + Math.sin(t * 4 + angle) * 0.15 + smoothedEnergy * 0.22) *
            Math.sin((bob / 0.85) * Math.PI);
          heart.scale.setScalar(Math.max(0.01, pulse));
        });
      }

      if (shockBolts.length > 0) {
        const boltPositions: Array<[number, number, number, number]> = [
          [-0.74, 0.45, 0.06, 0.55],
          [0.74, 0.45, 0.06, -0.55],
          [-0.58, 0.72, 0.0, 0.32],
          [0.58, 0.72, 0.0, -0.32],
        ];
        shockBolts.forEach((bolt, i) => {
          bolt.visible = true;
          const [bx, by, bz, rz] = boltPositions[i];
          const pop = 0.55 + shockRecoil * 0.75 + Math.abs(Math.sin(t * 6 + i * 1.4)) * 0.3;
          bolt.position.set(bx * (0.95 + shockRecoil * 0.14), by + shockRecoil * 0.1, bz);
          bolt.rotation.z = rz + Math.sin(t * 14 + i) * 0.08;
          bolt.scale.setScalar(pop);
        });
      }
    }

    // 8. Layer Full-Body Action & Locomotion Kinematics (Stand, Sit, Sit & Rise, Walk, Run, Dance, Wave, Jump)
    // + Speech Syllable Micro-Accents so the whole character speaks & moves naturally!
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });
    const hasCustomMotion = Boolean(state.customPoseOverride);
    const sm = updateNaturalSpeechMotion(speechMotion, {
      timeSec: t,
      dt,
      isSpeaking,
      energy: smoothedEnergy,
      onsetStrength: state.onsetStrength ?? 0,
      reaction: activeReaction ?? defaultHumanReaction,
      action: activeAction,
      intensity: state.talkingMotionIntensity,
      personality:
        archetype === 'girl' || archetype === 'love'
          ? 'graceful'
          : archetype === 'grandpa' || archetype === 'grandma'
            ? 'calm'
            : 'lively',
      hasCustomMotion,
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      seedOffset: 11.4,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });
    if (hasCustomMotion) {
      bodyPivot.position.y = BASE_BODY_Y + ap.bodyY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(ap.bodyRotX, ap.bodyRotY, ap.bodyRotZ);
    } else {
      const bodyDeltaY = bodyPivot.position.y - 0.02;
      bodyPivot.position.y = BASE_BODY_Y + bodyDeltaY + ap.bodyY + sm.bodyBounceY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.x += ap.bodyRotX + sm.bodyLeanX;
      bodyPivot.rotation.y = ap.bodyRotY + sm.bodyTwistY;
      bodyPivot.rotation.z += ap.bodyRotZ + sm.bodySwayZ;
    }

    // Articulated legs & knees
    leftLeg.hipPivot.rotation.x = ap.leftHipX + sm.leftHipAddX;
    rightLeg.hipPivot.rotation.x = ap.rightHipX + sm.rightHipAddX;
    leftLeg.hipPivot.rotation.z = sm.leftHipAddZ;
    rightLeg.hipPivot.rotation.z = sm.rightHipAddZ;
    leftLeg.kneePivot.rotation.x = ap.leftKneeX + sm.leftKneeAddX;
    rightLeg.kneePivot.rotation.x = ap.rightKneeX + sm.rightKneeAddX;

    // Smoothly blend action arm choreography (walk swing, wave, dance, jump) with natural talking gestures
    if (ap.armOverrideBlend > 0.01) {
      const b = ap.armOverrideBlend;
      leftShoulder.rotation.x = THREE.MathUtils.lerp(leftShoulder.rotation.x, ap.leftArmAddX, b);
      leftShoulder.rotation.z = THREE.MathUtils.lerp(leftShoulder.rotation.z, ap.leftArmAddZ, b);
      rightShoulder.rotation.x = THREE.MathUtils.lerp(rightShoulder.rotation.x, ap.rightArmAddX, b);
      rightShoulder.rotation.z = THREE.MathUtils.lerp(rightShoulder.rotation.z, ap.rightArmAddZ, b);
      leftArm.elbow.rotation.x = THREE.MathUtils.lerp(leftArm.elbow.rotation.x, ap.leftElbowAddX, b);
      rightArm.elbow.rotation.x = THREE.MathUtils.lerp(rightArm.elbow.rotation.x, ap.rightElbowAddX, b);
    } else {
      leftShoulder.rotation.x += ap.leftArmAddX + sm.leftShoulderAddX;
      leftShoulder.rotation.y += sm.leftShoulderAddY;
      leftShoulder.rotation.z += sm.leftShoulderAddZ;
      leftArm.elbow.rotation.x += sm.leftElbowAddX;
      leftArm.elbow.rotation.z += sm.leftElbowAddZ;
      rightShoulder.rotation.x += ap.rightArmAddX + sm.rightShoulderAddX;
      rightShoulder.rotation.y += sm.rightShoulderAddY;
      rightShoulder.rotation.z += sm.rightShoulderAddZ;
      rightArm.elbow.rotation.x += sm.rightElbowAddX;
      rightArm.elbow.rotation.z += sm.rightElbowAddZ;
    }

    // Speech-driven head nods, gaze, brow asymmetry & eye widen accents
    if (hasCustomMotion) {
      headPivot.rotation.set(
        ap.headAddX + speechAccent * 0.04,
        ap.headAddY + (state.lookAtYaw ?? 0),
        ap.headAddZ
      );
    } else {
      headPivot.rotation.x += ap.headAddX + sm.headPitch + speechAccent * 0.025;
      headPivot.rotation.y += ap.headAddY + sm.headYaw + (state.lookAtYaw ?? 0);
      headPivot.rotation.z += ap.headAddZ + sm.headRoll;
    }
    const eyeClose = Math.max(sm.blinkAmount, sm.eyeDroop * 0.55);
    leftEye.upperLid.rotation.x += eyeClose * 0.48 - sm.eyeWiden * 0.7;
    rightEye.upperLid.rotation.x += eyeClose * 0.48 - sm.eyeWiden * 0.7;
    if (sm.yawnOpen > 0.02 && headMesh.morphTargetInfluences) {
      const jawIdx = headMesh.morphTargetDictionary?.['jawOpen'];
      if (jawIdx !== undefined) {
        headMesh.morphTargetInfluences[jawIdx] = Math.min(
          1,
          Math.max(headMesh.morphTargetInfluences[jawIdx] ?? 0, sm.yawnOpen)
        );
      }
    }
    leftEye.irisPivot.rotation.x -= sm.gazePitch * 0.7;
    leftEye.irisPivot.rotation.y += sm.gazeYaw * 0.7;
    rightEye.irisPivot.rotation.x -= sm.gazePitch * 0.7;
    rightEye.irisPivot.rotation.y += sm.gazeYaw * 0.7;
    leftBrow.position.y += sm.browLift + sm.browAsym * 0.016;
    rightBrow.position.y += sm.browLift - sm.browAsym * 0.016;
    leftBrow.rotation.z += sm.browAsym * 0.36;
    rightBrow.rotation.z += sm.browAsym * 0.36;

    // Update 3D Viral Props (Thug Shades, Crown, Cap, News Mic, Steaming Chai Cup)
    propRig.update(state.prop ?? 'none', t, smoothedEnergy);

    // Smoothly show/scale 3D Studio Stool underneath when sitting or rising!
    stoolProp.visible = ap.stoolScale > 0.02;
    if (stoolProp.visible) {
      stoolProp.scale.setScalar(Math.max(0.01, ap.stoolScale));
    }
  }

  function dispose() {
    mixer.stopAllAction();
    propRig.dispose();
    disposables.forEach((d) => {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resources
      }
    });
  }

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update,
    dispose,
  };
}
