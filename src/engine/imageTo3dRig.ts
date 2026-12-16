import * as THREE from 'three';
import type {
  ActionType,
  CharacterConfig,
  CustomRigModel,
  NormalizedBox,
  ReactionType,
} from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { getCachedCutoutImage } from './imageTo3dAnalyzer';
import {
  createActionSmoother,
  createStudioStool,
  updateActionPose,
} from './actionAnimator';
import { createCharacterProps } from './propBuilder';
import { createUniversalReactionVfx } from './reactionVfx';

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

function createSubCropTexture(
  sourceImg: HTMLImageElement | null,
  crop: NormalizedBox,
  fallbackColor: string,
  size = 256,
  featheredOval = false
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (sourceImg && sourceImg.complete && sourceImg.naturalWidth > 0) {
    const iw = sourceImg.naturalWidth;
    const ih = sourceImg.naturalHeight;
    const sx = Math.max(0, Math.floor(crop.x * iw));
    const sy = Math.max(0, Math.floor(crop.y * ih));
    const sw = Math.max(4, Math.min(iw - sx, Math.floor(crop.w * iw)));
    const sh = Math.max(4, Math.min(ih - sy, Math.floor(crop.h * ih)));

    ctx.clearRect(0, 0, size, size);
    if (featheredOval) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(size / 2, size / 2, size * 0.47, size * 0.48, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, size, size);
      ctx.restore();
    } else {
      ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, size, size);
    }
  } else {
    ctx.fillStyle = fallbackColor;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintCropOntoTexture(
  tex: THREE.CanvasTexture,
  sourceImg: HTMLImageElement,
  crop: NormalizedBox,
  featheredOval = false
): void {
  const canvas = tex.image as HTMLCanvasElement;
  const ctx = canvas.getContext('2d');
  if (!ctx || !sourceImg.complete || sourceImg.naturalWidth === 0) return;

  const size = canvas.width;
  const iw = sourceImg.naturalWidth;
  const ih = sourceImg.naturalHeight;
  const sx = Math.max(0, Math.floor(crop.x * iw));
  const sy = Math.max(0, Math.floor(crop.y * ih));
  const sw = Math.max(4, Math.min(iw - sx, Math.floor(crop.w * iw)));
  const sh = Math.max(4, Math.min(ih - sy, Math.floor(crop.h * ih)));

  ctx.clearRect(0, 0, size, size);
  if (featheredOval) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(size / 2, size / 2, size * 0.47, size * 0.48, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, size, size);
    ctx.restore();
  } else {
    ctx.drawImage(sourceImg, sx, sy, sw, sh, 0, 0, size, size);
  }
  tex.needsUpdate = true;
}

/**
 * Builds a complete, articulated, lip-synced 3D Character Rig directly from a user's
 * uploaded image (`CustomRigModel`). Supports ALL 8 TALK3D actions (Stand, Sit, Sit & Rise,
 * Walk, Run, Dance, Wave, Jump), ALL 10 facial/VFX reactions, ALL 3D Props, Duet Mode,
 * MP4/WebM export, and GLB export!
 */
export function buildImageTo3dRig(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const rig: CustomRigModel = config.customRig!;
  const isPhotoMode = rig.mode === 'photo-3d';
  const isAnimal = rig.species === 'animal';

  const root = new THREE.Group();
  root.name = `ImageTo3D_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Materials derived from extracted image palette
  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.skinColor || '#F3C6A5'),
      roughness: 0.52,
      metalness: 0.02,
      sheen: 0.25,
      sheenColor: new THREE.Color('#FFE4D6'),
    })
  );
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.hairColor || '#1E293B'),
      roughness: 0.46,
      metalness: 0.08,
      clearcoat: 0.16,
    })
  );
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(rig.palette.outfitColor || '#2563EB'),
      roughness: 0.72,
      metalness: 0.04,
      sheen: 0.25,
    })
  );
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rig.palette.outfitAccent || '#FF4D3D'),
      roughness: 0.38,
      metalness: 0.14,
    })
  );
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rig.palette.pantsColor || '#1E293B'),
      roughness: 0.78,
      metalness: 0.03,
    })
  );
  const shoeMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(rig.palette.shoeColor || '#111827'),
      roughness: 0.36,
      metalness: 0.15,
    })
  );
  const soleMat = track(
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.72, metalness: 0.02 })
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
        opacity: 0.54,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.01;
  root.add(contactShadow);

  const stoolProp = createStudioStool(root, disposables, rig.palette.outfitAccent || '#FF4D3D', 0.34);

  const actorRoot = new THREE.Group();
  actorRoot.scale.setScalar(0.82);
  root.add(actorRoot);

  const BASE_BODY_Y = 0.56;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BASE_BODY_Y, 0);
  actorRoot.add(bodyPivot);

  const limbT = THREE.MathUtils.clamp(rig.proportions.limbThickness || 1.0, 0.72, 1.38);
  const torsoW = THREE.MathUtils.clamp(rig.proportions.torsoWidth || 1.0, 0.75, 1.35);
  const torsoH = THREE.MathUtils.clamp(rig.proportions.torsoHeight || 1.0, 0.8, 1.25);
  const headScale = THREE.MathUtils.clamp(rig.proportions.headScale || 1.04, 0.72, 1.42);

  // Articulated 3D Lower Body (Hips + Knees + Shoes)
  function buildLeg(side: -1 | 1) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.19 * torsoW, 0.04, 0);
    bodyPivot.add(hipPivot);

    const thigh = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.115 * limbT, 0.19, 8, 14)),
      pantsMat
    );
    thigh.position.set(0, -0.14, 0);
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);

    const shin = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(0.094 * limbT, 0.17, 8, 14)),
      pantsMat
    );
    shin.position.set(0, -0.12, 0);
    shin.castShadow = !isSoftwareGl;
    kneePivot.add(shin);

    const shoe = new THREE.Mesh(track(new THREE.SphereGeometry(0.106, 14, 12)), shoeMat);
    shoe.scale.set(1.02 * limbT, 0.58, 1.56);
    shoe.position.set(0, -0.24, 0.065);
    shoe.castShadow = !isSoftwareGl;
    kneePivot.add(shoe);

    const sole = new THREE.Mesh(track(new THREE.CylinderGeometry(0.104, 0.108, 0.024, 14)), soleMat);
    sole.scale.set(1.0 * limbT, 1.0, 1.5);
    sole.position.set(0, -0.29, 0.065);
    kneePivot.add(sole);

    return { hipPivot, kneePivot };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // Volumetric Sculpted Torso
  const torsoProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.46, 0.02),
    new THREE.Vector2(0.48, 0.28),
    new THREE.Vector2(0.45, 0.58),
    new THREE.Vector2(0.42, 0.84),
    new THREE.Vector2(0.28, 0.98),
    new THREE.Vector2(0.18, 1.02),
    new THREE.Vector2(0.0, 1.02),
  ];
  const torsoGeo = track(new THREE.LatheGeometry(torsoProfile, 28));
  const torsoMesh = new THREE.Mesh(torsoGeo, outfitMat);
  torsoMesh.scale.set(torsoW, torsoH, 0.78);
  torsoMesh.castShadow = !isSoftwareGl;
  torsoMesh.receiveShadow = !isSoftwareGl;
  bodyPivot.add(torsoMesh);

  const collar = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.22, 0.052, 12, 24)),
    accentMat
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, 0.98 * torsoH, 0.02);
  collar.scale.set(1.06, 0.9, 1.0);
  bodyPivot.add(collar);

  // Extract photo textures synchronously if decoded, else load async & refresh
  const cachedImg = getCachedCutoutImage(rig.cutoutImageDataUrl);
  const torsoCrop: NormalizedBox = {
    x: THREE.MathUtils.clamp(rig.subjectBox.x + rig.subjectBox.w * 0.15, 0, 0.8),
    y: THREE.MathUtils.clamp(rig.headBox.y + rig.headBox.h * 0.94, 0.1, 0.8),
    w: THREE.MathUtils.clamp(rig.subjectBox.w * 0.7, 0.12, 0.9),
    h: THREE.MathUtils.clamp(
      Math.max(0.18, rig.subjectBox.y + rig.subjectBox.h * 0.82 - (rig.headBox.y + rig.headBox.h * 0.94)),
      0.15,
      0.7
    ),
  };

  const upperFaceCrop: NormalizedBox = {
    x: rig.headBox.x,
    y: rig.headBox.y,
    w: rig.headBox.w,
    h: Math.max(0.06, rig.headBox.h * THREE.MathUtils.clamp(rig.mouthSplitY, 0.42, 0.88)),
  };

  const lowerJawCrop: NormalizedBox = {
    x: rig.headBox.x + rig.headBox.w * 0.12,
    y: rig.headBox.y + rig.headBox.h * THREE.MathUtils.clamp(rig.mouthSplitY - 0.02, 0.4, 0.86),
    w: rig.headBox.w * 0.76,
    h: Math.max(0.05, rig.headBox.h * (1.02 - THREE.MathUtils.clamp(rig.mouthSplitY - 0.02, 0.4, 0.86))),
  };

  let torsoTex: THREE.CanvasTexture | null = null;
  let upperFaceTex: THREE.CanvasTexture | null = null;
  let lowerJawTex: THREE.CanvasTexture | null = null;

  if (isPhotoMode) {
    // Contoured front outfit chest relief from the uploaded photo
    torsoTex = track(createSubCropTexture(cachedImg, torsoCrop, rig.palette.outfitColor, 256, true));
    const torsoPhotoGeo = track(
      new THREE.CylinderGeometry(0.45 * torsoW, 0.47 * torsoW, 0.78 * torsoH, 22, 1, true, -Math.PI * 0.42, Math.PI * 0.84)
    );
    const torsoPhotoMat = track(
      new THREE.MeshStandardMaterial({
        map: torsoTex,
        transparent: true,
        alphaTest: 0.08,
        roughness: 0.62,
        metalness: 0.03,
        side: THREE.DoubleSide,
      })
    );
    const torsoPhotoFront = new THREE.Mesh(torsoPhotoGeo, torsoPhotoMat);
    torsoPhotoFront.position.set(0, 0.48 * torsoH, 0.018);
    torsoPhotoFront.scale.set(1, 1, 0.81);
    bodyPivot.add(torsoPhotoFront);
  }

  // Articulated 3D Shoulders, Arms, Elbows & 5-Finger Sculpted Hands
  const shoulderX = 0.45 * torsoW;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-shoulderX, 0.86 * torsoH, 0);
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(shoulderX, 0.86 * torsoH, 0);
  bodyPivot.add(leftShoulder, rightShoulder);

  function buildArm(side: -1 | 1, shoulderGroup: THREE.Group) {
    const r = 0.106 * limbT;
    const upperArm = new THREE.Mesh(track(new THREE.CapsuleGeometry(r, 0.27, 8, 14)), outfitMat);
    upperArm.position.set(side * 0.05, -0.18, 0);
    upperArm.rotation.z = side * 0.18;
    upperArm.castShadow = !isSoftwareGl;
    shoulderGroup.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(side * 0.1, -0.35, 0.02);
    shoulderGroup.add(elbow);

    const forearm = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(r * 0.82, 0.22, 8, 12)),
      isAnimal ? outfitMat : skinMat
    );
    forearm.position.set(0, -0.14, 0.06);
    forearm.rotation.x = -0.35;
    forearm.castShadow = !isSoftwareGl;
    elbow.add(forearm);

    const cuff = new THREE.Mesh(track(new THREE.TorusGeometry(r * 0.88, 0.02, 8, 16)), accentMat);
    cuff.rotation.x = Math.PI / 2 - 0.35;
    cuff.position.set(0, -0.02, 0.02);
    elbow.add(cuff);

    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.31, 0.14);
    const palm = new THREE.Mesh(track(new THREE.SphereGeometry(0.092 * limbT, 14, 12)), skinMat);
    palm.scale.set(1.04, 0.86, 1.12);
    handGroup.add(palm);

    const thumb = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.025 * limbT, 0.064 * limbT, 6, 8)), skinMat);
    thumb.position.set(-side * 0.08 * limbT, 0.018, 0.03);
    thumb.rotation.set(0.25, 0, side * 0.74);
    handGroup.add(thumb);

    [-0.052, -0.018, 0.018, 0.052].forEach((fx, idx) => {
      const f = new THREE.Mesh(
        track(new THREE.CapsuleGeometry(0.019 * limbT, (0.068 - idx * 0.005) * limbT, 6, 8)),
        skinMat
      );
      f.position.set(fx * limbT, -0.064 * limbT, 0.052 * limbT);
      f.rotation.x = 0.36 + idx * 0.03;
      handGroup.add(f);
    });

    elbow.add(handGroup);
    return { elbow, handGroup };
  }

  const leftArm = buildArm(-1, leftShoulder);
  const rightArm = buildArm(1, rightShoulder);

  // Neck & Head Pivot
  const neck = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.125, 0.15, 0.24, 18)),
    skinMat
  );
  neck.position.set(0, 1.07 * torsoH, 0);
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.54 * torsoH, 0.02);
  headPivot.scale.setScalar(headScale);
  bodyPivot.add(headPivot);

  // Volumetric 3D Cranium + Morph Mesh (solid from every camera angle!)
  const headGeo = track(new THREE.SphereGeometry(0.55, 36, 28));
  const headPos = headGeo.attributes.position as THREE.BufferAttribute;
  const basePos = new Float32Array(headPos.array.length);
  for (let i = 0; i < headPos.count; i++) {
    let x = headPos.getX(i);
    let y = headPos.getY(i);
    let z = headPos.getZ(i);
    const ny = y / 0.55;
    if (ny < -0.3) {
      const t = (-ny - 0.3) / 0.7;
      x *= 1 - t * 0.18;
      y -= t * 0.035;
    }
    headPos.setXYZ(i, x, y, z);
    basePos[i * 3] = x;
    basePos[i * 3 + 1] = y;
    basePos[i * 3 + 2] = z;
  }
  headGeo.computeVertexNormals();

  // Genuine morph targets so exporters & morph inspector work seamlessly
  const jawArr = new Float32Array(basePos.length);
  const wideArr = new Float32Array(basePos.length);
  const puckerArr = new Float32Array(basePos.length);
  const puffArr = new Float32Array(basePos.length);
  for (let i = 0; i < headPos.count; i++) {
    const x = basePos[i * 3];
    const y = basePos[i * 3 + 1];
    const z = basePos[i * 3 + 2];
    const lowerMask = THREE.MathUtils.smoothstep(-y, 0.06, 0.52) * THREE.MathUtils.smoothstep(z, -0.05, 0.36);
    const cheekMask = Math.exp(-Math.pow((y + 0.08) * 4.2, 2)) * THREE.MathUtils.smoothstep(z, 0.05, 0.42);
    jawArr[i * 3] = x * (1 - lowerMask * 0.05);
    jawArr[i * 3 + 1] = y - lowerMask * 0.11;
    jawArr[i * 3 + 2] = z - lowerMask * 0.02;

    wideArr[i * 3] = x * (1 + cheekMask * 0.08);
    wideArr[i * 3 + 1] = y + cheekMask * 0.04;
    wideArr[i * 3 + 2] = z + cheekMask * 0.02;

    puckerArr[i * 3] = x * (1 - cheekMask * 0.08);
    puckerArr[i * 3 + 1] = y;
    puckerArr[i * 3 + 2] = z + cheekMask * 0.06;

    puffArr[i * 3] = x * (1 + cheekMask * 0.14);
    puffArr[i * 3 + 1] = y;
    puffArr[i * 3 + 2] = z + cheekMask * 0.07;
  }
  headGeo.morphAttributes.position = [
    new THREE.BufferAttribute(jawArr, 3),
    new THREE.BufferAttribute(wideArr, 3),
    new THREE.BufferAttribute(puckerArr, 3),
    new THREE.BufferAttribute(puffArr, 3),
  ];

  const headMesh = new THREE.Mesh(headGeo, isPhotoMode ? hairMat : skinMat);
  headMesh.name = 'HeadMorphMesh';
  headMesh.scale.set(1.0, 1.03, isPhotoMode ? 0.88 : 0.98);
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

  // Volumetric Ears (Human ears or Animal perked ears!)
  for (const side of [-1, 1] as const) {
    if (isAnimal) {
      const animalEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.16, 0.34, 14)), hairMat);
      animalEar.position.set(side * 0.34, 0.48, 0.02);
      animalEar.rotation.set(0.12, 0, -side * 0.32);
      headPivot.add(animalEar);

      const innerEar = new THREE.Mesh(track(new THREE.ConeGeometry(0.09, 0.22, 10)), skinMat);
      innerEar.position.set(side * 0.34, 0.46, 0.06);
      innerEar.rotation.set(0.12, 0, -side * 0.32);
      headPivot.add(innerEar);
    } else {
      const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 14, 12)), skinMat);
      ear.scale.set(0.5, 1.02, 0.8);
      ear.position.set(side * 0.54, -0.02, -0.02);
      headPivot.add(ear);
    }
  }

  // Stylized 3D Hair Crown / Back Volume (when not bald)
  if (rig.traits.hairStyle !== 'bald' && !isAnimal) {
    const hairBack = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.57, 24, 18, 0, Math.PI * 2, 0, Math.PI * 0.62)),
      hairMat
    );
    hairBack.position.set(0, 0.06, -0.04);
    hairBack.rotation.x = -0.25;
    headPivot.add(hairBack);

    if (rig.traits.hairStyle === 'bun') {
      const bun = new THREE.Mesh(track(new THREE.SphereGeometry(0.22, 16, 14)), hairMat);
      bun.position.set(0, 0.54, -0.26);
      headPivot.add(bun);
    } else if (rig.traits.hairStyle === 'spiky') {
      for (let i = -2; i <= 2; i++) {
        const spike = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.28, 8)), hairMat);
        spike.position.set(i * 0.14, 0.58 - Math.abs(i) * 0.04, 0.06);
        spike.rotation.z = -i * 0.22;
        headPivot.add(spike);
      }
    } else if (rig.traits.hairStyle === 'long') {
      for (const side of [-1, 1]) {
        const lock = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.14, 0.46, 6, 10)), hairMat);
        lock.position.set(side * 0.45, -0.22, -0.16);
        lock.rotation.z = side * 0.1;
        headPivot.add(lock);
      }
    }
  }

  // Optional 3D Tail if Animal!
  let animalTailPivot: THREE.Group | null = null;
  if (isAnimal) {
    animalTailPivot = new THREE.Group();
    animalTailPivot.position.set(0, 0.16, -0.36);
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0.12, -0.24),
      new THREE.Vector3(0, 0.34, -0.32),
    ]);
    const tailMesh = new THREE.Mesh(
      track(new THREE.TubeGeometry(tailCurve, 14, 0.065, 10, false)),
      outfitMat
    );
    animalTailPivot.add(tailMesh);
    bodyPivot.add(animalTailPivot);
  }

  // === FACE & TALKING JAW RIGGING ===
  // Photo-3D Face & Articulated Talking Jaw vs Stylized-3D Procedural Face
  const jawPivot = new THREE.Group();
  jawPivot.name = 'ArticulatedJawPivot';
  const splitOffset = THREE.MathUtils.lerp(0.16, -0.28, THREE.MathUtils.clamp(rig.mouthSplitY, 0.42, 0.88));
  jawPivot.position.set(0, splitOffset, 0.24);
  headPivot.add(jawPivot);

  let photoBlinkLids: THREE.Mesh[] = [];
  let stylizedUpperLidL: THREE.Group | null = null;
  let stylizedUpperLidR: THREE.Group | null = null;
  let stylizedIrisL: THREE.Group | null = null;
  let stylizedIrisR: THREE.Group | null = null;
  let stylizedBrowL: THREE.Mesh | null = null;
  let stylizedBrowR: THREE.Mesh | null = null;
  let stylizedUpperLip: THREE.Mesh | null = null;
  let stylizedLowerLip: THREE.Mesh | null = null;
  let mouthCavityMesh: THREE.Mesh | null = null;
  let tongueMesh: THREE.Mesh | null = null;

  const mouthCavityMat = track(
    new THREE.MeshStandardMaterial({ color: 0x2b0710, roughness: 0.92, metalness: 0 })
  );
  const teethMat = track(
    new THREE.MeshStandardMaterial({ color: 0xfffcf5, roughness: 0.22, metalness: 0.02 })
  );
  const tongueMat = track(
    new THREE.MeshStandardMaterial({ color: 0xe86b7a, roughness: 0.42, metalness: 0 })
  );

  // Inner 3D mouth cavity, teeth & tongue behind the jaw split (visible whenever character speaks!)
  mouthCavityMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.18, 16, 12)), mouthCavityMat);
  mouthCavityMesh.scale.set(1.25, 0.65, 0.65);
  mouthCavityMesh.position.set(0, splitOffset - 0.02, 0.44);
  headPivot.add(mouthCavityMesh);

  const upperTeeth = new THREE.Mesh(track(new THREE.BoxGeometry(0.2, 0.045, 0.06)), teethMat);
  upperTeeth.position.set(0, splitOffset + 0.015, 0.49);
  headPivot.add(upperTeeth);

  tongueMesh = new THREE.Mesh(track(new THREE.SphereGeometry(0.085, 12, 10)), tongueMat);
  tongueMesh.scale.set(1.15, 0.45, 1.1);
  tongueMesh.position.set(0, -0.04, 0.23);
  jawPivot.add(tongueMesh);

  if (isPhotoMode) {
    // 1. Curved 3D Upper Face Shell mapped with the crisp cropped top of the uploaded face
    upperFaceTex = track(
      createSubCropTexture(cachedImg, upperFaceCrop, rig.palette.skinColor, 256, false)
    );
    const upperHeight = Math.max(0.45, 0.6 - splitOffset);
    const upperFaceGeo = track(
      new THREE.CylinderGeometry(0.54, 0.56, upperHeight, 26, 4, true, -Math.PI * 0.42, Math.PI * 0.84)
    );
    const upperFaceMat = track(
      new THREE.MeshStandardMaterial({
        map: upperFaceTex,
        transparent: true,
        alphaTest: 0.06,
        roughness: 0.55,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const upperFaceMesh = new THREE.Mesh(upperFaceGeo, upperFaceMat);
    upperFaceMesh.position.set(0, splitOffset + upperHeight * 0.5, 0.01);
    upperFaceMesh.scale.set(1.0, 1.0, 0.92);
    headPivot.add(upperFaceMesh);

    // 2. Curved 3D Articulated Lower Jaw mapped with lower face/chin crop!
    lowerJawTex = track(
      createSubCropTexture(cachedImg, lowerJawCrop, rig.palette.skinColor, 256, false)
    );
    const lowerHeight = Math.max(0.28, splitOffset + 0.55);
    const jawGeo = track(
      new THREE.CylinderGeometry(0.55, 0.44, lowerHeight, 24, 3, true, -Math.PI * 0.36, Math.PI * 0.72)
    );
    const jawMat = track(
      new THREE.MeshStandardMaterial({
        map: lowerJawTex,
        transparent: true,
        alphaTest: 0.06,
        roughness: 0.55,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const jawPhotoMesh = new THREE.Mesh(jawGeo, jawMat);
    jawPhotoMesh.position.set(0, -lowerHeight * 0.46, -0.22);
    jawPhotoMesh.scale.set(0.99, 1.0, 0.93);
    jawPivot.add(jawPhotoMesh);

    // Subtle soft eyelid blink strips aligned to detected eyeY
    const eyeHeightY = THREE.MathUtils.lerp(0.32, 0.0, THREE.MathUtils.clamp(rig.eyeY, 0.2, 0.65));
    const blinkMat = track(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(rig.palette.skinColor || '#E5B495'),
        roughness: 0.65,
        transparent: true,
        opacity: 0.92,
      })
    );
    for (const side of [-1, 1]) {
      const lid = new THREE.Mesh(track(new THREE.PlaneGeometry(0.14, 0.085)), blinkMat);
      lid.position.set(side * 0.17, eyeHeightY, 0.515);
      lid.rotation.y = side * 0.25;
      lid.scale.y = 0.01;
      lid.visible = false;
      headPivot.add(lid);
      photoBlinkLids.push(lid);
    }

    // Async texture refresh if image wasn't cached yet
    if (!cachedImg) {
      const img = new Image();
      img.onload = () => {
        if (torsoTex) paintCropOntoTexture(torsoTex, img, torsoCrop, true);
        if (upperFaceTex) paintCropOntoTexture(upperFaceTex, img, upperFaceCrop, false);
        if (lowerJawTex) paintCropOntoTexture(lowerJawTex, img, lowerJawCrop, false);
      };
      img.src = rig.cutoutImageDataUrl;
    }
  } else {
    // STYLIZED-3D SCULPT MODE (Full Procedural Pixar-style 3D face matched to uploaded photo!)
    const scleraMat = track(
      new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.08, clearcoat: 0.9 })
    );
    const irisMat = track(
      new THREE.MeshStandardMaterial({ color: new THREE.Color(rig.palette.eyeColor || '#1E293B'), roughness: 0.15 })
    );
    const pupilMat = track(new THREE.MeshBasicMaterial({ color: 0x070a12 }));
    const whiteMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const lipMat = track(
      new THREE.MeshPhysicalMaterial({ color: 0xd15b6d, roughness: 0.34, clearcoat: 0.25 })
    );

    const buildEye = (side: -1 | 1) => {
      const socket = new THREE.Group();
      socket.position.set(side * 0.21, 0.09, 0.48);
      headPivot.add(socket);

      const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.115, 18, 14)), scleraMat);
      sclera.scale.set(1, 1.05, 0.72);
      socket.add(sclera);

      const irisPivot = new THREE.Group();
      const iris = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 14, 12)), irisMat);
      iris.position.z = 0.052;
      iris.scale.z = 0.45;
      const pupil = new THREE.Mesh(track(new THREE.SphereGeometry(0.036, 12, 10)), pupilMat);
      pupil.position.z = 0.072;
      pupil.scale.z = 0.3;
      const catchlight = new THREE.Mesh(track(new THREE.SphereGeometry(0.015, 8, 8)), whiteMat);
      catchlight.position.set(0.022, 0.024, 0.082);
      irisPivot.add(iris, pupil, catchlight);
      socket.add(irisPivot);

      const upperLid = new THREE.Group();
      const lidMesh = new THREE.Mesh(
        track(new THREE.SphereGeometry(0.122, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
        skinMat
      );
      upperLid.add(lidMesh);
      upperLid.rotation.x = -0.82;
      socket.add(upperLid);

      return { irisPivot, upperLid };
    };

    const eyeL = buildEye(-1);
    const eyeR = buildEye(1);
    stylizedIrisL = eyeL.irisPivot;
    stylizedIrisR = eyeR.irisPivot;
    stylizedUpperLidL = eyeL.upperLid;
    stylizedUpperLidR = eyeR.upperLid;

    const browGeo = track(new THREE.CapsuleGeometry(0.024, 0.14, 6, 10));
    stylizedBrowL = new THREE.Mesh(browGeo, hairMat);
    stylizedBrowL.position.set(-0.21, 0.27, 0.5);
    stylizedBrowL.rotation.z = Math.PI / 2 + 0.1;
    stylizedBrowR = new THREE.Mesh(browGeo, hairMat);
    stylizedBrowR.position.set(0.21, 0.27, 0.5);
    stylizedBrowR.rotation.z = Math.PI / 2 - 0.1;
    headPivot.add(stylizedBrowL, stylizedBrowR);

    // Sculpted Nose
    const nose = new THREE.Mesh(track(new THREE.SphereGeometry(0.068, 14, 12)), skinMat);
    nose.scale.set(0.9, 1.05, 1.15);
    nose.position.set(0, -0.02, 0.55);
    headPivot.add(nose);

    // Optional Moustache / Beard from AI traits
    if (rig.traits.hasMoustache) {
      for (const side of [-1, 1]) {
        const stache = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.032, 0.1, 6, 10)), hairMat);
        stache.position.set(side * 0.08, -0.1, 0.54);
        stache.rotation.z = side * -1.2;
        headPivot.add(stache);
      }
    }

    // Upper & Lower 3D Lips
    stylizedUpperLip = new THREE.Mesh(track(new THREE.TorusGeometry(0.11, 0.024, 10, 18, Math.PI)), lipMat);
    stylizedUpperLip.position.set(0, splitOffset + 0.01, 0.52);
    stylizedUpperLip.scale.set(1.2, 0.55, 0.8);
    headPivot.add(stylizedUpperLip);

    stylizedLowerLip = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.1, 0.024, 10, 18, Math.PI)),
      lipMat
    );
    stylizedLowerLip.position.set(0, -0.02, 0.28);
    stylizedLowerLip.rotation.z = Math.PI;
    stylizedLowerLip.scale.set(1.15, 0.65, 0.8);
    jawPivot.add(stylizedLowerLip);
  }

  // Optional 3D Glasses when detected or enabled
  if (rig.traits.hasGlasses) {
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25, metalness: 0.5 }));
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.115, 0.016, 10, 22)), frameMat);
      rim.position.set(side * 0.18, 0.09, 0.55);
      headPivot.add(rim);
    }
    const bridge = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, 0.018, 0.02)), frameMat);
    bridge.position.set(0, 0.1, 0.55);
    headPivot.add(bridge);
  }

  // Wire Universal 10-Reaction 3D VFX & All 5 Viral 3D Props!
  const universalVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.19,
    eyeY: 0.06,
    faceZ: 0.56,
    orbitRadius: 0.74,
  });

  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    isAnimal,
    eyeY: 0.09,
    eyeZ: 0.55,
    crownY: 0.6,
    headScale: 1.0,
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

    // 1. Live 60fps Viseme Lip-Sync & Articulated Jaw Animation
    const v = state.visemes;
    let targetJaw =
      v.AA * 0.92 + v.OH * 0.68 + v.IH * 0.44 + v.EE * 0.28 + v.OU * 0.34 + v.FV * 0.2 + smoothedEnergy * 0.22;
    let targetWide = v.EE * 0.88 + v.IH * 0.42 - v.OU * 0.35;
    let targetPucker = v.OU * 0.9 + v.OH * 0.55 + v.MBP * 0.25;

    if (!isSpeaking) {
      if (activeReaction === 'shocked' || activeReaction === 'scared') {
        targetJaw = Math.max(targetJaw, 0.52);
      } else if (activeReaction === 'laughing' || activeReaction === 'funny' || activeReaction === 'party') {
        targetJaw = Math.max(targetJaw, 0.25 + Math.abs(Math.sin(t * 7)) * 0.22);
        targetWide = Math.max(targetWide, 0.55);
      }
    }

    smoothedJawOpen = THREE.MathUtils.damp(smoothedJawOpen, THREE.MathUtils.clamp(targetJaw, 0, 1.15), 22, dt);
    smoothedMouthWide = THREE.MathUtils.damp(smoothedMouthWide, THREE.MathUtils.clamp(targetWide, -0.3, 1), 18, dt);
    smoothedMouthPucker = THREE.MathUtils.damp(smoothedMouthPucker, THREE.MathUtils.clamp(targetPucker, 0, 1), 18, dt);

    // Rotate & drop the articulated 3D jaw!
    jawPivot.rotation.x = smoothedJawOpen * 0.38;
    jawPivot.position.y = splitOffset - smoothedJawOpen * 0.085;
    jawPivot.scale.set(
      1 + smoothedMouthWide * 0.12 - smoothedMouthPucker * 0.14,
      1,
      1 + smoothedMouthPucker * 0.08
    );

    if (headMesh.morphTargetInfluences) {
      headMesh.morphTargetInfluences[0] = THREE.MathUtils.clamp(smoothedJawOpen, 0, 1);
      headMesh.morphTargetInfluences[1] = THREE.MathUtils.clamp(smoothedMouthWide, 0, 1);
      headMesh.morphTargetInfluences[2] = THREE.MathUtils.clamp(smoothedMouthPucker, 0, 1);
    }

    if (mouthCavityMesh) {
      const openVis = THREE.MathUtils.clamp(smoothedJawOpen * 1.4, 0.05, 1.2);
      mouthCavityMesh.scale.set(1.15 + smoothedMouthWide * 0.25 - smoothedMouthPucker * 0.25, 0.12 + openVis * 0.65, 0.65);
      mouthCavityMesh.visible = smoothedJawOpen > 0.04;
    }
    if (tongueMesh) {
      tongueMesh.position.y = -0.04 + smoothedJawOpen * 0.015;
    }

    if (stylizedUpperLip && stylizedLowerLip) {
      stylizedUpperLip.position.y = splitOffset + 0.015 + smoothedJawOpen * 0.015;
      stylizedLowerLip.position.y = -0.02 - smoothedJawOpen * 0.02;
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
      const amt = activeReaction === 'sleepy' ? Math.max(blinkAmt, 0.55) : blinkAmt;
      photoBlinkLids.forEach((lid) => {
        lid.visible = lidShow;
        lid.scale.y = THREE.MathUtils.clamp(amt, 0.01, 1.0);
      });
    }

    if (stylizedUpperLidL && stylizedUpperLidR && stylizedIrisL && stylizedIrisR) {
      const baseOpen =
        activeReaction === 'shocked'
          ? -1.08
          : activeReaction === 'sleepy'
            ? -0.32
            : activeReaction === 'angry'
              ? -0.52
              : -0.82;
      const lidX = THREE.MathUtils.lerp(baseOpen, 0.02, blinkAmt);
      stylizedUpperLidL.rotation.x = lidX;
      stylizedUpperLidR.rotation.x = lidX;

      const gx = Math.sin(t * 0.9) * 0.05;
      const gy = Math.cos(t * 0.7) * 0.03;
      stylizedIrisL.rotation.set(-gy, gx, 0);
      stylizedIrisR.rotation.set(-gy, gx, 0);
    }

    if (stylizedBrowL && stylizedBrowR) {
      const lift = smoothedEnergy * 0.04;
      if (activeReaction === 'angry') {
        stylizedBrowL.position.y = 0.22;
        stylizedBrowR.position.y = 0.22;
        stylizedBrowL.rotation.z = Math.PI / 2 - 0.36;
        stylizedBrowR.rotation.z = Math.PI / 2 + 0.36;
      } else if (activeReaction === 'sad' || activeReaction === 'crying') {
        stylizedBrowL.position.y = 0.26;
        stylizedBrowR.position.y = 0.26;
        stylizedBrowL.rotation.z = Math.PI / 2 + 0.32;
        stylizedBrowR.rotation.z = Math.PI / 2 - 0.32;
      } else {
        stylizedBrowL.position.y = 0.27 + lift;
        stylizedBrowR.position.y = 0.27 + lift;
        stylizedBrowL.rotation.z = Math.PI / 2 + 0.1;
        stylizedBrowR.rotation.z = Math.PI / 2 - 0.1;
      }
    }

    // 3. Base Expressive Idle & Talking Posture
    const bounce = smoothedEnergy;
    headPivot.rotation.set(
      Math.sin(t * 1.9) * 0.035 + bounce * 0.06,
      Math.sin(t * 1.1) * (0.08 + bounce * 0.08),
      Math.sin(t * 1.5) * 0.045
    );
    bodyPivot.rotation.set(0, 0, Math.sin(t * 1.2) * 0.03);
    bodyPivot.position.y = 0.02 + Math.sin(t * 2.2) * 0.015;

    leftShoulder.rotation.set(-0.28 - Math.sin(t * 3.2) * bounce * 0.28, 0.12, -0.14);
    rightShoulder.rotation.set(-0.34 - Math.cos(t * 3.5) * bounce * 0.34, -0.12, 0.14);
    leftArm.elbow.rotation.set(-0.75 - bounce * 0.2, 0.08, 0.2);
    rightArm.elbow.rotation.set(-0.88 - Math.sin(t * 4.5) * bounce * 0.25, -0.08, -0.2);

    if (animalTailPivot) {
      animalTailPivot.rotation.z = Math.sin(t * (activeAction === 'run' ? 9 : 4.5)) * 0.32;
    }

    // 4. Universal 10-Reaction 3D VFX (Hearts, Tears, Steam, Bolts, Confetti, Sweat, Bubbles)
    universalVfx.group.visible = true;
    universalVfx.update(activeReaction, t, smoothedEnergy, state.onsetStrength);

    // 5. Full-Body Action & Locomotion Kinematics (Walk, Run, Dance, Jump, Wave, Sit, Sit & Rise, Stand)
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt);
    const bodyDeltaY = bodyPivot.position.y - 0.02;
    bodyPivot.position.y = BASE_BODY_Y + bodyDeltaY + ap.bodyY;
    bodyPivot.position.z = ap.bodyZ;
    bodyPivot.rotation.x += ap.bodyRotX;
    bodyPivot.rotation.y = ap.bodyRotY;
    bodyPivot.rotation.z += ap.bodyRotZ;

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

    // Speech syllable nods + Duet lookAtYaw
    headPivot.rotation.x += ap.headAddX + speechAccent * 0.06;
    headPivot.rotation.y += ap.headAddY + (state.lookAtYaw ?? 0);
    headPivot.rotation.z += ap.headAddZ + Math.sin(t * 7.2) * speechAccent * 0.03;

    // Props & Stool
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
