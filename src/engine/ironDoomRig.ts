import * as THREE from 'three';
import type {
  ActionType,
  CharacterConfig,
  ReactionType,
  VisemeWeights,
} from '../types/talk3d';
import { hasCustomSeatFurniture } from '../config/appConfig';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
import { applyUniversalCustomization } from './universalCustomizer';
import {
  createActionSmoother,
  createStudioStool,
  updateActionPose,
} from './actionAnimator';
import {
  getSharedFabricBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';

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

function createBrushedSteelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#C7D0DA');
  grad.addColorStop(0.35, '#96A1AD');
  grad.addColorStop(0.68, '#B2BCC7');
  grad.addColorStop(1, '#798490');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const bright = y % 6 === 0;
    ctx.strokeStyle = bright ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.1)';
    ctx.lineWidth = bright ? 1.2 : 1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y + ((y % 4) - 2));
    ctx.stroke();
  }

  const sheen = ctx.createRadialGradient(size * 0.35, size * 0.3, 8, size * 0.35, size * 0.3, size * 0.6);
  sheen.addColorStop(0, 'rgba(255,255,255,0.24)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createHoodClothTexture(baseHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 1.5;
  for (let i = -size; i < size * 2; i += 6) {
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  for (let i = 0; i < 900; i++) {
    const x = (i * 53) % size;
    const y = (i * 97) % size;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  tex.needsUpdate = true;
  return tex;
}

function createArmorPlateTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#3B4547';
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      ctx.strokeStyle = '#181E20';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);

      ctx.strokeStyle = 'rgba(186, 200, 206, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x + 6, y + 6, step - 12, step - 12);

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + 8);
      ctx.lineTo(x + step - 8, y + step - 8);
      ctx.moveTo(x + step - 8, y + 8);
      ctx.lineTo(x + 8, y + step - 8);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

function createChainmailTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#15191F';
  ctx.fillRect(0, 0, size, size);

  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 12; col++) {
      const cx = col * 11 + (row % 2 === 0 ? 0 : 5);
      const cy = row * 11;
      ctx.strokeStyle = '#8C97A4';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx - 0.5, cy - 0.5, 4.1, -Math.PI * 0.85, -Math.PI * 0.15);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.needsUpdate = true;
  return tex;
}

function createIntenseIrisTexture(eyeHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, '#050608');
  grad.addColorStop(0.32, '#08090C');
  grad.addColorStop(0.38, eyeHex);
  grad.addColorStop(0.84, eyeHex);
  grad.addColorStop(0.95, '#0F172A');
  grad.addColorStop(1, '#050608');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 42; i++) {
    const a = (i / 42) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,215,170,0.22)' : 'rgba(10,10,14,0.28)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.36, Math.sin(a) * r * 0.36);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();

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
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.58, 'rgba(0, 0, 0, 0.22)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function createInnerSkullGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.45, 32, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const basePositions = new Float32Array(pos.array.length);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.45;
    x *= 0.9;
    y *= 1.05;
    if (ny < -0.25) {
      x *= 0.86;
    }
    pos.setXYZ(i, x, y, z);
    basePositions[i * 3] = x;
    basePositions[i * 3 + 1] = y;
    basePositions[i * 3 + 2] = z;
  }
  geo.computeVertexNormals();

  const jawOpenArr = new Float32Array(basePositions.length);
  const mouthWideArr = new Float32Array(basePositions.length);
  const mouthPuckerArr = new Float32Array(basePositions.length);
  const cheekPuffArr = new Float32Array(basePositions.length);

  for (let i = 0; i < pos.count; i++) {
    const x = basePositions[i * 3];
    const y = basePositions[i * 3 + 1];
    const z = basePositions[i * 3 + 2];
    const lowerMask = THREE.MathUtils.smoothstep(-y, 0.08, 0.44);

    jawOpenArr[i * 3] = x;
    jawOpenArr[i * 3 + 1] = y - lowerMask * 0.08;
    jawOpenArr[i * 3 + 2] = z;

    mouthWideArr[i * 3] = x * (1 + lowerMask * 0.04);
    mouthWideArr[i * 3 + 1] = y;
    mouthWideArr[i * 3 + 2] = z;

    mouthPuckerArr[i * 3] = x * (1 - lowerMask * 0.04);
    mouthPuckerArr[i * 3 + 1] = y;
    mouthPuckerArr[i * 3 + 2] = z + lowerMask * 0.02;

    cheekPuffArr[i * 3] = x * 1.02;
    cheekPuffArr[i * 3 + 1] = y;
    cheekPuffArr[i * 3 + 2] = z;
  }

  geo.morphAttributes.position = [
    new THREE.BufferAttribute(jawOpenArr, 3),
    new THREE.BufferAttribute(mouthWideArr, 3),
    new THREE.BufferAttribute(mouthPuckerArr, 3),
    new THREE.BufferAttribute(cheekPuffArr, 3),
  ];

  return geo;
}

/**
 * Evaluates a point (x, y, z) on the continuous sculpted Iron Doom faceplate surface
 * parameterized by azimuth angle `u` (-1.08..1.08 rad, 0 = front nose center)
 * and vertical parameter `y` (-0.44 chin .. +0.52 top forehead).
 */
function sampleMaskSurface(u: number, y: number): [number, number, number] {
  const absU = Math.abs(u);

  // Horizontal width profile: rounded forehead, prominent cheekbones, tapered square chin
  let rx = 0.5;
  if (y > 0.2) {
    const topT = THREE.MathUtils.clamp((y - 0.2) / 0.34, 0, 1);
    rx *= 1.0 - topT * topT * 0.36;
  } else if (y < -0.1) {
    const jawT = THREE.MathUtils.clamp((-0.1 - y) / 0.36, 0, 1);
    rx *= 1.0 - jawT * 0.25;
  }

  // Forward projection profile: curved dome + flat angular chin + projecting brow & nose bridge
  let rz = 0.525;
  if (y > 0.16) {
    const topT = THREE.MathUtils.clamp((y - 0.16) / 0.38, 0, 1);
    rz *= 1.0 - topT * topT * 0.34;
  } else if (y < -0.15) {
    const chinT = THREE.MathUtils.clamp((-0.15 - y) / 0.31, 0, 1);
    rz -= chinT * 0.045;
  }

  const x = Math.sin(u) * rx;
  let z = Math.cos(u) * rz;

  // Center forehead angular keel ridge (matching V-plate above bridge)
  if (y > 0.14) {
    const ridgeMask = Math.max(0, 1 - absU / 0.24) * THREE.MathUtils.smoothstep(y, 0.14, 0.38);
    z += ridgeMask * 0.032;
  }

  // Stern slanted brow ridge overhanging the eye windows
  if (y > 0.12 && y < 0.24 && absU > 0.08 && absU < 0.68) {
    const browBump =
      Math.exp(-Math.pow((y - (0.155 + absU * 0.05)) * 18, 2)) *
      Math.exp(-Math.pow((absU - 0.34) * 3.2, 2));
    z += browBump * 0.035;
  }

  // Sculpted angular trapezoidal steel nose bridge!
  if (y > -0.09 && y < 0.17 && absU < 0.19) {
    const noseSpan = THREE.MathUtils.lerp(0.165, 0.115, (y + 0.09) / 0.26);
    if (absU < noseSpan) {
      const flatBridge = Math.max(0, 1 - Math.pow(absU / noseSpan, 2.2));
      const tipDrop = THREE.MathUtils.smoothstep(y, 0.17, -0.075);
      const bottomCutoff = THREE.MathUtils.smoothstep(y, -0.1, -0.055);
      z += flatBridge * (0.025 + tipDrop * 0.068) * bottomCutoff;
    }
  }

  // Sculpted cheekbone bevel & slight hollow beneath cheekbones
  if (y > -0.16 && y < 0.02 && absU > 0.26 && absU < 0.78) {
    const cheekRidge = Math.exp(-Math.pow((y + 0.025) * 14, 2));
    const lowerHollow = Math.exp(-Math.pow((y + 0.125) * 16, 2));
    z += cheekRidge * 0.024 - lowerHollow * 0.018;
  }

  // Defined square iron chin prominence
  if (y < -0.28 && absU < 0.42) {
    const chinPad =
      Math.max(0, 1 - Math.pow(absU / 0.42, 2)) * THREE.MathUtils.smoothstep(y, -0.28, -0.4);
    z += chinPad * 0.032;
  }

  return [x, y, z];
}

function isInEyeCutout(u: number, y: number): boolean {
  const absU = Math.abs(u);
  if (absU < 0.17 || absU > 0.61) return false;
  // Slight menacing inward slant matching photo eye apertures!
  const tilt = (absU - 0.17) * 0.045;
  const yMin = 0.032 + tilt * 0.4;
  const yMax = 0.135 + tilt;
  return y >= yMin && y <= yMax;
}

function isInMouthCutout(u: number, y: number): boolean {
  return Math.abs(u) < 0.31 && y >= -0.27 && y <= -0.185;
}

/**
 * Builds TWO seamlessly aligned, thick beveled 3D metallic mask meshes:
 * 1. `upperMask`: Forehead, brow plates, eye cutouts with thick beveled inner rims, steel nose, cheeks & side temples
 * 2. `lowerJaw`: Beveled steel chin & lower cheek plates that hinge cleanly at jawPivot for 60fps lip sync!
 */
function createDoomMaskGeometries(): {
  upperGeo: THREE.BufferGeometry;
  jawGeo: THREE.BufferGeometry;
} {
  const cols = 48;
  const rows = 44;
  const uMin = -1.06;
  const uMax = 1.06;
  const yMin = -0.44;
  const yMax = 0.51;
  const thickness = 0.038;
  const splitY = -0.228;

  const frontPos: Array<[number, number, number]> = [];
  const backPos: Array<[number, number, number]> = [];
  const uVals: number[] = [];
  const yVals: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const y = THREE.MathUtils.lerp(yMin, yMax, r / rows);
    for (let c = 0; c <= cols; c++) {
      const u = THREE.MathUtils.lerp(uMin, uMax, c / cols);
      const [x, py, z] = sampleMaskSurface(u, y);
      frontPos.push([x, py, z]);
      // Offset inward along radial direction to give solid forged steel wall thickness
      const radialLen = Math.hypot(x, z) || 1;
      backPos.push([
        x - (x / radialLen) * thickness,
        py,
        z - (z / radialLen) * thickness,
      ]);
      uVals.push(u);
      yVals.push(py);
    }
  }

  function buildShellGeometry(cellFilter: (uc: number, yc: number) => boolean): THREE.BufferGeometry {
    const positions: number[] = [];
    const uvs: number[] = [];
    const activeCells = new Uint8Array(rows * cols);

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const uMid = (uVals[r * (cols + 1) + c] + uVals[r * (cols + 1) + c + 1]) * 0.5;
        const yMid = (yVals[r * (cols + 1) + c] + yVals[(r + 1) * (cols + 1) + c]) * 0.5;
        if (!isInEyeCutout(uMid, yMid) && !isInMouthCutout(uMid, yMid) && cellFilter(uMid, yMid)) {
          activeCells[r * cols + c] = 1;
        }
      }
    }

    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      d: [number, number, number],
      uva: [number, number],
      uvb: [number, number],
      uvd: [number, number]
    ) => {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], d[0], d[1], d[2]);
      uvs.push(uva[0], uva[1], uvb[0], uvb[1], uvd[0], uvd[1]);
    };

    const pushQuad = (
      p00: [number, number, number],
      p10: [number, number, number],
      p11: [number, number, number],
      p01: [number, number, number],
      u0: number,
      u1: number,
      v0: number,
      v1: number
    ) => {
      pushTri(p00, p10, p11, [u0, v0], [u1, v0], [u1, v1]);
      pushTri(p00, p11, p01, [u0, v0], [u1, v1], [u0, v1]);
    };

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!activeCells[r * cols + c]) continue;

        const i00 = r * (cols + 1) + c;
        const i10 = i00 + 1;
        const i01 = (r + 1) * (cols + 1) + c;
        const i11 = i01 + 1;

        const u0 = c / cols;
        const u1 = (c + 1) / cols;
        const v0 = r / rows;
        const v1 = (r + 1) / rows;

        // Outer metallic shell face
        pushQuad(frontPos[i00], frontPos[i10], frontPos[i11], frontPos[i01], u0, u1, v0, v1);
        // Inner dark/metal backface
        pushQuad(backPos[i10], backPos[i00], backPos[i01], backPos[i11], u1, u0, v0, v1);

        // Side wall thickness rims on EVERY exposed cutout/outer boundary edge!
        if (r === 0 || !activeCells[(r - 1) * cols + c]) {
          pushQuad(backPos[i00], backPos[i10], frontPos[i10], frontPos[i00], u0, u1, v0, v0);
        }
        if (r === rows - 1 || !activeCells[(r + 1) * cols + c]) {
          pushQuad(frontPos[i01], frontPos[i11], backPos[i11], backPos[i01], u0, u1, v1, v1);
        }
        if (c === 0 || !activeCells[r * cols + (c - 1)]) {
          pushQuad(backPos[i01], backPos[i00], frontPos[i00], frontPos[i01], u0, u0, v1, v0);
        }
        if (c === cols - 1 || !activeCells[r * cols + (c + 1)]) {
          pushQuad(frontPos[i10], backPos[i10], backPos[i11], frontPos[i11], u1, u1, v0, v1);
        }
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.computeVertexNormals();
    return geo;
  }

  const upperGeo = buildShellGeometry((uc, yc) => yc >= splitY || Math.abs(uc) > 0.64);
  const jawGeo = buildShellGeometry((uc, yc) => yc < splitY && Math.abs(uc) <= 0.64);
  return { upperGeo, jawGeo };
}

/**
 * Builds a true front-opening (+Z) draped forest-green wool hood geometry
 * directly in head-local coordinates so it frames the steel mask in an iconic V-shape
 * without ever occluding the face.
 */
function createDoomHoodGeometry(radiusOffset = 0): THREE.BufferGeometry {
  const segsU = 44;
  const segsV = 28;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV; // 0 = bottom collar (-0.64), 1 = top apex (+0.74)
    const y = THREE.MathUtils.lerp(-0.62, 0.72, v);

    // Inverted-V front opening angle around +Z (0 rad)
    let openHalfAngle = 0.76;
    if (v > 0.72) {
      const peakT = (v - 0.72) / 0.28;
      openHalfAngle = THREE.MathUtils.lerp(0.68, 0.04, Math.pow(peakT, 1.15));
    } else if (v < 0.24) {
      const neckT = (0.24 - v) / 0.24;
      openHalfAngle = THREE.MathUtils.lerp(0.76, 0.62, neckT);
    } else {
      openHalfAngle = 0.74 + Math.sin(v * Math.PI) * 0.06;
    }

    const wrapSpan = Math.PI - openHalfAngle;
    // Bulge slightly outward around cheeks and taper neatly toward apex and collar
    const rx = (0.64 + Math.sin(v * Math.PI) * 0.06 + radiusOffset) * (v > 0.85 ? 1 - (v - 0.85) * 1.4 : 1);
    const rz = (0.65 + Math.sin(v * Math.PI) * 0.07 + radiusOffset) * (v > 0.85 ? 1 - (v - 0.85) * 1.1 : 1);

    for (let iu = 0; iu <= segsU; iu++) {
      const tU = iu / segsU; // 0 = left front rim, 0.5 = back (-Z), 1 = right front rim
      const angleFromFront = THREE.MathUtils.lerp(openHalfAngle, openHalfAngle + wrapSpan * 2, tU);
      // angle = 0 -> +Z, PI/2 -> +X, PI -> -Z, 3PI/2 -> -X
      const x = Math.sin(angleFromFront) * rx;
      let z = Math.cos(angleFromFront) * rz - 0.04;

      // Project top V-peak slightly forward over forehead
      if (v > 0.78) {
        const apexForward = (v - 0.78) / 0.22;
        z += apexForward * (1 - Math.abs(tU - 0.5) * 0.6) * 0.14;
      }

      positions.push(x, y, z);
      uvs.push(tU, v);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the bespoke hooded steel-masked Lord Victor (Iron Doom) 3D character rig
 * faithfully matching the reference artwork.
 */
export function buildIronDoomCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const root = new THREE.Group();
  root.name = `Character_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // --- Physical PBR Materials ---
  const steelTex = track(createBrushedSteelTexture());
  const steelMat = track(
    new THREE.MeshPhysicalMaterial({
      map: steelTex,
      color: 0xd8e0e8,
      roughness: 0.24,
      metalness: 0.88,
      clearcoat: 0.25,
      clearcoatRoughness: 0.18,
    })
  );

  const darkSteelMat = track(
    new THREE.MeshPhysicalMaterial({
      map: steelTex,
      color: 0x6b7682,
      roughness: 0.34,
      metalness: 0.84,
      clearcoat: 0.14,
    })
  );

  const silverShineMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6edf4,
      roughness: 0.18,
      metalness: 0.94,
    })
  );

  const rivetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe4ed,
      roughness: 0.18,
      metalness: 0.94,
    })
  );

  const fabricBumpShared = getSharedFabricBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const skinBumpShared = getSharedSkinBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;

  const hoodTex = track(createHoodClothTexture(config.outfitColor || '#2F5B43'));
  const hoodMat = track(
    new THREE.MeshPhysicalMaterial({
      map: hoodTex,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0032,
      roughness: 0.88,
      metalness: 0.02,
      sheen: 0.45,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color('#5E9476'),
      side: THREE.DoubleSide,
    })
  );

  const hoodShadowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x162b20,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const armorTex = track(createArmorPlateTexture());
  const armorPlateMat = track(
    new THREE.MeshStandardMaterial({
      map: armorTex,
      roughness: 0.38,
      metalness: 0.72,
    })
  );

  const chainmailTex = track(createChainmailTexture());
  const chainmailMat = track(
    new THREE.MeshStandardMaterial({
      map: chainmailTex,
      roughness: 0.36,
      metalness: 0.82,
    })
  );

  const rubyGemMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      emissive: 0x991b1b,
      emissiveIntensity: 0.45,
      roughness: 0.1,
      metalness: 0.15,
      clearcoat: 1.0,
    })
  );

  const innerSkinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.skinColor || '#C98A72'),
      bumpMap: skinBumpShared,
      bumpScale: 0.0014,
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.22,
      sheenColor: new THREE.Color('#F7A98C'),
    })
  );

  const shadowCavityMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x07090d,
      roughness: 0.95,
      metalness: 0.1,
    })
  );

  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.08,
      metalness: 0.0,
      clearcoat: isSoftwareGl ? 0.45 : 1.0,
    })
  );

  const irisTexShared = getSharedSoulfulEyeTexture(config.eyeColor || '#3B1F14', isSoftwareGl ? 1 : 4);
  const irisTex = irisTexShared ?? track(createIntenseIrisTexture(config.eyeColor || '#3B1F14'));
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

  const darkTrouserMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1b2421,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0024,
      roughness: 0.84,
      metalness: 0.06,
    })
  );

  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c1411,
      roughness: 0.78,
      metalness: 0.02,
    })
  );

  // Grounded contact shadow disc
  const shadowTex = track(createContactShadowTexture());
  const contactShadow = new THREE.Mesh(
    track(new THREE.PlaneGeometry(2.05, 2.05)),
    track(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.6,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.01;
  root.add(contactShadow);

  const stoolProp = createStudioStool(root, disposables, '#2F5B43', 0.34);

  const actorRoot = new THREE.Group();
  actorRoot.scale.setScalar(0.83);
  root.add(actorRoot);

  const BASE_BODY_Y = 0.56;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BASE_BODY_Y, 0);
  actorRoot.add(bodyPivot);

  // --- Articulated Armored Legs & Iron Boots ---
  function buildArmoredLeg(side: -1 | 1) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.2, 0.04, 0);
    bodyPivot.add(hipPivot);

    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.128, 0.19, 8, 16)), darkTrouserMat);
    thigh.position.set(0, -0.14, 0);
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);

    const thighGuard = new THREE.Mesh(
      track(new THREE.CylinderGeometry(0.132, 0.122, 0.18, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9)),
      darkSteelMat
    );
    thighGuard.position.set(0, -0.13, 0.015);
    hipPivot.add(thighGuard);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);

    const kneeCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.112, 14, 12)), steelMat);
    kneeCap.scale.set(0.95, 1.05, 0.65);
    kneeCap.position.set(0, 0.0, 0.075);
    kneePivot.add(kneeCap);

    const greave = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.108, 0.18, 8, 16)), darkSteelMat);
    greave.position.set(0, -0.13, 0);
    greave.castShadow = !isSoftwareGl;
    kneePivot.add(greave);

    const boot = new THREE.Mesh(track(new THREE.SphereGeometry(0.116, 16, 12)), steelMat);
    boot.scale.set(1.04, 0.6, 1.62);
    boot.position.set(0, -0.24, 0.068);
    boot.castShadow = !isSoftwareGl;
    kneePivot.add(boot);

    const sole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.112, 0.118, 0.026, 16)), darkSteelMat);
    sole.scale.set(1.02, 1.0, 1.54);
    sole.position.set(0, -0.29, 0.068);
    kneePivot.add(sole);

    return { hipPivot, kneePivot };
  }

  const leftLeg = buildArmoredLeg(-1);
  const rightLeg = buildArmoredLeg(1);

  // --- Sculpted Engraved Torso Armor + Green Tunic Skirt ---
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.49, 0.02),
    new THREE.Vector2(0.51, 0.24),
    new THREE.Vector2(0.5, 0.56),
    new THREE.Vector2(0.47, 0.84),
    new THREE.Vector2(0.32, 0.99),
    new THREE.Vector2(0.19, 1.03),
    new THREE.Vector2(0.0, 1.03),
  ];
  const torsoMesh = new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, 32)), armorPlateMat);
  torsoMesh.scale.set(1.06, 1.0, 0.8);
  torsoMesh.castShadow = !isSoftwareGl;
  torsoMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(torsoMesh);

  const tunicFlap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.45, 0.52, 0.34, 24, 1, true)),
    hoodMat
  );
  tunicFlap.scale.set(1.08, 1.0, 0.82);
  tunicFlap.position.set(0, 0.06, 0);
  bodyPivot.add(tunicFlap);

  const belt = new THREE.Mesh(track(new THREE.CylinderGeometry(0.46, 0.47, 0.1, 28)), darkSteelMat);
  belt.scale.set(1.08, 1.0, 0.82);
  belt.position.set(0, 0.21, 0);
  bodyPivot.add(belt);

  const beltBuckle = new THREE.Mesh(track(new THREE.BoxGeometry(0.17, 0.125, 0.06)), steelMat);
  beltBuckle.position.set(0, 0.21, 0.39);
  bodyPivot.add(beltBuckle);

  // Chainmail gorget neck guard
  const gorget = new THREE.Mesh(track(new THREE.CylinderGeometry(0.185, 0.23, 0.28, 22)), chainmailMat);
  gorget.position.set(0, 1.06, 0.01);
  bodyPivot.add(gorget);

  // Thick folded Forest-Green Neck Cowl / Scarf across upper chest & collarbones
  const cowlGroup = new THREE.Group();
  bodyPivot.add(cowlGroup);

  const mainCowlCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.46, 0.88, -0.08),
    new THREE.Vector3(-0.34, 0.86, 0.26),
    new THREE.Vector3(-0.08, 0.77, 0.39),
    new THREE.Vector3(0.22, 0.82, 0.35),
    new THREE.Vector3(0.46, 0.9, -0.05),
    new THREE.Vector3(0.28, 0.99, -0.3),
    new THREE.Vector3(-0.28, 0.99, -0.3),
    new THREE.Vector3(-0.46, 0.88, -0.08),
  ]);
  const cowlMain = new THREE.Mesh(track(new THREE.TubeGeometry(mainCowlCurve, 40, 0.125, 14, true)), hoodMat);
  cowlMain.scale.set(1.02, 0.9, 1.02);
  cowlGroup.add(cowlMain);

  const upperCowlFold = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.275, 0.075, 12, 28, Math.PI * 1.45)),
    hoodMat
  );
  upperCowlFold.rotation.set(Math.PI / 2 + 0.18, 0, Math.PI * 0.78);
  upperCowlFold.position.set(0, 0.93, 0.07);
  cowlGroup.add(upperCowlFold);

  // Draped Pleated Shoulder Cloak Mantles
  for (const side of [-1, 1] as const) {
    for (let fold = 0; fold < 3; fold++) {
      const drapeCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (0.28 + fold * 0.065), 1.02 - fold * 0.03, -0.18),
        new THREE.Vector3(side * (0.48 + fold * 0.055), 0.92 - fold * 0.04, 0.06),
        new THREE.Vector3(side * (0.39 + fold * 0.035), 0.62 - fold * 0.04, 0.26),
      ]);
      const drapeFold = new THREE.Mesh(
        track(new THREE.TubeGeometry(drapeCurve, 18, 0.062 - fold * 0.008, 10, false)),
        hoodMat
      );
      cowlGroup.add(drapeFold);
    }
  }

  // --- Ornate Silver Cloak Medallions & Draped Link Chain ---
  const leftMedallion = new THREE.Group();
  leftMedallion.position.set(-0.31, 0.71, 0.39);
  leftMedallion.rotation.set(-0.18, -0.34, 0);
  bodyPivot.add(leftMedallion);

  const medDiscGeo = track(new THREE.CylinderGeometry(0.118, 0.122, 0.024, 24));
  const medRimGeo = track(new THREE.TorusGeometry(0.112, 0.014, 10, 28));

  const leftDisc = new THREE.Mesh(medDiscGeo, darkSteelMat);
  leftDisc.rotation.x = Math.PI / 2;
  const leftRim = new THREE.Mesh(medRimGeo, silverShineMat);
  leftRim.position.z = 0.01;
  leftMedallion.add(leftDisc, leftRim);

  for (let ray = 0; ray < 8; ray++) {
    const a = (ray / 8) * Math.PI * 2;
    const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.022, 0.092, 6)), silverShineMat);
    spike.position.set(Math.cos(a) * 0.048, Math.sin(a) * 0.048, 0.016);
    spike.rotation.z = a - Math.PI / 2;
    spike.scale.set(1.0, 1.0, 0.42);
    leftMedallion.add(spike);
  }
  const ruby = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.022, 1)), rubyGemMat);
  ruby.position.z = 0.024;
  leftMedallion.add(ruby);

  const rightMedallion = new THREE.Group();
  rightMedallion.position.set(0.31, 0.71, 0.39);
  rightMedallion.rotation.set(-0.18, 0.34, 0);
  bodyPivot.add(rightMedallion);

  const rightDisc = new THREE.Mesh(medDiscGeo, steelMat);
  rightDisc.rotation.x = Math.PI / 2;
  const rightRim = new THREE.Mesh(medRimGeo, silverShineMat);
  rightRim.position.z = 0.01;
  rightMedallion.add(rightDisc, rightRim);

  const crossV = new THREE.Mesh(track(new THREE.BoxGeometry(0.038, 0.2, 0.018)), silverShineMat);
  crossV.position.z = 0.012;
  const crossH = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.038, 0.018)), silverShineMat);
  crossH.position.z = 0.012;
  const buckleOuter = new THREE.Mesh(track(new THREE.BoxGeometry(0.072, 0.082, 0.026)), silverShineMat);
  buckleOuter.position.z = 0.016;
  const buckleInner = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.046, 0.03)), darkSteelMat);
  buckleInner.position.z = 0.018;
  rightMedallion.add(crossV, crossH, buckleOuter, buckleInner);

  const chainCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.24, 0.69, 0.415),
    new THREE.Vector3(-0.12, 0.625, 0.45),
    new THREE.Vector3(0.0, 0.605, 0.46),
    new THREE.Vector3(0.12, 0.625, 0.45),
    new THREE.Vector3(0.24, 0.69, 0.415),
  ]);
  const linkGeo = track(new THREE.TorusGeometry(0.024, 0.0085, 8, 14));
  const linkCount = 13;
  for (let i = 0; i < linkCount; i++) {
    const u = i / (linkCount - 1);
    const pt = chainCurve.getPoint(u);
    const link = new THREE.Mesh(linkGeo, silverShineMat);
    link.position.copy(pt);
    link.scale.set(1.3, 0.8, 1.0);
    link.rotation.set(i % 2 === 0 ? 0.35 : 1.25, 0.1, (u - 0.5) * 0.4);
    bodyPivot.add(link);
  }

  // --- Flowing Forest-Green Cape Hanging Behind Armor ---
  const capePivot = new THREE.Group();
  capePivot.position.set(0, 0.96, -0.24);
  bodyPivot.add(capePivot);

  const capeGeo = track(new THREE.CylinderGeometry(0.36, 0.68, 1.46, 20, 4, true, Math.PI * 0.58, Math.PI * 0.84));
  const capeMesh = new THREE.Mesh(capeGeo, hoodMat);
  capeMesh.position.set(0, -0.74, -0.06);
  capeMesh.scale.set(1.15, 1.0, 0.55);
  capeMesh.castShadow = !isSoftwareGl;
  capePivot.add(capeMesh);

  // --- Armored Shoulders, Steel Pauldrons & 5-Finger Metal Gauntlets ---
  const shoulderX = 0.5;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-shoulderX, 0.87, 0);
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(shoulderX, 0.87, 0);
  bodyPivot.add(leftShoulder, rightShoulder);

  function buildArmoredArm(side: -1 | 1, shoulderGroup: THREE.Group) {
    const pauldronMain = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.185, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      steelMat
    );
    pauldronMain.position.set(side * 0.04, -0.02, 0);
    pauldronMain.rotation.z = -side * 0.45;
    shoulderGroup.add(pauldronMain);

    const pauldronTrim = new THREE.Mesh(track(new THREE.TorusGeometry(0.165, 0.018, 8, 22, Math.PI * 1.15)), silverShineMat);
    pauldronTrim.position.set(side * 0.07, -0.08, 0);
    pauldronTrim.rotation.set(Math.PI / 2, side * 0.4, 0);
    shoulderGroup.add(pauldronTrim);

    const upperArm = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.114, 0.28, 8, 16)), darkTrouserMat);
    upperArm.position.set(side * 0.05, -0.18, 0);
    upperArm.rotation.z = side * 0.18;
    upperArm.castShadow = !isSoftwareGl;
    shoulderGroup.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.1, -0.36, 0.02);
    shoulderGroup.add(elbow);

    const elbowGuard = new THREE.Mesh(track(new THREE.SphereGeometry(0.105, 12, 10)), steelMat);
    elbowGuard.position.set(0, 0, -0.04);
    elbow.add(elbowGuard);

    const vambrace = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.098, 0.23, 8, 16)), darkSteelMat);
    vambrace.position.set(0, -0.14, 0.06);
    vambrace.rotation.x = -0.35;
    vambrace.castShadow = !isSoftwareGl;
    elbow.add(vambrace);

    const cuff = new THREE.Mesh(track(new THREE.TorusGeometry(0.098, 0.02, 10, 18)), silverShineMat);
    cuff.rotation.x = Math.PI / 2 - 0.35;
    cuff.position.set(0, -0.26, 0.11);
    elbow.add(cuff);

    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.32, 0.15);
    const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.102, 16, 14)), steelMat);
    palm.scale.set(1.06, 0.88, 1.14);
    handGroup.add(palm);

    const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.028, 0.07, 6, 10)), darkSteelMat);
    thumb.position.set(-side * 0.084, 0.018, 0.034);
    thumb.rotation.set(0.25, 0, side * 0.75);
    handGroup.add(thumb);

    const fingerSpecs = [
      { x: -0.058, len: 0.07, curl: 0.55 },
      { x: -0.02, len: 0.08, curl: 0.6 },
      { x: 0.02, len: 0.074, curl: 0.64 },
      { x: 0.056, len: 0.058, curl: 0.68 },
    ];
    fingerSpecs.forEach(({ x, len, curl }) => {
      const finger = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.021, len, 6, 10)), steelMat);
      finger.position.set(x, -0.068, 0.058);
      finger.rotation.x = curl;
      handGroup.add(finger);
    });

    elbow.add(handGroup);
    return { elbow, handGroup };
  }

  const leftArm = buildArmoredArm(-1, leftShoulder);
  const rightArm = buildArmoredArm(1, rightShoulder);

  // --- Neck & Head Pivot ---
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.145, 0.175, 0.24, 20)), chainmailMat);
  neck.position.set(0, 1.12, 0);
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.56, 0.02);
  bodyPivot.add(headPivot);

  // Inner dark/skin skull cleanly behind mask (radius 0.45 so it never pokes through steel)
  const headGeo = track(createInnerSkullGeometry());
  const headMesh = new THREE.Mesh(headGeo, innerSkinMat);
  headMesh.name = 'HeadMorphMesh';
  headMesh.morphTargetDictionary = {
    jawOpen: 0,
    mouthWide: 1,
    mouthPucker: 2,
    cheekPuff: 3,
  };
  headMesh.morphTargetInfluences = [0, 0, 0, 0];
  headPivot.add(headMesh);

  // --- Intense Human Eyes Perfectly Framed Inside the Mask's Eye Apertures ---
  interface EyeParts {
    group: THREE.Group;
    irisPivot: THREE.Group;
    upperLid: THREE.Mesh;
    lowerLid: THREE.Mesh;
  }

  function buildDoomEye(side: -1 | 1): EyeParts {
    const eyeGroup = new THREE.Group();
    // Centered exactly inside the sculpted eye cutout (u = ±0.39 -> x ≈ ±0.19, y ≈ 0.092, z ≈ 0.43)
    eyeGroup.position.set(side * 0.19, 0.092, 0.42);
    eyeGroup.rotation.y = side * 0.22;
    headPivot.add(eyeGroup);

    const socketSkin = new THREE.Mesh(track(new THREE.PlaneGeometry(0.22, 0.13)), innerSkinMat);
    socketSkin.position.set(0, 0, -0.015);
    eyeGroup.add(socketSkin);

    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.072, 22, 16)), scleraMat);
    sclera.scale.set(1.12, 0.88, 0.65);
    eyeGroup.add(sclera);

    const irisPivot = new THREE.Group();
    eyeGroup.add(irisPivot);

    const irisDisc = new THREE.Mesh(track(new THREE.CircleGeometry(0.044, 24)), irisMat);
    irisDisc.position.set(0, 0, 0.049);
    irisPivot.add(irisDisc);

    const catch1 = new THREE.Mesh(track(new THREE.SphereGeometry(0.01, 8, 8)), catchlightMat);
    catch1.position.set(0.016, 0.018, 0.052);
    irisPivot.add(catch1);

    const upperLid = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.078, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      innerSkinMat
    );
    upperLid.scale.set(1.14, 0.9, 0.72);
    upperLid.rotation.x = -0.66;
    eyeGroup.add(upperLid);

    const lowerLid = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.077, 18, 12, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)),
      innerSkinMat
    );
    lowerLid.scale.set(1.14, 0.9, 0.72);
    lowerLid.rotation.x = 0.6;
    eyeGroup.add(lowerLid);

    return { group: eyeGroup, irisPivot, upperLid, lowerLid };
  }

  const leftEye = buildDoomEye(-1);
  const rightEye = buildDoomEye(1);

  const browGeo = track(new THREE.CapsuleGeometry(0.013, 0.095, 6, 10));
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.19, 0.145, 0.455);
  leftBrow.rotation.set(0, -0.22, Math.PI / 2 - 0.14);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.19, 0.145, 0.455);
  rightBrow.rotation.set(0, 0.22, Math.PI / 2 + 0.14);
  headPivot.add(leftBrow, rightBrow);

  // --- Sculpted Seamless Steel Faceplate Mask + Articulated Lower Jaw ---
  const { upperGeo, jawGeo } = createDoomMaskGeometries();
  track(upperGeo);
  track(jawGeo);

  const upperMaskMesh = new THREE.Mesh(upperGeo, steelMat);
  upperMaskMesh.castShadow = !isSoftwareGl;
  upperMaskMesh.receiveShadow = !isSoftwareGl;
  headPivot.add(upperMaskMesh);

  // Flush Raised Steel Rivets placed via exact `sampleMaskSurface(u, y)` coordinates!
  const rivetGeo = track(new THREE.SphereGeometry(0.0155, 10, 8));
  const rivetUVs: Array<[number, number]> = [
    // Forehead V-plate rivets
    [-0.14, 0.34],
    [0.14, 0.34],
    [-0.38, 0.27],
    [0.38, 0.27],
    [-0.58, 0.19],
    [0.58, 0.19],
    // Under-eye & cheekbone rivets
    [-0.24, -0.02],
    [0.24, -0.02],
    [-0.48, -0.01],
    [0.48, -0.01],
    [-0.66, -0.04],
    [0.66, -0.04],
    // Side temple & jawline rivets
    [-0.72, -0.14],
    [0.72, -0.14],
    [-0.68, -0.24],
    [0.68, -0.24],
  ];
  rivetUVs.forEach(([ru, ry]) => {
    const [rx, py, rz] = sampleMaskSurface(ru, ry);
    const radialLen = Math.hypot(rx, rz) || 1;
    const rivet = new THREE.Mesh(rivetGeo, rivetMat);
    rivet.position.set(rx + (rx / radialLen) * 0.005, py, rz + (rz / radialLen) * 0.005);
    headPivot.add(rivet);
  });

  // Dark recessed mouth cavity behind the grille opening
  const mouthCavity = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.11, 0.075)), shadowCavityMat);
  mouthCavity.position.set(0, -0.23, 0.435);
  headPivot.add(mouthCavity);

  // Subtle metallic voice core visible inside open jaw
  const vocoderMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.1,
      roughness: 0.3,
      metalness: 0.8,
    })
  );
  const vocoderBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.21, 0.028, 0.036)), vocoderMat);
  vocoderBar.position.set(0, -0.228, 0.472);
  headPivot.add(vocoderBar);

  // Upper horizontal grille rib right along top lip edge
  const mouthGrilleUpper = new THREE.Mesh(track(new THREE.BoxGeometry(0.285, 0.018, 0.04)), darkSteelMat);
  mouthGrilleUpper.position.set(0, -0.192, 0.502);
  headPivot.add(mouthGrilleUpper);

  // Articulated Lower Jaw Pivot holding the contoured steel chin/jaw mesh + lower grille bars!
  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.21, 0.12);
  headPivot.add(jawPivot);

  const jawMesh = new THREE.Mesh(jawGeo, steelMat);
  jawMesh.position.set(0, 0.21, -0.12);
  jawMesh.castShadow = !isSoftwareGl;
  jawPivot.add(jawMesh);

  // Horizontal lower grille bar & 3 vertical vent dividers moving cleanly with jaw
  const mouthGrilleLower = new THREE.Mesh(track(new THREE.BoxGeometry(0.285, 0.018, 0.04)), silverShineMat);
  mouthGrilleLower.position.set(0, -0.055, 0.376);
  jawPivot.add(mouthGrilleLower);

  for (const vx of [-0.095, 0.0, 0.095]) {
    const ventBar = new THREE.Mesh(track(new THREE.BoxGeometry(0.018, 0.068, 0.038)), darkSteelMat);
    ventBar.position.set(vx, -0.025, 0.372);
    jawPivot.add(ventBar);
  }

  // Chin armor rivets placed on lower jaw surface!
  for (const side of [-1, 1] as const) {
    const [cx, cy, cz] = sampleMaskSurface(side * 0.42, -0.33);
    const cLen = Math.hypot(cx, cz) || 1;
    const chinRivet = new THREE.Mesh(rivetGeo, rivetMat);
    chinRivet.position.set(cx + (cx / cLen) * 0.005, cy + 0.21, cz - 0.12 + (cz / cLen) * 0.005);
    jawPivot.add(chinRivet);
  }

  // --- True Front-Opening (+Z) Forest-Green Draped Hood ---
  const hoodGroup = new THREE.Group();
  headPivot.add(hoodGroup);

  const outerHoodGeo = track(createDoomHoodGeometry(0));
  const outerHood = new THREE.Mesh(outerHoodGeo, hoodMat);
  outerHood.castShadow = !isSoftwareGl;
  hoodGroup.add(outerHood);

  const innerHoodGeo = track(createDoomHoodGeometry(-0.025));
  const innerHood = new THREE.Mesh(innerHoodGeo, hoodShadowMat);
  hoodGroup.add(innerHood);

  // Thick folded V-rim along the front edge of the hood framing the iron mask!
  for (const side of [-1, 1] as const) {
    const rimCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.71, 0.49),
      new THREE.Vector3(side * 0.28, 0.56, 0.46),
      new THREE.Vector3(side * 0.46, 0.18, 0.41),
      new THREE.Vector3(side * 0.46, -0.28, 0.36),
      new THREE.Vector3(side * 0.4, -0.58, 0.24),
    ]);
    const hoodRim = new THREE.Mesh(track(new THREE.TubeGeometry(rimCurve, 28, 0.088, 12, false)), hoodMat);
    hoodGroup.add(hoodRim);

    const innerFoldCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.67, 0.52),
      new THREE.Vector3(side * 0.26, 0.52, 0.49),
      new THREE.Vector3(side * 0.42, 0.16, 0.43),
      new THREE.Vector3(side * 0.42, -0.26, 0.36),
    ]);
    const innerFold = new THREE.Mesh(
      track(new THREE.TubeGeometry(innerFoldCurve, 24, 0.058, 10, false)),
      hoodMat
    );
    hoodGroup.add(innerFold);
  }

  // --- Universal 10-Reaction 3D VFX + 6 Viral Props ---
  const universalVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.19,
    eyeY: 0.02,
    faceZ: 0.54,
    orbitRadius: 0.82,
    veinPos: [0.24, 0.34, 0.54],
  });

  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: rightArm.handGroup,
    leftHandPivot: leftArm.handGroup,
    isAnimal: false,
    eyeY: 0.092,
    eyeZ: 0.56,
    crownY: 0.76,
    headScale: 1.06,
  });

  applyUniversalCustomization(
    config,
    {
      root,
      headPivot,
      bodyPivot,
      leftHandPivot: leftArm.handGroup,
      rightHandPivot: rightArm.handGroup,
      eyeY: 0.092,
      eyeZ: 0.56,
      crownY: 0.76,
      headScale: 1.06,
      outfitMats: [hoodMat],
      accentMats: [armorPlateMat],
      bottomMats: [hoodShadowMat],
    },
    track
  );

  // Idle breathing AnimationMixer clip
  const mixer = new THREE.AnimationMixer(root);
  const breathTimes = [0, 1.5, 3.0];
  const breathScale = [1, 1, 1, 1.018, 1.022, 1.02, 1, 1, 1];
  const breathTrack = new THREE.VectorKeyframeTrack('BodyPivot.scale', breathTimes, breathScale);
  const breathClip = new THREE.AnimationClip('IdleBreathing', 3.0, [breathTrack]);
  const breathAction = mixer.clipAction(breathClip);
  breathAction.loop = THREE.LoopRepeat;
  breathAction.play();

  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };
  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(8);
  let smoothedEnergy = 0;
  let speechAccent = 0;
  let shockRecoil = 0;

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

    const bilabialSeal = THREE.MathUtils.clamp(vMBP * 1.15, 0, 1);
    const rawMouthOpen = THREE.MathUtils.clamp(
      vAA * 1.12 + vOH * 0.85 + vIH * 0.56 + vEE * 0.42 + vOU * 0.38 + vFV * 0.18,
      0,
      1.2
    );
    const mouthOpen = rawMouthOpen * (1 - bilabialSeal * 0.92);
    const mouthWide = THREE.MathUtils.clamp(vEE * 1.05 + vIH * 0.5 - vOU * 0.65, -0.6, 1.0);
    const mouthPucker = THREE.MathUtils.clamp(vOU * 1.05 + vOH * 0.7, 0, 1.1);

    if (headMesh.morphTargetInfluences) {
      headMesh.morphTargetInfluences[0] = THREE.MathUtils.clamp(mouthOpen, 0, 1.1);
      headMesh.morphTargetInfluences[1] = Math.max(0, mouthWide);
      headMesh.morphTargetInfluences[2] = mouthPucker;
      headMesh.morphTargetInfluences[3] = bilabialSeal * 0.4;
    }

    // Articulate the sculpted steel jaw cleanly at jawPivot
    const effectiveOpen = Math.max(
      mouthOpen,
      state.reaction === 'shocked' && !isSpeaking ? 0.35 : 0
    );
    jawPivot.rotation.x = effectiveOpen * 0.25;
    jawPivot.position.y = -0.21 - effectiveOpen * 0.048;
    mouthCavity.scale.set(
      1.0 + mouthWide * 0.12 - mouthPucker * 0.16,
      0.7 + effectiveOpen * 1.15,
      1.0
    );
    vocoderMat.emissiveIntensity = 0.08 + smoothedEnergy * 0.75 + effectiveOpen * 0.35;

    // Blinking + stern/expressive eyes framed cleanly inside steel mask cutouts
    const blinkCycle = t % 3.8;
    const blinkAmount = blinkCycle > 3.64 ? Math.sin(((blinkCycle - 3.64) / 0.16) * Math.PI) : 0;

    const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? 'angry';
    let upperLidBase = -0.6;
    let lowerLidBase = 0.56;
    let upperLidZ = -0.14;
    let pupilScale = 1.0;

    if (activeReaction === 'sad' || activeReaction === 'crying') {
      upperLidBase = -0.44;
      upperLidZ = 0.22;
    } else if (activeReaction === 'shocked' || activeReaction === 'scared') {
      upperLidBase = -0.92;
      lowerLidBase = 0.74;
      upperLidZ = 0.04;
      pupilScale = 0.76;
    } else if (activeReaction === 'sleepy') {
      upperLidBase = -0.22 + Math.sin(t * 1.2) * 0.05;
    } else if (activeReaction === 'laughing' || activeReaction === 'party') {
      lowerLidBase = 0.34 - smoothedEnergy * 0.1;
      upperLidZ = 0.0;
    } else if (activeReaction === 'love') {
      pupilScale = 1.14;
      upperLidZ = 0.04;
    } else {
      upperLidBase = -0.56 - smoothedEnergy * 0.06;
      upperLidZ = -0.16;
    }

    const sm = updateNaturalSpeechMotion(speechMotion, {
      timeSec: t,
      dt,
      isSpeaking,
      energy: smoothedEnergy,
      onsetStrength: state.onsetStrength ?? 0,
      reaction: activeReaction,
      action: activeAction,
      intensity: state.talkingMotionIntensity,
      personality: 'calm',
      hasCustomMotion: Boolean(state.customPoseOverride),
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      seedOffset: 8.1,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });

    const blinkCloseUpper = THREE.MathUtils.lerp(
      upperLidBase - sm.eyeWiden,
      0.02,
      Math.max(blinkAmount, sm.blinkAmount, sm.eyeDroop * 0.55)
    );
    const blinkCloseLower = THREE.MathUtils.lerp(lowerLidBase + sm.eyeWiden * 0.22, 0.02, blinkAmount * 0.6);

    leftEye.upperLid.rotation.x = blinkCloseUpper;
    rightEye.upperLid.rotation.x = blinkCloseUpper;
    leftEye.upperLid.rotation.z = upperLidZ;
    rightEye.upperLid.rotation.z = -upperLidZ;
    leftEye.lowerLid.rotation.x = blinkCloseLower;
    rightEye.lowerLid.rotation.x = blinkCloseLower;

    const gazeX =
      activeReaction === 'shocked'
        ? Math.sin(t * 13) * 0.03
        : sm.gazeYaw + Math.sin(t * 0.85) * 0.025;
    const gazeY = sm.gazePitch + Math.cos(t * 0.65) * 0.015;
    leftEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    rightEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    leftEye.irisPivot.scale.setScalar(pupilScale);
    rightEye.irisPivot.scale.setScalar(pupilScale);

    leftBrow.position.y = 0.145 + sm.browLift + sm.browAsym * 0.014;
    rightBrow.position.y = 0.145 + sm.browLift - sm.browAsym * 0.014;
    leftBrow.rotation.z = sm.browAsym * 0.28;
    rightBrow.rotation.z = sm.browAsym * 0.28;

    const talkBounce = smoothedEnergy;
    const cmdBeat = Math.sin(t * 5.4) * talkBounce;

    // Always reset torso transform before reaction branch so sad/crying never accumulates BASE_BODY_Y
    bodyPivot.position.y = 0.02;
    bodyPivot.rotation.set(0, 0, 0);
    if (activeReaction === 'sad' || activeReaction === 'crying') {
      headPivot.rotation.x = 0.14 + Math.sin(t * 1.2) * 0.04;
      headPivot.rotation.y = Math.sin(t * 0.7) * 0.08;
      headPivot.rotation.z = -0.06;
      bodyPivot.rotation.x = 0.06;
      bodyPivot.rotation.z = 0;
      leftShoulder.rotation.set(0.14, 0, -0.12);
      rightShoulder.rotation.set(0.14, 0, 0.12);
      leftArm.elbow.rotation.set(-0.55, 0, 0.18);
      rightArm.elbow.rotation.set(-0.55, 0, -0.18);
    } else if (activeReaction === 'laughing' || activeReaction === 'party' || activeReaction === 'funny') {
      const bob = Math.sin(t * 7.2);
      headPivot.rotation.x = -0.06 + bob * 0.08;
      headPivot.rotation.y = Math.sin(t * 1.8) * 0.14;
      headPivot.rotation.z = bob * 0.08;
      bodyPivot.position.y = 0.02 + Math.abs(bob) * 0.045;
      bodyPivot.rotation.x = 0;
      bodyPivot.rotation.z = bob * 0.04;
      leftShoulder.rotation.set(-0.55 + bob * 0.25, 0.15, -0.35);
      rightShoulder.rotation.set(-0.55 - bob * 0.25, -0.15, 0.35);
      leftArm.elbow.rotation.set(-0.95, 0, 0.22);
      rightArm.elbow.rotation.set(-0.95, 0, -0.22);
    } else if (activeReaction === 'shocked' || activeReaction === 'scared') {
      headPivot.rotation.x = -0.08 - shockRecoil * 0.12;
      headPivot.rotation.y = Math.sin(t * 16) * 0.02;
      headPivot.rotation.z = 0;
      bodyPivot.position.y = 0.02 + shockRecoil * 0.05;
      bodyPivot.rotation.x = -0.04;
      bodyPivot.rotation.z = 0;
      leftShoulder.rotation.set(-0.9 - shockRecoil * 0.2, 0.2, -0.36);
      rightShoulder.rotation.set(-0.9 - shockRecoil * 0.2, -0.2, 0.36);
      leftArm.elbow.rotation.set(-1.3, 0, 0.32);
      rightArm.elbow.rotation.set(-1.3, 0, -0.32);
    } else {
      headPivot.rotation.x = 0.04 + Math.abs(cmdBeat) * 0.07;
      headPivot.rotation.y = Math.sin(t * 0.9) * (0.06 + talkBounce * 0.08);
      headPivot.rotation.z = Math.sin(t * 1.3) * 0.025;
      bodyPivot.position.y = 0.02;
      bodyPivot.rotation.x = 0.03 + talkBounce * 0.04;
      bodyPivot.rotation.z = 0;
      leftShoulder.rotation.set(-0.26 - talkBounce * 0.16, 0.12, -0.16);
      rightShoulder.rotation.set(-0.52 - talkBounce * 0.42 + cmdBeat * 0.2, -0.18, 0.24);
      leftArm.elbow.rotation.set(-0.78, 0, 0.22);
      rightArm.elbow.rotation.set(-1.14 + cmdBeat * 0.26, 0, -0.24);
    }

    const isDefaultStillAngry = activeReaction === 'angry' && !state.reaction;
    universalVfx.group.visible = !isDefaultStillAngry && activeReaction !== 'angry';
    if (activeReaction !== 'angry') {
      universalVfx.update(activeReaction, t, smoothedEnergy, shockRecoil);
    } else if (state.reaction === 'angry' && smoothedEnergy > 0.25) {
      universalVfx.group.visible = true;
      universalVfx.update('angry', t, smoothedEnergy, shockRecoil);
    } else {
      universalVfx.group.visible = false;
    }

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
      bodyPivot.position.y = BASE_BODY_Y + bodyDeltaY + ap.bodyY + sm.bodyBounceY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.x += ap.bodyRotX + sm.bodyLeanX;
      bodyPivot.rotation.y = ap.bodyRotY + sm.bodyTwistY;
      bodyPivot.rotation.z += ap.bodyRotZ + sm.bodySwayZ;
    }

    const motionBillow =
      activeAction === 'run'
        ? 0.34 + Math.sin(t * 11) * 0.08
        : activeAction === 'walk'
          ? 0.16 + Math.sin(t * 6) * 0.05
          : activeAction === 'jump'
            ? 0.26
            : activeAction === 'dance'
              ? Math.sin(t * 5.2) * 0.12 + 0.12
              : 0.04 + Math.sin(t * 1.6) * 0.025;
    capePivot.rotation.x = motionBillow;
    capePivot.rotation.z = activeAction === 'dance' ? Math.sin(t * 4.5) * 0.08 : 0;

    leftLeg.hipPivot.rotation.x = ap.leftHipX + sm.leftHipAddX;
    rightLeg.hipPivot.rotation.x = ap.rightHipX + sm.rightHipAddX;
    leftLeg.hipPivot.rotation.z = sm.leftHipAddZ;
    rightLeg.hipPivot.rotation.z = sm.rightHipAddZ;
    leftLeg.kneePivot.rotation.x = ap.leftKneeX + sm.leftKneeAddX;
    rightLeg.kneePivot.rotation.x = ap.rightKneeX + sm.rightKneeAddX;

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
      leftArm.handGroup.rotation.x = sm.leftWristAddX;
      leftArm.handGroup.rotation.z = sm.leftWristAddZ;

      rightShoulder.rotation.x += ap.rightArmAddX + sm.rightShoulderAddX;
      rightShoulder.rotation.y += sm.rightShoulderAddY;
      rightShoulder.rotation.z += sm.rightShoulderAddZ;
      rightArm.elbow.rotation.x += sm.rightElbowAddX;
      rightArm.elbow.rotation.z += sm.rightElbowAddZ;
      rightArm.handGroup.rotation.x = sm.rightWristAddX;
      rightArm.handGroup.rotation.z = sm.rightWristAddZ;
    }

    if (hasCustomMotion) {
      headPivot.rotation.set(
        ap.headAddX + speechAccent * 0.04,
        ap.headAddY + (state.lookAtYaw ?? 0),
        ap.headAddZ
      );
    } else {
      headPivot.rotation.x += ap.headAddX + sm.headPitch + speechAccent * 0.03;
      headPivot.rotation.y += ap.headAddY + sm.headYaw + (state.lookAtYaw ?? 0);
      headPivot.rotation.z += ap.headAddZ + sm.headRoll;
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
