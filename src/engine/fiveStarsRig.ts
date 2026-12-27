import * as THREE from 'three';
import type { ActionType, CharacterConfig, ReactionType, VisemeWeights } from '../types/talk3d';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { getRealOutfitPreset, hasCustomSeatFurniture } from '../config/appConfig';
import { attachRealOutfit3D } from './outfitBuilder';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
import { applyUniversalCustomization } from './universalCustomizer';
import { createActionSmoother, createStudioStool, updateActionPose } from './actionAnimator';
import {
  getSharedFabricBumpTexture,
  getSharedHairBumpTexture,
  getSharedSkinBumpTexture,
  getSharedSoulfulEyeTexture,
} from './charStudio/sharedTextures';
import { createSpeechMotionTracker, updateNaturalSpeechMotion } from './naturalSpeechMotion';

export type FiveStarArchetype = 'aarav' | 'siya' | 'bablu' | 'dadaji' | 'rudra';

export function isFiveStarArchetype(a: string): a is FiveStarArchetype {
  return a === 'aarav' || a === 'siya' || a === 'bablu' || a === 'dadaji' || a === 'rudra';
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

function makeIrisTex(eyeHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, r * 0.14, r, r, r);
  g.addColorStop(0, '#070A12');
  g.addColorStop(0.35, '#090D16');
  g.addColorStop(0.41, eyeHex);
  g.addColorStop(0.84, eyeHex);
  g.addColorStop(1, '#090D16');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(r, r, r, 0, Math.PI * 2);
  ctx.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeFabricTex(archetype: FiveStarArchetype, baseHex: string, accentHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  if (archetype === 'aarav') {
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    for (let i = -size; i < size * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
    ctx.strokeStyle = accentHex;
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, size - 24, size - 24);
  } else if (archetype === 'siya') {
    for (let y = 24; y < size; y += 40) {
      for (let x = 24; x < size; x += 40) {
        const ox = (y / 40) % 2 === 0 ? 0 : 20;
        ctx.fillStyle = '#FDF2F8';
        ctx.beginPath();
        ctx.arc((x + ox) % size, y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FCD34D';
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc((x + ox + Math.cos(a) * 8) % size, y + Math.sin(a) * 8, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  } else if (archetype === 'bablu') {
    const cols = ['#EF4444', '#0EA5E9', '#FACC15', '#EC4899', '#22C55E'];
    let idx = 0;
    for (let y = 20; y < size; y += 40) {
      for (let x = 20; x < size; x += 40) {
        const ox = (y / 40) % 2 === 0 ? 0 : 20;
        const cx = (x + ox) % size;
        ctx.fillStyle = cols[idx++ % cols.length];
        for (let p = 0; p < 5; p++) {
          const a = (p / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(cx + Math.cos(a) * 8, y + Math.sin(a) * 8, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = '#FEF08A';
        ctx.beginPath();
        ctx.arc(cx, y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (archetype === 'dadaji') {
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    for (let y = 0; y < size; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  } else if (archetype === 'rudra') {
    for (let i = 0; i < 600; i++) {
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.18)';
      ctx.fillRect((i * 47) % size, (i * 83) % size, 3, 3);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  return tex;
}

function makeShawlTex(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#EFE3C8';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#A8242C';
  ctx.fillRect(0, 0, 48, size);
  ctx.fillRect(size - 48, 0, 48, size);
  ctx.fillStyle = '#F5E8CD';
  for (let y = 10; y < size; y += 18) {
    ctx.fillRect(14, y, 20, 6);
    ctx.fillRect(size - 34, y, 20, 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function makeHeadbandTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#DC2626';
  ctx.fillRect(0, 0, 128, 42);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 42, 128, 44);
  ctx.fillStyle = '#1D4ED8';
  ctx.fillRect(0, 86, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeHeadGeometry(archetype: FiveStarArchetype): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.55, 40, 30);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const base = new Float32Array(pos.array.length);

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / 0.55;
    const ny = y / 0.55;
    const nz = z / 0.55;

    const cheek = Math.exp(-Math.pow((ny + 0.12) * 2.6, 2));
    x *= 1 + cheek * (archetype === 'bablu' ? 0.13 : 0.08);
    if (nz > 0.35) {
      const ld = Math.hypot(nx + 0.35, ny - 0.14);
      const rd = Math.hypot(nx - 0.35, ny - 0.14);
      const ind = Math.exp(-Math.pow(ld * 4.3, 2)) + Math.exp(-Math.pow(rd * 4.3, 2));
      z -= ind * 0.04;
    }
    if (ny < -0.3) {
      const t = Math.min(1, (-ny - 0.3) / 0.7);
      x *= 1 - t * (archetype === 'siya' ? 0.24 : 0.16);
      y -= t * 0.042;
      if (nz > 0) z += t * 0.032;
    }
    if (archetype === 'siya') {
      x *= 0.93;
      y *= 1.03;
    } else if (archetype === 'dadaji' || archetype === 'rudra') {
      y *= 1.05;
    }
    pos.setXYZ(i, x, y, z);
    base[i * 3] = x;
    base[i * 3 + 1] = y;
    base[i * 3 + 2] = z;
  }
  geo.computeVertexNormals();

  const jawOpen = new Float32Array(base.length);
  const mouthWide = new Float32Array(base.length);
  const mouthPucker = new Float32Array(base.length);
  const cheekPuff = new Float32Array(base.length);
  for (let i = 0; i < pos.count; i++) {
    const x = base[i * 3];
    const y = base[i * 3 + 1];
    const z = base[i * 3 + 2];
    const lowerMask = THREE.MathUtils.smoothstep(-y, 0.06, 0.54) * THREE.MathUtils.smoothstep(z, -0.05, 0.38);
    const mouthMask =
      Math.exp(-Math.pow((y + 0.21) * 5.2, 2)) *
      Math.exp(-Math.pow(x * 3.4, 2)) *
      THREE.MathUtils.smoothstep(z, 0.15, 0.5);
    const cheekMask =
      Math.exp(-Math.pow((y + 0.08) * 4.5, 2)) *
      THREE.MathUtils.smoothstep(Math.abs(x), 0.14, 0.44) *
      THREE.MathUtils.smoothstep(z, 0.02, 0.42);

    jawOpen[i * 3] = x * (1 - lowerMask * 0.055);
    jawOpen[i * 3 + 1] = y - lowerMask * 0.115;
    jawOpen[i * 3 + 2] = z - lowerMask * 0.02;

    mouthWide[i * 3] = x * (1 + mouthMask * 0.085 + cheekMask * 0.085);
    mouthWide[i * 3 + 1] = y + cheekMask * 0.05;
    mouthWide[i * 3 + 2] = z + cheekMask * 0.032;

    mouthPucker[i * 3] = x * (1 - mouthMask * 0.1 - cheekMask * 0.07);
    mouthPucker[i * 3 + 1] = y - mouthMask * 0.02;
    mouthPucker[i * 3 + 2] = z + mouthMask * 0.08;

    cheekPuff[i * 3] = x * (1 + cheekMask * 0.14);
    cheekPuff[i * 3 + 1] = y + cheekMask * 0.02;
    cheekPuff[i * 3 + 2] = z + cheekMask * 0.07;
  }
  geo.morphAttributes.position = [
    new THREE.BufferAttribute(jawOpen, 3),
    new THREE.BufferAttribute(mouthWide, 3),
    new THREE.BufferAttribute(mouthPucker, 3),
    new THREE.BufferAttribute(cheekPuff, 3),
  ];
  return geo;
}

export function buildFiveStarsCharacter(
  config: CharacterConfig,
  isSoftwareGl: boolean
): TalkingRigHandle {
  const archetype: FiveStarArchetype = isFiveStarArchetype(config.archetype)
    ? config.archetype
    : 'aarav';
  const isElder = archetype === 'dadaji';
  const isFemale = archetype === 'siya';

  const root = new THREE.Group();
  root.name = `Character_${config.id}`;

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const skinBumpShared = getSharedSkinBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const hairBumpShared = getSharedHairBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;
  const fabricBumpShared = getSharedFabricBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined;

  const skinMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.skinColor),
      bumpMap: skinBumpShared,
      bumpScale: 0.0014,
      roughness: isElder ? 0.64 : 0.56,
      metalness: 0.0,
      sheen: 0.28,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#F7A98C'),
    })
  );
  const outfitTex = track(makeFabricTex(archetype, config.outfitColor, config.outfitAccent));
  const outfitMat = track(
    new THREE.MeshPhysicalMaterial({
      map: outfitTex,
      bumpMap: fabricBumpShared,
      bumpScale: 0.0028,
      roughness: archetype === 'rudra' ? 0.36 : 0.78,
      metalness: archetype === 'rudra' ? 0.18 : 0.02,
      sheen: archetype === 'rudra' ? 0.12 : 0.32,
      sheenRoughness: 0.68,
    })
  );
  const innerShirtHex =
    archetype === 'aarav'
      ? '#F8FAFC'
      : archetype === 'bablu'
        ? '#FACC15'
        : archetype === 'rudra'
          ? '#0B0B0E'
          : config.outfitColor;
  const innerMat = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(innerShirtHex), roughness: 0.76 }));
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(config.outfitAccent),
      roughness: archetype === 'rudra' ? 0.22 : 0.42,
      metalness: archetype === 'rudra' || archetype === 'aarav' ? 0.8 : 0.12,
    })
  );
  const goldMat = track(new THREE.MeshStandardMaterial({ color: 0xf4c44e, roughness: 0.22, metalness: 0.88 }));
  const hairMat = track(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(config.hairColor),
      bumpMap: hairBumpShared,
      bumpScale: 0.0032,
      roughness: isElder ? 0.58 : 0.48,
      metalness: 0.05,
      sheen: 0.42,
      sheenRoughness: 0.5,
      sheenColor: isElder ? new THREE.Color(0xffffff) : new THREE.Color('#6b7280'),
    })
  );
  const pantsHex =
    archetype === 'aarav'
      ? '#1E3A5F'
      : archetype === 'siya'
        ? '#BE185D'
        : archetype === 'bablu'
          ? '#334155'
          : archetype === 'dadaji'
            ? '#F3EAD8'
            : '#111827';
  const pantsMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(pantsHex),
      bumpMap: fabricBumpShared,
      bumpScale: 0.0024,
      roughness: 0.82,
    })
  );
  const shoeHex =
    archetype === 'aarav'
      ? '#F1F5F9'
      : archetype === 'siya'
        ? '#D97706'
        : archetype === 'bablu'
          ? '#EA580C'
          : archetype === 'dadaji'
            ? '#78350F'
            : '#09090B';
  const shoeMat = track(new THREE.MeshStandardMaterial({ color: new THREE.Color(shoeHex), roughness: 0.4 }));
  const irisTexShared = getSharedSoulfulEyeTexture(config.eyeColor, isSoftwareGl ? 1 : 4);
  const irisTex = irisTexShared ?? track(makeIrisTex(config.eyeColor));
  const irisMat = track(
    new THREE.MeshPhysicalMaterial({
      map: irisTex,
      roughness: 0.08,
      clearcoat: isSoftwareGl ? 0.5 : 1.0,
      clearcoatRoughness: 0.05,
    })
  );
  const scleraMat = track(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1 }));
  const catchMat = track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const lashMat = track(new THREE.MeshStandardMaterial({ color: isElder ? 0x9ca3af : 0x111827, roughness: 0.5 }));
  const lipMat = track(
    new THREE.MeshStandardMaterial({
      color: archetype === 'siya' ? 0xd64b6c : 0xc26965,
      roughness: archetype === 'siya' ? 0.25 : 0.42,
    })
  );

  const stoolProp = createStudioStool(root, disposables, config.outfitAccent, 0.34);

  const actorRoot = new THREE.Group();
  actorRoot.scale.setScalar(0.82);
  root.add(actorRoot);

  const BASE_BODY_Y = 0.56;
  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'BodyPivot';
  bodyPivot.position.set(0, BASE_BODY_Y, 0);
  actorRoot.add(bodyPivot);

  function buildLeg(side: -1 | 1) {
    const hipPivot = new THREE.Group();
    hipPivot.position.set(side * 0.19, 0.04, 0);
    bodyPivot.add(hipPivot);
    const thigh = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.115, 0.19, 8, 14)), pantsMat);
    thigh.position.set(0, -0.14, 0);
    thigh.castShadow = !isSoftwareGl;
    hipPivot.add(thigh);
    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.28, 0);
    hipPivot.add(kneePivot);
    const shin = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.094, 0.17, 8, 14)), pantsMat);
    shin.position.set(0, -0.12, 0);
    kneePivot.add(shin);
    const shoe = new THREE.Mesh(track(new THREE.SphereGeometry(0.105, 14, 12)), shoeMat);
    shoe.scale.set(1.02, 0.58, 1.56);
    shoe.position.set(0, -0.24, 0.065);
    kneePivot.add(shoe);
    return { hipPivot, kneePivot };
  }
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const torsoW = archetype === 'siya' ? 0.88 : archetype === 'bablu' ? 1.14 : 1.0;
  const torsoProfile =
    archetype === 'siya'
      ? [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(0.45, 0.02),
          new THREE.Vector2(0.4, 0.28),
          new THREE.Vector2(0.36, 0.54),
          new THREE.Vector2(0.39, 0.8),
          new THREE.Vector2(0.25, 0.96),
          new THREE.Vector2(0.16, 1.01),
          new THREE.Vector2(0, 1.01),
        ]
      : [
          new THREE.Vector2(0, 0),
          new THREE.Vector2(0.46, 0.02),
          new THREE.Vector2(0.49, 0.26),
          new THREE.Vector2(0.47, 0.58),
          new THREE.Vector2(0.43, 0.84),
          new THREE.Vector2(0.28, 0.98),
          new THREE.Vector2(0.18, 1.02),
          new THREE.Vector2(0, 1.02),
        ];
  const realOutfitId = config.realOutfitId ?? 'default';
  const hasRealOutfit = realOutfitId !== 'default';
  const realOutfitPreset = hasRealOutfit ? getRealOutfitPreset(realOutfitId) : null;
  if (realOutfitPreset) {
    pantsMat.color.set(realOutfitPreset.pantsColor);
  }

  const baseTorsoMat =
    !hasRealOutfit && (archetype === 'aarav' || archetype === 'bablu' || archetype === 'rudra')
      ? innerMat
      : outfitMat;
  const torso = new THREE.Mesh(track(new THREE.LatheGeometry(torsoProfile, 28)), baseTorsoMat);
  torso.scale.set(torsoW, 1.0, 0.78);
  torso.castShadow = !isSoftwareGl;
  bodyPivot.add(torso);

  // Character-specific layered outfits (or active 10 Real Layered 3D Outfit override)
  if (hasRealOutfit && realOutfitPreset) {
    attachRealOutfit3D({
      outfitId: realOutfitId,
      bodyPivot,
      torsoScaleX: torsoW,
      torsoScaleY: 1.0,
      torsoScaleZ: 0.78,
      primaryColor: config.outfitColor || realOutfitPreset.primaryColor,
      secondaryColor: config.outfitAccent || realOutfitPreset.secondaryColor,
      accentColor: realOutfitPreset.accentColor,
      castShadow: !isSoftwareGl,
      track,
    });
  } else if (archetype === 'aarav') {
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        track(
          new THREE.CylinderGeometry(
            0.44,
            0.46,
            0.88,
            18,
            1,
            false,
            side < 0 ? 0.45 : -Math.PI + 0.45,
            Math.PI * 0.72
          )
        ),
        outfitMat
      );
      panel.position.set(side * 0.055, 0.48, 0.02);
      panel.scale.set(torsoW * 1.04, 1, 0.82);
      bodyPivot.add(panel);
      const pocket = new THREE.Mesh(track(new THREE.BoxGeometry(0.15, 0.14, 0.04)), outfitMat);
      pocket.position.set(side * 0.22, 0.65, 0.36);
      bodyPivot.add(pocket);
    }
    const hood = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.28, 0.095, 12, 22, Math.PI * 1.18)),
      innerMat
    );
    hood.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI * 0.9);
    hood.position.set(0, 0.98, -0.09);
    bodyPivot.add(hood);
  } else if (archetype === 'siya') {
    const dupattaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.32, 0.14, -0.26),
      new THREE.Vector3(-0.34, 0.65, -0.22),
      new THREE.Vector3(-0.27, 0.98, 0.02),
      new THREE.Vector3(-0.14, 0.76, 0.34),
      new THREE.Vector3(0.12, 0.42, 0.36),
    ]);
    const dup = new THREE.Mesh(
      track(new THREE.TubeGeometry(dupattaCurve, 24, 0.068, 10, false)),
      innerMat
    );
    dup.scale.set(1.15, 1.0, 0.45);
    bodyPivot.add(dup);
    const neckChain = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.175, 0.011, 10, 26, Math.PI * 1.12)),
      goldMat
    );
    neckChain.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI - 0.22);
    neckChain.position.set(0, 1.01, 0.06);
    const pendant = new THREE.Mesh(track(new THREE.OctahedronGeometry(0.028, 0)), goldMat);
    pendant.position.set(0, 0.93, 0.245);
    bodyPivot.add(neckChain, pendant);
  } else if (archetype === 'bablu') {
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        track(
          new THREE.CylinderGeometry(
            0.46,
            0.49,
            0.9,
            18,
            1,
            false,
            side < 0 ? 0.48 : -Math.PI + 0.48,
            Math.PI * 0.72
          )
        ),
        outfitMat
      );
      panel.position.set(side * 0.065, 0.48, 0.02);
      panel.scale.set(torsoW * 1.03, 1, 0.82);
      bodyPivot.add(panel);
    }
    const cord = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.175, 0.01, 8, 22, Math.PI * 1.15)),
      lashMat
    );
    cord.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI - 0.22);
    cord.position.set(0, 1.01, 0.06);
    bodyPivot.add(cord);
  } else if (archetype === 'dadaji') {
    const shawlTex = track(makeShawlTex());
    const shawlMat = track(new THREE.MeshStandardMaterial({ map: shawlTex, roughness: 0.78 }));
    for (const side of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.24, 0.14, 0.35),
        new THREE.Vector3(side * 0.28, 0.66, 0.33),
        new THREE.Vector3(side * 0.3, 1.02, 0.01),
        new THREE.Vector3(side * 0.27, 0.64, -0.32),
        new THREE.Vector3(side * 0.22, 0.18, -0.31),
      ]);
      const drape = new THREE.Mesh(track(new THREE.TubeGeometry(c, 22, 0.105, 10, false)), shawlMat);
      drape.scale.set(1.2, 1.0, 0.42);
      bodyPivot.add(drape);
    }
  } else if (archetype === 'rudra') {
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(
        track(
          new THREE.CylinderGeometry(
            0.44,
            0.46,
            0.9,
            18,
            1,
            false,
            side < 0 ? 0.42 : -Math.PI + 0.42,
            Math.PI * 0.74
          )
        ),
        outfitMat
      );
      panel.position.set(side * 0.055, 0.48, 0.02);
      panel.scale.set(torsoW * 1.04, 1, 0.82);
      bodyPivot.add(panel);
      const zip = new THREE.Mesh(track(new THREE.BoxGeometry(0.024, 0.66, 0.03)), accentMat);
      zip.position.set(side * 0.15, 0.48, 0.36);
      zip.rotation.z = side * 0.06;
      bodyPivot.add(zip);
    }
    const chain = new THREE.Mesh(
      track(new THREE.TorusGeometry(0.185, 0.01, 8, 24, Math.PI * 1.15)),
      accentMat
    );
    chain.rotation.set(Math.PI / 2 + 0.32, 0, Math.PI - 0.24);
    chain.position.set(0, 1.01, 0.06);
    const omCoin = new THREE.Mesh(track(new THREE.CylinderGeometry(0.065, 0.065, 0.016, 18)), accentMat);
    omCoin.rotation.x = Math.PI / 2;
    omCoin.position.set(0, 0.82, 0.34);
    const omRing = new THREE.Mesh(track(new THREE.TorusGeometry(0.03, 0.008, 8, 16)), outfitMat);
    omRing.position.set(0, 0.82, 0.352);
    bodyPivot.add(chain, omCoin, omRing);
  }

  // Arms & Hands
  const shX = archetype === 'siya' ? 0.41 : archetype === 'bablu' ? 0.5 : 0.45;
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-shX, 0.86, 0);
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(shX, 0.86, 0);
  bodyPivot.add(leftShoulder, rightShoulder);

  function buildArm(side: -1 | 1, sg: THREE.Group) {
    const r = archetype === 'siya' ? 0.095 : 0.112;
    const ua = new THREE.Mesh(track(new THREE.CapsuleGeometry(r, 0.28, 8, 14)), outfitMat);
    ua.position.set(side * 0.05, -0.18, 0);
    ua.rotation.z = side * 0.18;
    sg.add(ua);
    const elbow = new THREE.Group();
    elbow.position.set(side * 0.1, -0.36, 0.02);
    sg.add(elbow);
    const fa = new THREE.Mesh(
      track(new THREE.CapsuleGeometry(r * 0.82, 0.22, 8, 14)),
      archetype === 'siya' ? skinMat : outfitMat
    );
    fa.position.set(0, -0.14, 0.06);
    fa.rotation.x = -0.35;
    elbow.add(fa);
    const handGroup = new THREE.Group();
    handGroup.position.set(0, -0.32, 0.15);
    const hand = new THREE.Mesh(track(new THREE.SphereGeometry(0.095, 14, 12)), skinMat);
    handGroup.add(hand);
    elbow.add(handGroup);
    return { elbow, handGroup };
  }
  const leftArm = buildArm(-1, leftShoulder);
  const rightArm = buildArm(1, rightShoulder);

  // Neck & Head
  const neck = new THREE.Mesh(track(new THREE.CylinderGeometry(0.125, 0.155, 0.25, 18)), skinMat);
  neck.position.set(0, 1.07, 0);
  bodyPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.name = 'HeadPivot';
  headPivot.position.set(0, 1.56, 0.02);
  bodyPivot.add(headPivot);

  const headGeo = track(makeHeadGeometry(archetype));
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.name = 'HeadMorphMesh';
  headMesh.morphTargetDictionary = { jawOpen: 0, mouthWide: 1, mouthPucker: 2, cheekPuff: 3 };
  headMesh.morphTargetInfluences = [0, 0, 0, 0];
  headPivot.add(headMesh);

  // Ears & Siya's Jhumkas
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(track(new THREE.SphereGeometry(0.12, 14, 12)), skinMat);
    ear.scale.set(0.5, 1.05, 0.82);
    ear.position.set(side * 0.53, -0.02, -0.02);
    headPivot.add(ear);
    if (archetype === 'siya') {
      const bell = new THREE.Mesh(track(new THREE.ConeGeometry(0.055, 0.08, 14)), goldMat);
      bell.position.set(side * 0.55, -0.17, 0.01);
      headPivot.add(bell);
    }
  }

  // Nose
  const noseTip = new THREE.Mesh(track(new THREE.SphereGeometry(0.054, 14, 12)), skinMat);
  noseTip.position.set(0, -0.04, 0.56);
  headPivot.add(noseTip);

  if (archetype === 'siya') {
    const bindi = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.022, 12, 10)),
      track(new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.25 }))
    );
    bindi.scale.set(1, 1.25, 0.35);
    bindi.position.set(0, 0.23, 0.535);
    headPivot.add(bindi);
  }

  // Eyes
  function buildEye(side: -1 | 1) {
    const g = new THREE.Group();
    g.position.set(side * 0.195, 0.088, 0.455);
    headPivot.add(g);
    const sclera = new THREE.Mesh(track(new THREE.SphereGeometry(0.132, 20, 16)), scleraMat);
    sclera.scale.set(1.0, 1.06, 0.85);
    g.add(sclera);
    const irisPivot = new THREE.Group();
    g.add(irisPivot);
    const iris = new THREE.Mesh(track(new THREE.CircleGeometry(0.086, 24)), irisMat);
    iris.position.set(0, 0, 0.116);
    const c1 = new THREE.Mesh(track(new THREE.SphereGeometry(0.02, 8, 8)), catchMat);
    c1.position.set(0.03, 0.032, 0.122);
    irisPivot.add(iris, c1);
    const upperLid = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      skinMat
    );
    upperLid.rotation.x = -0.82;
    const lowerLid = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.14, 18, 12, 0, Math.PI * 2, Math.PI * 0.52, Math.PI * 0.48)),
      skinMat
    );
    lowerLid.rotation.x = 0.65;
    g.add(upperLid, lowerLid);
    return { irisPivot, upperLid, lowerLid };
  }
  const leftEye = buildEye(-1);
  const rightEye = buildEye(1);

  // Eyebrows
  const browCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.095, -0.01, -0.02),
    new THREE.Vector3(0, 0.025, 0.01),
    new THREE.Vector3(0.095, -0.012, -0.02),
  ]);
  const browGeo = track(new THREE.TubeGeometry(browCurve, 14, isFemale ? 0.018 : 0.028, 8, false));
  const leftBrow = new THREE.Mesh(browGeo, hairMat);
  leftBrow.position.set(-0.2, 0.255, 0.515);
  const rightBrow = new THREE.Mesh(browGeo, hairMat);
  rightBrow.position.set(0.2, 0.255, 0.515);
  headPivot.add(leftBrow, rightBrow);

  // Mouth
  const mouthAnchor = new THREE.Group();
  mouthAnchor.position.set(0, -0.228, 0.512);
  headPivot.add(mouthAnchor);
  const mouthCavity = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.12, 16, 12)),
    track(new THREE.MeshStandardMaterial({ color: 0x350914, roughness: 0.92 }))
  );
  mouthCavity.scale.set(1.15, 0.15, 0.55);
  mouthAnchor.add(mouthCavity);
  const upperTeeth = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.095, 0.095, 0.036, 14, 1, true, -Math.PI * 0.34, Math.PI * 0.68)),
    track(new THREE.MeshStandardMaterial({ color: 0xfefcf6, roughness: 0.22 }))
  );
  upperTeeth.position.set(0, 0.022, -0.05);
  mouthAnchor.add(upperTeeth);

  const upperLip = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.12, 0.022, 10, 22, Math.PI)),
    lipMat
  );
  upperLip.scale.set(1.1, 0.38, 1);
  upperLip.position.set(0, 0.012, 0.015);
  const lowerLip = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.115, 0.024, 10, 22, Math.PI)),
    lipMat
  );
  lowerLip.rotation.z = Math.PI;
  lowerLip.scale.set(1.06, 0.42, 1);
  lowerLip.position.set(0, -0.012, 0.015);
  mouthAnchor.add(upperLip, lowerLip);

  // Hair & Character Facial Accessories
  const hairCap = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.578, 28, 20, 0, Math.PI * 2, 0, Math.PI * (isElder ? 0.46 : 0.56))),
    hairMat
  );
  hairCap.rotation.x = isElder ? -0.42 : -0.2;
  hairCap.position.set(0, 0.04, -0.02);
  headPivot.add(hairCap);

  let chinBeard: THREE.Mesh | null = null;
  let moustacheGroup: THREE.Group | null = null;

  if (archetype === 'aarav') {
    const tufts = [
      [-0.22, 0.53, 0.18, 0.28, 0.35],
      [0.0, 0.58, 0.22, 0.32, 0.0],
      [0.24, 0.53, 0.18, 0.28, -0.35],
    ];
    for (const [tx, ty, tz, rx, rz] of tufts) {
      const m = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.15, 0.28, 8, 12)), hairMat);
      m.position.set(tx, ty, tz);
      m.rotation.set(rx, 0, rz);
      headPivot.add(m);
    }
  } else if (archetype === 'siya') {
    const backHair = new THREE.Mesh(track(new THREE.CapsuleGeometry(0.45, 0.72, 10, 18)), hairMat);
    backHair.scale.set(1.18, 1, 0.56);
    backHair.position.set(0, -0.34, -0.28);
    headPivot.add(backHair);
    for (const side of [-1, 1]) {
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.34, 0.42, 0.14),
        new THREE.Vector3(side * 0.52, 0.1, 0.08),
        new THREE.Vector3(side * 0.48, -0.3, 0.12),
        new THREE.Vector3(side * 0.43, -0.64, 0.16),
      ]);
      headPivot.add(new THREE.Mesh(track(new THREE.TubeGeometry(c, 20, 0.115, 10, false)), hairMat));
    }
  } else if (archetype === 'bablu') {
    const puffGeo = track(new THREE.SphereGeometry(0.155, 14, 12));
    for (const [px, py, pz] of [
      [-0.36, 0.44, 0.12],
      [-0.16, 0.56, 0.18],
      [0.12, 0.57, 0.18],
      [0.36, 0.44, 0.12],
      [0, 0.6, -0.05],
    ]) {
      const puff = new THREE.Mesh(puffGeo, hairMat);
      puff.position.set(px, py, pz);
      headPivot.add(puff);
    }
    const hbMat = track(new THREE.MeshStandardMaterial({ map: track(makeHeadbandTex()), roughness: 0.72 }));
    const hb = new THREE.Mesh(track(new THREE.CylinderGeometry(0.58, 0.57, 0.11, 28, 1, true)), hbMat);
    hb.position.set(0, 0.31, 0);
    hb.rotation.x = -0.22;
    headPivot.add(hb);
  } else if (archetype === 'dadaji') {
    // Round thin-framed spectacles + white beard + white moustache
    const frameMat = track(new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.25, metalness: 0.82 }));
    const lensMat = track(
      new THREE.MeshStandardMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.2, roughness: 0.06 })
    );
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(track(new THREE.TorusGeometry(0.145, 0.012, 10, 24)), frameMat);
      rim.position.set(side * 0.2, 0.085, 0.58);
      const lens = new THREE.Mesh(track(new THREE.CircleGeometry(0.138, 20)), lensMat);
      lens.position.set(side * 0.2, 0.085, 0.58);
      headPivot.add(rim, lens);
    }
    const bridge = new THREE.Mesh(track(new THREE.CylinderGeometry(0.008, 0.008, 0.1, 8)), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.1, 0.582);
    headPivot.add(bridge);

    chinBeard = new THREE.Mesh(track(new THREE.SphereGeometry(0.31, 18, 16)), hairMat);
    chinBeard.scale.set(1.06, 1.0, 0.72);
    chinBeard.position.set(0, -0.2, 0.06);
    mouthAnchor.add(chinBeard);
  } else if (archetype === 'rudra') {
    for (const [tx, ty, tz, rx, rz] of [
      [-0.22, 0.52, 0.16, 0.35, 0.35],
      [0.02, 0.58, 0.2, 0.42, -0.08],
      [0.24, 0.52, 0.16, 0.32, -0.35],
    ]) {
      const sp = new THREE.Mesh(track(new THREE.ConeGeometry(0.14, 0.34, 10)), hairMat);
      sp.position.set(tx, ty, tz);
      sp.rotation.set(rx, 0, rz);
      headPivot.add(sp);
    }
    const stubbleMat = track(new THREE.MeshStandardMaterial({ color: 0x262124, roughness: 0.85 }));
    const sb = new THREE.Mesh(
      track(new THREE.SphereGeometry(0.34, 18, 14, 0, Math.PI, Math.PI * 0.45, Math.PI * 0.5)),
      stubbleMat
    );
    sb.scale.set(0.95, 0.84, 0.86);
    sb.rotation.y = Math.PI;
    sb.position.set(0, -0.1, -0.1);
    mouthAnchor.add(sb);
  }

  if (archetype === 'bablu' || archetype === 'dadaji') {
    moustacheGroup = new THREE.Group();
    moustacheGroup.position.set(0, 0.055, 0.04);
    mouthAnchor.add(moustacheGroup);
    for (const side of [-1, 1]) {
      const stCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.01, 0.008, 0.015),
        new THREE.Vector3(side * 0.095, 0.02, 0.01),
        new THREE.Vector3(side * 0.18, -0.014, -0.014),
        new THREE.Vector3(side * 0.23, 0.026, -0.024),
      ]);
      moustacheGroup.add(
        new THREE.Mesh(track(new THREE.TubeGeometry(stCurve, 16, 0.036, 8, false)), hairMat)
      );
    }
  }

  const universalVfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: 0.2,
    eyeY: 0.01,
    faceZ: 0.57,
    orbitRadius: 0.74,
    veinPos: [0.24, 0.34, 0.54],
  });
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
      outfitMats: [outfitMat],
      accentMats: [accentMat],
      bottomMats: [pantsMat],
      shoeMats: [shoeMat],
      skinMats: [skinMat],
      hairMats: [hairMat],
    },
    track
  );

  const mixer = new THREE.AnimationMixer(root);
  const breathTrack = new THREE.VectorKeyframeTrack('BodyPivot.scale', [0, 1.4, 2.8], [1, 1, 1, 1.022, 1.028, 1.022, 1, 1, 1]);
  const breathClip = new THREE.AnimationClip('IdleBreathing', 2.8, [breathTrack]);
  mixer.clipAction(breathClip).play();

  const smoothedVisemes: VisemeWeights = { ...ZERO_VISEMES };
  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(9);
  let smoothedEnergy = 0;
  let shockRecoil = 0;

  function update(state: TalkingAnimationState, rawDt: number) {
    const dt = Math.min(Math.max(rawDt, 0.001), 0.1);
    const t = state.timeSec;
    const isSpeaking = state.isSpeaking;
    const activeAction: ActionType = state.action ?? 'stand';
    const targetEnergy = isSpeaking ? THREE.MathUtils.clamp(state.energy, 0, 1) : 0;

    mixer.update(dt);
    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, targetEnergy, 18, dt);
    if (isSpeaking && state.onsetStrength > 0.35) {
      shockRecoil = Math.min(1, shockRecoil + state.onsetStrength * 0.75);
    }
    shockRecoil = THREE.MathUtils.damp(shockRecoil, 0, 7, dt);

    const src = isSpeaking ? state.visemes : ZERO_VISEMES;
    const lambda = isSpeaking ? 36 : 22;
    (Object.keys(smoothedVisemes) as Array<keyof VisemeWeights>).forEach((k) => {
      smoothedVisemes[k] = THREE.MathUtils.damp(smoothedVisemes[k], src[k] ?? 0, lambda, dt);
    });

    const bilabialSeal = THREE.MathUtils.clamp(smoothedVisemes.MBP * 1.15, 0, 1);
    const rawOpen = THREE.MathUtils.clamp(
      smoothedVisemes.AA * 1.12 +
        smoothedVisemes.OH * 0.82 +
        smoothedVisemes.IH * 0.56 +
        smoothedVisemes.EE * 0.4 +
        smoothedVisemes.OU * 0.36,
      0,
      1.2
    );
    const mouthOpen = rawOpen * (1 - bilabialSeal * 0.92);
    const mouthWide = THREE.MathUtils.clamp(
      smoothedVisemes.EE * 1.08 + smoothedVisemes.IH * 0.5 - smoothedVisemes.OU * 0.7,
      -0.7,
      1.05
    );
    const mouthPucker = THREE.MathUtils.clamp(smoothedVisemes.OU * 1.1 + smoothedVisemes.OH * 0.72, 0, 1.1);

    if (headMesh.morphTargetInfluences) {
      headMesh.morphTargetInfluences[0] = THREE.MathUtils.clamp(mouthOpen * 1.05, 0, 1.1);
      headMesh.morphTargetInfluences[1] = THREE.MathUtils.clamp(Math.max(0, mouthWide) * 0.9 + 0.18, 0, 1.1);
      headMesh.morphTargetInfluences[2] = THREE.MathUtils.clamp(mouthPucker * 1.05, 0, 1.1);
      headMesh.morphTargetInfluences[3] = bilabialSeal * 0.5;
    }

    upperLip.position.y = 0.012 + mouthOpen * 0.044;
    lowerLip.position.y = -0.012 - mouthOpen * 0.14;
    mouthCavity.visible = mouthOpen > 0.045;
    mouthCavity.scale.set(1.0 + mouthWide * 0.25, Math.max(0.08, mouthOpen * 1.05), 0.56);
    upperTeeth.visible = mouthOpen > 0.08;
    if (chinBeard) chinBeard.position.y = -0.2 - mouthOpen * 0.12;
    if (moustacheGroup) moustacheGroup.position.y = 0.055 + mouthOpen * 0.038;

    const blinkCycle = t % 3.5;
    const blinkAmt = blinkCycle > 3.34 ? Math.sin(((blinkCycle - 3.34) / 0.16) * Math.PI) : 0;
    const activeReaction: ReactionType = state.reaction ?? config.defaultReaction ?? config.emotion;
    let upperLidBase = -0.82;
    let lidZ = 0;
    if (activeReaction === 'angry') {
      upperLidBase = -0.48;
      lidZ = -0.28;
    } else if (activeReaction === 'sad' || activeReaction === 'crying') {
      upperLidBase = -0.52;
      lidZ = 0.24;
    } else if (activeReaction === 'shocked' || activeReaction === 'scared') {
      upperLidBase = -1.06;
    } else if (activeReaction === 'sleepy') {
      upperLidBase = -0.28;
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
      personality: archetype === 'siya' ? 'graceful' : archetype === 'dadaji' ? 'calm' : 'lively',
      hasCustomMotion: Boolean(state.customPoseOverride),
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      seedOffset: 9.2,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });

    leftEye.upperLid.rotation.x = THREE.MathUtils.lerp(
      upperLidBase - sm.eyeWiden,
      0.02,
      Math.max(blinkAmt, sm.blinkAmount, sm.eyeDroop * 0.55)
    );
    rightEye.upperLid.rotation.x = THREE.MathUtils.lerp(
      upperLidBase - sm.eyeWiden,
      0.02,
      Math.max(blinkAmt, sm.blinkAmount, sm.eyeDroop * 0.55)
    );
    leftEye.upperLid.rotation.z = lidZ;
    rightEye.upperLid.rotation.z = -lidZ;

    const gazeX = sm.gazeYaw + Math.sin(t * 0.9) * 0.022;
    const gazeY = sm.gazePitch + Math.cos(t * 0.7) * 0.014;
    leftEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    rightEye.irisPivot.rotation.set(-gazeY, gazeX, 0);

    const browBaseZ = activeReaction === 'angry' ? -0.36 : activeReaction === 'sad' ? 0.34 : 0.08;
    leftBrow.rotation.z = browBaseZ + sm.browAsym * 0.38;
    rightBrow.rotation.z = -browBaseZ + sm.browAsym * 0.38;
    leftBrow.position.y = 0.255 + sm.browLift + sm.browAsym * 0.016 + (activeReaction === 'shocked' ? 0.06 : 0);
    rightBrow.position.y = 0.255 + sm.browLift - sm.browAsym * 0.016 + (activeReaction === 'shocked' ? 0.06 : 0);

    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, dt, {
      hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });
    if (state.customPoseOverride) {
      headPivot.rotation.set(ap.headAddX, ap.headAddY + (state.lookAtYaw ?? 0), ap.headAddZ);
    } else {
      headPivot.rotation.x = Math.sin(t * 1.8) * 0.025 + sm.headPitch + ap.headAddX;
      headPivot.rotation.y = Math.sin(t * 1.1) * 0.045 + sm.headYaw + ap.headAddY + (state.lookAtYaw ?? 0);
      headPivot.rotation.z = Math.sin(t * 1.4) * 0.022 + sm.headRoll + ap.headAddZ;
    }
    bodyPivot.position.y = BASE_BODY_Y + ap.bodyY + sm.bodyBounceY;
    bodyPivot.position.z = ap.bodyZ;
    bodyPivot.rotation.set(
      ap.bodyRotX + sm.bodyLeanX,
      ap.bodyRotY + sm.bodyTwistY,
      ap.bodyRotZ + sm.bodySwayZ
    );
    leftLeg.hipPivot.rotation.x = ap.leftHipX + sm.leftHipAddX;
    rightLeg.hipPivot.rotation.x = ap.rightHipX + sm.rightHipAddX;
    leftLeg.hipPivot.rotation.z = sm.leftHipAddZ;
    rightLeg.hipPivot.rotation.z = sm.rightHipAddZ;
    leftLeg.kneePivot.rotation.x = ap.leftKneeX + sm.leftKneeAddX;
    rightLeg.kneePivot.rotation.x = ap.rightKneeX + sm.rightKneeAddX;

    leftShoulder.rotation.set(
      ap.armOverrideBlend > 0.01 ? ap.leftArmAddX * ap.armOverrideBlend : -0.25 + sm.leftShoulderAddX,
      ap.armOverrideBlend > 0.01 ? 0 : sm.leftShoulderAddY,
      ap.armOverrideBlend > 0.01 ? ap.leftArmAddZ * ap.armOverrideBlend : -0.15 + sm.leftShoulderAddZ
    );
    rightShoulder.rotation.set(
      ap.armOverrideBlend > 0.01 ? ap.rightArmAddX * ap.armOverrideBlend : -0.25 + sm.rightShoulderAddX,
      ap.armOverrideBlend > 0.01 ? 0 : sm.rightShoulderAddY,
      ap.armOverrideBlend > 0.01 ? ap.rightArmAddZ * ap.armOverrideBlend : 0.15 + sm.rightShoulderAddZ
    );
    leftArm.elbow.rotation.x =
      ap.armOverrideBlend > 0.01
        ? THREE.MathUtils.lerp(-0.65, ap.leftElbowAddX, ap.armOverrideBlend)
        : ap.leftElbowAddX - 0.65 + sm.leftElbowAddX;
    leftArm.elbow.rotation.z = ap.armOverrideBlend > 0.01 ? 0 : sm.leftElbowAddZ;
    leftArm.handGroup.rotation.x = ap.armOverrideBlend > 0.01 ? 0 : sm.leftWristAddX;
    leftArm.handGroup.rotation.z = ap.armOverrideBlend > 0.01 ? 0 : sm.leftWristAddZ;

    rightArm.elbow.rotation.x =
      ap.armOverrideBlend > 0.01
        ? THREE.MathUtils.lerp(-0.75, ap.rightElbowAddX, ap.armOverrideBlend)
        : ap.rightElbowAddX - 0.75 + sm.rightElbowAddX;
    rightArm.elbow.rotation.z = ap.armOverrideBlend > 0.01 ? 0 : sm.rightElbowAddZ;
    rightArm.handGroup.rotation.x = ap.armOverrideBlend > 0.01 ? 0 : sm.rightWristAddX;
    rightArm.handGroup.rotation.z = ap.armOverrideBlend > 0.01 ? 0 : sm.rightWristAddZ;

    if (ap.stoolScale > 0.02) {
      stoolProp.visible = true;
      stoolProp.scale.setScalar(ap.stoolScale);
    } else {
      stoolProp.visible = false;
    }

    universalVfx.group.visible = activeReaction !== 'funny' || archetype === 'bablu';
    universalVfx.update(activeReaction, t, smoothedEnergy, shockRecoil);
    propRig.update(state.prop ?? 'none', t, smoothedEnergy);
  }

  function dispose() {
    mixer.stopAllAction();
    propRig.dispose();
    disposables.forEach((d) => d.dispose());
  }

  return { root, mixer, headMorphMesh: headMesh, update, dispose };
}
