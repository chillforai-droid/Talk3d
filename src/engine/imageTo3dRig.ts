import * as THREE from 'three';
import type {
  ActionType,
  CharacterConfig,
  CustomBeardStyle,
  CustomFaceShape,
  CustomHairPreset,
  CustomHeadwearType,
  CustomOutfitPattern,
  CustomOutfitType,
  CustomRigModel,
  NormalizedBox,
  ReactionType,
} from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { getCustomRigSubjectKind, getRealOutfitPreset, hasCustomSeatFurniture } from '../config/appConfig';
import { getCachedCutoutImage } from './imageTo3dAnalyzer';
import { attachRealOutfit3D } from './outfitBuilder';
import {
  createActionSmoother,
  createStudioStool,
  updateActionPose,
} from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { buildAnimalCharacter } from './animalRig';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';

function createSoftShadowTex(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 8, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(0,0,0,0.48)');
  g.addColorStop(0.58, 'rgba(0,0,0,0.2)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a realistic 512x512 seamless skin-toned portrait texture for the sculpted 3D head.
 * Fills the entire canvas with harmonized skin tone, then softly radial-feathers ONLY the tight
 * bare-face crop onto the front facial window so there are ZERO hard edges, ZERO walls, and ZERO seams.
 */
function paintSeamlessFaceCanvas(
  canvas: HTMLCanvasElement,
  rig: CustomRigModel,
  sourceImg: HTMLImageElement | null,
  useDirectFaceCrop: boolean
): void {
  const size = canvas.width;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const skinHex = rig.palette.skinColor || '#E0AE8E';
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle subsurface warmth across mid-face + soft ambient shadow at neck/jaw perimeter
  const baseShade = ctx.createRadialGradient(
    size * 0.5,
    size * 0.48,
    size * 0.08,
    size * 0.5,
    size * 0.5,
    size * 0.52
  );
  baseShade.addColorStop(0, 'rgba(255, 224, 208, 0.14)');
  baseShade.addColorStop(0.7, 'rgba(255, 195, 175, 0.04)');
  baseShade.addColorStop(1, 'rgba(70, 35, 20, 0.12)');
  ctx.fillStyle = baseShade;
  ctx.fillRect(0, 0, size, size);

  // Soft velvet skin micro-grain
  for (let i = 0; i < 900; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(60,30,18,0.025)';
    ctx.fillRect(x, y, 2, 2);
  }

  if (!sourceImg || !sourceImg.complete || sourceImg.naturalWidth === 0) {
    return;
  }

  // Offscreen masked face oval so the user's actual eyes/nose/mouth blend seamlessly into 3D skin
  const ovalW = Math.round(size * 0.72);
  const ovalH = Math.round(size * 0.82);
  const off = document.createElement('canvas');
  off.width = ovalW;
  off.height = ovalH;
  const oCtx = off.getContext('2d');
  if (!oCtx) return;

  const iw = sourceImg.naturalWidth;
  const ih = sourceImg.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = iw;
  let sh = ih;

  if (!useDirectFaceCrop) {
    const box: NormalizedBox = rig.headBox;
    sx = Math.max(0, Math.floor(box.x * iw));
    sy = Math.max(0, Math.floor(box.y * ih));
    sw = Math.max(12, Math.min(iw - sx, Math.floor(box.w * iw)));
    sh = Math.max(12, Math.min(ih - sy, Math.floor(box.h * ih)));
  }

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, ovalW, ovalH);

  // Smooth elliptical alpha feather blended cleanly around the bare face
  oCtx.globalCompositeOperation = 'destination-in';
  const maskGrad = oCtx.createRadialGradient(
    ovalW * 0.5,
    ovalH * 0.48,
    ovalW * 0.28,
    ovalW * 0.5,
    ovalH * 0.5,
    ovalW * 0.5
  );
  maskGrad.addColorStop(0, 'rgba(0,0,0,1)');
  maskGrad.addColorStop(0.68, 'rgba(0,0,0,0.98)');
  maskGrad.addColorStop(0.88, 'rgba(0,0,0,0.56)');
  maskGrad.addColorStop(1, 'rgba(0,0,0,0)');
  oCtx.fillStyle = maskGrad;
  oCtx.fillRect(0, 0, ovalW, ovalH);

  // Align the photo's detected eyeY & mouthSplitY vertically onto the sculpted 3D head UV map
  // Head geometry places eyes around v≈0.64 (top-down canvas y≈0.36) and mouth around v≈0.34 (y≈0.66)
  const targetEyeCanvasY = size * 0.36;
  const targetMouthCanvasY = size * 0.66;
  const srcEyeNorm = THREE.MathUtils.clamp(rig.eyeY ?? 0.42, 0.25, 0.56);
  const srcMouthNorm = THREE.MathUtils.clamp(rig.mouthSplitY ?? 0.72, 0.56, 0.86);
  const srcSpan = Math.max(0.18, srcMouthNorm - srcEyeNorm);
  const scaleY = THREE.MathUtils.clamp((targetMouthCanvasY - targetEyeCanvasY) / (srcSpan * ovalH), 0.78, 1.28);
  const drawH = Math.round(ovalH * scaleY);
  const drawW = Math.round(ovalW * THREE.MathUtils.lerp(1.0, scaleY, 0.55));
  const destX = Math.round((size - drawW) * 0.5);
  const destY = Math.round(targetEyeCanvasY - srcEyeNorm * drawH);
  ctx.drawImage(off, destX, destY, drawW, drawH);
}

function createSeamlessFaceTexture(
  rig: CustomRigModel,
  sourceImg: HTMLImageElement | null,
  useDirectFaceCrop: boolean
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  paintSeamlessFaceCanvas(canvas, rig, sourceImg, useDirectFaceCrop);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 512x512 procedural PBR skin shader texture for 3D Sculpted Likeness mode:
 * - Natural warm skin tone + subtle cheek blush + soft orbital/nose-bridge contour shading
 * - Optional feathered lower-jaw beard stubble/5-o'clock-shadow gradient
 * - Zero pasted flat photo cutouts!
 */
function isFemaleRig(rig: CustomRigModel): boolean {
  if (rig.species === 'animal') return false;
  if (rig.traits.gender === 'female') return true;
  if (rig.traits.gender === 'male') return false;
  const p = rig.traits.hairPreset;
  return (
    p === 'long_wavy' ||
    p === 'long_straight' ||
    p === 'bob' ||
    p === 'bun' ||
    p === 'ponytail' ||
    rig.traits.hairStyle === 'long' ||
    rig.traits.hairStyle === 'bun' ||
    rig.traits.outfitType === 'dress'
  );
}

function createSculptedSkinTexture(rig: CustomRigModel): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const isFemale = isFemaleRig(rig);
  const skinHex = rig.palette.skinColor || '#E0AE8E';
  const cheekHex = rig.palette.cheekColor || '#FB7185';
  const beardHex = rig.palette.beardColor || rig.palette.hairColor || '#1E293B';
  const rawBeardStyle: CustomBeardStyle =
    rig.traits.beardStyle ?? (rig.traits.hasBeard ? 'short_beard' : 'none');
  const beardStyle: CustomBeardStyle = isFemale && !rig.traits.hasBeard ? 'none' : rawBeardStyle;

  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle subsurface mid-face glow + temple depth
  const faceGlow = ctx.createRadialGradient(
    size * 0.5,
    size * 0.44,
    size * 0.06,
    size * 0.5,
    size * 0.5,
    size * 0.5
  );
  faceGlow.addColorStop(0, 'rgba(255, 226, 210, 0.16)');
  faceGlow.addColorStop(0.62, 'rgba(255, 198, 178, 0.04)');
  faceGlow.addColorStop(1, 'rgba(55, 28, 18, 0.12)');
  ctx.fillStyle = faceGlow;
  ctx.fillRect(0, 0, size, size);

  // Rosy cheek warmth on front UV hemisphere (left/right cheeks at y ~ 0.56)
  for (const cx of [size * 0.34, size * 0.66]) {
    const blush = ctx.createRadialGradient(cx, size * 0.57, 4, cx, size * 0.57, size * 0.11);
    blush.addColorStop(0, cheekHex);
    blush.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.save();
    ctx.globalAlpha = isFemale ? 0.2 : 0.13;
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.arc(cx, size * 0.57, size * 0.11, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Soft orbital eye-socket & under-nose depth tint
  for (const ex of [size * 0.38, size * 0.62]) {
    const orb = ctx.createRadialGradient(ex, size * 0.4, 3, ex, size * 0.4, size * 0.09);
    orb.addColorStop(0, 'rgba(70, 35, 25, 0.11)');
    orb.addColorStop(1, 'rgba(70, 35, 25, 0)');
    ctx.fillStyle = orb;
    ctx.beginPath();
    ctx.arc(ex, size * 0.4, size * 0.09, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge highlight
  const noseHi = ctx.createLinearGradient(size * 0.5, size * 0.36, size * 0.5, size * 0.58);
  noseHi.addColorStop(0, 'rgba(255,245,238,0)');
  noseHi.addColorStop(0.5, 'rgba(255,245,238,0.12)');
  noseHi.addColorStop(1, 'rgba(255,245,238,0)');
  ctx.fillStyle = noseHi;
  ctx.fillRect(size * 0.47, size * 0.36, size * 0.06, size * 0.22);

  // Feathered beard stubble shadow along lower jaw & chin when beard/stubble is present
  if (beardStyle !== 'none') {
    const stubbleAlpha = beardStyle === 'stubble' ? 0.32 : beardStyle === 'goatee' ? 0.24 : 0.42;
    const jawGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.78,
      size * 0.04,
      size * 0.5,
      size * 0.76,
      size * 0.24
    );
    jawGrad.addColorStop(0, beardHex);
    jawGrad.addColorStop(0.7, beardHex);
    jawGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = stubbleAlpha;
    ctx.fillStyle = jawGrad;
    ctx.beginPath();
    ctx.ellipse(
      size * 0.5,
      size * 0.77,
      beardStyle === 'goatee' ? size * 0.14 : size * 0.26,
      size * 0.17,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  // Subtle skin micro-grain
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.02)' : 'rgba(60,30,18,0.02)';
    ctx.fillRect((i * 73) % size, (i * 137) % size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a 512x512 procedural woven garment texture matching the uploaded image's
 * clothing palette, stripes, plaid, denim, or color-blocking with realistic cloth folds & seams.
 */
function createTailoredGarmentTexture(
  primaryHex: string,
  secondaryHex: string,
  pattern: CustomOutfitPattern,
  outfitType: CustomOutfitType
): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  if (pattern === 'horizontal_stripes') {
    const bandH = 32;
    ctx.fillStyle = secondaryHex;
    for (let y = 12; y < size; y += bandH * 2) {
      ctx.fillRect(0, y, size, bandH * 0.85);
    }
  } else if (pattern === 'vertical_stripes') {
    const bandW = 28;
    ctx.fillStyle = secondaryHex;
    for (let x = 0; x < size; x += bandW * 2) {
      ctx.fillRect(x, 0, bandW * 0.72, size);
    }
  } else if (pattern === 'plaid') {
    ctx.fillStyle = secondaryHex;
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < size; i += 64) {
      ctx.fillRect(0, i, size, 18);
      ctx.fillRect(i, 0, 18, size);
    }
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = '#0F172A';
    for (let i = 32; i < size; i += 64) {
      ctx.fillRect(0, i, size, 8);
      ctx.fillRect(i, 0, 8, size);
    }
    ctx.globalAlpha = 1;
  } else if (pattern === 'colorblock') {
    ctx.fillStyle = secondaryHex;
    ctx.fillRect(0, 0, size, size * 0.34);
  } else if (pattern === 'denim') {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.5;
    for (let i = -size; i < size * 2; i += 5) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
  }

  // Subtle fabric weave grain
  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.03)';
    ctx.fillRect(x, 0, 1, size);
  }

  // Soft chest/waist shading + subtle vertical garment seam lines
  const shadeGrad = ctx.createLinearGradient(0, 0, 0, size);
  shadeGrad.addColorStop(0, 'rgba(255,255,255,0.08)');
  shadeGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
  shadeGrad.addColorStop(1, 'rgba(0,0,0,0.18)');
  ctx.fillStyle = shadeGrad;
  ctx.fillRect(0, 0, size, size);

  if (outfitType === 'jacket' || outfitType === 'shirt' || outfitType === 'suit') {
    // Clean center placket seam at front chest (u=0 or u=1 on LatheGeometry front)
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(0, 0, 6, size);
    ctx.fillRect(size - 6, 0, 6, size);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createDenimPantsTexture(pantsHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = pantsHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect((i * 47) % size, (i * 89) % size, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

function createIrisTexture(eyeHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, '#05070B');
  grad.addColorStop(0.32, '#090D16');
  grad.addColorStop(0.38, eyeHex);
  grad.addColorStop(0.84, eyeHex);
  grad.addColorStop(0.95, '#0F172A');
  grad.addColorStop(1, '#05070B');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(15,23,42,0.24)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a proportional, sculpted, water-tight 3D humanoid head geometry tailored to the
 * person's detected faceShape & jawSquareness:
 * - Anatomically balanced scale (0.385 base radius so it never looks like an oversized balloon)
 * - Recessed orbital eye sockets beneath a sculpted brow ridge
 * - Sculpted cheekbones, tapered or square jawline, rounded chin prominence
 * - Articulated jawOpen / mouthWide / mouthPucker / cheekPuff morph targets
 */
function createSculptedHeadGeometry(
  mouthSplitNorm: number,
  isPhotoMode: boolean,
  faceShape: CustomFaceShape = 'oval',
  jawSquareness = 0.35,
  isFemale = false
): { geometry: THREE.BufferGeometry; splitLocalY: number; noseZ: number } {
  const R = 0.385;
  const geo = new THREE.SphereGeometry(R, 48, 36);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;

  const splitLocalY = THREE.MathUtils.lerp(
    -0.06,
    -0.19,
    THREE.MathUtils.clamp(mouthSplitNorm, 0.5, 0.86)
  );
  const basePositions = new Float32Array(pos.array.length);
  let maxFrontZ = R * 0.92;

  const baseWidthMul =
    faceShape === 'round'
      ? 0.94
      : faceShape === 'long'
        ? 0.82
        : faceShape === 'square'
          ? 0.9
          : 0.86;
  const widthMul = baseWidthMul * (isFemale ? 0.955 : 1.0);
  const heightMul =
    faceShape === 'long'
      ? 1.13
      : faceShape === 'round'
        ? 1.02
        : 1.08;
  const effectiveSquareness = isFemale ? Math.min(jawSquareness, 0.25) : jawSquareness;
  const jawTaperStrength =
    faceShape === 'square' && !isFemale
      ? THREE.MathUtils.lerp(0.14, 0.08, effectiveSquareness)
      : faceShape === 'heart' || isFemale
        ? Math.max(0.32, THREE.MathUtils.lerp(0.34, 0.22, effectiveSquareness))
        : THREE.MathUtils.lerp(0.28, 0.14, effectiveSquareness);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / R; // -1..1
    const nx = x / R;

    x *= widthMul;
    y *= heightMul;
    z *= 0.93;

    // Taper lower jaw / chin while preserving square mandibular corners if jawSquareness is high
    if (ny < -0.18) {
      const jawT = (-ny - 0.18) / 0.82;
      const cornerKeep =
        !isFemale && effectiveSquareness > 0.45 && ny > -0.68 && Math.abs(nx) > 0.35
          ? (effectiveSquareness - 0.45) * 0.18
          : 0;
      x *= 1 - jawT * jawTaperStrength + cornerKeep;
      y -= jawT * 0.024;
      if (z > 0) z *= 1 - jawT * 0.09;
    }

    // Cheekbone & front facial relief
    if (z > 0.08) {
      const frontWeight = THREE.MathUtils.smoothstep(z, 0.08, R * 0.9);

      // Subtle cheekbone contour
      if (ny > -0.14 && ny < 0.22 && Math.abs(nx) > 0.28) {
        const cheekBand = Math.sin(THREE.MathUtils.clamp((ny + 0.14) / 0.36, 0, 1) * Math.PI);
        z += frontWeight * cheekBand * (isFemale ? 0.019 : 0.015);
      }

      // Recessed orbital eye sockets (for natural 3D eyelid & eyeball depth)
      if (!isPhotoMode) {
        for (const side of [-1, 1]) {
          const ex = side * 0.125;
          const ey = 0.075;
          const dEye = Math.hypot((x - ex) / 0.09, (y - ey) / 0.068);
          if (dEye < 1) {
            const socketDepth = Math.cos(dEye * Math.PI * 0.5);
            z -= socketDepth * (isFemale ? 0.017 : 0.022) * frontWeight;
          }
        }
      }

      // Sculpted brow ridge above eyes (softer on feminine faces)
      if (ny > 0.22 && ny < 0.4 && Math.abs(x) < 0.22) {
        const browW = Math.sin(((ny - 0.22) / 0.18) * Math.PI);
        z += browW * (isFemale ? 0.005 : 0.014) * frontWeight;
      }

      // Subtle chin prominence
      if (ny < -0.52 && ny > -0.92 && Math.abs(x) < 0.13) {
        const chinW = Math.sin(THREE.MathUtils.clamp((-ny - 0.52) / 0.4, 0, 1) * Math.PI);
        const chinX = 1 - Math.abs(x) / 0.13;
        z += chinW * chinX * 0.018 * frontWeight;
      }

      // Mild nose-bridge mesh base (paired with full 3D nose mesh in stylized mode)
      if (isPhotoMode) {
        const noseX = Math.max(0, 1 - Math.abs(x) / 0.075);
        const noseY =
          ny > -0.14 && ny < 0.18
            ? Math.sin(THREE.MathUtils.clamp((ny + 0.14) / 0.32, 0, 1) * Math.PI)
            : 0;
        z += noseX * noseY * 0.03 * frontWeight;
      }
    }

    if (z > maxFrontZ) maxFrontZ = z;
    pos.setXYZ(i, x, y, z);
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;

    if (z > 0.015) {
      const theta = Math.atan2(x, z);
      const u = THREE.MathUtils.clamp(0.5 + theta / 1.65, 0.02, 0.98);
      const v = THREE.MathUtils.clamp((y + R * 0.95) / (R * 1.92), 0.02, 0.98);
      uvAttr.setXY(i, u, v);
    } else {
      uvAttr.setXY(i, x >= 0 ? 0.98 : 0.02, 0.5);
    }
  }

  uvAttr.needsUpdate = true;
  geo.computeVertexNormals();

  // Morph targets anchored precisely around splitLocalY
  const jawArr = new Float32Array(basePositions.length);
  const wideArr = new Float32Array(basePositions.length);
  const puckerArr = new Float32Array(basePositions.length);
  const puffArr = new Float32Array(basePositions.length);

  for (let i = 0; i < pos.count; i++) {
    const x = basePositions[i * 3];
    const y = basePositions[i * 3 + 1];
    const z = basePositions[i * 3 + 2];

    const belowMouth = THREE.MathUtils.smoothstep(splitLocalY + 0.018 - y, 0.0, 0.21);
    const frontMask = THREE.MathUtils.smoothstep(z, 0.03, 0.28);
    const lowerJawMask = belowMouth * frontMask;

    jawArr[i * 3] = x * (1 - lowerJawMask * 0.05);
    jawArr[i * 3 + 1] = y - lowerJawMask * 0.072;
    jawArr[i * 3 + 2] = z - lowerJawMask * 0.018;

    const mouthZone =
      Math.exp(-Math.pow((y - splitLocalY) * 7.5, 2)) *
      THREE.MathUtils.smoothstep(z, 0.12, 0.32);
    wideArr[i * 3] = x * (1 + mouthZone * 0.085);
    wideArr[i * 3 + 1] = y + mouthZone * 0.02;
    wideArr[i * 3 + 2] = z;

    puckerArr[i * 3] = x * (1 - mouthZone * 0.085);
    puckerArr[i * 3 + 1] = y;
    puckerArr[i * 3 + 2] = z + mouthZone * 0.036;

    const cheekMask =
      Math.exp(-Math.pow((y + 0.05) * 5.8, 2)) * THREE.MathUtils.smoothstep(z, 0.06, 0.3);
    puffArr[i * 3] = x * (1 + cheekMask * 0.1);
    puffArr[i * 3 + 1] = y;
    puffArr[i * 3 + 2] = z + cheekMask * 0.04;
  }

  geo.morphAttributes.position = [
    new THREE.BufferAttribute(jawArr, 3),
    new THREE.BufferAttribute(wideArr, 3),
    new THREE.BufferAttribute(puckerArr, 3),
    new THREE.BufferAttribute(puffArr, 3),
  ];

  return { geometry: geo, splitLocalY, noseZ: maxFrontZ };
}

/**
 * Builds sculpted 3D Headwear (Cap, Beanie, Hat, Helmet, Crown, Hood) fitted snugly on 0.385 head
 */
function buildHeadwearRig(
  headPivot: THREE.Group,
  headwear: CustomHeadwearType,
  colorHex: string,
  accentHex: string,
  track: <T extends { dispose: () => void }>(item: T) => T
): void {
  if (headwear === 'none') return;

  const capMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(colorHex),
      roughness: 0.72,
      metalness: 0.04,
      sheen: 0.3,
    })
  );
  const trimMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      roughness: 0.42,
      metalness: 0.18,
    })
  );

  if (headwear === 'cap') {
    const capGroup = new THREE.Group();
    capGroup.position.set(0, 0.09, -0.01);
    capGroup.rotation.x = -0.14;
    headPivot.add(capGroup);

    const crown = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.382, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.48)),
      capMat
    );
    crown.scale.set(0.91, 0.96, 0.99);
    capGroup.add(crown);

    const btn = new THREE.Mesh(track(new THREE.SphereGeometry(0.026, 10, 8)), trimMat);
    btn.position.set(0, 0.37, 0);
    capGroup.add(btn);

    const brimShape = new THREE.Shape();
    brimShape.absarc(0, 0, 0.35, Math.PI * 0.12, Math.PI * 0.88, false);
    brimShape.absarc(0, 0.065, 0.285, Math.PI * 0.88, Math.PI * 0.12, true);
    const brimGeo = track(
      new THREE.ExtrudeGeometry(brimShape, {
        depth: 0.024,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      })
    );
    const brim = new THREE.Mesh(brimGeo, capMat);
    brim.rotation.x = Math.PI / 2 + 0.12;
    brim.rotation.z = Math.PI;
    brim.position.set(0, 0.025, 0.21);
    brim.scale.set(1.0, 1.12, 1.0);
    capGroup.add(brim);
  } else if (headwear === 'beanie') {
    const beanie = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.388, 26, 16, 0, Math.PI * 2, 0, Math.PI * 0.54)),
      capMat
    );
    beanie.position.set(0, 0.1, -0.01);
    beanie.scale.set(0.91, 1.04, 0.97);
    headPivot.add(beanie);

    const cuff = new THREE.Mesh(track(new THREE.TorusGeometry(0.352, 0.055, 12, 28)), capMat);
    cuff.rotation.x = Math.PI / 2 - 0.12;
    cuff.position.set(0, 0.14, -0.01);
    cuff.scale.set(0.92, 1.0, 1.0);
    headPivot.add(cuff);
  } else if (headwear === 'hat') {
    const brim = new THREE.Mesh(track(new THREE.CylinderGeometry(0.56, 0.6, 0.028, 32)), capMat);
    brim.position.set(0, 0.24, -0.01);
    brim.rotation.x = -0.08;
    const crown = new THREE.Mesh(track(new THREE.CylinderGeometry(0.32, 0.36, 0.25, 28)), capMat);
    crown.position.set(0, 0.37, -0.02);
    crown.rotation.x = -0.08;
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.365, 0.368, 0.048, 28)), trimMat);
    band.position.set(0, 0.27, -0.015);
    band.rotation.x = -0.08;
    headPivot.add(brim, crown, band);
  } else if (headwear === 'crown') {
    const crownMat = track(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.22, metalness: 0.85 })
    );
    const band = new THREE.Mesh(track(new THREE.CylinderGeometry(0.27, 0.25, 0.1, 24)), crownMat);
    band.position.set(0, 0.4, 0);
    headPivot.add(band);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.048, 0.12, 6)), crownMat);
      spike.position.set(Math.sin(a) * 0.245, 0.49, Math.cos(a) * 0.245);
      headPivot.add(spike);
    }
  } else if (headwear === 'helmet') {
    const helm = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.41, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.58)),
      capMat
    );
    helm.position.set(0, 0.07, -0.02);
    helm.scale.set(0.94, 1.0, 1.02);
    headPivot.add(helm);
  } else if (headwear === 'hood') {
    const hoodMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colorHex),
        roughness: 0.78,
        metalness: 0.04,
        sheen: 0.28,
        side: THREE.DoubleSide,
      })
    );
    const cowl = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.43, 28, 20, Math.PI * 0.22, Math.PI * 1.56, 0, Math.PI * 0.76)),
      hoodMat
    );
    cowl.rotation.y = Math.PI * 0.5;
    cowl.position.set(0, 0.04, -0.03);
    cowl.scale.set(1.02, 1.08, 0.96);
    headPivot.add(cowl);
  }
}

/**
 * Builds rich multi-layered 3D Hairstyles matching the detected hairPreset & hairColor:
 * includes hairline sweep/parted bangs, tapered side fades, curls, bun, ponytail, or shoulder locks.
 */
function buildStyledHairRig(
  headPivot: THREE.Group,
  hairPreset: CustomHairPreset,
  hairMat: THREE.MeshPhysicalMaterial,
  track: <T extends { dispose: () => void }>(item: T) => T
): void {
  if (hairPreset === 'bald') return;

  // Base cranial hair cap fitted cleanly to 0.385 head sphere (no oversized gap!)
  const crownCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.388, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    hairMat
  );
  crownCap.scale.set(0.89, 1.07, 0.96);
  crownCap.position.set(0, 0.055, -0.04);
  crownCap.rotation.x = -0.34;
  headPivot.add(crownCap);

  // Tapered temple/sideburn locks framing ears cleanly
  for (const side of [-1, 1]) {
    const temple = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 12, 10)), hairMat);
    temple.scale.set(0.52, 1.35, 1.0);
    temple.position.set(side * 0.295, 0.1, -0.045);
    headPivot.add(temple);
  }

  if (hairPreset === 'short_side_part') {
    // Swept side-parted front lock across upper forehead
    const mainSweep = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.078, 0.26, 8, 14)), hairMat);
    mainSweep.position.set(0.04, 0.31, 0.155);
    mainSweep.rotation.set(0.26, 0.18, Math.PI / 2 - 0.18);
    mainSweep.scale.set(1.0, 1.0, 0.65);
    headPivot.add(mainSweep);

    const sideCrest = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.062, 0.16, 8, 12)), hairMat);
    sideCrest.position.set(-0.14, 0.295, 0.13);
    sideCrest.rotation.set(0.22, -0.24, Math.PI / 2 + 0.28);
    sideCrest.scale.set(1.0, 1.0, 0.65);
    headPivot.add(sideCrest);
  } else if (hairPreset === 'quiff') {
    // Voluminous swept-up pompadour / quiff wave
    const wave = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.105, 0.21, 8, 14)), hairMat);
    wave.position.set(0.01, 0.37, 0.13);
    wave.rotation.set(0.42, 0.08, Math.PI / 2 - 0.12);
    wave.scale.set(1.05, 1.0, 0.85);
    headPivot.add(wave);

    const peak = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 14, 12)), hairMat);
    peak.position.set(-0.04, 0.42, 0.06);
    peak.scale.set(1.25, 0.72, 1.15);
    headPivot.add(peak);
  } else if (hairPreset === 'curly') {
    const curlCoords: Array<[number, number, number, number]> = [
      [0, 0.37, 0.15, 0.092],
      [-0.14, 0.34, 0.13, 0.085],
      [0.14, 0.34, 0.13, 0.085],
      [-0.24, 0.25, 0.08, 0.078],
      [0.24, 0.25, 0.08, 0.078],
      [0, 0.44, 0.02, 0.1],
      [-0.15, 0.41, -0.02, 0.092],
      [0.15, 0.41, -0.02, 0.092],
    ];
    curlCoords.forEach(([cx, cy, cz, cr]) => {
      const puff = new THREE.Mesh(track(new THREE.SphereGeometry(cr, 12, 10)), hairMat);
      puff.position.set(cx, cy, cz);
      headPivot.add(puff);
    });
  } else if (hairPreset === 'bun') {
    // Soft center-parted front hairline strands + sculpted high crown bun
    for (const side of [-1, 1]) {
      const strand = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.056, 0.22, 8, 12)), hairMat);
      strand.position.set(side * 0.145, 0.285, 0.165);
      strand.rotation.set(0.28, side * 0.36, side * -0.58);
      strand.scale.set(0.95, 1.0, 0.62);
      headPivot.add(strand);
    }
    const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.155, 18, 14)), hairMat);
    bun.position.set(0, 0.43, -0.14);
    bun.scale.set(1.06, 0.92, 0.98);
    headPivot.add(bun);
  } else if (hairPreset === 'ponytail') {
    for (const side of [-1, 1]) {
      const bang = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.058, 0.21, 8, 12)), hairMat);
      bang.position.set(side * 0.14, 0.28, 0.165);
      bang.rotation.set(0.25, side * 0.34, side * -0.55);
      bang.scale.set(0.95, 1.0, 0.62);
      headPivot.add(bang);
    }
    const tail = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.095, 0.36, 8, 12)), hairMat);
    tail.position.set(0, 0.12, -0.39);
    tail.rotation.x = 0.24;
    headPivot.add(tail);
  } else if (hairPreset === 'bob' || hairPreset === 'long_straight' || hairPreset === 'long_wavy') {
    const isBob = hairPreset === 'bob';
    const isWavy = hairPreset === 'long_wavy';
    // Front parted face-framing curtain bangs
    for (const side of [-1, 1]) {
      const curtain = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.068, 0.25, 8, 12)), hairMat);
      curtain.position.set(side * 0.175, 0.245, 0.155);
      curtain.rotation.set(0.22, side * 0.4, side * -0.45);
      curtain.scale.set(0.92, 1.0, 0.65);
      headPivot.add(curtain);

      // Lush shoulder-draping side & rear locks framing the jaw and collarbones
      const lock = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(isBob ? 0.09 : 0.105, isBob ? 0.24 : 0.46, 8, 12)),
        hairMat
      );
      lock.position.set(side * 0.295, isBob ? -0.06 : -0.19, -0.08);
      lock.rotation.z = side * 0.1;
      headPivot.add(lock);

      if (isWavy) {
        const waveCurl = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 12, 10)), hairMat);
        waveCurl.position.set(side * 0.31, -0.34, -0.03);
        waveCurl.scale.set(0.9, 1.15, 0.85);
        headPivot.add(waveCurl);
      }
    }
    // Full sculpted back hair curtain drape
    const backDrape = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.24, isBob ? 0.22 : 0.42, 10, 14)),
      hairMat
    );
    backDrape.position.set(0, isBob ? -0.05 : -0.18, -0.195);
    backDrape.scale.set(1.24, 1.0, 0.56);
    headPivot.add(backDrape);
  }
}

/**
 * Builds a thick, grounded, expressive 2.5D/3D Talking Cutout Character directly from
 * any uploaded non-human image (objects, cars, toys, food, cartoons, logos, or exact animal photos).
 * Preserves the exact uploaded appearance — NEVER turns non-humans into humans!
 */
function buildCutout3DRig(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const rig: CustomRigModel = config.customRig!;
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  root.name = `Cutout3D_${config.id}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.04, 0);
  root.add(bodyPivot);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.96, 0.02);
  bodyPivot.add(headPivot);

  const shadowTex = track(createSoftShadowTex());
  const shadowMesh = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.5, 1.5)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    )
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.01;
  root.add(shadowMesh);

  const srcUrl = rig.cutoutImageDataUrl || rig.originalImageDataUrl;
  const cachedImg = getCachedCutoutImage(srcUrl);

  const planeCanvas = document.createElement('canvas');
  planeCanvas.width = 512;
  planeCanvas.height = 512;
  const pCtx = planeCanvas.getContext('2d')!;

  const drawCutoutToCanvas = (img: HTMLImageElement | null): { w: number; h: number } => {
    pCtx.clearRect(0, 0, 512, 512);
    if (!img || !img.complete || img.naturalWidth === 0) {
      return { w: 1.35, h: 1.65 };
    }
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const box = rig.subjectBox || { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
    const sx = Math.max(0, Math.floor(box.x * iw));
    const sy = Math.max(0, Math.floor(box.y * ih));
    const sw = Math.max(24, Math.min(iw - sx, Math.floor(box.w * iw)));
    const sh = Math.max(24, Math.min(ih - sy, Math.floor(box.h * ih)));

    const pad = 18;
    const avail = 512 - pad * 2;
    const scale = Math.min(avail / sw, avail / sh);
    const dw = Math.round(sw * scale);
    const dh = Math.round(sh * scale);
    const dx = Math.round((512 - dw) * 0.5);
    const dy = 512 - pad - dh;
    pCtx.imageSmoothingEnabled = true;
    pCtx.imageSmoothingQuality = 'high';
    pCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);

    const aspect = dw / Math.max(1, dh);
    const worldH = 1.72;
    const worldW = THREE.MathUtils.clamp(worldH * aspect, 0.95, 2.05);
    return { w: worldW, h: worldH };
  };

  const cutoutSize = drawCutoutToCanvas(cachedImg);
  const cutoutTex = track(new THREE.CanvasTexture(planeCanvas));
  cutoutTex.colorSpace = THREE.SRGBColorSpace;
  cutoutTex.anisotropy = 4;
  cutoutTex.needsUpdate = true;

  const frontMat = track(
    new THREE.MeshBasicMaterial({
      map: cutoutTex,
      transparent: true,
      alphaTest: 0.06,
      side: THREE.DoubleSide,
    })
  );
  const depthMat = track(
    new THREE.MeshBasicMaterial({
      map: cutoutTex,
      color: new THREE.Color(0x94a3b8),
      transparent: true,
      opacity: 0.86,
      alphaTest: 0.14,
      side: THREE.DoubleSide,
    })
  );

  const planeGeo = track(new THREE.PlaneGeometry(cutoutSize.w, cutoutSize.h));
  planeGeo.translate(0, cutoutSize.h * 0.5, 0);

  // Subtle beveled depth layers so unsupported creature/object cutouts read with volume instead of flat black cards
  const sliceCount = isSoftwareGl ? 3 : 6;
  for (let i = sliceCount; i >= 1; i--) {
    const slice = new THREE.Mesh(planeGeo, depthMat);
    slice.position.z = -i * 0.015;
    bodyPivot.add(slice);
  }
  const frontMesh = new THREE.Mesh(planeGeo, frontMat);
  frontMesh.castShadow = !isSoftwareGl;
  bodyPivot.add(frontMesh);

  // Expressive talking mouth overlay anchored near the detected headBox / mouthSplitY
  const hb = rig.headBox || { x: 0.35, y: 0.25, w: 0.3, h: 0.3 };
  const sb = rig.subjectBox || { x: 0.05, y: 0.05, w: 0.9, h: 0.9 };
  const relX = ((hb.x + hb.w * 0.5) - (sb.x + sb.w * 0.5)) / Math.max(0.2, sb.w);
  const relY = 1 - ((hb.y + hb.h * (rig.mouthSplitY ?? 0.7)) - sb.y) / Math.max(0.2, sb.h);

  const mouthGroup = new THREE.Group();
  mouthGroup.position.set(
    THREE.MathUtils.clamp(relX * 1.15, -0.45, 0.45),
    THREE.MathUtils.clamp(relY * 1.6 + 0.08, 0.45, 1.48),
    0.025
  );
  bodyPivot.add(mouthGroup);

  const mouthCavity = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.085, 20)),
    track(new THREE.MeshBasicMaterial({ color: 0x3b0a14, transparent: true, opacity: 0.92 }))
  );
  mouthCavity.scale.set(1.25, 0.15, 1);
  mouthGroup.add(mouthCavity);

  const tongue = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.048, 16)),
    track(new THREE.MeshBasicMaterial({ color: 0xfb7185 }))
  );
  tongue.position.set(0, -0.022, 0.004);
  tongue.scale.set(1.1, 0.42, 1);
  mouthGroup.add(tongue);

  const teeth = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.11, 0.024)),
    track(new THREE.MeshBasicMaterial({ color: 0xffffff }))
  );
  teeth.position.set(0, 0.022, 0.005);
  mouthGroup.add(teeth);

  mouthGroup.visible = false;

  if (!cachedImg && srcUrl) {
    const img = new Image();
    img.onload = () => {
      drawCutoutToCanvas(img);
      cutoutTex.needsUpdate = true;
    };
    img.src = srcUrl;
  }

  const reactionVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.2,
    eyeY: 0.08,
    faceZ: 0.28,
    orbitRadius: 0.72,
    veinPos: [0.22, 0.36, 0.24],
  });
  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: null,
    isAnimal: false,
    eyeY: 0.1,
    eyeZ: 0.25,
    crownY: 0.78,
    headScale: 0.95,
  });
  const actionSmoother = createActionSmoother();
  const mixer = new THREE.AnimationMixer(root);
  const headMorphMesh = frontMesh;
  let lastT = 0;

  return {
    root,
    mixer,
    headMorphMesh,
    update: (state: TalkingAnimationState, frameDt?: number) => {
      const t = state.timeSec;
      const dt =
        typeof frameDt === 'number' && frameDt > 0
          ? Math.min(0.08, frameDt)
          : t > lastT
            ? Math.min(0.08, t - lastT)
            : 0.016;
      lastT = t;

      const activeAction = state.action ?? 'stand';
      const activeReaction = state.reaction ?? rig.traits.defaultReaction ?? 'funny';
      const activeProp = state.prop ?? 'none';
      const energy = THREE.MathUtils.clamp(state.energy ?? 0, 0, 1);

      const pose = updateActionPose(actionSmoother, activeAction, t, energy, dt, {
        hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
        backgroundId: state.backgroundId,
        customPoseOverride: state.customPoseOverride,
      });

      const hasCustomMotion = Boolean(state.customPoseOverride);
      const talkBounce = energy * 0.065;
      const breath = Math.sin(t * 2.2) * 0.018;
      if (hasCustomMotion) {
        bodyPivot.position.y = Math.max(-0.08, pose.bodyY);
        bodyPivot.position.z = pose.bodyZ;
        bodyPivot.rotation.set(pose.bodyRotX * 0.7, pose.bodyRotY * 0.75, pose.bodyRotZ * 0.9);
      } else {
        bodyPivot.position.y = Math.max(-0.08, pose.bodyY + talkBounce + breath);
        bodyPivot.position.z = pose.bodyZ;
        bodyPivot.rotation.set(
          pose.bodyRotX * 0.55 + energy * 0.05 * Math.sin(t * 14),
          pose.bodyRotY * 0.65 + Math.sin(t * 0.8) * 0.08,
          pose.bodyRotZ * 0.85 + Math.sin(t * 1.4) * 0.03
        );
      }

      // Dynamic squash-and-stretch lip-sync pulse on the entire 2.5D cutout
      const visemes = state.visemes;
      const openAmt = THREE.MathUtils.clamp(
        Math.max(
          energy * 0.95,
          (visemes?.AA ?? 0) * 1.1 + (visemes?.OH ?? 0) * 0.85 + (visemes?.EE ?? 0) * 0.55
        ),
        0,
        1
      );
      bodyPivot.scale.set(
        1 + openAmt * 0.035 - breath * 0.4,
        1 - openAmt * 0.025 + breath * 0.8,
        1
      );

      mouthGroup.visible = openAmt > 0.06 && state.isSpeaking;
      if (mouthGroup.visible) {
        mouthCavity.scale.set(1.1 + openAmt * 0.35, 0.25 + openAmt * 0.95, 1);
        tongue.visible = openAmt > 0.32;
        teeth.visible = openAmt > 0.22;
      }

      const shockRecoil = activeReaction === 'shocked' ? Math.max(0, state.onsetStrength ?? 0) : 0;
      reactionVfx.update(activeReaction, t, energy, shockRecoil);
      propRig.update(activeProp, t, energy);
    },
    dispose: () => {
      mixer.stopAllAction();
      propRig.dispose();
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

/**
 * Builds a truly realistic, anatomically proportional, solid 360-degree 3D Character Rig
 * directly from an uploaded image (`CustomRigModel`):
 * - Non-human objects / logos / cartoons / unsupported creatures -> thick 2.5D/3D talking cutout rig
 * - Animals matching our 12 3D rigs -> authentic `buildAnimalCharacter(...)` tinted to the photo
 * - Humans -> proportional 3D male/female rig with UV-aligned photo face & layered real 3D outfits
 */
export function buildImageTo3dRig(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const rig: CustomRigModel = config.customRig!;
  const subjectKind = getCustomRigSubjectKind(rig);

  // 1. Non-human object / cartoon / exact-photo cutout mode (NEVER turns into a human!)
  if (subjectKind === 'object' || rig.traits.useOriginalCutout) {
    return buildCutout3DRig(config, isSoftwareGl);
  }

  // 2. Real 3D Animal Rig routing (uses all 12 sculpted animal rigs instead of human body + cone ears!)
  if (subjectKind === 'animal') {
    const matchedArchetype = rig.traits.animalArchetype ?? 'dog';
    const animalConfig: CharacterConfig = {
      ...config,
      archetype: matchedArchetype,
      speciesGroup: 'animal',
      skinColor: rig.palette.skinColor || config.skinColor,
      outfitColor: rig.palette.outfitColor || config.outfitColor,
      outfitAccent: rig.palette.outfitAccent || config.outfitAccent,
      hairColor: rig.palette.hairColor || config.hairColor,
      eyeColor: rig.palette.eyeColor || config.eyeColor,
      cheekColor: rig.palette.cheekColor || config.cheekColor,
    };
    return buildAnimalCharacter(animalConfig, isSoftwareGl);
  }

  const isPhotoMode = rig.mode === 'photo-3d';
  const isAnimal = false;

  const outfitType: CustomOutfitType = rig.traits.outfitType ?? 'tshirt';
  const outfitPattern: CustomOutfitPattern = rig.traits.outfitPattern ?? 'solid';
  const sleeveStyle = rig.traits.sleeveStyle ?? 'short';
  const headwear: CustomHeadwearType = rig.traits.headwear ?? 'none';
  const isFemale = isFemaleRig(rig);
  const isDress = isFemale && outfitType === 'dress';
  const isKurta = isFemale && outfitType === 'kurta';

  const root = new THREE.Group();
  root.name = `ImageTo3D_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Physical PBR Materials tailored to image analysis + shared TALK3D Style Guide micro-detail ---
  const skinBumpShared = getSharedSkinBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const hairBumpShared = getSharedHairBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const fabricBumpShared = getSharedFabricBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.skinColor || '#E0AE8E'),
      bumpMap: skinBumpShared,
      bumpScale: 0.0014,
      roughness: 0.58,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#F7A98C'),
    })
  );

  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.hairColor || '#1E293B'),
      bumpMap: hairBumpShared,
      bumpScale: 0.0032,
      roughness: 0.48,
      metalness: 0.05,
      sheen: 0.42,
      sheenRoughness: 0.5,
      clearcoat: 0.14,
    })
  );

  const garmentTex = track(
    createTailoredGarmentTexture(
      rig.palette.outfitColor || '#2563EB',
      rig.palette.outfitSecondaryColor || rig.palette.outfitAccent || '#FFFFFF',
      outfitPattern,
      outfitType
    )
  );
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      map: garmentTex,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0028,
      roughness: 0.78,
      metalness: 0.02,
      sheen: 0.3,
      sheenRoughness: 0.68,
      side: isDress || isKurta ? THREE.DoubleSide : THREE.FrontSide,
    })
  );

  const solidOutfitMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.outfitColor || '#2563EB'),
      bumpMap: fabricBumpShared,
      bumpScale: 0.0028,
      roughness: 0.78,
      metalness: 0.02,
      sheen: 0.28,
      sheenRoughness: 0.68,
    })
  );

  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rig.palette.outfitAccent || rig.palette.outfitSecondaryColor || '#FF4D3D'),
      roughness: 0.42,
      metalness: 0.12,
    })
  );

  const pantsTex = track(createDenimPantsTexture(rig.palette.pantsColor || '#1E293B'));
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      map: pantsTex,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0024,
      roughness: 0.84,
      metalness: 0.03,
    })
  );

  const beltMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.35,
      metalness: 0.25,
    })
  );
  const buckleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.22,
      metalness: 0.85,
    })
  );

  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rig.palette.shoeColor || '#181C24'),
      roughness: 0.44,
      metalness: 0.1,
    })
  );
  const soleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.68, metalness: 0.02 })
  );

  // Ground contact shadow & 3D Studio Stool (Sit / Sit & Rise)
  const shadowTex = track(createSoftShadowTex());
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(1.85, 1.85)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.52,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.01;
  root.add(contactShadow);

  const stoolProp = createStudioStool(root, disposables, rig.palette.outfitAccent || '#FF4D3D', 0.34);

  const actorRoot = new THREE.Group();
  actorRoot.scale.setScalar(0.84);
  root.add(actorRoot);

  const BASE_BODY_Y = 0.56;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BASE_BODY_Y, 0);
  actorRoot.add(bodyPivot);

  const buildMul =
    rig.traits.bodyBuild === 'slim'
      ? 0.9
      : rig.traits.bodyBuild === 'broad'
        ? 1.14
        : rig.traits.bodyBuild === 'athletic'
          ? 1.04
          : 1.0;

  const rawLimbT = THREE.MathUtils.clamp((rig.proportions.limbThickness || 1.0) * buildMul, 0.76, 1.32);
  const rawTorsoW = THREE.MathUtils.clamp((rig.proportions.torsoWidth || 1.0) * buildMul, 0.78, 1.32);
  const limbT = isFemale ? THREE.MathUtils.clamp(rawLimbT * 0.88, 0.72, 1.16) : rawLimbT;
  const torsoW = isFemale ? THREE.MathUtils.clamp(rawTorsoW * 0.9, 0.74, 1.18) : rawTorsoW;
  const torsoH = THREE.MathUtils.clamp(rig.proportions.torsoHeight || 1.02, 0.85, 1.24);
  const headScale = THREE.MathUtils.clamp(rig.proportions.headScale || 0.96, 0.74, 1.28);

  // --- Articulated Tapered Legs + Layered 3D Footwear ---
  const lowerLegMat = isDress ? skinMat : pantsMat;
  function buildLeg(side: -1 | 1) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * (isFemale ? 0.135 : 0.165) * torsoW, 0.04, 0);
    bodyPivot.add(hipPivot);

    // Tapered thigh segment
    const thighProfile = [
      new THREE.Vector2(0.0, -0.28),
      new THREE.Vector2(0.095 * limbT, -0.27),
      new THREE.Vector2(0.112 * limbT, -0.14),
      new THREE.Vector2(0.132 * limbT, 0.01),
      new THREE.Vector2(0.0, 0.04),
    ];
    const thigh = new THREE.Mesh(
      track(new THREE.LatheGeometry(thighProfile, 18)),
      isDress ? outfitMat : pantsMat
    );
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);

    // Tapered calf/trouser cuff segment
    const shinProfile = [
      new THREE.Vector2(0.0, -0.22),
      new THREE.Vector2(0.08 * limbT, -0.21),
      new THREE.Vector2(0.092 * limbT, -0.09),
      new THREE.Vector2(0.096 * limbT, 0.01),
      new THREE.Vector2(0.0, 0.02),
    ];
    const shin = new THREE.Mesh(track(new THREE.LatheGeometry(shinProfile, 18)), lowerLegMat);
    shin.castShadow = !isSoftwareGl;
    kneePivot.add(shin);

    // Sleek shoes / flats for female silhouette or layered sneakers
    const shoeGroup = new THREE.Group();
    shoeGroup.position.set(0, -0.24, 0.052);
    kneePivot.add(shoeGroup);

    const shoeUpper = new THREE.Mesh(track(new THREE.SphereGeometry(0.098, 16, 12)), shoeMat);
    shoeUpper.scale.set((isFemale ? 0.86 : 0.95) * limbT, isFemale ? 0.46 : 0.56, 1.48);
    shoeUpper.castShadow = !isSoftwareGl;
    shoeGroup.add(shoeUpper);

    if (!isFemale) {
      const ankleCollar = new THREE.Mesh(
        track(new THREE.CylinderGeometry(0.075 * limbT, 0.088 * limbT, 0.06, 14)),
        shoeMat
      );
      ankleCollar.position.set(0, 0.045, -0.05);
      shoeGroup.add(ankleCollar);

      const tongue = new THREE.Mesh(track(new THREE.BoxGeometry(0.085 * limbT, 0.05, 0.05)), soleMat);
      tongue.position.set(0, 0.048, 0.015);
      tongue.rotation.x = 0.45;
      shoeGroup.add(tongue);
    }

    const midsole = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.094 * limbT, 0.098 * limbT, isFemale ? 0.02 : 0.028, 16)),
      soleMat
    );
    midsole.scale.set(isFemale ? 0.86 : 0.96, 1.0, 1.48);
    midsole.position.set(0, -0.04, 0.005);
    shoeGroup.add(midsole);

    return { hipPivot, kneePivot };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // --- Pelvis / Skirt / Waistband Bridge ---
  const pelvis = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.35 * torsoW, (isFemale ? 0.365 : 0.33) * torsoW, 0.16, 24)),
    isDress ? outfitMat : pantsMat
  );
  pelvis.scale.set(1.0, 1.0, 0.72);
  pelvis.position.set(0, 0.04, 0);
  bodyPivot.add(pelvis);

  const realOutfitId =
    config.realOutfitId && config.realOutfitId !== 'default'
      ? config.realOutfitId
      : rig.realOutfitId && rig.realOutfitId !== 'default'
        ? rig.realOutfitId
        : rig.traits.detectedRealOutfitId ?? 'default';
  const hasRealOutfit = realOutfitId !== 'default';
  const realOutfitPreset = hasRealOutfit ? getRealOutfitPreset(realOutfitId) : null;

  if (!hasRealOutfit && (isDress || isKurta)) {
    // Flowing flared 3D A-Line Dress / Kurti skirt
    const skirtBottomY = isDress ? -0.26 : -0.1;
    const skirtProfile = [
      new THREE.Vector2(0.5 * torsoW, skirtBottomY),
      new THREE.Vector2(0.44 * torsoW, skirtBottomY * 0.4),
      new THREE.Vector2(0.34 * torsoW, 0.1),
      new THREE.Vector2(0.285 * torsoW, 0.24 * torsoH),
    ];
    const skirtGeo = track(new THREE.LatheGeometry(skirtProfile, 28));
    const skirtMesh = new THREE.Mesh(skirtGeo, outfitMat);
    skirtMesh.scale.set(1.0, 1.0, 0.76);
    skirtMesh.castShadow = !isSoftwareGl;
    bodyPivot.add(skirtMesh);

    const waistSash = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.29 * torsoW, 0.022, 10, 26)),
      accentMat
    );
    waistSash.rotation.x = Math.PI / 2;
    waistSash.scale.set(1.0, 0.75, 1.0);
    waistSash.position.set(0, 0.24 * torsoH, 0);
    bodyPivot.add(waistSash);
  } else if (!hasRealOutfit && !isFemale) {
    const belt = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.365 * torsoW, 0.365 * torsoW, 0.055, 24)),
      beltMat
    );
    belt.scale.set(1.0, 1.0, 0.73);
    belt.position.set(0, 0.11, 0);
    bodyPivot.add(belt);

    const buckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.09, 0.058, 0.03)), buckleMat);
    buckle.position.set(0, 0.11, 0.265);
    bodyPivot.add(buckle);
  }

  // --- Anatomical Sculpted Torso (Female Hourglass vs Male Athletic Silhouette) ---
  const torsoProfile = isFemale
    ? [
        new THREE.Vector2(0.0, 0.07),
        new THREE.Vector2(0.355, 0.1),
        new THREE.Vector2(0.275, 0.3), // Tapered feminine waist
        new THREE.Vector2(0.39, 0.64), // Contoured chest/bust
        new THREE.Vector2(0.345, 0.85), // Slender shoulders
        new THREE.Vector2(0.24, 0.96),
        new THREE.Vector2(0.155, 1.01),
        new THREE.Vector2(0.0, 1.01),
      ]
    : [
        new THREE.Vector2(0.0, 0.07),
        new THREE.Vector2(0.365, 0.09),
        new THREE.Vector2(0.355, 0.28),
        new THREE.Vector2(0.415, 0.62),
        new THREE.Vector2(0.41, 0.84),
        new THREE.Vector2(0.28, 0.96),
        new THREE.Vector2(0.175, 1.01),
        new THREE.Vector2(0.0, 1.01),
      ];
  const torsoGeo = track(new THREE.LatheGeometry(torsoProfile, 32));
  const torsoMesh = new THREE.Mesh(torsoGeo, outfitMat);
  torsoMesh.scale.set(torsoW, torsoH, isFemale ? 0.7 : 0.72);
  torsoMesh.castShadow = !isSoftwareGl;
  torsoMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(torsoMesh);

  if (hasRealOutfit && realOutfitPreset) {
    attachRealOutfit3D({
      outfitId: realOutfitId,
      bodyPivot,
      torsoScaleX: torsoW * 0.92,
      torsoScaleY: torsoH,
      torsoScaleZ: isFemale ? 0.68 : 0.72,
      primaryColor: config.outfitColor || realOutfitPreset.primaryColor,
      secondaryColor: config.outfitAccent || realOutfitPreset.secondaryColor,
      accentColor: realOutfitPreset.accentColor,
      castShadow: !isSoftwareGl,
      track,
    });
  } else {
    // Ribbed hem waistband on casual tops (omit when wearing a dress/kurti)
    if (!isDress && !isKurta) {
      const hemBand = new THREE.Mesh(
        track(new THREE.CylinderGeometry((isFemale ? 0.355 : 0.375) * torsoW, (isFemale ? 0.352 : 0.372) * torsoW, 0.06, 26)),
        outfitType === 'hoodie' ? solidOutfitMat : accentMat
      );
      hemBand.scale.set(1.0, 1.0, 0.72);
      hemBand.position.set(0, 0.12 * torsoH, 0);
      bodyPivot.add(hemBand);
    }

    // Neckline Collar / Hoodie Cowl + Drawstrings / Feminine Scoop Collar
    if (outfitType === 'hoodie') {
      const hoodCollar = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.21, 0.058, 12, 26)),
        solidOutfitMat
      );
      hoodCollar.rotation.x = Math.PI / 2 + 0.16;
      hoodCollar.position.set(0, 0.97 * torsoH, -0.02);
      hoodCollar.scale.set(1.08, 0.95, 1.0);
      bodyPivot.add(hoodCollar);

      for (const side of [-1, 1]) {
        const cord = new THREE.Mesh(
          track(new THREE.CylinderGeometry(0.01, 0.01, 0.19, 8)),
          soleMat
        );
        cord.position.set(side * 0.065, 0.82 * torsoH, 0.275);
        cord.rotation.set(-0.18, 0, side * 0.04);
        bodyPivot.add(cord);
      }
    } else {
      const collar = new THREE.Mesh(
        track(new THREE.TorusGeometry(isFemale ? 0.17 : 0.19, isFemale ? 0.032 : 0.042, 10, 24)),
        outfitType === 'shirt' || outfitType === 'suit' ? soleMat : accentMat
      );
      collar.rotation.x = Math.PI / 2 + 0.14;
      collar.position.set(0, 0.98 * torsoH, 0.015);
      collar.scale.set(1.04, 0.88, 1.0);
      bodyPivot.add(collar);
    }
  }

  // --- Articulated Shoulders, Patterned Sleeves, Elbows & 5-Finger Sculpted Hands ---
  const shoulderX = (isFemale ? 0.355 : 0.42) * torsoW;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-shoulderX, 0.85 * torsoH, 0);
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(shoulderX, 0.85 * torsoH, 0);
  bodyPivot.add(leftShoulder, rightShoulder);

  function buildArm(side: -1 | 1, shoulderGroup: THREE.Group) {
    const r = (isFemale ? 0.088 : 0.1) * limbT;
    const isSleeveless = sleeveStyle === 'sleeveless' && !isAnimal;
    const shoulderCap = new THREE.Mesh(
      track(new THREE.SphereGeometry(r * 1.1, 14, 12)),
      isSleeveless ? skinMat : outfitMat
    );
    shoulderCap.position.set(side * 0.01, -0.02, 0);
    shoulderGroup.add(shoulderCap);

    const upperArm = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(r, 0.26, 8, 14)),
      isSleeveless ? skinMat : outfitMat
    );
    upperArm.position.set(side * 0.045, -0.17, 0);
    upperArm.rotation.z = side * 0.16;
    upperArm.castShadow = !isSoftwareGl;
    shoulderGroup.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.095, -0.34, 0.02);
    shoulderGroup.add(elbow);

    const isLongSleeve = sleeveStyle === 'long' && !isAnimal;
    const forearm = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(r * (isLongSleeve ? 0.88 : 0.78), 0.22, 8, 12)),
      isLongSleeve || isAnimal ? outfitMat : skinMat
    );
    forearm.position.set(0, -0.14, 0.055);
    forearm.rotation.x = -0.34;
    forearm.castShadow = !isSoftwareGl;
    elbow.add(forearm);

    if (isLongSleeve) {
      const wristCuff = new THREE.Mesh(
        track(new THREE.TorusGeometry(r * 0.82, 0.022, 8, 16)),
        solidOutfitMat
      );
      wristCuff.rotation.x = Math.PI / 2 - 0.34;
      wristCuff.position.set(0, -0.24, 0.105);
      elbow.add(wristCuff);
    }

    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.3, 0.13);
    const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.078 * limbT, 14, 12)), skinMat);
    palm.scale.set(1.0, 0.82, 1.12);
    handGroup.add(palm);

    const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.021 * limbT, 0.054 * limbT, 6, 8)), skinMat);
    thumb.position.set(-side * 0.07 * limbT, 0.015, 0.028);
    thumb.rotation.set(0.25, 0, side * 0.74);
    handGroup.add(thumb);

    [-0.044, -0.015, 0.015, 0.044].forEach((fx, idx) => {
      const f = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.016 * limbT, (0.058 - idx * 0.004) * limbT, 6, 8)),
        skinMat
      );
      f.position.set(fx * limbT, -0.054 * limbT, 0.046 * limbT);
      f.rotation.x = 0.36 + idx * 0.03;
      handGroup.add(f);
    });

    elbow.add(handGroup);
    return { elbow, handGroup };
  }

  const leftArm = buildArm(-1, leftShoulder);
  const rightArm = buildArm(1, rightShoulder);

  // --- Sculpted Neck & Head Pivot ---
  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(isFemale ? 0.094 : 0.112, isFemale ? 0.116 : 0.138, 0.22, 18)),
    skinMat
  );
  neck.position.set(0, 1.06 * torsoH, 0);
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.44 * torsoH, 0.02);
  headPivot.scale.setScalar(headScale);
  bodyPivot.add(headPivot);

  const faceShape: CustomFaceShape = rig.traits.faceShape ?? 'oval';
  const jawSquareness = rig.traits.jawSquareness ?? (isFemale ? 0.22 : faceShape === 'square' ? 0.75 : 0.35);

  // --- Water-Tight Sculpted 3D Head Geometry ---
  const { geometry: headGeo, splitLocalY, noseZ } = createSculptedHeadGeometry(
    rig.mouthSplitY,
    isPhotoMode,
    faceShape,
    jawSquareness,
    isFemale
  );
  track(headGeo);

  const useDirectFaceCrop = Boolean(rig.faceCropDataUrl);
  const faceImgKey = rig.faceCropDataUrl || rig.cutoutImageDataUrl || rig.originalImageDataUrl;
  const cachedFaceImg = getCachedCutoutImage(faceImgKey);
  let faceTex: THREE.CanvasTexture | null = null;

  let headMaterial: THREE.MeshPhysicalMaterial;
  if (isPhotoMode) {
    faceTex = track(createSeamlessFaceTexture(rig, cachedFaceImg, useDirectFaceCrop));
    headMaterial = track(
      new THREE.MeshPhysicalMaterial({
        map: faceTex,
        roughness: 0.56,
        metalness: 0.01,
        sheen: 0.16,
        sheenColor: new THREE.Color('#FFE4D6'),
      })
    );

    if (!cachedFaceImg && faceImgKey) {
      const img = new Image();
      img.onload = () => {
        if (faceTex) {
          paintSeamlessFaceCanvas(faceTex.image as HTMLCanvasElement, rig, img, useDirectFaceCrop);
          faceTex.needsUpdate = true;
        }
      };
      img.src = faceImgKey;
    }
  } else {
    const sculptedSkinTex = track(createSculptedSkinTexture(rig));
    headMaterial = track(
      new THREE.MeshPhysicalMaterial({
        map: sculptedSkinTex,
        roughness: 0.52,
        metalness: 0.01,
        sheen: 0.24,
        sheenColor: new THREE.Color('#FFE4D6'),
      })
    );
  }

  const headMesh = new THREE.Mesh(headGeo, headMaterial);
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

  // Volumetric 3D Ears flush with 0.385 head width (+ subtle pearl ear studs for female avatars)
  const studMat = isFemale
    ? track(new THREE.MeshStandardMaterial({ color: 0xfdf2f8, roughness: 0.18, metalness: 0.45 }))
    : null;
  for (const side of [-1, 1] as const) {
    if (isAnimal) {
      const animalEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.12, 0.26, 14)), hairMat);
      animalEar.position.set(side * 0.23, 0.37, 0.02);
      animalEar.rotation.set(0.12, 0, -side * 0.32);
      headPivot.add(animalEar);

      const innerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.068, 0.17, 10)), skinMat);
      innerEar.position.set(side * 0.23, 0.35, 0.048);
      innerEar.rotation.set(0.12, 0, -side * 0.32);
      headPivot.add(innerEar);
    } else {
      const earX = side * (isFemale ? 0.318 : 0.332);
      const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.072, 14, 12)), skinMat);
      ear.scale.set(0.4, 0.98, 0.7);
      ear.position.set(earX, -0.015, -0.015);
      headPivot.add(ear);

      if (studMat) {
        const stud = new THREE.Mesh(track(new THREE.SphereGeometry(0.018, 10, 8)), studMat);
        stud.position.set(earX + side * 0.012, -0.072, 0.005);
        headPivot.add(stud);
      }
    }
  }

  // Sculpted Multi-Part 3D Hairstyles matching hairPreset
  if (!isAnimal) {
    const hairPreset: CustomHairPreset =
      rig.traits.hairPreset ??
      (rig.traits.hairStyle === 'bun'
        ? 'bun'
        : rig.traits.hairStyle === 'long'
          ? 'long_wavy'
          : rig.traits.hairStyle === 'spiky'
            ? 'quiff'
            : rig.traits.hairStyle === 'bald'
              ? 'bald'
              : isFemale
                ? 'long_wavy'
                : 'short_side_part');
    buildStyledHairRig(headPivot, hairPreset, hairMat, track);
  }

  buildHeadwearRig(
    headPivot,
    headwear,
    rig.palette.headwearColor || rig.palette.hairColor || '#1E293B',
    rig.palette.outfitAccent || '#FF4D3D',
    track
  );

  // Optional 3D Tail for animals
  let animalTailPivot: THREE.Group | null = null;
  if (isAnimal) {
    animalTailPivot = new THREE.Group();
    animalTailPivot.position.set(0, 0.16, -0.3);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.12, -0.22),
      new THREE.Vector3(0, 0.32, -0.3),
    ]);
    const tailMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(tailCurve, 14, 0.055, 10, false)),
      solidOutfitMat
    );
    animalTailPivot.add(tailMesh);
    bodyPivot.add(animalTailPivot);
  }

  // === SCULPTED 3D FACIAL LIKENESS FEATURES (EYES, NOSE, BROWS, LIPS, BEARD) ===
  let photoBlinkLids: THREE.Mesh[] = [];
  let stylizedUpperLidL: THREE.Group | null = null;
  let stylizedUpperLidR: THREE.Group | null = null;
  let stylizedIrisL: THREE.Group | null = null;
  let stylizedIrisR: THREE.Group | null = null;
  let stylizedBrowL: THREE.Mesh | null = null;
  let stylizedBrowR: THREE.Mesh | null = null;
  let stylizedUpperLip: THREE.Group | null = null;
  let stylizedLowerLip: THREE.Mesh | null = null;
  let beardJawGroup: THREE.Group | null = null;

  const mouthCavityMat = track(
    new THREE.MeshStandardMaterial({ color: 0x24070e, roughness: 0.94, metalness: 0 })
  );
  const teethMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25, metalness: 0.02 })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({ color: 0xd96676, roughness: 0.45, metalness: 0 })
  );

  // Recessed interior mouth slit tucked flush inside the 0.385 face surface at splitLocalY
  const mouthInteriorGroup = new THREE.Group();
  mouthInteriorGroup.position.set(0, splitLocalY, 0.312);
  mouthInteriorGroup.visible = false;
  headPivot.add(mouthInteriorGroup);

  const mouthCavityMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.072, 16, 12)), mouthCavityMat);
  mouthCavityMesh.scale.set(1.22, 0.42, 0.42);
  mouthInteriorGroup.add(mouthCavityMesh);

  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.095, 0.018, 0.026)), teethMat);
  upperTeeth.position.set(0, 0.013, 0.015);
  mouthInteriorGroup.add(upperTeeth);

  const tongueMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 10, 8)), tongueMat);
  tongueMesh.scale.set(1.12, 0.35, 0.88);
  tongueMesh.position.set(0, -0.015, 0.012);
  mouthInteriorGroup.add(tongueMesh);

  if (isPhotoMode) {
    const eyeHeightY = THREE.MathUtils.lerp(0.18, -0.02, THREE.MathUtils.clamp(rig.eyeY, 0.25, 0.56));
    const blinkMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(rig.palette.skinColor || '#E0AE8E'),
        roughness: 0.62,
      })
    );
    for (const side of [-1, 1]) {
      const lid = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.056, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        blinkMat
      );
      lid.position.set(side * 0.115, eyeHeightY, 0.315);
      lid.rotation.y = side * 0.25;
      lid.scale.set(1.1, 0.02, 0.55);
      lid.visible = false;
      headPivot.add(lid);
      photoBlinkLids.push(lid);
    }
  } else {
    // 1. Sleek Proportional 3D Eyes seated inside orbital sockets
    const eyeScale = THREE.MathUtils.clamp(rig.traits.eyeScale ?? (isFemale ? 1.06 : 1.0), 0.82, 1.24);
    const eyeTilt = THREE.MathUtils.clamp(rig.traits.eyeTilt ?? 0.04, -0.22, 0.24);
    const noseWidth = THREE.MathUtils.clamp(rig.traits.noseWidth ?? (isFemale ? 0.9 : 1.0), 0.78, 1.32);
    const noseLength = THREE.MathUtils.clamp(rig.traits.noseLength ?? 1.0, 0.8, 1.25);
    const lipFullness = THREE.MathUtils.clamp(rig.traits.lipFullness ?? (isFemale ? 1.12 : 0.98), 0.75, 1.42);
    const browThickness = THREE.MathUtils.clamp(
      (rig.traits.browThickness ?? (isFemale ? 0.78 : 1.0)) * (isFemale ? 0.82 : 1.0),
      0.55,
      1.45
    );
    const rawBeardStyle: CustomBeardStyle =
      rig.traits.beardStyle ?? (rig.traits.hasBeard ? 'short_beard' : 'none');
    const beardStyle: CustomBeardStyle = isFemale && !rig.traits.hasBeard ? 'none' : rawBeardStyle;
    const showMoustache = (rig.traits.hasMoustache || beardStyle !== 'none') && (!isFemale || rig.traits.hasBeard);

    const browMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(rig.palette.browColor || rig.palette.hairColor || '#1E293B'),
        roughness: 0.58,
      })
    );
    const beardMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(rig.palette.beardColor || rig.palette.hairColor || '#1E293B'),
        roughness: 0.65,
        sheen: 0.12,
      })
    );
    const lashMat = track(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55 })
    );
    const scleraMat = track(
      new THREE.MeshPhysicalMaterial({ color: 0xfefefe, roughness: 0.08, clearcoat: 0.96 })
    );
    const irisTexShared = getSharedSoulfulEyeTexture(rig.palette.eyeColor || '#4F2812', isSoftwareGl ? 1 : 4);
    const irisTex = irisTexShared ?? track(createIrisTexture(rig.palette.eyeColor || '#2B1B14'));
    const irisMat = track(
      new THREE.MeshPhysicalMaterial({
        map: irisTex,
        roughness: 0.08,
        clearcoat: isSoftwareGl ? 0.5 : 1.0,
        clearcoatRoughness: 0.05,
      })
    );
    const whiteMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const lipMat = track(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(rig.palette.lipColor || (isFemale ? '#D95B72' : '#C4686B')),
        roughness: isFemale ? 0.28 : 0.36,
        clearcoat: isFemale ? 0.45 : 0.2,
      })
    );

    const buildEye = (side: -1 | 1) => {
      const socket = new THREE.Group();
      socket.position.set(side * 0.124, 0.078, 0.304);
      socket.rotation.set(0, side * 0.21, side * eyeTilt);
      socket.scale.setScalar(eyeScale);
      headPivot.add(socket);

      // Almond-proportioned eyeball inside orbital recess
      const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.064, 18, 14)), scleraMat);
      sclera.scale.set(1.12, 0.88, 0.72);
      socket.add(sclera);

      const irisPivot = new THREE.Group();
      const irisDisc = new THREE.Mesh(track(new THREE.CircleGeometry(0.036, 22)), irisMat);
      irisDisc.position.z = 0.047;
      const catchlight = new THREE.Mesh(track(new THREE.SphereGeometry(0.0085, 8, 8)), whiteMat);
      catchlight.position.set(0.012, 0.014, 0.05);
      irisPivot.add(irisDisc, catchlight);
      socket.add(irisPivot);

      // Sculpted lower eyelid rim for realism
      const lowerLid = new THREE.Mesh(
        track(new THREE.TorusGeometry(0.06, 0.01, 8, 16, Math.PI)),
        skinMat
      );
      lowerLid.rotation.z = Math.PI;
      lowerLid.position.set(0, -0.008, 0.015);
      lowerLid.scale.set(1.08, 0.72, 0.85);
      socket.add(lowerLid);

      // Articulated upper eyelid shell (+ feminine lash rim & sculpted eyelashes)
      const upperLid = new THREE.Group();
      const lidMesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.068, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        skinMat
      );
      lidMesh.scale.set(1.12, 0.94, 0.78);
      upperLid.add(lidMesh);

      if (isFemale) {
        const lashRim = new THREE.Mesh(
          track(new THREE.TorusGeometry(0.066, 0.0055, 6, 16, Math.PI)),
          lashMat
        );
        lashRim.rotation.x = Math.PI / 2;
        lashRim.scale.set(1.12, 0.78, 1.0);
        lashRim.position.set(0, -0.004, 0.002);
        upperLid.add(lashRim);

        for (let l = 0; l < 4; l++) {
          const frac = (l / 3) * 0.75 + 0.15;
          const angle = side === 1 ? frac * 1.15 : Math.PI - frac * 1.15;
          const lash = new THREE.Mesh(track(new THREE.ConeGeometry(0.0042, 0.032, 6)), lashMat);
          lash.position.set(Math.cos(angle) * 0.072, -0.005, Math.sin(angle) * 0.052);
          lash.rotation.set(0.95, 0, -side * (0.35 + frac * 0.55));
          upperLid.add(lash);
        }
      }

      upperLid.rotation.x = -0.78;
      socket.add(upperLid);

      return { irisPivot, upperLid };
    };

    const eyeL = buildEye(-1);
    const eyeR = buildEye(1);
    stylizedIrisL = eyeL.irisPivot;
    stylizedIrisR = eyeR.irisPivot;
    stylizedUpperLidL = eyeL.upperLid;
    stylizedUpperLidR = eyeR.upperLid;

    // 2. Sculpted Expressive 3D Eyebrows (delicate arch for female)
    const browGeo = track(new THREE.CapsuleGeometry(0.0125 * browThickness, 0.088, 6, 10));
    stylizedBrowL = new THREE.Mesh(browGeo, browMat);
    stylizedBrowL.position.set(-0.125, isFemale ? 0.168 : 0.162, 0.338);
    stylizedBrowL.rotation.set(0, -0.22, Math.PI / 2 + (isFemale ? 0.12 : 0.08));
    stylizedBrowR = new THREE.Mesh(browGeo, browMat);
    stylizedBrowR.position.set(0.125, isFemale ? 0.168 : 0.162, 0.338);
    stylizedBrowR.rotation.set(0, 0.22, Math.PI / 2 - (isFemale ? 0.12 : 0.08));
    headPivot.add(stylizedBrowL, stylizedBrowR);

    // 3. Sculpted 3D Humanoid Nose (Nasal Bridge + Rounded Tip + Alar Nostrils)
    const noseGroup = new THREE.Group();
    noseGroup.position.set(0, 0.01, 0.332);
    headPivot.add(noseGroup);

    const bridge = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.022 * noseWidth, 0.095 * noseLength, 8, 12)),
      skinMat
    );
    bridge.position.set(0, 0.02, 0.018);
    bridge.rotation.x = -0.26;
    bridge.scale.set(0.88, 1.0, 1.15);
    noseGroup.add(bridge);

    const noseTip = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.032 * noseWidth, 14, 12)),
      skinMat
    );
    noseTip.position.set(0, -0.032 * noseLength, 0.038);
    noseTip.scale.set(1.0, 0.86, 1.05);
    noseGroup.add(noseTip);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.018 * noseWidth, 10, 8)),
        skinMat
      );
      wing.position.set(side * 0.024 * noseWidth, -0.04 * noseLength, 0.024);
      wing.scale.set(0.9, 0.85, 0.95);
      noseGroup.add(wing);
    }

    // 4. Sculpted 3D Lips (Cupid's-bow Upper Lip + Rounded Lower Lip)
    stylizedUpperLip = new THREE.Group();
    stylizedUpperLip.position.set(0, splitLocalY + 0.008, 0.338);
    for (const side of [-1, 1]) {
      const arc = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.012 * lipFullness, 0.034, 6, 10)),
        lipMat
      );
      arc.position.set(side * 0.024, -0.002, -0.004);
      arc.rotation.set(0, side * -0.18, Math.PI / 2 + side * -0.18);
      stylizedUpperLip.add(arc);
    }
    headPivot.add(stylizedUpperLip);

    stylizedLowerLip = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.014 * lipFullness, 0.048, 6, 10)),
      lipMat
    );
    stylizedLowerLip.position.set(0, splitLocalY - 0.014, 0.334);
    stylizedLowerLip.rotation.z = Math.PI / 2;
    stylizedLowerLip.scale.set(0.95, 1.0, 0.85);
    headPivot.add(stylizedLowerLip);

    // 5. Sculpted 3D Beard & Mustache (suppressed for female unless explicitly flagged)
    if (showMoustache) {
      const stacheGeo = track(new THREE.CapsuleGeometry(0.016, 0.046, 6, 10));
      for (const side of [-1, 1]) {
        const stache = new THREE.Mesh(stacheGeo, beardMat);
        stache.position.set(side * 0.038, splitLocalY + 0.032, 0.342);
        stache.rotation.set(0, side * 0.2, Math.PI / 2 + side * -0.22);
        headPivot.add(stache);
      }
    }

    if (beardStyle === 'goatee' || beardStyle === 'short_beard' || beardStyle === 'full_beard') {
      beardJawGroup = new THREE.Group();
      headPivot.add(beardJawGroup);

      const isFull = beardStyle === 'full_beard';
      const isShort = beardStyle === 'short_beard';

      // Chin beard cushion hugging lower jaw contour
      const chinCap = new THREE.Mesh(
        track(new THREE.SphereGeometry(isFull ? 0.14 : 0.105, 16, 12)),
        beardMat
      );
      chinCap.position.set(0, -0.245, 0.195);
      chinCap.scale.set(isFull ? 1.55 : isShort ? 1.35 : 0.95, isFull ? 1.1 : 0.85, 0.95);
      beardJawGroup.add(chinCap);

      if (isShort || isFull) {
        // Tapered jaw & sideburn beard rails connecting temples down to chin
        for (const side of [-1, 1]) {
          const jawRail = new THREE.Mesh(
            track(new THREE.CapsuleGeometry(isFull ? 0.055 : 0.036, 0.21, 8, 12)),
            beardMat
          );
          jawRail.position.set(side * 0.22, -0.145, 0.115);
          jawRail.rotation.set(-0.62, side * 0.38, side * -0.32);
          beardJawGroup.add(jawRail);
        }
      }
    }
  }

  // Optional 3D Glasses scaled cleanly for 0.385 sculpted head
  if (rig.traits.hasGlasses) {
    const frameMat = track(
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.24, metalness: 0.55 })
    );
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.072, 0.01, 10, 22)), frameMat);
      rim.position.set(side * 0.122, 0.078, 0.362);
      rim.rotation.y = side * 0.18;
      headPivot.add(rim);

      const templeArm = new THREE.Mesh(track(new THREE.BoxGeometry(0.01, 0.012, 0.28)), frameMat);
      templeArm.position.set(side * 0.205, 0.084, 0.21);
      templeArm.rotation.y = side * -0.16;
      headPivot.add(templeArm);
    }
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.095, 0.012, 0.015)), frameMat);
    bridge.position.set(0, 0.086, 0.368);
    headPivot.add(bridge);
  }

  // Wire Universal 10-Reaction 3D VFX & Viral 3D Props cleanly to sculpted head dimensions
  const universalVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.125,
    eyeY: 0.08,
    faceZ: noseZ + 0.04,
    orbitRadius: 0.54,
  });

  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: rightArm.handGroup,
    leftHandPivot: leftArm.handGroup,
    isAnimal,
    eyeY: 0.078,
    eyeZ: noseZ + 0.02,
    crownY: 0.44,
    headScale: 0.84,
    handScale: limbT,
  });

  const mixer = new THREE.AnimationMixer(root);
  const actionSmoother = createActionSmoother();

  let blinkTimer = 0;
  let nextBlinkDelay = 2.6;
  let smoothedEnergy = 0;
  let smoothedJawOpen = 0;
  let smoothedMouthWide = 0;
  let smoothedMouthPucker = 0;
  let prevOnset = 0;
  let speechAccent = 0;

  function update(state: TalkingAnimationState, dt: number) {
    const t = state.timeSec;
    const isSpeaking = state.isSpeaking;
    const targetEnergy = isSpeaking ? Math.min(1, Math.max(0.08, state.energy)) : 0;
    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, targetEnergy, 14, dt);

    const activeReaction: ReactionType = state.reaction ?? rig.traits.defaultReaction ?? 'funny';
    const activeAction: ActionType = state.action ?? 'stand';

    const onsetDelta = Math.max(0, state.onsetStrength - prevOnset);
    prevOnset = state.onsetStrength;
    if (onsetDelta > 0.14) {
      speechAccent = Math.min(1, speechAccent + onsetDelta * 1.4);
    }
    speechAccent = THREE.MathUtils.damp(speechAccent, 0, 8, dt);

    // 1. Live 60fps Viseme Lip-Sync & Smooth Morphed Lower Jaw
    const v = state.visemes;
    let targetJaw =
      v.AA * 0.9 + v.OH * 0.66 + v.IH * 0.42 + v.EE * 0.28 + v.OU * 0.34 + v.FV * 0.2 + smoothedEnergy * 0.2;
    let targetWide = v.EE * 0.85 + v.IH * 0.4 - v.OU * 0.35;
    let targetPucker = v.OU * 0.88 + v.OH * 0.52 + v.MBP * 0.22;

    if (!isSpeaking) {
      if (activeReaction === 'shocked' || activeReaction === 'scared') {
        targetJaw = Math.max(targetJaw, 0.46);
      } else if (activeReaction === 'laughing' || activeReaction === 'funny' || activeReaction === 'party') {
        targetJaw = Math.max(targetJaw, 0.2 + Math.abs(Math.sin(t * 7)) * 0.18);
        targetWide = Math.max(targetWide, 0.5);
      }
    }

    smoothedJawOpen = THREE.MathUtils.damp(smoothedJawOpen, THREE.MathUtils.clamp(targetJaw, 0, 1.1), 22, dt);
    smoothedMouthWide = THREE.MathUtils.damp(smoothedMouthWide, THREE.MathUtils.clamp(targetWide, -0.3, 1), 18, dt);
    smoothedMouthPucker = THREE.MathUtils.damp(smoothedMouthPucker, THREE.MathUtils.clamp(targetPucker, 0, 1), 18, dt);

    if (headMesh.morphTargetInfluences) {
      headMesh.morphTargetInfluences[0] = THREE.MathUtils.clamp(smoothedJawOpen, 0, 1);
      headMesh.morphTargetInfluences[1] = THREE.MathUtils.clamp(smoothedMouthWide, 0, 1);
      headMesh.morphTargetInfluences[2] = THREE.MathUtils.clamp(smoothedMouthPucker, 0, 1);
    }

    const openVis = THREE.MathUtils.clamp(smoothedJawOpen, 0, 1.0);
    mouthInteriorGroup.visible = openVis > 0.06;
    if (mouthInteriorGroup.visible) {
      mouthInteriorGroup.position.y = splitLocalY - openVis * 0.018;
      mouthInteriorGroup.scale.set(
        1.0 + smoothedMouthWide * 0.2 - smoothedMouthPucker * 0.22,
        0.15 + openVis * 1.05,
        1.0
      );
    }

    if (stylizedUpperLip && stylizedLowerLip) {
      stylizedUpperLip.position.y = splitLocalY + 0.008 + openVis * 0.01;
      stylizedLowerLip.position.y = splitLocalY - 0.014 - openVis * 0.055;
    }

    if (beardJawGroup) {
      beardJawGroup.position.y = -openVis * 0.052;
    }

    // 2. Blinking Eyes
    blinkTimer += dt;
    let blinkAmt = 0;
    if (blinkTimer >= nextBlinkDelay) {
      const bt = blinkTimer - nextBlinkDelay;
      if (bt < 0.16) {
        blinkAmt = Math.sin((bt / 0.16) * Math.PI);
      } else {
        blinkTimer = 0;
        nextBlinkDelay = activeReaction === 'sleepy' ? 1.4 : 2.3 + ((t * 1.37) % 2.4);
      }
    }

    if (photoBlinkLids.length > 0) {
      const lidShow = blinkAmt > 0.08 || activeReaction === 'sleepy';
      const amt = activeReaction === 'sleepy' ? Math.max(blinkAmt, 0.52) : blinkAmt;
      photoBlinkLids.forEach((lid) => {
        lid.visible = lidShow;
        lid.scale.y = THREE.MathUtils.clamp(amt, 0.02, 0.95);
      });
    }

    if (stylizedUpperLidL && stylizedUpperLidR && stylizedIrisL && stylizedIrisR) {
      const baseOpen =
        activeReaction === 'shocked'
          ? -1.04
          : activeReaction === 'sleepy'
            ? -0.32
            : activeReaction === 'angry'
              ? -0.52
              : -0.78;
      const lidX = THREE.MathUtils.lerp(baseOpen, 0.02, blinkAmt);
      stylizedUpperLidL.rotation.x = lidX;
      stylizedUpperLidR.rotation.x = lidX;

      const gx = Math.sin(t * 0.9) * 0.04;
      const gy = Math.cos(t * 0.7) * 0.025;
      stylizedIrisL.rotation.set(-gy, gx, 0);
      stylizedIrisR.rotation.set(-gy, gx, 0);
    }

    if (stylizedBrowL && stylizedBrowR) {
      const lift = smoothedEnergy * 0.024;
      if (activeReaction === 'angry') {
        stylizedBrowL.position.y = 0.145;
        stylizedBrowR.position.y = 0.145;
        stylizedBrowL.rotation.z = Math.PI / 2 - 0.3;
        stylizedBrowR.rotation.z = Math.PI / 2 + 0.3;
      } else if (activeReaction === 'sad' || activeReaction === 'crying') {
        stylizedBrowL.position.y = 0.16;
        stylizedBrowR.position.y = 0.16;
        stylizedBrowL.rotation.z = Math.PI / 2 + 0.25;
        stylizedBrowR.rotation.z = Math.PI / 2 - 0.25;
      } else {
        const baseBrowY = isFemale ? 0.168 : 0.162;
        const browTilt = isFemale ? 0.12 : 0.08;
        stylizedBrowL.position.y = baseBrowY + lift;
        stylizedBrowR.position.y = baseBrowY + lift;
        stylizedBrowL.rotation.z = Math.PI / 2 + browTilt;
        stylizedBrowR.rotation.z = Math.PI / 2 - browTilt;
      }
    }

    // 3. Natural Idle & Talking Posture
    const bounce = smoothedEnergy;
    headPivot.rotation.set(
      Math.sin(t * 1.9) * 0.03 + bounce * 0.055,
      Math.sin(t * 1.1) * (0.07 + bounce * 0.07),
      Math.sin(t * 1.5) * 0.04
    );
    bodyPivot.rotation.set(0, 0, Math.sin(t * 1.2) * 0.025);
    bodyPivot.position.y = 0.02 + Math.sin(t * 2.2) * 0.014;

    leftShoulder.rotation.set(-0.24 - Math.sin(t * 3.2) * bounce * 0.24, 0.1, -0.14);
    rightShoulder.rotation.set(-0.3 - Math.cos(t * 3.5) * bounce * 0.3, -0.1, 0.14);
    leftArm.elbow.rotation.set(-0.68 - bounce * 0.18, 0.06, 0.18);
    rightArm.elbow.rotation.set(-0.8 - Math.sin(t * 4.5) * bounce * 0.22, -0.06, -0.18);

    if (animalTailPivot) {
      animalTailPivot.rotation.z = Math.sin(t * (activeAction === 'run' ? 9 : 4.5)) * 0.32;
    }

    // 4. Universal 10-Reaction 3D VFX
    universalVfx.group.visible = true;
    universalVfx.update(activeReaction, t, smoothedEnergy, state.onsetStrength);

    // 5. Full-Body Action & Locomotion Kinematics
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });
    const hasCustomMotion = Boolean(state.customPoseOverride);
    if (hasCustomMotion) {
      bodyPivot.position.y = BASE_BODY_Y + ap.bodyY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(ap.bodyRotX, ap.bodyRotY, ap.bodyRotZ);
    } else {
      const bodyDeltaY = bodyPivot.position.y - 0.02;
      bodyPivot.position.y = BASE_BODY_Y + bodyDeltaY + ap.bodyY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.x += ap.bodyRotX;
      bodyPivot.rotation.y = ap.bodyRotY;
      bodyPivot.rotation.z += ap.bodyRotZ;
    }

    leftLeg.hipPivot.rotation.x = ap.leftHipX;
    rightLeg.hipPivot.rotation.x = ap.rightHipX;
    leftLeg.kneePivot.rotation.x = ap.leftKneeX;
    rightLeg.kneePivot.rotation.x = ap.rightKneeX;

    if (ap.armOverrideBlend > 0.01) {
      const b = ap.armOverrideBlend;
      leftShoulder.rotation.x = THREE.MathUtils.lerp(leftShoulder.rotation.x, ap.leftArmAddX, b);
      leftShoulder.rotation.z = THREE.MathUtils.lerp(leftShoulder.rotation.z, ap.leftArmAddZ, b);
      rightShoulder.rotation.x = THREE.MathUtils.lerp(rightShoulder.rotation.x, ap.rightArmAddX, b);
      rightShoulder.rotation.z = THREE.MathUtils.lerp(rightShoulder.rotation.z, ap.rightArmAddZ, b);
      leftArm.elbow.rotation.x = THREE.MathUtils.lerp(leftArm.elbow.rotation.x, ap.leftElbowAddX, b);
      rightArm.elbow.rotation.x = THREE.MathUtils.lerp(rightArm.elbow.rotation.x, ap.rightElbowAddX, b);
    } else {
      leftShoulder.rotation.x += ap.leftArmAddX;
      rightShoulder.rotation.x += ap.rightArmAddX;
    }

    if (hasCustomMotion) {
      headPivot.rotation.set(
        ap.headAddX + speechAccent * 0.04,
        ap.headAddY + (state.lookAtYaw ?? 0),
        ap.headAddZ
      );
    } else {
      headPivot.rotation.x += ap.headAddX + speechAccent * 0.055;
      headPivot.rotation.y += ap.headAddY + (state.lookAtYaw ?? 0);
      headPivot.rotation.z += ap.headAddZ + Math.sin(t * 7.2) * speechAccent * 0.028;
    }

    propRig.update(state.prop ?? 'none', t, smoothedEnergy);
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
