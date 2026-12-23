import * as THREE from 'three';
import type {
  CharacterConfig,
  ReactionType,
  VisemeWeights,
} from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
import { applyUniversalCustomization } from './universalCustomizer';
import { createActionSmoother, updateActionPose } from './actionAnimator';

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

/**
 * Generates soft matte-satin micro-pebbled reptile skin PBR maps matching the cute
 * stylized 3D snake look (smooth velvety olive-lime green with delicate pore/scale grain).
 */
function createSnakeScaleTextures(bodyHex: string): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const cMap = document.createElement('canvas');
  cMap.width = size;
  cMap.height = size;
  const ctx = cMap.getContext('2d')!;

  const cBump = document.createElement('canvas');
  cBump.width = size;
  cBump.height = size;
  const bCtx = cBump.getContext('2d')!;

  const cRough = document.createElement('canvas');
  cRough.width = size;
  cRough.height = size;
  const rCtx = cRough.getContext('2d')!;

  const baseCol = new THREE.Color(bodyHex);
  const darkCol = baseCol.clone().multiplyScalar(0.84);
  const lightCol = baseCol.clone().lerp(new THREE.Color('#D9F99D'), 0.22);

  // Smooth base gradient for soft Pixar-style surface variation
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, `#${lightCol.getHexString()}`);
  baseGrad.addColorStop(0.55, `#${baseCol.getHexString()}`);
  baseGrad.addColorStop(1, `#${darkCol.getHexString()}`);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#7E7E7E';
  bCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#A0A0A0';
  rCtx.fillRect(0, 0, size, size);

  // Fine velvety micro-pebble grain (subtle, never harsh dark diamond grid)
  const step = 18;
  for (let row = -1; row <= Math.ceil(size / (step * 0.85)) + 1; row++) {
    const offset = (row % 2) * (step * 0.5);
    for (let col = -1; col <= Math.ceil(size / step) + 1; col++) {
      const cx = col * step + offset;
      const cy = row * (step * 0.85);

      const ag = ctx.createRadialGradient(cx, cy - 2, 1, cx, cy, step * 0.54);
      ag.addColorStop(0, 'rgba(255,255,235,0.06)');
      ag.addColorStop(0.75, 'rgba(255,255,255,0.0)');
      ag.addColorStop(1, 'rgba(28,48,12,0.08)');
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.ellipse(cx, cy, step * 0.46, step * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      const bg = bCtx.createRadialGradient(cx, cy - 2, 1, cx, cy, step * 0.52);
      bg.addColorStop(0, '#9C9C9C');
      bg.addColorStop(0.75, '#808080');
      bg.addColorStop(1, '#686868');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, step * 0.44, step * 0.4, 0, 0, Math.PI * 2);
      bCtx.fill();

      rCtx.fillStyle = '#929292';
      rCtx.beginPath();
      rCtx.ellipse(cx, cy, step * 0.36, step * 0.32, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  const wrap = (canvas: HTMLCanvasElement, srgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(4, 2);
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: wrap(cMap, true),
    bumpMap: wrap(cBump, false),
    roughnessMap: wrap(cRough, false),
  };
}

function createSnakeIrisTexture(irisHex: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  const base = new THREE.Color(irisHex);
  const bright = base.clone().lerp(new THREE.Color('#D99B43'), 0.42);
  const rim = base.clone().multiplyScalar(0.38);

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(cx, cy, r * 0.16, cx, cy, r);
  grad.addColorStop(0, `#${bright.getHexString()}`);
  grad.addColorStop(0.56, `#${base.getHexString()}`);
  grad.addColorStop(0.86, `#${rim.getHexString()}`);
  grad.addColorStop(1, '#120b05');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Warm lower amber bounce glow
  const bounce = ctx.createRadialGradient(cx, cy + r * 0.36, 2, cx, cy + r * 0.36, r * 0.48);
  bounce.addColorStop(0, 'rgba(255,226,162,0.52)');
  bounce.addColorStop(1, 'rgba(255,226,162,0)');
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.86, 0, Math.PI * 2);
  ctx.fill();

  // Large friendly rounded dark pupil
  ctx.fillStyle = '#120A05';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.48, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a smooth variable-radius tubular mesh along a CatmullRomCurve3 so the
 * coiled body, S-curved neck, and gracefully curled tail tip taper organically
 * with zero harsh cone seams.
 */
function buildTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  tubularSegments: number,
  radialSegments: number,
  radiusFn: (u: number) => number,
  flattenY = 1.0
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, tubularSegments, 1.0, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const offset = new THREE.Vector3();

  const ringStride = radialSegments + 1;
  for (let i = 0; i <= tubularSegments; i++) {
    const u = i / tubularSegments;
    const r = radiusFn(u);
    curve.getPointAt(u, center);
    for (let j = 0; j < ringStride; j++) {
      const idx = i * ringStride + j;
      offset.fromBufferAttribute(pos, idx).sub(center);
      pos.setXYZ(
        idx,
        center.x + offset.x * r,
        center.y + offset.y * r * flattenY,
        center.z + offset.z * r
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Picks natural cute-snake body & belly colors even if the uploaded config carries
 * a human placeholder skin tone or very dark value.
 */
function resolveSnakeColors(config: CharacterConfig): {
  bodyHex: string;
  bellyHex: string;
  eyeHex: string;
  tongueHex: string;
} {
  const custom = config.customRig;
  const rawBody = (custom?.palette.skinColor || config.skinColor || '').trim();
  const rawBelly = (custom?.palette.outfitColor || config.outfitColor || '').trim();

  const bodyCol = new THREE.Color(/^#[0-9a-fA-F]{6}$/.test(rawBody) ? rawBody : '#83B342');
  const bellyCol = new THREE.Color(/^#[0-9a-fA-F]{6}$/.test(rawBelly) ? rawBelly : '#F2B55A');

  const bodyHsl = { h: 0, s: 0, l: 0 };
  bodyCol.getHSL(bodyHsl);
  const bodyHex =
    bodyHsl.l < 0.14 ? '#83B342' : `#${bodyCol.getHexString().toUpperCase()}`;

  const bellyHsl = { h: 0, s: 0, l: 0 };
  bellyCol.getHSL(bellyHsl);
  const bellyHex =
    bellyHsl.l < 0.18 || (bellyHsl.s < 0.08 && bellyHsl.l > 0.9)
      ? '#F2B55A'
      : `#${bellyCol.getHexString().toUpperCase()}`;

  const rawEye = (custom?.palette.eyeColor || config.eyeColor || '').trim();
  const eyeHex = /^#[0-9a-fA-F]{6}$/.test(rawEye) ? rawEye : '#6E4514';

  return {
    bodyHex,
    bellyHex,
    eyeHex,
    tongueHex: '#EA8A7C',
  };
}

/**
 * Builds an expressive, full-360°, Pixar-style cute 3D Talking Snake rig
 * (plush coiled olive-green body with scalloped golden belly scutes, rising S-curved neck
 * with ventral chest plates, graceful golden-tipped curled tail, broad smiling golden snout
 * with cheek dimples & recessed nostrils, articulated lower jaw & glossy pink tongue, and
 * big warm amber-brown eyes).
 * Implements the complete TalkingRigHandle contract for Studio, Story, Motion Mimic & GLB Export.
 */
export function buildSnakeCharacter(
  config: CharacterConfig,
  isSoftwareGl = false
): TalkingRigHandle {
  const defaultReaction: ReactionType = config.defaultReaction ?? config.emotion ?? 'funny';
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const seg = isSoftwareGl ? 18 : 30;
  const { bodyHex, bellyHex, eyeHex, tongueHex } = resolveSnakeColors(config);

  const root = new THREE.Group();
  root.name = `TALK3D_Snake_${config.id}`;

  // Ground contact shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.98, 36));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x0b1019,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.008;
  root.add(shadowDisc);

  // Materials — soft matte-satin micro-pebbled olive-green skin + warm golden-butter belly
  const scaleSet = createSnakeScaleTextures(bodyHex);
  track(scaleSet.map);
  track(scaleSet.bumpMap);
  track(scaleSet.roughnessMap);

  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      map: scaleSet.map,
      bumpMap: scaleSet.bumpMap,
      roughnessMap: scaleSet.roughnessMap,
      bumpScale: 0.0026,
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.34,
      sheenRoughness: 0.68,
      sheenColor: new THREE.Color('#CBE579'),
      clearcoat: 0.14,
      clearcoatRoughness: 0.48,
    })
  );

  const bellyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bellyHex),
      roughness: 0.46,
      metalness: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color('#FFE4AE'),
      clearcoat: 0.12,
      clearcoatRoughness: 0.52,
    })
  );

  const scuteSeamMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bellyHex).multiplyScalar(0.84),
      roughness: 0.54,
      metalness: 0.0,
    })
  );

  const darkCavityMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x351110,
      roughness: 0.94,
    })
  );

  const tongueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tongueHex),
      roughness: 0.26,
      clearcoat: 0.42,
      clearcoatRoughness: 0.28,
    })
  );

  const nostrilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3e200e,
      roughness: 0.85,
    })
  );

  const smileCreaseMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x5c2f10,
      roughness: 0.72,
    })
  );

  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.08,
      clearcoat: 0.92,
      clearcoatRoughness: 0.05,
    })
  );

  const irisTex = track(createSnakeIrisTexture(eyeHex));
  const irisMat = track(
    new THREE.MeshStandardMaterial({
      map: irisTex,
      roughness: 0.12,
      metalness: 0.0,
    })
  );

  const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.015, 0);
  root.add(bodyPivot);

  // 1. Plush Single-Loop Resting Coil with Center Hollow
  const coilPoints: THREE.Vector3[] = [];
  const coilCount = 52;
  const coilRadiusFn = (u: number) => {
    if (u < 0.2) return THREE.MathUtils.lerp(0.16, 0.245, u / 0.2);
    if (u > 0.82) return THREE.MathUtils.lerp(0.245, 0.195, (u - 0.82) / 0.18);
    return 0.245 + Math.sin(u * Math.PI) * 0.012;
  };
  for (let i = 0; i <= coilCount; i++) {
    const u = i / coilCount;
    // Starts at back-left (tail), sweeps widely across front bottom (+Z), curves back-right & tucks inward to meet neck base
    const angle = Math.PI * 1.18 - u * Math.PI * 2.08;
    const baseR = THREE.MathUtils.lerp(0.68, 0.56, Math.pow(u, 1.35));
    const r = coilRadiusFn(u);
    const x = Math.cos(angle) * baseR;
    const z = Math.sin(angle) * baseR * 0.82;
    const y = r * 0.88 + (u > 0.78 ? ((u - 0.78) / 0.22) * 0.08 : 0);
    coilPoints.push(new THREE.Vector3(x, y, z));
  }
  const coilCurve = new THREE.CatmullRomCurve3(coilPoints);
  const coilGeo = track(
    buildTaperedTubeGeometry(
      coilCurve,
      isSoftwareGl ? 36 : 64,
      isSoftwareGl ? 14 : 22,
      coilRadiusFn,
      0.92
    )
  );
  const coilMesh = new THREE.Mesh(coilGeo, bodyMat);
  coilMesh.castShadow = !isSoftwareGl;
  coilMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(coilMesh);

  // Soft dark recessed center hollow shadow inside coil so it has crisp depth like the reference
  const wellGeo = track(new THREE.CircleGeometry(0.42, 24));
  wellGeo.rotateX(-Math.PI / 2);
  const wellMesh = new THREE.Mesh(
    wellGeo,
    track(
      new THREE.MeshBasicMaterial({
        color: 0x162208,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    )
  );
  wellMesh.position.set(0.02, 0.04, 0.0);
  bodyPivot.add(wellMesh);

  // Continuous scalloped golden-butter belly scutes ringing the lower-outer curve of the coil
  const scuteGeo = track(new THREE.SphereGeometry(0.118, 16, 12));
  const scuteCount = 26;
  for (let i = 0; i < scuteCount; i++) {
    const u = 0.06 + (i / (scuteCount - 1)) * 0.76;
    const p = coilCurve.getPointAt(u);
    const tang = coilCurve.getTangentAt(u);
    const r = coilRadiusFn(u);
    const outward = new THREE.Vector3(p.x, 0, p.z).normalize();
    const scute = new THREE.Mesh(scuteGeo, i % 2 === 0 ? bellyMat : scuteSeamMat);
    scute.position.set(
      p.x + outward.x * (r * 0.70),
      Math.max(0.08, p.y - r * 0.56),
      p.z + outward.z * (r * 0.70)
    );
    scute.scale.set(1.06, 0.68, 0.88);
    // Align each plate cleanly along the coil tangent facing outward & slightly down
    const lookTarget = scute.position.clone().add(outward).add(new THREE.Vector3(0, -0.35, 0));
    scute.lookAt(lookTarget);
    scute.rotateZ(Math.atan2(tang.y, tang.length()) * 0.25);
    bodyPivot.add(scute);
  }

  // Smooth rounded start/end caps so no hollow tube ends are ever visible
  const startPoint = coilCurve.getPointAt(0);
  const startCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(coilRadiusFn(0) * 0.98, 14, 12)),
    bodyMat
  );
  startCap.position.copy(startPoint);
  bodyPivot.add(startCap);

  // 2. Cute Graceful Curled Tail with Golden S-Flick Tip (attached directly at coil start)
  const tailPivot = new THREE.Group();
  tailPivot.position.copy(startPoint);
  bodyPivot.add(tailPivot);

  const tailGreenCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.14, 0.14, -0.10),
    new THREE.Vector3(-0.18, 0.34, -0.06),
    new THREE.Vector3(-0.28, 0.44, 0.0),
  ]);
  const tailGreenGeo = track(
    buildTaperedTubeGeometry(
      tailGreenCurve,
      isSoftwareGl ? 14 : 22,
      isSoftwareGl ? 10 : 14,
      (u) => THREE.MathUtils.lerp(0.118, 0.062, u)
    )
  );
  const tailGreenMesh = new THREE.Mesh(tailGreenGeo, bodyMat);
  tailGreenMesh.castShadow = !isSoftwareGl;
  tailPivot.add(tailGreenMesh);

  const tailJoin = tailGreenCurve.getPointAt(1);
  const tailGoldCurve = new THREE.CatmullRomCurve3([
    tailJoin.clone(),
    tailJoin.clone().add(new THREE.Vector3(-0.11, 0.01, 0.02)),
    tailJoin.clone().add(new THREE.Vector3(-0.17, 0.08, 0.02)),
    tailJoin.clone().add(new THREE.Vector3(-0.18, 0.17, 0.0)),
  ]);
  const tailGoldGeo = track(
    buildTaperedTubeGeometry(
      tailGoldCurve,
      isSoftwareGl ? 12 : 18,
      isSoftwareGl ? 10 : 14,
      (u) => THREE.MathUtils.lerp(0.062, 0.008, Math.pow(u, 0.85))
    )
  );
  const tailTip = new THREE.Mesh(tailGoldGeo, bellyMat);
  tailTip.castShadow = !isSoftwareGl;
  tailPivot.add(tailTip);

  // 3. Raised S-Curved Articulated Neck emerging cleanly from inside the coil
  const neckPivot = new THREE.Group();
  neckPivot.position.set(-0.04, 0.24, 0.0);
  bodyPivot.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, -0.02, -0.02),
    new THREE.Vector3(-0.14, 0.24, 0.04),
    new THREE.Vector3(-0.06, 0.54, 0.14),
    new THREE.Vector3(0.06, 0.82, 0.18),
    new THREE.Vector3(0.08, 1.00, 0.14),
  ]);
  const neckRadiusFn = (u: number) => THREE.MathUtils.lerp(0.205, 0.172, u);
  const neckGeo = track(
    buildTaperedTubeGeometry(
      neckCurve,
      isSoftwareGl ? 20 : 32,
      isSoftwareGl ? 14 : 20,
      neckRadiusFn
    )
  );
  const neckMesh = new THREE.Mesh(neckGeo, bodyMat);
  neckMesh.castShadow = !isSoftwareGl;
  neckMesh.receiveShadow = !isSoftwareGl;
  neckPivot.add(neckMesh);

  // Vertical golden ventral chest scutes continuing up the front of the neck
  const chestPlateGeo = track(new THREE.SphereGeometry(0.112, 16, 10));
  const neckScuteCount = 8;
  for (let i = 0; i < neckScuteCount; i++) {
    const u = 0.06 + (i / (neckScuteCount - 1)) * 0.80;
    const p = neckCurve.getPointAt(u);
    const r = neckRadiusFn(u);
    const plate = new THREE.Mesh(chestPlateGeo, i % 2 === 0 ? bellyMat : scuteSeamMat);
    plate.position.set(p.x + 0.015, p.y, p.z + r * 0.72);
    plate.scale.set(1.36, 0.54, 0.50);
    plate.rotation.x = 0.20;
    plate.rotation.z = -0.08 + u * 0.10;
    neckPivot.add(plate);
  }

  // 4. Expressive Pear/Heart-Shaped Sculpted Cute 3D Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0.08, 1.02, 0.14);
  neckPivot.add(headPivot);

  // Main silky rounded olive-green cranium
  const headGeo = track(new THREE.SphereGeometry(0.39, seg, seg - 4));
  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.scale.set(1.18, 0.84, 1.02);
  headMesh.position.set(0, 0.12, -0.02);
  headMesh.castShadow = !isSoftwareGl;
  headMesh.receiveShadow = !isSoftwareGl;
  headPivot.add(headMesh);

  // Twin soft raised brow lobes over left & right eyes (iconic adorable silhouette!)
  const lobeGeo = track(new THREE.SphereGeometry(0.20, 20, 16));
  const leftLobe = new THREE.Mesh(lobeGeo, bodyMat);
  leftLobe.position.set(-0.18, 0.30, 0.07);
  leftLobe.scale.set(1.06, 0.86, 0.96);
  headPivot.add(leftLobe);

  const rightLobe = new THREE.Mesh(lobeGeo, bodyMat);
  rightLobe.position.set(0.18, 0.30, 0.07);
  rightLobe.scale.set(1.06, 0.86, 0.96);
  headPivot.add(rightLobe);

  // Broad adorable golden-butter-tan upper snout cushion seamlessly wrapping the front face
  const snoutGeo = track(new THREE.SphereGeometry(0.28, seg, seg - 6));
  const upperSnout = new THREE.Mesh(snoutGeo, bellyMat);
  upperSnout.position.set(0, 0.05, 0.27);
  upperSnout.scale.set(1.22, 0.56, 0.90);
  upperSnout.castShadow = !isSoftwareGl;
  headPivot.add(upperSnout);

  // Wide flat rounded bridge connecting snout front under both eyes
  const snoutBridge = new THREE.Mesh(
    track(new THREE.CapsuleGeometry(0.145, 0.36, 8, 16)),
    bellyMat
  );
  snoutBridge.rotation.z = Math.PI / 2;
  snoutBridge.scale.set(1.0, 1.15, 0.92);
  snoutBridge.position.set(0, 0.025, 0.16);
  headPivot.add(snoutBridge);

  // Soft smiling golden cheek cushions curving right under each eye
  const cheekGeo = track(new THREE.SphereGeometry(0.165, 18, 14));
  const leftCheek = new THREE.Mesh(cheekGeo, bellyMat);
  leftCheek.position.set(-0.33, 0.015, 0.13);
  leftCheek.scale.set(1.06, 0.72, 0.92);
  leftCheek.rotation.z = -0.22;
  headPivot.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, bellyMat);
  rightCheek.position.set(0.33, 0.015, 0.13);
  rightCheek.scale.set(1.06, 0.72, 0.92);
  rightCheek.rotation.z = 0.22;
  headPivot.add(rightCheek);

  // Upturned smile crease dimples at mouth corners
  for (const s of [-1, 1]) {
    const dimple = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.042, 12, 10)),
      smileCreaseMat
    );
    dimple.scale.set(1.1, 0.55, 0.55);
    dimple.position.set(s * 0.34, 0.005, 0.235);
    dimple.rotation.z = s * 0.55;
    headPivot.add(dimple);
  }

  // Two cute recessed dark nostrils with soft warm golden rims
  for (const s of [-1, 1]) {
    const rim = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.036, 0.012, 8, 14)),
      scuteSeamMat
    );
    rim.position.set(s * 0.105, 0.095, 0.495);
    rim.rotation.y = s * 0.22;
    rim.rotation.x = -0.18;
    headPivot.add(rim);

    const pit = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.032, 12, 10)),
      nostrilMat
    );
    pit.position.set(s * 0.105, 0.092, 0.486);
    pit.scale.set(0.78, 1.16, 0.58);
    pit.rotation.z = s * 0.22;
    headPivot.add(pit);
  }

  // 5. Articulated Lower Jaw + Deep Warm Cavity + Plump Glossy Coral-Pink Tongue
  const mouthCavityGeo = track(new THREE.SphereGeometry(0.25, 18, 14));
  const mouthCavity = new THREE.Mesh(mouthCavityGeo, darkCavityMat);
  mouthCavity.position.set(0, -0.052, 0.22);
  mouthCavity.scale.set(1.28, 0.46, 0.86);
  headPivot.add(mouthCavity);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.05, 0.12);
  headPivot.add(jawPivot);

  const lowerJawGeo = track(new THREE.SphereGeometry(0.25, seg, seg - 6));
  const lowerJaw = new THREE.Mesh(lowerJawGeo, bellyMat);
  lowerJaw.position.set(0, -0.075, 0.15);
  lowerJaw.scale.set(1.18, 0.44, 0.96);
  jawPivot.add(lowerJaw);

  // Curved golden lower smile lip cushion framing the wide mouth opening
  const lowerLipRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.20, 0.034, 10, 22, Math.PI * 0.96)),
    bellyMat
  );
  lowerLipRim.rotation.x = Math.PI * 0.5;
  lowerLipRim.rotation.z = Math.PI * 0.02;
  lowerLipRim.position.set(0, -0.015, 0.16);
  lowerLipRim.scale.set(1.26, 0.95, 0.95);
  jawPivot.add(lowerLipRim);

  // Plump smooth glossy coral-salmon tongue resting gracefully inside the smile
  const tongueGeo = track(new THREE.SphereGeometry(0.152, 18, 14));
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.position.set(0, -0.01, 0.19);
  tongueMesh.scale.set(1.08, 0.34, 1.18);
  tongueMesh.rotation.x = 0.08;
  jawPivot.add(tongueMesh);

  // 6. Big Glossy Soulful Warm-Amber Eyes + Soft Integrated Eyelids
  const createSnakeEye = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.215, 0.225, 0.235);
    group.rotation.y = side * 0.30;
    const r = 0.128;

    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(r, 20, 16)), scleraMat);
    group.add(sclera);

    const irisPivot = new THREE.Group();
    const irisGeo = track(
      new THREE.SphereGeometry(r * 0.68, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    irisGeo.rotateX(Math.PI / 2);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.z = r * 0.52;
    irisPivot.add(iris);

    const catch1 = new THREE.Mesh(track(new THREE.SphereGeometry(r * 0.21, 10, 10)), catchMat);
    catch1.position.set(-r * 0.20, r * 0.26, r * 0.98);
    irisPivot.add(catch1);

    const catch2 = new THREE.Mesh(track(new THREE.SphereGeometry(r * 0.09, 8, 8)), catchMat);
    catch2.position.set(r * 0.20, -r * 0.18, r * 0.98);
    irisPivot.add(catch2);
    group.add(irisPivot);

    const upperLidGeo = track(
      new THREE.SphereGeometry(r * 1.07, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54)
    );
    const upperLid = new THREE.Mesh(upperLidGeo, bodyMat);
    upperLid.rotation.x = -1.16;
    group.add(upperLid);

    const lowerLidGeo = track(
      new THREE.SphereGeometry(r * 1.05, 18, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
    );
    const lowerLid = new THREE.Mesh(lowerLidGeo, bodyMat);
    lowerLid.rotation.x = 0.56;
    group.add(lowerLid);

    headPivot.add(group);
    return { irisPivot, upperLid, lowerLid };
  };

  const leftEye = createSnakeEye(-1);
  const rightEye = createSnakeEye(1);

  // Subtle sculpted brow ridges tucked into the brow domes (express mainly on angry/sad/shocked)
  const browGeo = track(new THREE.CapsuleGeometry(0.016, 0.095, 6, 10));
  browGeo.rotateZ(Math.PI / 2);
  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bodyHex).multiplyScalar(0.76),
      roughness: 0.68,
    })
  );
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.215, 0.365, 0.22);
  headPivot.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.215, 0.365, 0.22);
  headPivot.add(rightBrow);

  // Subtle head/face size adjustments if user tunes Head Size slider
  const headScale = THREE.MathUtils.clamp(config.customRig?.proportions.headScale ?? 1.0, 0.82, 1.32);
  headPivot.scale.setScalar(headScale);

  const vfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.215,
    eyeY: 0.22,
    faceZ: 0.42,
    orbitRadius: 0.64,
    veinPos: [0.28, 0.38, 0.22],
  });

  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    rightHandPivot: null,
    isAnimal: true,
    eyeY: 0.22,
    eyeZ: 0.36,
    crownY: 0.44,
    headScale,
  });

  if (config.appearanceOverride?.skinColor) {
    bodyMat.map = null;
  }
  applyUniversalCustomization(
    config,
    {
      root,
      headPivot,
      bodyPivot,
      eyeY: 0.22,
      eyeZ: 0.36,
      crownY: 0.44,
      headScale,
      isAnimal: true,
      skinMats: [bodyMat],
      accentMats: [bellyMat],
    },
    track
  );

  const actionSmoother = createActionSmoother();
  const mixer = new THREE.AnimationMixer(root);

  let smoothedOpen = 0;
  let smoothedEnergy = 0;
  let blinkTimer = 2.0;
  let blinkProgress = 0;
  let lastT = 0;

  function update(state: TalkingAnimationState, frameDt?: number) {
    const t = state.timeSec;
    const safeDt =
      typeof frameDt === 'number' && frameDt > 0
        ? Math.min(0.08, frameDt)
        : t > lastT
          ? Math.min(0.08, t - lastT)
          : 0.016;
    lastT = t;

    const reaction: ReactionType = state.reaction ?? defaultReaction;
    const activeAction = state.action ?? 'stand';
    const visemes = state.visemes ?? ZERO_VISEMES;
    const isSpeaking = Boolean(state.isSpeaking && (state.energy ?? 0) > 0.025);

    const targetOpen = isSpeaking
      ? THREE.MathUtils.clamp(
          (visemes.AA * 1.1 +
            visemes.OH * 0.92 +
            visemes.IH * 0.68 +
            visemes.EE * 0.56 +
            visemes.OU * 0.62 +
            (state.energy ?? 0) * 0.55) *
            (1 - visemes.MBP * 0.7),
          0,
          1
        )
      : reaction === 'laughing' || reaction === 'party'
        ? 0.46 + Math.abs(Math.sin(t * 7.5)) * 0.16
        : reaction === 'shocked'
          ? 0.62
          : 0.30; // Friendly smiling open mouth rest pose matching the reference snake

    const targetEnergy = isSpeaking ? THREE.MathUtils.clamp(state.energy ?? 0, 0, 1) : 0;
    smoothedOpen = THREE.MathUtils.lerp(smoothedOpen, targetOpen, 0.34);
    smoothedEnergy = THREE.MathUtils.lerp(smoothedEnergy, targetEnergy, 0.28);

    // Jaw opening & tongue animation
    jawPivot.rotation.x = 0.08 + smoothedOpen * 0.60;
    mouthCavity.scale.y = 0.28 + smoothedOpen * 0.52;
    tongueMesh.scale.y = 0.32 + smoothedOpen * 0.26;
    tongueMesh.position.z = 0.18 + (isSpeaking ? Math.sin(t * 15) * 0.018 * smoothedEnergy : 0);

    // Gentle breathing coil pulse
    const breath = Math.sin(t * 2.2) * 0.018;
    bodyPivot.scale.set(1 + breath * 0.45, 1 + breath * 0.75, 1 + breath * 0.45);

    // Natural eye blinking
    blinkTimer -= safeDt;
    if (blinkTimer <= 0 && blinkProgress <= 0) {
      blinkProgress = 0.14;
      blinkTimer = 2.4 + Math.random() * 2.2;
    }
    let blinkW = 0;
    if (blinkProgress > 0) {
      blinkProgress -= safeDt;
      blinkW = Math.sin((1 - Math.max(0, blinkProgress / 0.14)) * Math.PI);
    }

    let upperBase = -1.16;
    let lowerBase = 0.56;
    let browY = 0.365;
    let browZ = 0.22;
    let browRotZ = 0.06;
    let tailSpeed = 3.2;
    let tailAmp = 0.22;
    let headRx = -0.04;
    let headRy = 0;
    let headRz = -0.05; // Signature friendly subtle head tilt from reference

    if (reaction === 'sad' || reaction === 'crying') {
      upperBase = -0.72;
      browY = 0.365;
      browZ = 0.265;
      browRotZ = 0.28;
      headRx = 0.16;
      headRz = -0.08;
      tailSpeed = 1.1;
      tailAmp = 0.08;
    } else if (reaction === 'angry') {
      upperBase = -0.60;
      browY = 0.34;
      browZ = 0.27;
      browRotZ = -0.34;
      headRx = 0.10;
      headRz = 0;
      tailSpeed = 7.6;
      tailAmp = 0.38;
    } else if (reaction === 'laughing' || reaction === 'party') {
      upperBase = reaction === 'laughing' ? -0.34 : -1.18;
      browY = 0.40;
      browZ = 0.255;
      browRotZ = 0.12;
      headRx = -0.1 + Math.sin(t * 9) * 0.08;
      headRz = Math.cos(t * 4.5) * 0.11;
      tailSpeed = 8.6;
      tailAmp = 0.42;
    } else if (reaction === 'shocked') {
      upperBase = -1.34;
      lowerBase = 0.68;
      browY = 0.425;
      browZ = 0.26;
      headRx = -0.1;
      tailSpeed = 11.0;
      tailAmp = 0.16;
    } else if (reaction === 'sleepy') {
      upperBase = -0.45;
      browY = 0.35;
      headRx = 0.18 + Math.sin(t * 1.2) * 0.08;
      tailSpeed = 0.8;
      tailAmp = 0.05;
    } else if (reaction === 'scared') {
      upperBase = -1.26;
      browY = 0.41;
      browZ = 0.26;
      browRotZ = 0.22;
      headRz = Math.sin(t * 24) * 0.04;
      tailSpeed = 12;
      tailAmp = 0.1;
    } else if (reaction === 'love') {
      browY = 0.39;
      headRz = 0.10 + Math.sin(t * 1.6) * 0.06;
      tailSpeed = 4.6;
      tailAmp = 0.3;
    }

    const upperRot = THREE.MathUtils.lerp(upperBase, 0.04, blinkW);
    const lowerRot = THREE.MathUtils.lerp(lowerBase, 0.16, blinkW);
    leftEye.upperLid.rotation.x = upperRot;
    rightEye.upperLid.rotation.x = upperRot;
    leftEye.lowerLid.rotation.x = lowerRot;
    rightEye.lowerLid.rotation.x = lowerRot;

    const gazeX = Math.sin(t * 0.9) * 0.06;
    leftEye.irisPivot.rotation.y = gazeX;
    rightEye.irisPivot.rotation.y = gazeX;

    const browLift = smoothedEnergy * 0.02;
    leftBrow.position.set(-0.215, browY + browLift, browZ);
    rightBrow.position.set(0.215, browY + browLift, browZ);
    leftBrow.rotation.z = browRotZ;
    rightBrow.rotation.z = -browRotZ;

    // Layer full-body action & locomotion kinematics
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, safeDt, {
      hideStool: true,
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    const hasCustomMotion = Boolean(state.customPoseOverride);
    const speechAccent = isSpeaking ? smoothedEnergy * Math.abs(Math.sin(t * 8.5)) : 0;

    if (hasCustomMotion) {
      bodyPivot.position.y = 0.015 + Math.max(-0.04, ap.bodyY * 0.72);
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(ap.bodyRotX * 0.65, ap.bodyRotY * 0.85, ap.bodyRotZ * 0.7);
      neckPivot.rotation.set(ap.bodyRotX * 0.4, ap.headAddY * 0.5, ap.bodyRotZ * 0.5);
      headPivot.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
    } else {
      bodyPivot.position.y = 0.015 + Math.max(0, ap.bodyY * 0.58) + speechAccent * 0.025;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(
        ap.bodyRotX * 0.45,
        ap.bodyRotY * 0.65 + Math.sin(t * 1.1) * 0.07,
        ap.bodyRotZ * 0.55
      );
      neckPivot.rotation.set(
        Math.sin(t * 3.1) * (0.04 + smoothedEnergy * 0.06),
        Math.sin(t * 1.6) * (0.08 + smoothedEnergy * 0.1),
        Math.cos(t * 2.2) * (0.05 + smoothedEnergy * 0.08)
      );
      headPivot.rotation.set(
        headRx + ap.headAddX * 0.7 + Math.sin(t * 6.5) * (0.02 + speechAccent * 0.05),
        headRy + ap.headAddY + (state.lookAtYaw ?? 0) + Math.sin(t * 1.8) * 0.05,
        headRz + ap.headAddZ * 0.7
      );
    }

    tailPivot.rotation.y = Math.sin(t * tailSpeed) * (tailAmp + smoothedEnergy * 0.14);
    tailPivot.rotation.z = Math.cos(t * tailSpeed * 0.7) * 0.09;

    const shockRecoil = reaction === 'shocked' ? Math.max(0, state.onsetStrength ?? 0) : 0;
    propRig.update(state.prop ?? 'none', t, smoothedEnergy);
    vfx.update(reaction, t, smoothedEnergy, shockRecoil);
  }

  function dispose() {
    mixer.stopAllAction();
    propRig.dispose();
    for (const d of disposables) {
      try {
        d.dispose();
      } catch {
        // Ignore already-disposed resources
      }
    }
  }

  return {
    root,
    mixer,
    headMorphMesh: headMesh,
    update,
    dispose,
  };
}
