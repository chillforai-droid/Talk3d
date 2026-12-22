import * as THREE from 'three';
import type {
  CharacterConfig,
  ReactionType,
  VisemeWeights,
} from '../types/talk3d';
import { hasCustomSeatFurniture } from '../config/appConfig';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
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
  const darkCol = baseCol.clone().multiplyScalar(0.68);
  const lightCol = baseCol.clone().lerp(new THREE.Color('#FEF08A'), 0.28);

  ctx.fillStyle = `#${darkCol.getHexString()}`;
  ctx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#525252';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#A8A8A8';
  rCtx.fillRect(0, 0, size, size);

  const step = 28;
  for (let row = -1; row <= Math.ceil(size / (step * 0.78)) + 1; row++) {
    const offset = (row % 2) * (step * 0.5);
    for (let col = -1; col <= Math.ceil(size / step) + 1; col++) {
      const cx = col * step + offset;
      const cy = row * (step * 0.78);

      // Subtle diamond marking band
      const isBand = Math.abs((row + col * 2) % 6) === 0;
      const ag = ctx.createRadialGradient(cx, cy - 4, 2, cx, cy, step * 0.6);
      ag.addColorStop(0, isBand ? `#${lightCol.getHexString()}` : `#${baseCol.getHexString()}`);
      ag.addColorStop(0.76, `#${baseCol.getHexString()}`);
      ag.addColorStop(1, `#${darkCol.getHexString()}`);
      ctx.fillStyle = ag;
      ctx.beginPath();
      ctx.ellipse(cx, cy, step * 0.48, step * 0.44, 0, 0, Math.PI * 2);
      ctx.fill();

      const bg = bCtx.createRadialGradient(cx, cy - 3, 2, cx, cy, step * 0.62);
      bg.addColorStop(0, '#DCDCDC');
      bg.addColorStop(0.75, '#969696');
      bg.addColorStop(1, '#4C4C4C');
      bCtx.fillStyle = bg;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, step * 0.48, step * 0.44, 0, 0, Math.PI * 2);
      bCtx.fill();

      rCtx.fillStyle = isBand ? '#3A3A3A' : '#5E5E5E';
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

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, irisHex);
  grad.addColorStop(0.72, irisHex);
  grad.addColorStop(0.92, '#24180c');
  grad.addColorStop(1, '#0b0a0f');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  const bounce = ctx.createRadialGradient(cx, cy + r * 0.34, 2, cx, cy + r * 0.34, r * 0.44);
  bounce.addColorStop(0, 'rgba(255,255,255,0.42)');
  bounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
  ctx.fill();

  // Warm cute rounded pupil (friendly animated-film look instead of scary slit)
  ctx.fillStyle = '#090708';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.46, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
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

  const bodyCol = new THREE.Color(/^#[0-9a-fA-F]{6}$/.test(rawBody) ? rawBody : '#8DB642');
  const bellyCol = new THREE.Color(/^#[0-9a-fA-F]{6}$/.test(rawBelly) ? rawBelly : '#F3BA63');

  // If colors are extremely dark (e.g., from black background bleed), lift gently to friendly olive-green & golden-tan
  const bodyHsl = { h: 0, s: 0, l: 0 };
  bodyCol.getHSL(bodyHsl);
  const bodyHex =
    bodyHsl.l < 0.14 ? '#8DB642' : `#${bodyCol.getHexString().toUpperCase()}`;

  const bellyHsl = { h: 0, s: 0, l: 0 };
  bellyCol.getHSL(bellyHsl);
  const bellyHex =
    bellyHsl.l < 0.18 || (bellyHsl.s < 0.08 && bellyHsl.l > 0.9)
      ? '#F3BA63'
      : `#${bellyCol.getHexString().toUpperCase()}`;

  const rawEye = (custom?.palette.eyeColor || config.eyeColor || '').trim();
  const eyeHex = /^#[0-9a-fA-F]{6}$/.test(rawEye) ? rawEye : '#7C4D1E';

  return {
    bodyHex,
    bellyHex,
    eyeHex,
    tongueHex: '#EC7E83',
  };
}

/**
 * Builds an expressive, full-360°, Pixar-style cute 3D Talking Snake rig
 * (coiled body with golden segmented belly scutes, lifted S-curved neck, curled tail tip,
 * wide rounded snout with nostrils, articulated jaw & pink tongue, big glossy eyes).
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

  const seg = isSoftwareGl ? 16 : 26;
  const { bodyHex, bellyHex, eyeHex, tongueHex } = resolveSnakeColors(config);

  const root = new THREE.Group();
  root.name = `TALK3D_Snake_${config.id}`;

  // Ground contact shadow
  const shadowGeo = track(new THREE.CircleGeometry(0.95, 32));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      color: 0x090d16,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.008;
  root.add(shadowDisc);

  // Materials — rich diamond-scale PBR albedo + bump + roughness with glossy reptile clearcoat sheen
  const scaleSet = createSnakeScaleTextures(bodyHex);
  track(scaleSet.map);
  track(scaleSet.bumpMap);
  track(scaleSet.roughnessMap);
  const bodyMat = track(
    new THREE.MeshPhysicalMaterial({
      map: scaleSet.map,
      bumpMap: scaleSet.bumpMap,
      roughnessMap: scaleSet.roughnessMap,
      bumpScale: 0.006,
      roughness: 0.58,
      metalness: 0.06,
      sheen: 0.28,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#D9F99D'),
      clearcoat: 0.42,
      clearcoatRoughness: 0.26,
      iridescence: 0.18,
      iridescenceIOR: 1.38,
    })
  );

  const bellyMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(bellyHex),
      roughness: 0.38,
      metalness: 0.02,
      clearcoat: 0.18,
      clearcoatRoughness: 0.44,
    })
  );

  const scuteRimMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bellyHex).multiplyScalar(0.8),
      roughness: 0.55,
      metalness: 0.02,
    })
  );

  const darkCavityMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2a0b10,
      roughness: 0.92,
    })
  );

  const tongueMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(tongueHex),
      roughness: 0.28,
      clearcoat: 0.35,
    })
  );

  const nostrilMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b1f0d,
      roughness: 0.72,
    })
  );

  const scleraMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.09,
      clearcoat: 0.9,
      clearcoatRoughness: 0.06,
    })
  );

  const irisTex = track(createSnakeIrisTexture(eyeHex));
  const irisMat = track(
    new THREE.MeshStandardMaterial({
      map: irisTex,
      roughness: 0.14,
      metalness: 0.0,
    })
  );

  const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const blushMat = track(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color('#F59E0B'),
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
    })
  );

  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.02, 0);
  root.add(bodyPivot);

  // 1. Thick Plush Coiled Body Resting on Ground
  const coilPoints: THREE.Vector3[] = [];
  const coilCount = 44;
  for (let i = 0; i <= coilCount; i++) {
    const u = i / coilCount;
    const angle = -Math.PI * 0.22 + u * Math.PI * 2.15;
    const radius = THREE.MathUtils.lerp(0.68, 0.56, u * 0.65);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius * 0.88;
    const y = 0.235 + Math.sin(u * Math.PI) * 0.045 + u * 0.08;
    coilPoints.push(new THREE.Vector3(x, y, z));
  }
  const coilCurve = new THREE.CatmullRomCurve3(coilPoints);
  const coilGeo = track(new THREE.TubeGeometry(coilCurve, isSoftwareGl ? 32 : 56, 0.23, isSoftwareGl ? 12 : 18, false));
  const coilMesh = new THREE.Mesh(coilGeo, bodyMat);
  coilMesh.castShadow = !isSoftwareGl;
  coilMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(coilMesh);

  // Golden-tan segmented belly scutes hugging the outer-front bottom curve of the coil
  const scuteGeo = track(new THREE.SphereGeometry(0.11, 14, 12));
  const scuteCount = 19;
  for (let i = 0; i < scuteCount; i++) {
    const u = 0.14 + (i / (scuteCount - 1)) * 0.68;
    const p = coilCurve.getPointAt(u);
    const outward = new THREE.Vector3(p.x, 0, p.z).normalize();
    const scute = new THREE.Mesh(scuteGeo, i % 2 === 0 ? bellyMat : scuteRimMat);
    // Keep scutes cleanly along the lower front-outer rim
    scute.position.set(
      p.x + outward.x * 0.155,
      Math.max(0.08, p.y - 0.115),
      p.z + outward.z * 0.155
    );
    scute.scale.set(1.18, 0.72, 0.92);
    scute.lookAt(scute.position.x + outward.x, scute.position.y - 0.25, scute.position.z + outward.z);
    bodyPivot.add(scute);
  }

  // Smooth rounded front coil cap so no open tube ends show
  const capGeo = track(new THREE.SphereGeometry(0.225, 16, 14));
  const startCap = new THREE.Mesh(capGeo, bodyMat);
  startCap.position.copy(coilCurve.getPointAt(0));
  bodyPivot.add(startCap);

  // 2. Cute Curled Golden-Tipped Tail Pivot (wags during speech & reactions)
  const tailPivot = new THREE.Group();
  const tailBase = coilCurve.getPointAt(0.05);
  tailPivot.position.set(tailBase.x - 0.12, tailBase.y + 0.04, tailBase.z - 0.18);
  bodyPivot.add(tailPivot);

  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.26, 0.14, -0.14),
    new THREE.Vector3(-0.34, 0.42, -0.12),
    new THREE.Vector3(-0.46, 0.56, -0.06),
  ]);
  const tailGeo = track(new THREE.TubeGeometry(tailCurve, 18, 0.085, 12, false));
  const tailMesh = new THREE.Mesh(tailGeo, bodyMat);
  tailPivot.add(tailMesh);

  const tailTipGeo = track(new THREE.ConeGeometry(0.085, 0.22, 14));
  tailTipGeo.rotateZ(0.65);
  const tailTip = new THREE.Mesh(tailTipGeo, bellyMat);
  tailTip.position.set(-0.49, 0.62, -0.05);
  tailPivot.add(tailTip);

  // 3. Raised S-Curved Articulated Neck
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0.04, 0.34, 0.02);
  bodyPivot.add(neckPivot);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.08, -0.02, 0.06),
    new THREE.Vector3(-0.1, 0.28, 0.1),
    new THREE.Vector3(0.02, 0.62, 0.16),
    new THREE.Vector3(0.02, 0.88, 0.14),
  ]);
  const neckGeo = track(new THREE.TubeGeometry(neckCurve, isSoftwareGl ? 18 : 28, 0.205, isSoftwareGl ? 12 : 18, false));
  const neckMesh = new THREE.Mesh(neckGeo, bodyMat);
  neckMesh.castShadow = !isSoftwareGl;
  neckPivot.add(neckMesh);

  // Neck belly scute plates (rising along front chest)
  const chestPlateGeo = track(new THREE.SphereGeometry(0.115, 14, 10));
  for (let i = 0; i < 6; i++) {
    const u = 0.08 + i * 0.14;
    const p = neckCurve.getPointAt(u);
    const plate = new THREE.Mesh(chestPlateGeo, i % 2 === 0 ? bellyMat : scuteRimMat);
    plate.position.set(p.x, p.y, p.z + 0.165);
    plate.scale.set(1.38, 0.56, 0.45);
    plate.rotation.x = 0.16;
    neckPivot.add(plate);
  }

  // 4. Expressive Sculpted 3D Head Pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0.02, 0.98, 0.16);
  neckPivot.add(headPivot);

  // Main rounded green cranium
  const headGeo = track(new THREE.SphereGeometry(0.39, seg, seg - 4));
  const headMesh = new THREE.Mesh(headGeo, bodyMat);
  headMesh.scale.set(1.16, 0.86, 1.05);
  headMesh.position.set(0, 0.1, -0.02);
  headMesh.castShadow = !isSoftwareGl;
  headPivot.add(headMesh);

  // Cute raised brow domes over left and right eyes (iconic friendly silhouette)
  const domeGeo = track(new THREE.SphereGeometry(0.175, 18, 14));
  const leftDome = new THREE.Mesh(domeGeo, bodyMat);
  leftDome.position.set(-0.18, 0.31, 0.08);
  leftDome.scale.set(1.06, 0.86, 0.95);
  headPivot.add(leftDome);

  const rightDome = new THREE.Mesh(domeGeo, bodyMat);
  rightDome.position.set(0.18, 0.31, 0.08);
  rightDome.scale.set(1.06, 0.86, 0.95);
  headPivot.add(rightDome);

  // Broad adorable golden-yellow upper snout & smiling cheeks
  const snoutGeo = track(new THREE.SphereGeometry(0.28, seg, seg - 6));
  const upperSnout = new THREE.Mesh(snoutGeo, bellyMat);
  upperSnout.position.set(0, 0.04, 0.28);
  upperSnout.scale.set(1.38, 0.56, 0.88);
  upperSnout.castShadow = !isSoftwareGl;
  headPivot.add(upperSnout);

  // Cheek smile cushions
  const cheekGeo = track(new THREE.SphereGeometry(0.14, 14, 12));
  const leftCheek = new THREE.Mesh(cheekGeo, bellyMat);
  leftCheek.position.set(-0.31, 0.01, 0.14);
  leftCheek.scale.set(1.02, 0.72, 0.85);
  headPivot.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, bellyMat);
  rightCheek.position.set(0.31, 0.01, 0.14);
  rightCheek.scale.set(1.02, 0.72, 0.85);
  headPivot.add(rightCheek);

  // Subtle blush overlays
  const blushGeo = track(new THREE.CircleGeometry(0.085, 16));
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.position.set(-0.31, 0.05, 0.29);
  leftBlush.rotation.y = -0.5;
  headPivot.add(leftBlush);
  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  rightBlush.position.set(0.31, 0.05, 0.29);
  rightBlush.rotation.y = 0.5;
  headPivot.add(rightBlush);

  // Two cute sculpted nostrils on upper snout
  const nostrilGeo = track(new THREE.SphereGeometry(0.032, 12, 10));
  const leftNostril = new THREE.Mesh(nostrilGeo, nostrilMat);
  leftNostril.position.set(-0.11, 0.085, 0.51);
  leftNostril.scale.set(0.85, 1.15, 0.5);
  leftNostril.rotation.z = -0.2;
  headPivot.add(leftNostril);

  const rightNostril = new THREE.Mesh(nostrilGeo, nostrilMat);
  rightNostril.position.set(0.11, 0.085, 0.51);
  rightNostril.scale.set(0.85, 1.15, 0.5);
  rightNostril.rotation.z = 0.2;
  headPivot.add(rightNostril);

  // 5. Articulated Lower Jaw + Mouth Cavity + Cute Rounded Pink Tongue
  const mouthCavityGeo = track(new THREE.SphereGeometry(0.24, 18, 14));
  const mouthCavity = new THREE.Mesh(mouthCavityGeo, darkCavityMat);
  mouthCavity.position.set(0, -0.055, 0.23);
  mouthCavity.scale.set(1.25, 0.42, 0.85);
  headPivot.add(mouthCavity);

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.06, 0.14);
  headPivot.add(jawPivot);

  const lowerJawGeo = track(new THREE.SphereGeometry(0.24, seg, seg - 6));
  const lowerJaw = new THREE.Mesh(lowerJawGeo, bellyMat);
  lowerJaw.position.set(0, -0.065, 0.14);
  lowerJaw.scale.set(1.18, 0.44, 0.92);
  jawPivot.add(lowerJaw);

  // Cute curved rounded pink tongue resting on the lower jaw
  const tongueGeo = track(new THREE.SphereGeometry(0.145, 16, 12));
  const tongueMesh = new THREE.Mesh(tongueGeo, tongueMat);
  tongueMesh.position.set(0, -0.005, 0.17);
  tongueMesh.scale.set(1.06, 0.36, 1.12);
  jawPivot.add(tongueMesh);

  // 6. Big Glossy Soulful Eyes + Eyelids + Brows
  const createSnakeEye = (side: -1 | 1) => {
    const group = new THREE.Group();
    group.position.set(side * 0.21, 0.225, 0.245);
    group.rotation.y = side * 0.26;
    const r = 0.125;

    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(r, 20, 16)), scleraMat);
    group.add(sclera);

    const irisPivot = new THREE.Group();
    const irisGeo = track(
      new THREE.SphereGeometry(r * 0.66, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.56)
    );
    irisGeo.rotateX(Math.PI / 2);
    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.z = r * 0.54;
    irisPivot.add(iris);

    const catch1 = new THREE.Mesh(track(new THREE.SphereGeometry(r * 0.19, 10, 10)), catchMat);
    catch1.position.set(r * 0.22, r * 0.24, r * 0.99);
    irisPivot.add(catch1);

    const catch2 = new THREE.Mesh(track(new THREE.SphereGeometry(r * 0.09, 8, 8)), catchMat);
    catch2.position.set(-r * 0.18, -r * 0.16, r * 0.98);
    irisPivot.add(catch2);
    group.add(irisPivot);

    const upperLidGeo = track(
      new THREE.SphereGeometry(r * 1.07, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.54)
    );
    const upperLid = new THREE.Mesh(upperLidGeo, bodyMat);
    upperLid.rotation.x = -1.1;
    group.add(upperLid);

    const lowerLidGeo = track(
      new THREE.SphereGeometry(r * 1.05, 18, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)
    );
    const lowerLid = new THREE.Mesh(lowerLidGeo, bodyMat);
    lowerLid.rotation.x = 0.42;
    group.add(lowerLid);

    headPivot.add(group);
    return { irisPivot, upperLid, lowerLid };
  };

  const leftEye = createSnakeEye(-1);
  const rightEye = createSnakeEye(1);

  const browGeo = track(new THREE.CapsuleGeometry(0.022, 0.11, 6, 10));
  browGeo.rotateZ(Math.PI / 2);
  const browMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(bodyHex).multiplyScalar(0.55),
      roughness: 0.65,
    })
  );
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.21, 0.37, 0.27);
  headPivot.add(leftBrow);

  const rightBrow = new THREE.Mesh(browGeo, browMat);
  rightBrow.position.set(0.21, 0.37, 0.27);
  headPivot.add(rightBrow);

  // Subtle head/face size adjustments if user tunes Head Size slider
  const headScale = THREE.MathUtils.clamp(config.customRig?.proportions.headScale ?? 1.0, 0.82, 1.32);
  headPivot.scale.setScalar(headScale);

  const vfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.21,
    eyeY: 0.21,
    faceZ: 0.42,
    orbitRadius: 0.62,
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

  const actionSmoother = createActionSmoother();
  const mixer = new THREE.AnimationMixer(root);

  let smoothedOpen = 0;
  let smoothedEnergy = 0;
  let blinkTimer = 1.9;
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
        ? 0.42 + Math.abs(Math.sin(t * 7.5)) * 0.16
        : reaction === 'shocked'
          ? 0.58
          : 0.26; // Friendly natural open smile rest pose matching the cute snake style

    const targetEnergy = isSpeaking ? THREE.MathUtils.clamp(state.energy ?? 0, 0, 1) : 0;
    smoothedOpen = THREE.MathUtils.lerp(smoothedOpen, targetOpen, 0.34);
    smoothedEnergy = THREE.MathUtils.lerp(smoothedEnergy, targetEnergy, 0.28);

    // Jaw opening & tongue animation
    jawPivot.rotation.x = 0.06 + smoothedOpen * 0.62;
    mouthCavity.scale.y = 0.26 + smoothedOpen * 0.52;
    tongueMesh.scale.y = 0.3 + smoothedOpen * 0.28;
    tongueMesh.position.z = 0.16 + (isSpeaking ? Math.sin(t * 15) * 0.018 * smoothedEnergy : 0);

    // Breathing coil pulse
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

    let upperBase = -1.08;
    let lowerBase = 0.42;
    let browY = 0.37;
    let browRotZ = 0.08;
    let tailSpeed = 3.2;
    let tailAmp = 0.22;
    let headRx = 0;
    let headRy = 0;
    let headRz = 0;

    if (reaction === 'sad' || reaction === 'crying') {
      upperBase = -0.7;
      browY = 0.36;
      browRotZ = 0.28;
      headRx = 0.18;
      headRz = -0.07;
      tailSpeed = 1.1;
      tailAmp = 0.08;
    } else if (reaction === 'angry') {
      upperBase = -0.6;
      browY = 0.335;
      browRotZ = -0.32;
      headRx = 0.1;
      tailSpeed = 7.4;
      tailAmp = 0.36;
    } else if (reaction === 'laughing' || reaction === 'party') {
      upperBase = reaction === 'laughing' ? -0.34 : -1.16;
      browY = 0.4;
      browRotZ = 0.12;
      headRx = -0.1 + Math.sin(t * 9) * 0.08;
      headRz = Math.cos(t * 4.5) * 0.11;
      tailSpeed = 8.6;
      tailAmp = 0.42;
    } else if (reaction === 'shocked') {
      upperBase = -1.32;
      lowerBase = 0.56;
      browY = 0.425;
      headRx = -0.1;
      tailSpeed = 11.0;
      tailAmp = 0.15;
    } else if (reaction === 'sleepy') {
      upperBase = -0.45;
      browY = 0.35;
      headRx = 0.18 + Math.sin(t * 1.2) * 0.08;
      tailSpeed = 0.8;
      tailAmp = 0.05;
    } else if (reaction === 'scared') {
      upperBase = -1.24;
      browY = 0.41;
      browRotZ = 0.22;
      headRz = Math.sin(t * 24) * 0.04;
      tailSpeed = 12;
      tailAmp = 0.1;
    } else if (reaction === 'love') {
      browY = 0.39;
      headRz = 0.12 + Math.sin(t * 1.6) * 0.06;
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

    const browLift = smoothedEnergy * 0.022;
    leftBrow.position.y = browY + browLift;
    rightBrow.position.y = browY + browLift;
    leftBrow.rotation.z = browRotZ;
    rightBrow.rotation.z = -browRotZ;

    // Layer full-body action & locomotion kinematics (dance, wave, walk, jump, custom Motion Mimic)
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, safeDt, {
      hideStool: true,
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });

    const hasCustomMotion = Boolean(state.customPoseOverride);
    const speechAccent = isSpeaking ? smoothedEnergy * Math.abs(Math.sin(t * 8.5)) : 0;

    if (hasCustomMotion) {
      bodyPivot.position.y = 0.02 + Math.max(-0.04, ap.bodyY * 0.72);
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(ap.bodyRotX * 0.65, ap.bodyRotY * 0.85, ap.bodyRotZ * 0.7);
      neckPivot.rotation.set(ap.bodyRotX * 0.4, ap.headAddY * 0.5, ap.bodyRotZ * 0.5);
      headPivot.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
    } else {
      bodyPivot.position.y = 0.02 + Math.max(0, ap.bodyY * 0.58) + speechAccent * 0.025;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(
        ap.bodyRotX * 0.45,
        ap.bodyRotY * 0.65 + Math.sin(t * 1.1) * 0.08,
        ap.bodyRotZ * 0.55
      );
      // Graceful S-curve neck sway while speaking or dancing
      neckPivot.rotation.set(
        Math.sin(t * 3.1) * (0.04 + smoothedEnergy * 0.06),
        Math.sin(t * 1.6) * (0.08 + smoothedEnergy * 0.1),
        Math.cos(t * 2.2) * (0.05 + smoothedEnergy * 0.09)
      );
      headPivot.rotation.set(
        headRx + ap.headAddX * 0.7 + Math.sin(t * 6.5) * (0.02 + speechAccent * 0.05),
        headRy + ap.headAddY + (state.lookAtYaw ?? 0) + Math.sin(t * 1.8) * 0.06,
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
