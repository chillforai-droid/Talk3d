import * as THREE from 'three';
import { REQUIRED_MORPH_TARGETS, type GeneratorFaceShape } from './types';

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0 || 1e-6)));
  return t * t * (3 - 2 * t);
}

/**
 * Builds a smooth sculpted stylized head / muzzle BufferGeometry with ALL 14
 * real vertex-deforming ARKit/Oculus lip-sync & expression morph targets.
 *
 * Every morph target genuinely moves lip, jaw, cheek, and mouth-corner vertices
 * so talking lip-sync, smiling, funneling, puckering, and jaw drops are real 3D deformation.
 */
export function buildSculptedHeadGeometry(options: {
  radiusX: number;
  radiusY: number;
  radiusZ: number;
  faceShape: GeneratorFaceShape;
  snoutLength?: number;
  snoutWidth?: number;
  snoutCenterY?: number;
  widthSegments?: number;
  heightSegments?: number;
}): THREE.BufferGeometry {
  const wSeg = options.widthSegments ?? 32;
  const hSeg = options.heightSegments ?? 24;
  const baseGeo = new THREE.SphereGeometry(1, wSeg, hSeg);
  const pos = baseGeo.attributes.position as THREE.BufferAttribute;
  const vertCount = pos.count;

  const {
    radiusX,
    radiusY,
    radiusZ,
    faceShape,
    snoutLength = 0,
    snoutWidth = 0.42,
    snoutCenterY = -0.22,
  } = options;

  // 1. Sculpt stylized anatomical head silhouette (cheeks, forehead, chin, jaw, optional snout)
  for (let i = 0; i < vertCount; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const isFront = smoothstep(-0.1, 0.5, z);
    const absX = Math.abs(x);

    // Subtle cheek fullness for appealing animated-movie face shape
    const cheekBand = Math.exp(-Math.pow((y + 0.14) / 0.34, 2));
    const cheekWidth = Math.exp(-Math.pow((absX - 0.55) / 0.35, 2));
    const cheekPush = cheekBand * cheekWidth * isFront * (faceShape === 'round' ? 0.14 : 0.085);

    // Chin & jaw taper
    const lowerMask = smoothstep(-0.08, -0.82, y);
    let jawScaleX = 1.0;
    if (faceShape === 'heart') jawScaleX = 1 - lowerMask * 0.28;
    else if (faceShape === 'oval') jawScaleX = 1 - lowerMask * 0.16;
    else if (faceShape === 'square') jawScaleX = 1 - lowerMask * 0.04;
    else jawScaleX = 1 - lowerMask * 0.08;

    // Gentle brow ridge & slight flattened temples
    const browRidge = Math.exp(-Math.pow((y - 0.28) / 0.18, 2)) * isFront * 0.045;

    x = x * jawScaleX * radiusX;
    y = y * radiusY;
    z = (z + cheekPush + browRidge) * radiusZ;

    // Sculpted animal muzzle/snout seamlessly blended from the face
    if (snoutLength > 0.001 && z > 0) {
      const sy = (pos.getY(i) - snoutCenterY) / 0.38;
      const sx = pos.getX(i) / snoutWidth;
      const r2 = sx * sx + sy * sy;
      const mask = Math.max(0, 1 - r2);
      const snoutProfile = mask * mask * smoothstep(0.1, 0.65, pos.getZ(i));
      z += snoutProfile * snoutLength;
      y -= snoutProfile * snoutLength * 0.08;
    }

    pos.setXYZ(i, x, y, z);
  }
  baseGeo.computeVertexNormals();

  // 2. Build all 14 real vertex-deforming morph targets (restrained, natural anatomy so lip-sync never swallows nose/lips)
  const mouthY = snoutLength > 0.001 ? snoutCenterY * radiusY - 0.032 : -0.34 * radiusY;
  const mouthHalfW = radiusX * (snoutLength > 0.001 ? 0.36 : 0.28);
  const mouthFrontZ = radiusZ * 0.42;

  const morphTargets: THREE.Float32BufferAttribute[] = [];

  for (const name of REQUIRED_MORPH_TARGETS) {
    const arr = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);

      const frontMask = smoothstep(mouthFrontZ * 0.35, mouthFrontZ + snoutLength * 0.35 + radiusZ * 0.35, vz);
      const xMask = 1 - smoothstep(mouthHalfW * 0.65, mouthHalfW * 1.45, Math.abs(vx));
      // Bell-shaped lower jaw zone so only the chin/lower lip moves (never stretching the whole lower face downward!)
      const yLowerMask =
        (1 - smoothstep(mouthY - radiusY * 0.02, mouthY + radiusY * 0.08, vy)) *
        smoothstep(mouthY - radiusY * 0.46, mouthY - radiusY * 0.08, vy);
      const yUpperMask =
        smoothstep(mouthY - radiusY * 0.04, mouthY + radiusY * 0.08, vy) *
        (1 - smoothstep(mouthY + radiusY * 0.1, mouthY + radiusY * 0.22, vy));
      const cornerMask =
        Math.exp(-Math.pow((Math.abs(vx) - mouthHalfW * 0.85) / (mouthHalfW * 0.36), 2)) *
        Math.exp(-Math.pow((vy - mouthY) / (radiusY * 0.12), 2)) *
        frontMask;
      const lipRingMask =
        Math.exp(-Math.pow((vy - mouthY) / (radiusY * 0.12), 2)) *
        xMask *
        frontMask;
      const jawWeight = yLowerMask * xMask * frontMask;
      const upperLipW = yUpperMask * xMask * frontMask;

      let dx = 0;
      let dy = 0;
      let dz = 0;
      const s = radiusY;

      switch (name) {
        case 'jawOpen':
          dy = -jawWeight * s * 0.105;
          dz = -jawWeight * s * 0.024;
          break;
        case 'mouthOpen':
        case 'viseme_aa':
          dy = -jawWeight * s * 0.095 + upperLipW * s * 0.032;
          dz = -jawWeight * s * 0.018;
          break;
        case 'viseme_E':
          dy = -jawWeight * s * 0.045 + upperLipW * s * 0.022;
          dx = Math.sign(vx) * cornerMask * s * 0.048;
          break;
        case 'viseme_I':
          dy = -jawWeight * s * 0.03 + upperLipW * s * 0.018;
          dx = Math.sign(vx) * cornerMask * s * 0.06;
          break;
        case 'viseme_O':
          dy = -jawWeight * s * 0.068 + upperLipW * s * 0.024;
          dx = -Math.sign(vx) * lipRingMask * s * 0.032;
          dz = lipRingMask * s * 0.028;
          break;
        case 'viseme_U':
        case 'mouthPucker':
          dy = -jawWeight * s * 0.028;
          dx = -Math.sign(vx) * lipRingMask * s * 0.046;
          dz = lipRingMask * s * 0.034;
          break;
        case 'mouthFunnel':
          dy = -jawWeight * s * 0.05 + upperLipW * s * 0.024;
          dx = -Math.sign(vx) * lipRingMask * s * 0.036;
          dz = lipRingMask * s * 0.028;
          break;
        case 'viseme_FF':
          dy = jawWeight * s * 0.026 - upperLipW * s * 0.014;
          dz = -jawWeight * s * 0.018;
          break;
        case 'viseme_PP':
        case 'mouthClose':
          dy = jawWeight * s * 0.022 - upperLipW * s * 0.022;
          dz = lipRingMask * s * 0.01;
          break;
        case 'viseme_TH':
          dy = -jawWeight * s * 0.038 + upperLipW * s * 0.016;
          dz = upperLipW * s * 0.012;
          break;
        case 'mouthSmile':
          dy = cornerMask * s * 0.058 + upperLipW * s * 0.014;
          dx = Math.sign(vx) * cornerMask * s * 0.048;
          dz = cornerMask * s * 0.012;
          break;
      }

      arr[i * 3] = vx + dx;
      arr[i * 3 + 1] = vy + dy;
      arr[i * 3 + 2] = vz + dz;
    }

    const attr = new THREE.Float32BufferAttribute(arr, 3);
    attr.name = name;
    morphTargets.push(attr);
  }

  baseGeo.morphAttributes.position = morphTargets;
  baseGeo.morphTargetsRelative = false;

  return baseGeo;
}

/**
 * Builds a smooth rounded anatomical limb geometry centered along the local -Y axis
 * starting from the joint origin (y = 0) down to (y = -length), with hemispherical
 * ball-joint caps overlapping slightly into neighboring sockets.
 *
 * Points are ordered strictly BOTTOM -> TOP so Three.js LatheGeometry emits outward normals.
 */
export function buildOrganicLimbGeometry(
  topRadius: number,
  midRadius: number,
  botRadius: number,
  length: number,
  radialSegments = 20
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const capSteps = 5;

  // Bottom hemispherical ball-joint cap (y = -length - r -> -length)
  for (let i = capSteps; i >= 0; i--) {
    const a = (i / capSteps) * (Math.PI / 2); // PI/2 = bottom pole, 0 = equator
    const r = Math.max(0.002, Math.cos(a) * botRadius);
    const y = -length - Math.sin(a) * botRadius * 0.72;
    pts.push(new THREE.Vector2(r, y));
  }

  // Smooth muscular shaft taper going upward toward joint origin
  pts.push(new THREE.Vector2(botRadius * 1.03, -length * 0.84));
  pts.push(new THREE.Vector2(midRadius * 0.98, -length * 0.64));
  pts.push(new THREE.Vector2(midRadius * 1.03, -length * 0.42));
  pts.push(new THREE.Vector2(topRadius * 0.99, -length * 0.18));

  // Top hemispherical ball-joint cap (y = 0 -> +r)
  for (let i = capSteps; i >= 0; i--) {
    const a = (i / capSteps) * (Math.PI / 2); // PI/2 = equator, 0 = top pole
    const r = Math.max(0.002, Math.sin(a) * topRadius);
    const y = Math.cos(a) * topRadius * 0.72;
    pts.push(new THREE.Vector2(r, y));
  }

  const geo = new THREE.LatheGeometry(pts, radialSegments);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Binds any BufferGeometry rigidly to a single bone index with valid normalized weights
 * (strictly sum = 1.0) so GLTFExporter writes valid SkinnedMesh skinning data.
 */
export function bindGeometrySingleBone(geo: THREE.BufferGeometry, boneIndex: number): THREE.BufferGeometry {
  const count = geo.attributes.position.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    skinIndices[i * 4] = boneIndex;
    skinWeights[i * 4] = 1.0;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return geo;
}

/**
 * Binds a geometry smoothly between two bone indices along local Y (yStart -> boneA, yEnd -> boneB).
 */
export function bindGeometryDualBoneY(
  geo: THREE.BufferGeometry,
  boneA: number,
  boneB: number,
  yStart: number,
  yEnd: number
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const t = smoothstep(yStart, yEnd, pos.getY(i));
    skinIndices[i * 4] = boneA;
    skinIndices[i * 4 + 1] = boneB;
    skinWeights[i * 4] = 1 - t;
    skinWeights[i * 4 + 1] = t;
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  return geo;
}
