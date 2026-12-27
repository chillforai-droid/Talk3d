import * as THREE from 'three';
import type {
  ActionType,
  AnimalArchetype,
  CharacterConfig,
  ReactionType,
  VisemeWeights,
} from '../types/talk3d';
import { hasCustomSeatFurniture } from '../config/appConfig';
import type { TalkingAnimationState, TalkingRigHandle } from './characterRig';
import { createUniversalReactionVfx } from './reactionVfx';
import { createCharacterProps } from './propBuilder';
import {
  createActionSmoother,
  createStudioStool,
  updateActionPose,
} from './actionAnimator';
import { getSharedHairBumpTexture, getSharedSoulfulEyeTexture } from './charStudio/sharedTextures';
import { buildSnakeCharacter } from './snakeRig';
import { applyUniversalCustomization } from './universalCustomizer';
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

function createAnimalIrisTexture(
  eyeHex: string,
  pupilStyle: 'round' | 'cat' | 'goat' | 'bird'
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  ctx.clearRect(0, 0, size, size);

  // Outer iris gradient
  const grad = ctx.createRadialGradient(cx, cy, r * 0.16, cx, cy, r);
  grad.addColorStop(0, eyeHex);
  grad.addColorStop(0.76, eyeHex);
  grad.addColorStop(0.93, '#111827');
  grad.addColorStop(1, '#090D16');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris striations
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(15,23,42,0.2)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.34, Math.sin(a) * r * 0.34);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  // Lower translucent crescent glow
  const bounce = ctx.createRadialGradient(cx, cy + r * 0.38, 2, cx, cy + r * 0.38, r * 0.5);
  bounce.addColorStop(0, 'rgba(255,255,255,0.48)');
  bounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.fill();

  // Species-specific pupil silhouette
  ctx.fillStyle = '#070A12';
  ctx.beginPath();
  if (pupilStyle === 'cat') {
    ctx.ellipse(cx, cy, r * 0.24, r * 0.52, 0, 0, Math.PI * 2);
  } else if (pupilStyle === 'goat') {
    ctx.roundRect(cx - r * 0.44, cy - r * 0.19, r * 0.88, r * 0.38, 16);
  } else if (pupilStyle === 'bird') {
    ctx.arc(cx, cy, r * 0.36, 0, Math.PI * 2);
  } else {
    ctx.arc(cx, cy, r * 0.42, 0, Math.PI * 2);
  }
  ctx.fill();

  // Warm ring around pupil for birds & cats
  if (pupilStyle === 'bird' || pupilStyle === 'cat') {
    ctx.strokeStyle = 'rgba(255, 236, 179, 0.42)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.52, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface AnimalCoatTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function drawScallopedFeather(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fillTop: string,
  fillBottom: string,
  strokeCol: string
) {
  const g = ctx.createLinearGradient(cx, cy - ry, cx, cy + ry);
  g.addColorStop(0, fillTop);
  g.addColorStop(1, fillBottom);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Central rachis shaft
  ctx.beginPath();
  ctx.moveTo(cx, cy - ry * 0.8);
  ctx.lineTo(cx, cy + ry * 0.8);
  ctx.stroke();
}

function createAnimalCoatTextures(
  archetype: AnimalArchetype,
  primaryHex: string,
  secondaryHex: string,
  accentHex: string
): AnimalCoatTextureSet {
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

  // Deterministic pseudo-random helper for repeatable rich textures
  let seed = 1337 + archetype.split('').reduce((s, ch) => s + ch.charCodeAt(0) * 31, 0);
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Base albedo gradient (gentle vertical tonal richness so models never look flat)
  const baseGrad = ctx.createLinearGradient(0, 0, 0, size);
  baseGrad.addColorStop(0, primaryHex);
  baseGrad.addColorStop(1, primaryHex);
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const isFrog = archetype === 'frog';
  const isEle = archetype === 'elephant';
  const isBird = archetype === 'rooster' || archetype === 'hen' || archetype === 'parrot';
  rCtx.fillStyle = isFrog ? '#383838' : isBird ? '#9A9A9A' : isEle ? '#DCDCDC' : '#C8C8C8';
  rCtx.fillRect(0, 0, size, size);

  // Species-specific rich pattern layers
  if (archetype === 'cow') {
    // Organic multi-lobe Holstein patches with soft hair edges
    const clusters: Array<[number, number, number]> = [
      [105, 118, 86],
      [388, 134, 92],
      [252, 304, 108],
      [74, 412, 76],
      [428, 392, 82],
    ];
    for (const [cx, cy, rad] of clusters) {
      for (let k = 0; k < 5; k++) {
        const ox = (rand() - 0.5) * rad * 0.72;
        const oy = (rand() - 0.5) * rad * 0.65;
        const rx = rad * (0.48 + rand() * 0.42);
        const ry = rad * (0.42 + rand() * 0.36);
        ctx.save();
        ctx.translate(cx + ox, cy + oy);
        ctx.rotate(rand() * Math.PI);
        ctx.fillStyle = k === 0 ? '#18212F' : '#1F2A3A';
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  } else if (archetype === 'cat') {
    // Rich ginger mackerel tabby stripes with cream undertones
    for (let y = 18; y < size; y += 38) {
      const wave = 14 + rand() * 12;
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = 0.48;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.25, y + wave, size * 0.75, y - wave, size, y + 6);
      ctx.lineTo(size, y + 18);
      ctx.bezierCurveTo(size * 0.75, y - wave + 14, size * 0.25, y + wave + 14, 0, y + 13);
      ctx.closePath();
      ctx.fill();

      // Thin warm highlight next to each stripe
      ctx.strokeStyle = secondaryHex;
      ctx.globalAlpha = 0.18;
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (archetype === 'rooster' || archetype === 'hen' || archetype === 'parrot') {
    // Layered scalloped plumage feathers with central rachis shafts + bump ridges
    const stepY = 30;
    const stepX = 38;
    const topTint =
      archetype === 'parrot'
        ? '#4ADE80'
        : archetype === 'rooster'
          ? '#F97316'
          : '#FDE68A';
    const botTint =
      archetype === 'parrot'
        ? '#15803D'
        : archetype === 'rooster'
          ? '#991B1B'
          : '#B45309';
    const strokeCol =
      archetype === 'parrot' ? 'rgba(220,252,231,0.28)' : 'rgba(69,26,3,0.28)';

    for (let row = -1; row <= Math.ceil(size / stepY) + 1; row++) {
      const ox = (row % 2) * (stepX * 0.5);
      for (let col = -1; col <= Math.ceil(size / stepX) + 1; col++) {
        const cx = col * stepX + ox;
        const cy = row * stepY;
        ctx.globalAlpha = 0.42;
        drawScallopedFeather(ctx, cx, cy, 20, 22, topTint, botTint, strokeCol);
        ctx.globalAlpha = 1;

        // Feather bump ridge
        const bg = bCtx.createRadialGradient(cx, cy - 4, 2, cx, cy, 22);
        bg.addColorStop(0, '#BEBEBE');
        bg.addColorStop(0.75, '#7E7E7E');
        bg.addColorStop(1, '#4C4C4C');
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.ellipse(cx, cy, 19, 21, 0, 0, Math.PI * 2);
        bCtx.fill();

        rCtx.fillStyle = col % 3 === 0 ? '#787878' : '#9E9E9E';
        rCtx.beginPath();
        rCtx.ellipse(cx, cy, 16, 18, 0, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  } else if (archetype === 'frog') {
    // Moist emerald skin with ringed dark-green amphibian spots + specular variation
    for (let i = 0; i < 42; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 10 + rand() * 18;
      const ry = rx * (0.72 + rand() * 0.35);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = '#0F5C2E';
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#BEF264';
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();

      rCtx.fillStyle = '#242424';
      rCtx.beginPath();
      rCtx.arc(x, y, rx * 0.75, 0, Math.PI * 2);
      rCtx.fill();
    }
    // Micro skin pores
    for (let i = 0; i < 360; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.5 + rand() * 2.5;
      bCtx.fillStyle = i % 2 === 0 ? '#9B9B9B' : '#646464';
      bCtx.beginPath();
      bCtx.arc(x, y, r, 0, Math.PI * 2);
      bCtx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (archetype === 'elephant') {
    // Authentic crinkled leathery hide with cross-hatched wrinkle network
    for (let i = 0; i < 65; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const len = 40 + rand() * 130;
      const ang = (rand() - 0.5) * 0.55;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(30,41,59,0.28)' : 'rgba(203,213,225,0.16)';
      ctx.lineWidth = 1.8 + rand() * 2.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(ang) * len * 0.5,
        y + Math.sin(ang) * len * 0.5 + (rand() - 0.5) * 18,
        x + Math.cos(ang) * len,
        y + Math.sin(ang) * len
      );
      ctx.stroke();

      bCtx.strokeStyle = i % 2 === 0 ? '#3E3E3E' : '#B0B0B0';
      bCtx.lineWidth = 2.6;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      bCtx.stroke();
    }
    // Fine pebbled skin grain
    for (let i = 0; i < 1200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      bCtx.fillStyle = rand() > 0.5 ? '#969696' : '#6A6A6A';
      bCtx.fillRect(x, y, 2.5, 2.5);
    }
  } else if (archetype === 'goat') {
    // Warm dappled patches + curly wool fleece swirls
    for (let i = 0; i < 20; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rand() * Math.PI);
      ctx.fillStyle = secondaryHex;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.ellipse(0, 0, 32 + rand() * 34, 18 + rand() * 24, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
    // Curly fleece loops in bump
    for (let i = 0; i < 420; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 6 + rand() * 9;
      bCtx.strokeStyle = i % 2 === 0 ? '#A8A8A8' : '#585858';
      bCtx.lineWidth = 2.4;
      bCtx.beginPath();
      bCtx.arc(x, y, r, rand() * Math.PI, rand() * Math.PI + Math.PI * 1.3);
      bCtx.stroke();
    }
  } else if (archetype === 'dog') {
    // Warm golden retriever wavy feathered coat bands
    for (let i = 0; i < 24; i++) {
      const y = rand() * size;
      ctx.strokeStyle = i % 2 === 0 ? accentHex : secondaryHex;
      ctx.globalAlpha = 0.16;
      ctx.lineWidth = 10 + rand() * 14;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + 18, size * 0.7, y - 18, size, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  } else if (archetype === 'lion') {
    // Tawny golden coat with subtle warm shading & soft feline rosettes
    for (let i = 0; i < 26; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = accentHex;
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.ellipse(x, y, 18 + rand() * 14, 12 + rand() * 10, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (archetype === 'monkey') {
    // Rich chestnut fur tufts with mahogany shadow depth
    for (let i = 0; i < 220; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = i % 3 === 0 ? accentHex : secondaryHex;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.ellipse(x, y, 8 + rand() * 10, 18 + rand() * 14, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else if (archetype === 'mouse' || archetype === 'donkey') {
    // Soft velvety silver/slate dorsal mottling
    for (let i = 0; i < 160; i++) {
      const x = rand() * size;
      const y = rand() * size;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.08)';
      ctx.beginPath();
      ctx.ellipse(x, y, 10 + rand() * 16, 6 + rand() * 10, rand() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Fine directional fur/skin micro-strands for tactile closeup realism on all animals
  if (!isFrog && !isEle && !isBird) {
    const strandCount = 2600;
    for (let i = 0; i < strandCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const h = 7 + rand() * 11;
      const tilt = (rand() - 0.5) * 3;
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.085)' : 'rgba(15,23,42,0.075)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + tilt, y + h);
      ctx.stroke();

      bCtx.strokeStyle = i % 2 === 0 ? '#A4A4A4' : '#5E5E5E';
      bCtx.lineWidth = 1.2;
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x + tilt, y + h);
      bCtx.stroke();
    }
  }

  const configure = (canvas: HTMLCanvasElement, isSrgb: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(cMap, true),
    bumpMap: configure(cBump, false),
    roughnessMap: configure(cRough, false),
  };
}

interface AnimalEyeAssembly {
  group: THREE.Group;
  irisPivot: THREE.Group;
  upperLid: THREE.Mesh;
  lowerLid: THREE.Mesh;
}

function createAnimalEye(
  radius: number,
  irisMat: THREE.MeshStandardMaterial,
  lidMat: THREE.MeshStandardMaterial,
  disposables: Array<{ dispose: () => void }>,
  hasLashes: boolean
): AnimalEyeAssembly {
  const group = new THREE.Group();

  const scleraGeo = new THREE.SphereGeometry(radius, 22, 18);
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.0,
    clearcoat: 0.8,
  });
  const sclera = new THREE.Mesh(scleraGeo, scleraMat);
  group.add(sclera);

  const irisPivot = new THREE.Group();
  const irisGeo = new THREE.SphereGeometry(radius * 0.62, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.55);
  irisGeo.rotateX(Math.PI / 2);
  const iris = new THREE.Mesh(irisGeo, irisMat);
  iris.position.z = radius * 0.58;
  irisPivot.add(iris);

  // Twin glossy catchlights for Pixar-style soulfulness
  const catchGeo1 = new THREE.SphereGeometry(radius * 0.17, 10, 10);
  const catchGeo2 = new THREE.SphereGeometry(radius * 0.085, 8, 8);
  const catchMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const c1 = new THREE.Mesh(catchGeo1, catchMat);
  c1.position.set(radius * 0.22, radius * 0.24, radius * 0.96);
  const c2 = new THREE.Mesh(catchGeo2, catchMat);
  c2.position.set(-radius * 0.16, -radius * 0.15, radius * 0.96);
  irisPivot.add(c1, c2);
  group.add(irisPivot);

  // Upper & lower curved eyelids
  const lidGeo = new THREE.SphereGeometry(radius * 1.09, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const upperLid = new THREE.Mesh(lidGeo, lidMat);
  upperLid.rotation.x = -0.82;
  group.add(upperLid);

  const lowerLidGeo = new THREE.SphereGeometry(
    radius * 1.08,
    20,
    12,
    0,
    Math.PI * 2,
    Math.PI * 0.48,
    Math.PI * 0.52
  );
  const lowerLid = new THREE.Mesh(lowerLidGeo, lidMat);
  lowerLid.rotation.x = 0.65;
  group.add(lowerLid);

  if (hasLashes) {
    const lashMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.4 });
    const lashGeo = new THREE.ConeGeometry(radius * 0.09, radius * 0.42, 6);
    disposables.push(lashMat, lashGeo);
    for (let i = -1; i <= 1; i++) {
      const lash = new THREE.Mesh(lashGeo, lashMat);
      lash.position.set(i * radius * 0.34, radius * 0.1, radius * 1.05);
      lash.rotation.set(0.65, 0, -i * 0.32);
      upperLid.add(lash);
    }
  }

  disposables.push(scleraGeo, scleraMat, irisGeo, catchGeo1, catchGeo2, catchMat, lidGeo, lowerLidGeo);
  return { group, irisPivot, upperLid, lowerLid };
}

/**
 * Builds any of the 12 richly sculpted 3D animal characters with synchronized lip-sync
 * and all 10 live-switchable reactions (funny, sad, laughing, crying, angry, love, shocked, scared, party, sleepy).
 */
export function buildAnimalCharacter(
  config: CharacterConfig,
  isSoftwareGl = false
): TalkingRigHandle {
  const archetype = config.archetype as AnimalArchetype;
  if (archetype === 'snake') {
    return buildSnakeCharacter(config, isSoftwareGl);
  }
  const defaultReaction: ReactionType = config.defaultReaction ?? config.emotion;
  const disposables: Array<{ dispose: () => void }> = [];
  const seg = isSoftwareGl ? 18 : 28;

  const isBird = archetype === 'rooster' || archetype === 'hen' || archetype === 'parrot';
  const isFrog = archetype === 'frog';

  const root = new THREE.Group();
  root.name = `TALK3D_Animal_${config.id}`;

  // Ground contact shadow disc
  const shadowGeo = new THREE.CircleGeometry(0.66, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x090d16,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.01;
  root.add(shadowDisc);
  disposables.push(shadowGeo, shadowMat);

  // Core materials with species-tailored 512px PBR albedo, bump, roughness, fur sheen, bird iridescence & wet clearcoat
  const furBumpShared = !isFrog ? (getSharedHairBumpTexture(isSoftwareGl ? 1 : 4) ?? undefined) : undefined;
  const coatSet = createAnimalCoatTextures(
    archetype,
    config.skinColor,
    config.outfitColor,
    config.hairColor
  );
  const coatTex = coatSet.map;
  const isFurred = !isFrog && !isBird && archetype !== 'elephant';
  const primaryMat = new THREE.MeshPhysicalMaterial({
    map: coatSet.map,
    bumpMap: coatSet.bumpMap,
    roughnessMap: coatSet.roughnessMap,
    bumpScale: archetype === 'elephant' ? 0.008 : isBird ? 0.0042 : isFrog ? 0.0028 : 0.0048,
    roughness: isFrog ? 0.55 : isBird ? 0.76 : archetype === 'elephant' ? 0.92 : 0.86,
    metalness: isFrog ? 0.06 : 0.02,
    sheen: isFurred ? 0.36 : 0,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(config.outfitColor).lerp(new THREE.Color('#FFFFFF'), 0.45),
    clearcoat: isFrog ? 0.72 : 0,
    clearcoatRoughness: 0.16,
    iridescence: isBird ? 0.24 : 0,
    iridescenceIOR: 1.36,
  });
  const bellyMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(config.outfitColor),
    bumpMap: furBumpShared ?? coatSet.bumpMap,
    bumpScale: isFrog ? 0.0014 : 0.0026,
    roughness: isFrog ? 0.34 : 0.84,
    metalness: 0.02,
    sheen: isFurred ? 0.28 : 0,
    sheenRoughness: 0.68,
    clearcoat: isFrog ? 0.42 : 0,
    clearcoatRoughness: 0.22,
  });
  disposables.push(coatSet.bumpMap, coatSet.roughnessMap);
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.outfitAccent),
    roughness: 0.65,
    metalness: 0.06,
  });
  const detailMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(config.hairColor),
    roughness: 0.55,
    metalness: 0.04,
  });
  const pinkMat = new THREE.MeshStandardMaterial({
    color: 0xf9a8d4,
    roughness: 0.62,
    metalness: 0.02,
  });
  const darkCavityMat = new THREE.MeshStandardMaterial({
    color: 0x2a0912,
    roughness: 0.9,
  });
  const tongueMat = new THREE.MeshStandardMaterial({
    color: 0xf43f5e,
    roughness: 0.34,
  });
  const teethMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf9,
    roughness: 0.22,
  });
  const keratinMat = new THREE.MeshStandardMaterial({
    color: archetype === 'parrot' ? 0xdc2626 : archetype === 'rooster' || archetype === 'hen' ? 0xf59e0b : 0xf5e6c8,
    roughness: 0.32,
    metalness: 0.05,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    roughness: 0.2,
    metalness: 0.88,
  });
  const noseDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x18181b,
    roughness: 0.14,
    clearcoat: 0.9,
  });
  const blushMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(config.cheekColor),
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });

  const pupilStyle: 'round' | 'cat' | 'goat' | 'bird' =
    archetype === 'cat' || archetype === 'lion'
      ? 'cat'
      : archetype === 'goat'
        ? 'goat'
        : isBird
          ? 'bird'
          : 'round';
  const sharedRoundIris =
    pupilStyle === 'round'
      ? getSharedSoulfulEyeTexture(config.eyeColor, isSoftwareGl ? 1 : 4)
      : null;
  const irisTexLocal = sharedRoundIris ? null : createAnimalIrisTexture(config.eyeColor, pupilStyle);
  const irisMat = new THREE.MeshPhysicalMaterial({
    map: sharedRoundIris ?? irisTexLocal ?? undefined,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: isSoftwareGl ? 0.45 : 1.0,
    clearcoatRoughness: 0.05,
  });

  disposables.push(
    coatTex,
    primaryMat,
    bellyMat,
    accentMat,
    detailMat,
    pinkMat,
    darkCavityMat,
    tongueMat,
    teethMat,
    keratinMat,
    goldMat,
    noseDarkMat,
    blushMat,
    irisMat
  );
  if (irisTexLocal) disposables.push(irisTexLocal);

  // 3D Studio Stool Prop (appears smoothly when animal sits or rises!)
  const stoolProp = createStudioStool(root, disposables, config.outfitAccent, 0.28);

  // Main Body Hierarchy (grounded at y = 0, face centered around y = 1.44 to match camera framing)
  const bodyPivot = new THREE.Group();
  bodyPivot.position.set(0, 0.02, 0);
  root.add(bodyPivot);

  // ================= ARTICULATED LEGS, KNEES & FEET (Sit/Walk/Run/Dance/Jump!) =================
  const legMat = isBird ? keratinMat : primaryMat;
  const footMat =
    archetype === 'cow' || archetype === 'goat'
      ? noseDarkMat
      : archetype === 'mouse'
        ? pinkMat
        : isBird
          ? keratinMat
          : primaryMat;

  const thighGeo = new THREE.CapsuleGeometry(isBird ? 0.05 : 0.095, 0.13, 8, 12);
  const shinGeo = new THREE.CapsuleGeometry(isBird ? 0.042 : 0.082, 0.12, 8, 12);
  const footGeo = new THREE.SphereGeometry(isBird ? 0.08 : 0.115, 14, 12);
  const toeGeo = isBird ? new THREE.CapsuleGeometry(0.022, 0.12, 4, 8) : null;
  disposables.push(thighGeo, shinGeo, footGeo);
  if (toeGeo) disposables.push(toeGeo);

  function buildAnimalLeg(side: -1 | 1) {
    const hipX = side * (isBird ? 0.16 : 0.19);
    const hipPivot = new THREE.Group();
    hipPivot.position.set(hipX, 0.4, 0.02);
    bodyPivot.add(hipPivot);

    const thigh = new THREE.Mesh(thighGeo, legMat);
    thigh.position.set(0, -0.09, 0);
    thigh.castShadow = true;
    hipPivot.add(thigh);

    const kneePivot = new THREE.Group();
    kneePivot.position.set(0, -0.19, 0);
    hipPivot.add(kneePivot);

    const shin = new THREE.Mesh(shinGeo, legMat);
    shin.position.set(0, -0.09, 0);
    shin.castShadow = true;
    kneePivot.add(shin);

    if (isBird && toeGeo) {
      [-0.36, 0, 0.36].forEach((ang) => {
        const toe = new THREE.Mesh(toeGeo, footMat);
        toe.position.set(Math.sin(ang) * 0.06, -0.18, 0.06 + Math.cos(ang) * 0.05);
        toe.rotation.set(Math.PI / 2, 0, -ang);
        kneePivot.add(toe);
      });
    } else {
      const foot = new THREE.Mesh(footGeo, footMat);
      foot.scale.set(1.05, 0.68, 1.38);
      foot.position.set(0, -0.15, 0.06);
      foot.castShadow = true;
      kneePivot.add(foot);
    }

    return { hipPivot, kneePivot };
  }

  const leftLeg = buildAnimalLeg(-1);
  const rightLeg = buildAnimalLeg(1);

  // ================= TORSO / CHEST =================
  const torsoGeo = new THREE.SphereGeometry(isBird ? 0.44 : archetype === 'elephant' ? 0.5 : 0.42, seg, seg);
  const torso = new THREE.Mesh(torsoGeo, archetype === 'rooster' ? bellyMat : primaryMat);
  torso.scale.set(
    archetype === 'elephant' ? 1.12 : isFrog ? 1.1 : 1.0,
    isBird ? 1.12 : 1.18,
    isBird ? 1.15 : 0.96
  );
  torso.position.set(0, 0.72, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyPivot.add(torso);
  disposables.push(torsoGeo);

  // Soft chest/belly patch
  const bellyGeo = new THREE.SphereGeometry(0.32, 20, 16);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.scale.set(0.95, 1.08, 0.55);
  belly.position.set(0, 0.69, 0.28);
  bodyPivot.add(belly);
  disposables.push(bellyGeo);

  // Neck connector
  const neckGeo = new THREE.CylinderGeometry(0.18, 0.24, 0.24, 18);
  const neck = new THREE.Mesh(neckGeo, primaryMat);
  neck.position.set(0, 1.12, 0.02);
  bodyPivot.add(neck);
  disposables.push(neckGeo);

  // ================= SPECIES COLLARS / NECK DETAILS =================
  let bellPivot: THREE.Group | null = null;

  if (archetype === 'rooster') {
    // Layered golden-crimson hackle neck feathers around rooster's neck
    const hackleGeo = new THREE.ConeGeometry(0.09, 0.26, 8);
    const hackleMat = new THREE.MeshStandardMaterial({ color: 0xea580c, roughness: 0.62 });
    disposables.push(hackleGeo, hackleMat);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const f = new THREE.Mesh(hackleGeo, hackleMat);
      f.position.set(Math.sin(a) * 0.24, 1.05, Math.cos(a) * 0.22);
      f.rotation.set(Math.cos(a) * 0.45 + Math.PI, 0, -Math.sin(a) * 0.45);
      bodyPivot.add(f);
    }
  } else if (archetype === 'parrot') {
    // Iconic Indian Ringneck rose & black collar (कंठी)
    const ringGeo = new THREE.TorusGeometry(0.21, 0.036, 10, 24);
    const ringRedMat = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5 });
    const ringBlkMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.6 });
    disposables.push(ringGeo, ringRedMat, ringBlkMat);
    const r1 = new THREE.Mesh(ringGeo, ringRedMat);
    r1.rotation.x = Math.PI / 2;
    r1.position.set(0, 1.08, 0.02);
    const r2 = new THREE.Mesh(ringGeo, ringBlkMat);
    r2.rotation.x = Math.PI / 2;
    r2.scale.setScalar(1.04);
    r2.position.set(0, 1.03, 0.02);
    bodyPivot.add(r1, r2);
  } else if (archetype === 'cat' || archetype === 'cow' || archetype === 'dog') {
    // Collar strap + dangling metallic bell / tag
    const strapGeo = new THREE.TorusGeometry(0.24, 0.04, 10, 24);
    const strapMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    disposables.push(strapGeo, strapMat);
    const strap = new THREE.Mesh(strapGeo, strapMat);
    strap.rotation.x = Math.PI / 2 + 0.14;
    strap.position.set(0, 1.05, 0.04);
    bodyPivot.add(strap);

    bellPivot = new THREE.Group();
    bellPivot.position.set(0, 0.99, 0.28);
    if (archetype === 'cow') {
      const bellGeo = new THREE.CylinderGeometry(0.055, 0.095, 0.14, 14);
      const clapperGeo = new THREE.SphereGeometry(0.032, 10, 10);
      disposables.push(bellGeo, clapperGeo);
      const bell = new THREE.Mesh(bellGeo, goldMat);
      bell.position.y = -0.07;
      const clapper = new THREE.Mesh(clapperGeo, noseDarkMat);
      clapper.position.y = -0.14;
      bellPivot.add(bell, clapper);
    } else if (archetype === 'cat') {
      const bellGeo = new THREE.SphereGeometry(0.062, 14, 12);
      disposables.push(bellGeo);
      const bell = new THREE.Mesh(bellGeo, goldMat);
      bell.position.y = -0.05;
      bellPivot.add(bell);
    } else {
      // Dog bandana triangle + gold bone tag
      const bandanaGeo = new THREE.ConeGeometry(0.18, 0.24, 3);
      disposables.push(bandanaGeo);
      const bandana = new THREE.Mesh(bandanaGeo, strapMat);
      bandana.rotation.set(Math.PI, 0, 0);
      bandana.position.set(0, -0.09, -0.01);
      const tagGeo = new THREE.CapsuleGeometry(0.025, 0.06, 6, 8);
      disposables.push(tagGeo);
      const tag = new THREE.Mesh(tagGeo, goldMat);
      tag.rotation.z = Math.PI / 2;
      tag.position.set(0, -0.04, 0.04);
      bellPivot.add(bandana, tag);
    }
    bodyPivot.add(bellPivot);
  }

  // ================= WINGS OR ARMS =================
  const leftLimbPivot = new THREE.Group();
  const rightLimbPivot = new THREE.Group();
  leftLimbPivot.position.set(-0.42, 0.88, 0.02);
  rightLimbPivot.position.set(0.42, 0.88, 0.02);
  bodyPivot.add(leftLimbPivot, rightLimbPivot);

  if (isBird) {
    // Layered sculpted cartoon bird wings
    const wingGeo = new THREE.SphereGeometry(0.24, 16, 14);
    const featherTipGeo = new THREE.CapsuleGeometry(0.045, 0.16, 6, 10);
    const wingSecondaryMat =
      archetype === 'parrot'
        ? new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 })
        : accentMat;
    disposables.push(wingGeo, featherTipGeo);
    if (archetype === 'parrot') disposables.push(wingSecondaryMat);

    [-1, 1].forEach((side) => {
      const pivot = side === -1 ? leftLimbPivot : rightLimbPivot;
      const wing = new THREE.Mesh(wingGeo, archetype === 'rooster' ? detailMat : primaryMat);
      wing.scale.set(0.45, 1.25, 0.92);
      wing.position.set(side * 0.08, -0.14, -0.02);
      wing.rotation.z = side * 0.22;
      wing.castShadow = true;
      pivot.add(wing);

      for (let i = 0; i < 3; i++) {
        const tip = new THREE.Mesh(featherTipGeo, i === 1 ? wingSecondaryMat : accentMat);
        tip.position.set(side * (0.1 + i * 0.02), -0.34 - i * 0.02, -0.08 + i * 0.07);
        tip.rotation.z = side * (0.28 + i * 0.08);
        pivot.add(tip);
      }
    });
  } else {
    // Expressive cartoon animal arms / front paws
    const armGeo = new THREE.CapsuleGeometry(archetype === 'elephant' ? 0.11 : 0.085, 0.28, 8, 12);
    const pawGeo = new THREE.SphereGeometry(archetype === 'elephant' ? 0.12 : 0.095, 14, 12);
    disposables.push(armGeo, pawGeo);

    [-1, 1].forEach((side) => {
      const pivot = side === -1 ? leftLimbPivot : rightLimbPivot;
      const arm = new THREE.Mesh(armGeo, primaryMat);
      arm.position.set(side * 0.06, -0.18, 0.06);
      arm.rotation.z = side * 0.24;
      arm.castShadow = true;
      pivot.add(arm);

      const paw = new THREE.Mesh(pawGeo, footMat);
      paw.position.set(side * 0.12, -0.36, 0.12);
      pivot.add(paw);

      if (isFrog) {
        // Cute webbed frog fingers
        const fingerGeo = new THREE.CapsuleGeometry(0.022, 0.08, 4, 8);
        disposables.push(fingerGeo);
        [-0.4, 0, 0.4].forEach((ang) => {
          const finger = new THREE.Mesh(fingerGeo, accentMat);
          finger.position.set(side * 0.12 + Math.sin(ang) * 0.06, -0.43, 0.16);
          finger.rotation.z = ang;
          pivot.add(finger);
        });
      }
    });
  }

  // ================= TAIL =================
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.56, -0.42);
  bodyPivot.add(tailPivot);

  if (archetype === 'rooster') {
    // Iconic arching iridescent rooster sickle tail feathers!
    const plumeColors = [0x047857, 0x065f46, 0xd97706, 0xdc2626, 0x059669];
    plumeColors.forEach((col, i) => {
      const spread = (i - 2) * 0.22;
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(spread * 0.6, 0.28 + (2 - Math.abs(i - 2)) * 0.08, -0.26),
        new THREE.Vector3(spread * 1.1, 0.42 + (2 - Math.abs(i - 2)) * 0.1, -0.52),
        new THREE.Vector3(spread * 1.25, 0.14, -0.68),
      ]);
      const geo = new THREE.TubeGeometry(curve, 14, 0.042, 8, false);
      const mat = new THREE.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.22 });
      disposables.push(geo, mat);
      tailPivot.add(new THREE.Mesh(geo, mat));
    });
  } else if (archetype === 'hen' || archetype === 'parrot') {
    const tailLen = archetype === 'parrot' ? 0.55 : 0.28;
    const fGeo = new THREE.ConeGeometry(0.08, tailLen, 8);
    disposables.push(fGeo);
    [-0.28, 0, 0.28].forEach((ang, idx) => {
      const f = new THREE.Mesh(fGeo, idx === 1 ? accentMat : primaryMat);
      f.position.set(ang * 0.3, archetype === 'parrot' ? -0.14 : 0.14, -0.18);
      f.rotation.set(archetype === 'parrot' ? -2.2 : -0.8, 0, ang);
      tailPivot.add(f);
    });
  } else if (!isFrog) {
    // Curved mammal tail
    const tailCurve = new THREE.CatmullRomCurve3(
      archetype === 'monkey' || archetype === 'cat' || archetype === 'mouse'
        ? [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0.08, 0.18, -0.28),
            new THREE.Vector3(0.24, 0.46, -0.32),
            new THREE.Vector3(0.14, 0.58, -0.16),
          ]
        : [
            new THREE.Vector3(0, 0, 0),
            new THREE.Vector3(0, 0.08, -0.22),
            new THREE.Vector3(0, -0.06, -0.34),
          ]
    );
    const tRad = archetype === 'mouse' ? 0.022 : archetype === 'cat' ? 0.048 : 0.036;
    const tailGeo = new THREE.TubeGeometry(tailCurve, 14, tRad, 8, false);
    const tailMesh = new THREE.Mesh(tailGeo, archetype === 'mouse' ? pinkMat : primaryMat);
    tailPivot.add(tailMesh);
    disposables.push(tailGeo);

    if (archetype === 'lion' || archetype === 'cow') {
      const tuftGeo = new THREE.ConeGeometry(0.07, 0.16, 8);
      disposables.push(tuftGeo);
      const tuft = new THREE.Mesh(tuftGeo, detailMat);
      tuft.position.set(0, -0.09, -0.36);
      tuft.rotation.x = -Math.PI * 0.65;
      tailPivot.add(tuft);
    }
  }

  // ================= HEAD PIVOT (CENTERED AT y = 1.48) =================
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.48, 0.04);
  bodyPivot.add(headPivot);

  // Main head mesh (also exported as headMorphMesh for RigHandle compatibility)
  const headGeo = new THREE.SphereGeometry(isFrog ? 0.48 : 0.46, seg, seg);
  const headMesh = new THREE.Mesh(headGeo, primaryMat);
  if (isFrog) {
    headMesh.scale.set(1.22, 0.78, 1.05);
  } else if (archetype === 'cow' || archetype === 'goat') {
    headMesh.scale.set(0.95, 1.06, 1.05);
  } else if (isBird) {
    headMesh.scale.set(0.92, 0.98, 0.96);
  } else if (archetype === 'mouse') {
    headMesh.scale.set(0.94, 0.9, 1.08);
  } else {
    headMesh.scale.set(1.04, 0.98, 0.98);
  }
  headMesh.castShadow = true;
  headMesh.receiveShadow = true;
  headPivot.add(headMesh);
  disposables.push(headGeo);

  // Monkey tan heart-shaped face mask
  if (archetype === 'monkey') {
    const maskGeo = new THREE.SphereGeometry(0.32, 18, 16);
    disposables.push(maskGeo);
    [-1, 1].forEach((side) => {
      const lobe = new THREE.Mesh(maskGeo, bellyMat);
      lobe.scale.set(0.68, 0.68, 0.42);
      lobe.position.set(side * 0.14, 0.07, 0.31);
      headPivot.add(lobe);
    });
    const lowerMask = new THREE.Mesh(maskGeo, bellyMat);
    lowerMask.scale.set(1.02, 0.76, 0.52);
    lowerMask.position.set(0, -0.14, 0.31);
    headPivot.add(lowerMask);
  }

  // Lion multi-layered majestic sculpted mane!
  if (archetype === 'lion') {
    const tuftGeo = new THREE.ConeGeometry(0.16, 0.36, 8);
    const innerManeMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.78 });
    disposables.push(tuftGeo, innerManeMat);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const tuft = new THREE.Mesh(tuftGeo, i % 2 === 0 ? detailMat : innerManeMat);
      tuft.position.set(Math.cos(a) * 0.5, Math.sin(a) * 0.5, -0.06);
      tuft.rotation.z = a - Math.PI / 2;
      tuft.rotation.x = 0.25;
      headPivot.add(tuft);
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.18;
      const tuft = new THREE.Mesh(tuftGeo, innerManeMat);
      tuft.scale.setScalar(0.84);
      tuft.position.set(Math.cos(a) * 0.44, Math.sin(a) * 0.44, 0.08);
      tuft.rotation.z = a - Math.PI / 2;
      tuft.rotation.x = 0.35;
      headPivot.add(tuft);
    }
  }

  // ================= EYES & EYEBROWS =================
  const hasLashes = archetype === 'hen' || archetype === 'cat' || archetype === 'cow' || archetype === 'elephant';
  const eyeRadius = isFrog ? 0.155 : isBird ? 0.115 : 0.12;
  const eyeX = isFrog ? 0.24 : isBird ? 0.19 : 0.2;
  const eyeY = isFrog ? 0.36 : 0.11;
  const eyeZ = isFrog ? 0.18 : 0.38;

  // Frog perched eye domes on top of head!
  if (isFrog) {
    const turretGeo = new THREE.SphereGeometry(0.195, 18, 14);
    disposables.push(turretGeo);
    [-1, 1].forEach((side) => {
      const turret = new THREE.Mesh(turretGeo, primaryMat);
      turret.position.set(side * eyeX, eyeY - 0.02, eyeZ - 0.04);
      headPivot.add(turret);
    });
  }

  const leftEye = createAnimalEye(eyeRadius, irisMat, primaryMat, disposables, hasLashes);
  const rightEye = createAnimalEye(eyeRadius, irisMat, primaryMat, disposables, hasLashes);
  leftEye.group.position.set(-eyeX, eyeY, eyeZ);
  rightEye.group.position.set(eyeX, eyeY, eyeZ);
  headPivot.add(leftEye.group, rightEye.group);

  // Expressive sculpted 3D Eyebrows (critical for Funny, Sad, Angry, Shocked, Scared!)
  const browGeo = new THREE.CapsuleGeometry(0.026, 0.15, 6, 10);
  browGeo.rotateZ(Math.PI / 2);
  const browMat = new THREE.MeshStandardMaterial({
    color: archetype === 'cow' || archetype === 'goat' || archetype === 'mouse' ? 0x1e293b : new THREE.Color(config.hairColor),
    roughness: 0.6,
  });
  disposables.push(browGeo, browMat);

  const leftBrow = new THREE.Mesh(browGeo, browMat);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  const browBaseY = eyeY + eyeRadius + 0.065;
  leftBrow.position.set(-eyeX, browBaseY, eyeZ + 0.08);
  rightBrow.position.set(eyeX, browBaseY, eyeZ + 0.08);
  headPivot.add(leftBrow, rightBrow);

  // Cheek Blush Discs
  const blushGeo = new THREE.CircleGeometry(0.095, 18);
  disposables.push(blushGeo);
  const leftBlush = new THREE.Mesh(blushGeo, blushMat);
  const rightBlush = new THREE.Mesh(blushGeo, blushMat);
  leftBlush.position.set(-0.31, -0.05, 0.37);
  leftBlush.rotation.y = -0.5;
  rightBlush.position.set(0.31, -0.05, 0.37);
  rightBlush.rotation.y = 0.5;
  headPivot.add(leftBlush, rightBlush);

  // ================= EARS, HORNS, COMBS & SPECIAL HEAD FEATURES =================
  let leftEarPivot: THREE.Group | null = null;
  let rightEarPivot: THREE.Group | null = null;
  let combPivot: THREE.Group | null = null;
  let wattlePivot: THREE.Group | null = null;
  let beardPivot: THREE.Group | null = null;
  let leftWhiskerPivot: THREE.Group | null = null;
  let rightWhiskerPivot: THREE.Group | null = null;
  let trunkSegments: THREE.Group[] = [];
  let throatSac: THREE.Mesh | null = null;

  if (archetype === 'rooster' || archetype === 'hen') {
    // Multi-lobe red comb on top of head
    combPivot = new THREE.Group();
    combPivot.position.set(0, 0.42, 0.06);
    const combMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.38 });
    const lobeGeo = new THREE.SphereGeometry(archetype === 'rooster' ? 0.1 : 0.07, 14, 12);
    disposables.push(combMat, lobeGeo);
    const lobes = archetype === 'rooster' ? 4 : 3;
    for (let i = 0; i < lobes; i++) {
      const lobe = new THREE.Mesh(lobeGeo, combMat);
      lobe.scale.set(0.45, 1.35 - Math.abs(i - 1.2) * 0.18, 0.85);
      lobe.position.set(0, 0.08 + (i === 1 ? 0.05 : 0), 0.14 - i * 0.12);
      combPivot.add(lobe);
    }
    headPivot.add(combPivot);

    // Hanging red wattle under the beak
    wattlePivot = new THREE.Group();
    wattlePivot.position.set(0, -0.22, 0.45);
    const watGeo = new THREE.SphereGeometry(archetype === 'rooster' ? 0.075 : 0.048, 12, 10);
    disposables.push(watGeo);
    [-1, 1].forEach((side) => {
      const w = new THREE.Mesh(watGeo, combMat);
      w.scale.set(0.65, 1.35, 0.7);
      w.position.set(side * 0.055, -0.07, 0);
      wattlePivot!.add(w);
    });
    headPivot.add(wattlePivot);
  } else if (archetype === 'parrot') {
    // Cheerful parrot head crest feathers
    combPivot = new THREE.Group();
    combPivot.position.set(0, 0.43, 0.02);
    const crestGeo = new THREE.ConeGeometry(0.04, 0.16, 7);
    disposables.push(crestGeo);
    [-0.18, 0, 0.18].forEach((ang, i) => {
      const c = new THREE.Mesh(crestGeo, i === 1 ? accentMat : primaryMat);
      c.position.set(0, 0.06, 0.08 - i * 0.06);
      c.rotation.x = -0.45 - i * 0.18;
      c.rotation.z = ang;
      combPivot!.add(c);
    });
    headPivot.add(combPivot);
  }

  // Ears for Mammals
  if (!isBird && !isFrog) {
    leftEarPivot = new THREE.Group();
    rightEarPivot = new THREE.Group();

    if (archetype === 'cat' || archetype === 'lion') {
      const earH = archetype === 'cat' ? 0.3 : 0.2;
      const earR = archetype === 'cat' ? 0.15 : 0.13;
      const outerGeo = new THREE.ConeGeometry(earR, earH, 10);
      const innerGeo = new THREE.ConeGeometry(earR * 0.62, earH * 0.65, 8);
      disposables.push(outerGeo, innerGeo);

      leftEarPivot.position.set(-0.27, 0.34, 0.04);
      rightEarPivot.position.set(0.27, 0.34, 0.04);
      [-1, 1].forEach((side) => {
        const p = side === -1 ? leftEarPivot! : rightEarPivot!;
        const outer = new THREE.Mesh(outerGeo, primaryMat);
        outer.position.y = earH * 0.42;
        outer.rotation.z = -side * 0.25;
        const inner = new THREE.Mesh(innerGeo, pinkMat);
        inner.position.set(0, earH * 0.38, 0.045);
        inner.rotation.z = -side * 0.25;
        p.add(outer, inner);
      });
    } else if (archetype === 'mouse' || archetype === 'monkey') {
      const earR = archetype === 'mouse' ? 0.28 : 0.18;
      const outerGeo = new THREE.SphereGeometry(earR, 20, 16);
      const innerGeo = new THREE.SphereGeometry(earR * 0.72, 16, 12);
      disposables.push(outerGeo, innerGeo);

      leftEarPivot.position.set(archetype === 'mouse' ? -0.36 : -0.44, archetype === 'mouse' ? 0.32 : 0.08, 0.02);
      rightEarPivot.position.set(archetype === 'mouse' ? 0.36 : 0.44, archetype === 'mouse' ? 0.32 : 0.08, 0.02);
      [-1, 1].forEach((side) => {
        const p = side === -1 ? leftEarPivot! : rightEarPivot!;
        const outer = new THREE.Mesh(outerGeo, primaryMat);
        outer.scale.set(1, 1, 0.28);
        const inner = new THREE.Mesh(innerGeo, archetype === 'mouse' ? pinkMat : bellyMat);
        inner.scale.set(1, 1, 0.22);
        inner.position.z = 0.04;
        p.add(outer, inner);
      });
    } else if (archetype === 'elephant') {
      // Giant flapping elephant fan ears!
      const fanGeo = new THREE.SphereGeometry(0.46, 20, 16);
      const innerFanGeo = new THREE.SphereGeometry(0.35, 16, 12);
      disposables.push(fanGeo, innerFanGeo);

      leftEarPivot.position.set(-0.38, 0.08, -0.05);
      rightEarPivot.position.set(0.38, 0.08, -0.05);
      [-1, 1].forEach((side) => {
        const p = side === -1 ? leftEarPivot! : rightEarPivot!;
        const outer = new THREE.Mesh(fanGeo, primaryMat);
        outer.scale.set(0.95, 1.15, 0.18);
        outer.position.set(side * 0.3, -0.06, 0);
        const inner = new THREE.Mesh(innerFanGeo, pinkMat);
        inner.scale.set(0.88, 1.05, 0.14);
        inner.position.set(side * 0.3, -0.06, 0.045);
        p.add(outer, inner);
      });
    } else {
      // Floppy ears for Cow, Goat, and Dog!
      const earLen = archetype === 'dog' ? 0.36 : 0.26;
      const earGeo = new THREE.CapsuleGeometry(archetype === 'dog' ? 0.1 : 0.075, earLen, 8, 12);
      const innerGeo = new THREE.CapsuleGeometry(0.05, earLen * 0.72, 6, 8);
      disposables.push(earGeo, innerGeo);

      leftEarPivot.position.set(-0.39, 0.2, 0.02);
      rightEarPivot.position.set(0.39, 0.2, 0.02);
      [-1, 1].forEach((side) => {
        const p = side === -1 ? leftEarPivot! : rightEarPivot!;
        const outer = new THREE.Mesh(earGeo, archetype === 'dog' ? detailMat : primaryMat);
        outer.scale.set(0.7, 1, 0.48);
        outer.position.set(side * 0.08, -earLen * 0.45, 0);
        outer.rotation.z = side * (archetype === 'dog' ? 0.18 : 0.78);
        p.add(outer);

        if (archetype !== 'dog') {
          const inner = new THREE.Mesh(innerGeo, pinkMat);
          inner.scale.set(0.65, 1, 0.35);
          inner.position.set(side * 0.08, -earLen * 0.45, 0.032);
          inner.rotation.z = side * 0.78;
          p.add(inner);
        }
      });
    }
    headPivot.add(leftEarPivot, rightEarPivot);
  }

  // Curved Horns for Cow & Goat
  if (archetype === 'cow' || archetype === 'goat') {
    [-1, 1].forEach((side) => {
      const hornCurve = new THREE.CatmullRomCurve3(
        archetype === 'goat'
          ? [
              new THREE.Vector3(side * 0.14, 0.39, 0.04),
              new THREE.Vector3(side * 0.24, 0.58, -0.06),
              new THREE.Vector3(side * 0.28, 0.66, -0.22),
            ]
          : [
              new THREE.Vector3(side * 0.22, 0.36, 0.04),
              new THREE.Vector3(side * 0.38, 0.48, 0.06),
              new THREE.Vector3(side * 0.36, 0.62, 0.12),
            ]
      );
      const hornGeo = new THREE.TubeGeometry(hornCurve, 12, 0.046, 8, false);
      disposables.push(hornGeo);
      headPivot.add(new THREE.Mesh(hornGeo, keratinMat));
    });
  }

  // Whiskers for Cat, Mouse, Lion
  if (archetype === 'cat' || archetype === 'mouse' || archetype === 'lion') {
    const wGeo = new THREE.CylinderGeometry(0.006, 0.003, 0.32, 6);
    wGeo.rotateZ(Math.PI / 2);
    const wMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 });
    disposables.push(wGeo, wMat);
    leftWhiskerPivot = new THREE.Group();
    rightWhiskerPivot = new THREE.Group();
    leftWhiskerPivot.position.set(-0.22, -0.09, 0.44);
    rightWhiskerPivot.position.set(0.22, -0.09, 0.44);
    [-1, 1].forEach((side) => {
      const p = side === -1 ? leftWhiskerPivot! : rightWhiskerPivot!;
      [-0.22, 0, 0.22].forEach((ang, idx) => {
        const w = new THREE.Mesh(wGeo, wMat);
        w.position.set(side * 0.15, (idx - 1) * 0.032, 0);
        w.rotation.z = side * ang;
        w.rotation.y = -side * 0.22;
        p.add(w);
      });
    });
    headPivot.add(leftWhiskerPivot, rightWhiskerPivot);
  }

  // Elephant Articulated 4-Segment Curling Trunk + Ivory Tusks!
  if (archetype === 'elephant') {
    const tuskGeo = new THREE.ConeGeometry(0.042, 0.24, 10);
    disposables.push(tuskGeo);
    [-1, 1].forEach((side) => {
      const tusk = new THREE.Mesh(tuskGeo, teethMat);
      tusk.position.set(side * 0.18, -0.14, 0.45);
      tusk.rotation.set(1.25, 0, -side * 0.28);
      headPivot.add(tusk);
    });

    let parentTrunk: THREE.Object3D = headPivot;
    const segRadii = [0.115, 0.095, 0.078, 0.062];
    for (let i = 0; i < 4; i++) {
      const segPivot = new THREE.Group();
      if (i === 0) {
        segPivot.position.set(0, -0.02, 0.44);
      } else {
        segPivot.position.set(0, -0.13, 0.03);
      }
      const segGeo = new THREE.CapsuleGeometry(segRadii[i], 0.1, 6, 12);
      disposables.push(segGeo);
      const segMesh = new THREE.Mesh(segGeo, primaryMat);
      segMesh.position.y = -0.06;
      segPivot.add(segMesh);
      parentTrunk.add(segPivot);
      trunkSegments.push(segPivot);
      parentTrunk = segPivot;
    }
  }

  // Frog Inflating Vocal Throat Sac!
  if (isFrog) {
    const sacGeo = new THREE.SphereGeometry(0.24, 18, 14);
    const sacMat = new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.35 });
    disposables.push(sacGeo, sacMat);
    throatSac = new THREE.Mesh(sacGeo, sacMat);
    throatSac.position.set(0, -0.34, 0.28);
    throatSac.scale.set(1.1, 0.65, 0.72);
    headPivot.add(throatSac);
  }

  // ================= ARTICULATED TALKING MOUTH / BEAK / SNOUT =================
  const mouthAnchor = new THREE.Group();
  mouthAnchor.position.set(0, isBird ? -0.07 : isFrog ? -0.12 : -0.13, isBird ? 0.44 : 0.42);
  headPivot.add(mouthAnchor);

  let upperBeakPivot: THREE.Group | null = null;
  let lowerBeakPivot: THREE.Group | null = null;
  let upperLipGroup: THREE.Group | null = null;
  let lowerJawPivot: THREE.Group | null = null;
  let mouthCavity: THREE.Mesh;
  let tongueMesh: THREE.Mesh;
  let upperTeethMesh: THREE.Mesh | null = null;

  if (isBird) {
    // Articulated Upper & Lower 3D Bird Beaks!
    upperBeakPivot = new THREE.Group();
    lowerBeakPivot = new THREE.Group();

    const beakLen = archetype === 'parrot' ? 0.28 : 0.25;
    const upperBeakGeo = new THREE.ConeGeometry(archetype === 'parrot' ? 0.135 : 0.11, beakLen, 12);
    upperBeakGeo.rotateX(Math.PI / 2);
    const upperBeak = new THREE.Mesh(upperBeakGeo, keratinMat);
    upperBeak.position.set(0, 0.04, beakLen * 0.45);
    upperBeak.scale.set(1.0, 0.78, 1.0);
    upperBeakPivot.add(upperBeak);

    if (archetype === 'parrot') {
      // Iconic curved hooked parrot tip!
      const hookGeo = new THREE.ConeGeometry(0.068, 0.15, 10);
      hookGeo.rotateX(Math.PI * 0.92);
      disposables.push(hookGeo);
      const hook = new THREE.Mesh(hookGeo, keratinMat);
      hook.position.set(0, -0.025, beakLen * 0.88);
      upperBeakPivot.add(hook);
    }

    const lowerBeakGeo = new THREE.ConeGeometry(0.088, beakLen * 0.78, 10);
    lowerBeakGeo.rotateX(Math.PI / 2);
    const lowerBeakMat = archetype === 'parrot' ? noseDarkMat : keratinMat;
    const lowerBeak = new THREE.Mesh(lowerBeakGeo, lowerBeakMat);
    lowerBeak.position.set(0, -0.032, beakLen * 0.34);
    lowerBeak.scale.set(0.95, 0.62, 1.0);
    lowerBeakPivot.add(lowerBeak);

    const cavGeo = new THREE.SphereGeometry(0.085, 12, 10);
    mouthCavity = new THREE.Mesh(cavGeo, darkCavityMat);
    mouthCavity.position.set(0, 0, 0.03);

    const tGeo = new THREE.SphereGeometry(0.052, 10, 8);
    tongueMesh = new THREE.Mesh(tGeo, tongueMat);
    tongueMesh.scale.set(0.85, 0.45, 1.35);
    tongueMesh.position.set(0, -0.02, 0.08);

    mouthAnchor.add(upperBeakPivot, lowerBeakPivot, mouthCavity, tongueMesh);
    disposables.push(upperBeakGeo, lowerBeakGeo, cavGeo, tGeo);
  } else {
    // Mammal & Frog Snout + Articulated Talking Jaw + Teeth + Tongue
    upperLipGroup = new THREE.Group();
    lowerJawPivot = new THREE.Group();

    if (archetype === 'cow') {
      // Iconic plush wide pink cow muzzle with nostrils
      const muzGeo = new THREE.SphereGeometry(0.24, 18, 14);
      disposables.push(muzGeo);
      const muz = new THREE.Mesh(muzGeo, pinkMat);
      muz.scale.set(1.25, 0.74, 0.72);
      muz.position.set(0, 0.04, 0.05);
      upperLipGroup.add(muz);

      const nosGeo = new THREE.SphereGeometry(0.034, 10, 8);
      disposables.push(nosGeo);
      [-1, 1].forEach((s) => {
        const n = new THREE.Mesh(nosGeo, darkCavityMat);
        n.scale.set(1.2, 0.7, 0.6);
        n.position.set(s * 0.11, 0.08, 0.21);
        upperLipGroup!.add(n);
      });
    } else if (!isFrog && archetype !== 'elephant') {
      // Sculpted snout bridge + adorable button/feline nose
      const snoutGeo = new THREE.SphereGeometry(archetype === 'mouse' ? 0.14 : 0.17, 16, 12);
      disposables.push(snoutGeo);
      const snout = new THREE.Mesh(
        snoutGeo,
        archetype === 'cat' || archetype === 'dog' || archetype === 'lion' || archetype === 'monkey'
          ? bellyMat
          : primaryMat
      );
      snout.scale.set(1.18, 0.72, archetype === 'mouse' ? 1.25 : 0.85);
      snout.position.set(0, 0.04, 0.04);
      upperLipGroup.add(snout);

      const noseGeo = new THREE.SphereGeometry(archetype === 'dog' || archetype === 'lion' ? 0.062 : 0.048, 12, 10);
      disposables.push(noseGeo);
      const nose = new THREE.Mesh(
        noseGeo,
        archetype === 'mouse' || archetype === 'cat' || archetype === 'goat' ? pinkMat : noseDarkMat
      );
      nose.scale.set(1.22, 0.82, 0.85);
      nose.position.set(0, 0.09, archetype === 'mouse' ? 0.2 : 0.17);
      upperLipGroup.add(nose);
    }

    // Wide sculpted upper lip rim
    const lipWidth = isFrog ? 0.34 : archetype === 'cow' ? 0.2 : 0.16;
    const lipGeo = new THREE.TorusGeometry(lipWidth, 0.026, 8, 18, Math.PI);
    const lipMat = isFrog ? accentMat : archetype === 'cow' ? pinkMat : detailMat;
    disposables.push(lipGeo);
    const upperRim = new THREE.Mesh(lipGeo, lipMat);
    upperRim.rotation.z = Math.PI;
    upperRim.position.set(0, 0.01, 0.09);
    upperLipGroup.add(upperRim);

    // Lower jaw / chin
    const jawGeo = new THREE.SphereGeometry(isFrog ? 0.24 : 0.15, 16, 12);
    disposables.push(jawGeo);
    const jaw = new THREE.Mesh(jawGeo, archetype === 'cow' ? pinkMat : isFrog ? bellyMat : bellyMat);
    jaw.scale.set(isFrog ? 1.45 : 1.15, 0.56, 0.75);
    jaw.position.set(0, -0.055, 0.04);
    lowerJawPivot.add(jaw);

    // Goat's bouncy chin goatee beard attached directly to lower jaw!
    if (archetype === 'goat') {
      beardPivot = new THREE.Group();
      beardPivot.position.set(0, -0.1, 0.09);
      const beardGeo = new THREE.ConeGeometry(0.085, 0.22, 9);
      disposables.push(beardGeo);
      const beard = new THREE.Mesh(beardGeo, detailMat);
      beard.rotation.x = Math.PI;
      beard.position.y = -0.08;
      beardPivot.add(beard);
      lowerJawPivot.add(beardPivot);
    }

    // Mouse's iconic front buck teeth or mammal upper teeth
    const teethGeo =
      archetype === 'mouse'
        ? new THREE.BoxGeometry(0.095, 0.075, 0.028)
        : new THREE.BoxGeometry(lipWidth * 1.15, 0.042, 0.025);
    disposables.push(teethGeo);
    upperTeethMesh = new THREE.Mesh(teethGeo, teethMat);
    upperTeethMesh.position.set(0, -0.012, 0.1);
    upperLipGroup.add(upperTeethMesh);

    // Mouth dark cavity & expressive tongue
    const cavGeo = new THREE.SphereGeometry(isFrog ? 0.22 : 0.13, 14, 12);
    mouthCavity = new THREE.Mesh(cavGeo, darkCavityMat);
    mouthCavity.scale.set(1.25, 0.75, 0.55);
    mouthCavity.position.set(0, -0.02, 0.03);

    const tGeo = new THREE.SphereGeometry(isFrog ? 0.12 : 0.075, 12, 10);
    tongueMesh = new THREE.Mesh(tGeo, tongueMat);
    tongueMesh.scale.set(1.05, 0.45, 1.35);
    tongueMesh.position.set(0, -0.05, 0.09);

    mouthAnchor.add(upperLipGroup, lowerJawPivot, mouthCavity, tongueMesh);
    disposables.push(cavGeo, tGeo);
  }

  // ================= UNIVERSAL 10-REACTION 3D VFX =================
  const vfx = createUniversalReactionVfx(headPivot, disposables, {
    eyeOffsetX: eyeX,
    eyeY: eyeY - 0.05,
    faceZ: eyeZ + 0.1,
    orbitRadius: archetype === 'lion' || archetype === 'elephant' ? 0.88 : 0.74,
    veinPos: [0.22, eyeY + 0.2, eyeZ + 0.06],
  });

  // ================= 3D VIRAL PROPS & ACCESSORIES =================
  const propRig = createCharacterProps({
    headPivot,
    bodyPivot,
    isAnimal: true,
    eyeY: eyeY + 0.01,
    eyeZ: eyeZ + 0.14,
    crownY: archetype === 'rooster' || archetype === 'hen' ? 0.64 : isFrog ? 0.56 : 0.5,
    headScale: archetype === 'lion' || archetype === 'elephant' ? 1.06 : 0.94,
  });

  if (config.appearanceOverride?.skinColor) {
    primaryMat.map = null;
  }
  applyUniversalCustomization(
    config,
    {
      root,
      headPivot,
      bodyPivot,
      eyeY: eyeY + 0.01,
      eyeZ: eyeZ + 0.14,
      crownY: archetype === 'rooster' || archetype === 'hen' ? 0.64 : isFrog ? 0.56 : 0.5,
      headScale: archetype === 'lion' || archetype === 'elephant' ? 1.06 : 0.94,
      isAnimal: true,
      skinMats: [primaryMat],
      outfitMats: [accentMat],
      accentMats: [bellyMat],
    },
    (item) => {
      disposables.push(item);
      return item;
    }
  );

  // Idle breathing clip via AnimationMixer
  const breathTrack = new THREE.VectorKeyframeTrack(
    '.scale',
    [0, 1.5, 3.0],
    [1, 1, 1, 1.022, 0.988, 1.022, 1, 1, 1]
  );
  const breathClip = new THREE.AnimationClip('AnimalBreath', 3.0, [breathTrack]);
  const mixer = new THREE.AnimationMixer(torso);
  mixer.clipAction(breathClip).play();

  // Persistent animation state (zero allocations in update loop)
  const actionSmoother = createActionSmoother();
  const speechMotion = createSpeechMotionTracker(12);
  let smoothedEnergy = 0;
  let smoothedOpen = 0;
  let smoothedWide = 0;
  let smoothedPucker = 0;
  let smoothedSeal = 0;
  let speechAccent = 0;
  let shockRecoil = 0;

  function update(state: TalkingAnimationState, dt: number) {
    const safeDt = Math.min(0.08, Math.max(0.001, dt));
    const t = state.timeSec;
    const isSpeaking = state.isSpeaking;
    const v = state.visemes || ZERO_VISEMES;
    const reaction: ReactionType = state.reaction ?? defaultReaction;
    const activeAction: ActionType = state.action ?? 'stand';

    mixer.update(safeDt);

    // Smooth energy & crisp syllable onset accents
    const targetEnergy = isSpeaking ? Math.min(1, state.energy * 1.4) : 0;
    smoothedEnergy = THREE.MathUtils.damp(smoothedEnergy, targetEnergy, 18, safeDt);
    if (isSpeaking && state.onsetStrength > 0.16) {
      speechAccent = Math.min(1, speechAccent + state.onsetStrength * 0.95);
    }
    speechAccent = THREE.MathUtils.damp(speechAccent, 0, 12, safeDt);

    const vAA = v.AA ?? 0;
    const vEE = v.EE ?? 0;
    const vIH = v.IH ?? 0;
    const vOH = v.OH ?? 0;
    const vOU = v.OU ?? 0;
    const vFV = v.FV ?? 0;
    const vMBP = v.MBP ?? 0;

    // Reaction-driven extra jaw energy (only when not actively speaking so real lip-sync always wins!)
    const reactionJawBonus =
      reaction === 'laughing'
        ? 0.42 + Math.abs(Math.sin(t * 9.5)) * 0.32
        : reaction === 'shocked'
          ? 0.48
          : reaction === 'crying'
            ? 0.28 + Math.abs(Math.sin(t * 7.5)) * 0.2
            : reaction === 'sleepy'
              ? Math.max(0, Math.sin(t * 1.1) - 0.55) * 0.9
              : 0;

    const bilabialSeal = THREE.MathUtils.clamp(vMBP * 1.15, 0, 1);
    const speechOpen = Math.min(
      1.15,
      (vAA * 1.12 + vOH * 0.84 + vIH * 0.56 + vEE * 0.4 + vOU * 0.42 + vFV * 0.18) *
        (1 - bilabialSeal * 0.92)
    );
    const rawOpen = isSpeaking ? speechOpen : reactionJawBonus;
    const rawWide = THREE.MathUtils.clamp(
      vEE * 1.05 + vIH * 0.52 - vOU * 0.65 - vOH * 0.38 +
        (reaction === 'funny' || reaction === 'laughing' || reaction === 'party' ? 0.25 : 0),
      -0.65,
      1.05
    );
    const rawPucker = Math.min(1.05, vOU * 1.08 + vOH * 0.68);

    // Crisp 34-lambda damping on speaking so beaks & jaws snap cleanly to every syllable!
    const lipLambda = isSpeaking ? 34 : 18;
    smoothedOpen = THREE.MathUtils.damp(smoothedOpen, rawOpen, lipLambda, safeDt);
    smoothedWide = THREE.MathUtils.damp(smoothedWide, rawWide, 24, safeDt);
    smoothedPucker = THREE.MathUtils.damp(smoothedPucker, rawPucker, 24, safeDt);
    smoothedSeal = THREE.MathUtils.damp(smoothedSeal, bilabialSeal, 30, safeDt);

    if (state.onsetStrength > 0.32 && (reaction === 'shocked' || reaction === 'scared')) {
      shockRecoil = Math.min(1, shockRecoil + state.onsetStrength * 0.9);
    } else if (reaction === 'shocked' && !isSpeaking) {
      shockRecoil = THREE.MathUtils.damp(shockRecoil, 0.35 + Math.abs(Math.sin(t * 4.5)) * 0.2, 6, safeDt);
    } else {
      shockRecoil = THREE.MathUtils.damp(shockRecoil, 0, 7, safeDt);
    }

    // 1. Drive Ultra-Expressive Articulated Beak or Mammal/Frog Mouth
    if (isBird && upperBeakPivot && lowerBeakPivot) {
      upperBeakPivot.rotation.x = -smoothedOpen * 0.3 + smoothedSeal * 0.04;
      lowerBeakPivot.rotation.x =
        smoothedOpen * 0.72 - smoothedSeal * 0.05 + (reaction === 'crying' ? Math.sin(t * 18) * 0.06 : 0);
      mouthAnchor.scale.set(
        THREE.MathUtils.clamp(1 + smoothedWide * 0.22 - smoothedPucker * 0.2, 0.75, 1.28),
        1,
        1 + smoothedPucker * 0.16
      );
      mouthCavity.visible = smoothedOpen > 0.05;
      mouthCavity.scale.setScalar(0.58 + smoothedOpen * 0.76);
      tongueMesh.visible = smoothedOpen > 0.12;
      tongueMesh.position.y = -0.02 - smoothedOpen * 0.032 + vIH * 0.018;
      tongueMesh.position.z = 0.08 + vAA * 0.022;
    } else if (upperLipGroup && lowerJawPivot) {
      const smileTilt =
        reaction === 'funny' || reaction === 'laughing' || reaction === 'party' || reaction === 'love'
          ? 0.22
          : reaction === 'sad' || reaction === 'crying' || reaction === 'angry'
            ? -0.2
            : 0;
      const cryQuiver = reaction === 'crying' || reaction === 'scared' ? Math.sin(t * 22) * 0.025 : 0;

      upperLipGroup.position.y = smoothedOpen * 0.032 - smoothedSeal * 0.016 + vFV * 0.012;
      upperLipGroup.position.z = smoothedPucker * 0.042;
      upperLipGroup.scale.set(
        THREE.MathUtils.clamp(1 + smoothedWide * 0.28 - smoothedPucker * 0.32, 0.66, 1.35),
        1 - smoothedSeal * 0.14,
        1 + smoothedPucker * 0.32
      );

      lowerJawPivot.position.y =
        -smoothedOpen * (isFrog ? 0.2 : 0.155) + cryQuiver + smoothedSeal * 0.018 + vFV * 0.02;
      lowerJawPivot.position.z = smoothedPucker * 0.032 - vFV * 0.024;
      lowerJawPivot.rotation.x = smoothedOpen * 0.52;
      mouthAnchor.rotation.x = -smileTilt * 0.16 + smoothedOpen * 0.06;

      mouthCavity.visible = smoothedOpen > 0.045;
      mouthCavity.scale.set(
        THREE.MathUtils.clamp(1.1 + smoothedWide * 0.34 - smoothedPucker * 0.38, 0.58, 1.48),
        Math.max(0.12, smoothedOpen * 1.15),
        0.56
      );
      mouthCavity.position.y = -smoothedOpen * 0.056;

      tongueMesh.visible = smoothedOpen > 0.13 || (archetype === 'dog' && (reaction === 'funny' || reaction === 'party'));
      tongueMesh.position.y = -0.042 - smoothedOpen * 0.072 + (vIH * 0.024 + vEE * 0.018);
      tongueMesh.position.z = 0.095 + vAA * 0.038 + vIH * 0.02 + (archetype === 'dog' ? 0.04 : 0);

      if (upperTeethMesh) {
        upperTeethMesh.visible = archetype === 'mouse' || smoothedOpen > 0.09 || vFV > 0.18;
      }
    }

    // Frog inflating vocal throat sac synced to speech & laughing!
    if (throatSac) {
      const inflate = 1 + smoothedEnergy * 0.52 + (reaction === 'laughing' || reaction === 'funny' ? Math.abs(Math.sin(t * 6)) * 0.24 : 0);
      throatSac.scale.set(1.1 * inflate, 0.65 * inflate, 0.72 * (1 + smoothedEnergy * 0.7));
    }

    // Elephant multi-joint curling trunk animation per reaction!
    if (trunkSegments.length > 0) {
      const trunkLift =
        reaction === 'party' || reaction === 'laughing' || reaction === 'funny'
          ? -0.34 - Math.sin(t * 5.2) * 0.16 - smoothedEnergy * 0.18
          : reaction === 'angry' || reaction === 'shocked'
            ? -0.45 - smoothedEnergy * 0.22
            : reaction === 'sad' || reaction === 'crying' || reaction === 'sleepy'
              ? 0.24 + Math.sin(t * 1.4) * 0.05
              : reaction === 'love'
                ? -0.18 + Math.sin(t * 2.4) * 0.1
                : -0.08 - smoothedEnergy * 0.15;
      const trunkSway =
        reaction === 'scared'
          ? Math.sin(t * 20) * 0.08
          : Math.sin(t * (reaction === 'party' ? 4.8 : 2.1)) * (0.14 + smoothedEnergy * 0.12);
      trunkSegments.forEach((segPivot, idx) => {
        segPivot.rotation.x = trunkLift * (0.65 + idx * 0.28);
        segPivot.rotation.z = trunkSway * (0.55 + idx * 0.25);
      });
    }

    // 2. Eyelids, Blinking, Pupils & Gaze for ALL 10 Reactions
    const blinkCycle = t % 3.5;
    const blinkAmount = blinkCycle > 3.34 ? Math.sin(((blinkCycle - 3.34) / 0.16) * Math.PI) : 0;

    let upperLidBase = -0.86;
    let lowerLidBase = 0.68;
    let upperLidZ = 0;
    let pupilScale = 1.0;

    switch (reaction) {
      case 'sad':
        upperLidBase = -0.52;
        lowerLidBase = 0.56;
        upperLidZ = 0.26;
        break;
      case 'crying':
        upperLidBase = -0.32 - Math.abs(Math.sin(t * 8)) * 0.1;
        lowerLidBase = 0.32;
        upperLidZ = 0.34;
        break;
      case 'funny':
        upperLidBase = -0.9;
        lowerLidBase = 0.45 - smoothedEnergy * 0.12;
        break;
      case 'laughing':
        upperLidBase = -0.68;
        lowerLidBase = 0.26 - Math.abs(Math.sin(t * 9)) * 0.08; // Happy laughing eye squint!
        break;
      case 'angry':
        upperLidBase = -0.46 - smoothedEnergy * 0.1;
        lowerLidBase = 0.48;
        upperLidZ = -0.32;
        pupilScale = 0.88;
        break;
      case 'love':
        upperLidBase = -0.82;
        lowerLidBase = 0.52;
        pupilScale = 1.18;
        break;
      case 'shocked':
        upperLidBase = -1.14;
        lowerLidBase = 0.88;
        pupilScale = 0.68 - shockRecoil * 0.12;
        break;
      case 'scared':
        upperLidBase = -1.04;
        lowerLidBase = 0.78;
        upperLidZ = 0.22;
        pupilScale = 0.74;
        break;
      case 'party':
        upperLidBase = -0.88;
        lowerLidBase = 0.42;
        pupilScale = 1.08;
        break;
      case 'sleepy':
        upperLidBase = -0.26 + Math.sin(t * 1.2) * 0.06;
        lowerLidBase = 0.52;
        break;
    }

    const closeUpper = THREE.MathUtils.lerp(upperLidBase, 0.04, blinkAmount);
    const closeLower = THREE.MathUtils.lerp(lowerLidBase, 0.04, blinkAmount * 0.65);

    leftEye.upperLid.rotation.x = closeUpper;
    rightEye.upperLid.rotation.x = reaction === 'party' && Math.sin(t * 2.5) > 0.72 ? -0.1 : closeUpper; // Playful party wink!
    leftEye.upperLid.rotation.z = upperLidZ;
    rightEye.upperLid.rotation.z = -upperLidZ;
    leftEye.lowerLid.rotation.x = closeLower;
    rightEye.lowerLid.rotation.x = closeLower;

    const gazeX =
      reaction === 'scared'
        ? Math.sin(t * 9.5) * 0.14
        : reaction === 'shocked'
          ? Math.sin(t * 16) * 0.03
          : Math.sin(t * 1.0) * 0.06;
    const gazeY =
      reaction === 'sad' || reaction === 'crying' || reaction === 'sleepy'
        ? -0.07
        : Math.cos(t * 0.8) * 0.04;
    leftEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    rightEye.irisPivot.rotation.set(-gazeY, gazeX, 0);
    leftEye.irisPivot.scale.setScalar(pupilScale);
    rightEye.irisPivot.scale.setScalar(pupilScale);

    // 3. Articulated Eyebrows for ALL 10 Reactions
    const speechLift = smoothedEnergy * 0.045;
    if (reaction === 'sad' || reaction === 'crying') {
      leftBrow.position.y = browBaseY - 0.015 + Math.sin(t * 2.2) * 0.008;
      rightBrow.position.y = browBaseY - 0.015 + Math.sin(t * 2.2) * 0.008;
      leftBrow.rotation.z = 0.36 + (reaction === 'crying' ? 0.1 : 0);
      rightBrow.rotation.z = -0.36 - (reaction === 'crying' ? 0.1 : 0);
    } else if (reaction === 'funny' || reaction === 'party') {
      const wiggle = Math.sin(t * 5.6) * (0.028 + smoothedEnergy * 0.03);
      leftBrow.position.y = browBaseY + 0.015 + wiggle + speechLift;
      rightBrow.position.y = browBaseY + 0.015 - wiggle + speechLift;
      leftBrow.rotation.z = 0.12 + wiggle * 2.2;
      rightBrow.rotation.z = -0.12 + wiggle * 2.2;
    } else if (reaction === 'laughing') {
      leftBrow.position.y = browBaseY + 0.035 + Math.abs(Math.sin(t * 8)) * 0.02;
      rightBrow.position.y = browBaseY + 0.035 + Math.abs(Math.sin(t * 8)) * 0.02;
      leftBrow.rotation.z = 0.2;
      rightBrow.rotation.z = -0.2;
    } else if (reaction === 'angry') {
      leftBrow.position.y = browBaseY - 0.045 - smoothedEnergy * 0.025;
      rightBrow.position.y = browBaseY - 0.045 - smoothedEnergy * 0.025;
      leftBrow.rotation.z = -0.44 - smoothedEnergy * 0.12;
      rightBrow.rotation.z = 0.44 + smoothedEnergy * 0.12;
    } else if (reaction === 'shocked' || reaction === 'scared') {
      leftBrow.position.y = browBaseY + 0.065 + shockRecoil * 0.045 + speechLift;
      rightBrow.position.y = browBaseY + 0.065 + shockRecoil * 0.045 + speechLift;
      leftBrow.rotation.z = reaction === 'scared' ? 0.34 : 0.18;
      rightBrow.rotation.z = reaction === 'scared' ? -0.34 : -0.18;
    } else if (reaction === 'sleepy') {
      leftBrow.position.y = browBaseY - 0.025;
      rightBrow.position.y = browBaseY - 0.025;
      leftBrow.rotation.z = 0.1;
      rightBrow.rotation.z = -0.1;
    } else {
      // Love
      leftBrow.position.y = browBaseY + 0.012 + speechLift;
      rightBrow.position.y = browBaseY + 0.012 + speechLift;
      leftBrow.rotation.z = 0.14;
      rightBrow.rotation.z = -0.14;
    }

    // Cheek Blush intensity
    if (reaction === 'love') {
      blushMat.opacity = 0.7 + Math.sin(t * 2.4) * 0.1;
    } else if (reaction === 'angry') {
      blushMat.opacity = 0.42 + smoothedEnergy * 0.45;
    } else if (reaction === 'laughing' || reaction === 'funny' || reaction === 'party') {
      blushMat.opacity = 0.46 + smoothedEnergy * 0.18;
    } else {
      blushMat.opacity = 0.22;
    }

    // 4. Head, Torso, Wings/Arms, Ears, Tail, Comb, Wattle & Bell Choreography for ALL 10 Reactions!
    const talkBounce = smoothedEnergy;
    let earDroop = 0;
    let tailSpeed = 2.2;
    let tailAmp = 0.16;

    bodyPivot.position.y = 0.02;
    bodyPivot.rotation.set(0, 0, 0);
    if (reaction === 'sad' || reaction === 'crying') {
      const sob = reaction === 'crying' ? Math.sin(t * 11) * 0.045 : 0;
      headPivot.rotation.set(0.18 + sob + talkBounce * 0.05, Math.sin(t * 0.7) * 0.09, -0.09 + Math.sin(t * 1.0) * 0.05);
      bodyPivot.rotation.set(0.08, 0, sob * 0.5);
      bodyPivot.position.y = 0.02 + Math.sin(t * 1.4) * 0.012;
      leftLimbPivot.rotation.set(0.2, 0, 0.18);
      rightLimbPivot.rotation.set(0.2, 0, -0.18);
      earDroop = reaction === 'crying' ? 0.46 : 0.34;
      tailSpeed = 0.9;
      tailAmp = 0.05;
    } else if (reaction === 'laughing') {
      const bob = Math.sin(t * 11.5);
      headPivot.rotation.set(-0.16 + bob * 0.14, Math.sin(t * 3.0) * 0.14, Math.cos(t * 4.2) * 0.1);
      bodyPivot.rotation.set(-0.08 + bob * 0.05, 0, Math.sin(t * 3.8) * 0.06);
      bodyPivot.position.y = 0.02 + Math.abs(bob) * (0.06 + talkBounce * 0.05);
      leftLimbPivot.rotation.set(-0.5, 0, -0.58 - Math.abs(bob) * 0.32);
      rightLimbPivot.rotation.set(-0.5, 0, 0.58 + Math.abs(bob) * 0.32);
      earDroop = -0.22;
      tailSpeed = 8.5;
      tailAmp = 0.38;
    } else if (reaction === 'party') {
      const groove = Math.sin(t * 7.2);
      headPivot.rotation.set(Math.abs(groove) * 0.12, Math.sin(t * 3.6) * 0.22, groove * 0.16);
      bodyPivot.rotation.set(0, Math.sin(t * 3.6) * 0.12, groove * 0.11);
      bodyPivot.position.y = 0.02 + Math.abs(groove) * (0.075 + talkBounce * 0.05);
      leftLimbPivot.rotation.set(-0.7 + groove * 0.4, 0, -0.75 - Math.abs(groove) * 0.35);
      rightLimbPivot.rotation.set(-0.7 - groove * 0.4, 0, 0.75 + Math.abs(groove) * 0.35);
      earDroop = -0.26;
      tailSpeed = 10.0;
      tailAmp = 0.44;
    } else if (reaction === 'angry') {
      const jab = Math.sin(t * 8.2) * (0.35 + talkBounce);
      headPivot.rotation.set(0.12 + Math.abs(jab) * 0.12, Math.sin(t * 2.6) * 0.1, Math.sin(t * 10) * 0.05);
      bodyPivot.rotation.set(0.12 + talkBounce * 0.06, 0, 0);
      bodyPivot.position.y = 0.02 + Math.abs(Math.sin(t * 8.2)) * 0.025;
      leftLimbPivot.rotation.set(-0.65 - talkBounce * 0.4 + jab * 0.2, 0, -0.45);
      rightLimbPivot.rotation.set(-0.65 - talkBounce * 0.4 - jab * 0.2, 0, 0.45);
      earDroop = -0.35;
      tailSpeed = 7.2;
      tailAmp = 0.34;
    } else if (reaction === 'love') {
      headPivot.rotation.set(-0.04 + Math.sin(t * 1.6) * 0.04, Math.sin(t * 1.1) * 0.12, 0.13 + Math.sin(t * 1.5) * 0.08);
      bodyPivot.rotation.set(0, 0, Math.sin(t * 1.3) * 0.055);
      bodyPivot.position.y = 0.02 + Math.sin(t * 2.2) * 0.02;
      leftLimbPivot.rotation.set(-0.55 - talkBounce * 0.18, 0.3, -0.12);
      rightLimbPivot.rotation.set(-0.55 - talkBounce * 0.18, -0.3, 0.12);
      earDroop = -0.08;
      tailSpeed = 4.2;
      tailAmp = 0.28;
    } else if (reaction === 'shocked') {
      const jit = Math.sin(t * 22) * (0.015 + shockRecoil * 0.03);
      headPivot.rotation.set(-0.1 - shockRecoil * 0.14, jit, Math.sin(t * 4) * 0.05 + jit);
      bodyPivot.rotation.set(-0.07 - shockRecoil * 0.08, 0, 0);
      bodyPivot.position.y = 0.02 + shockRecoil * 0.08;
      leftLimbPivot.rotation.set(-1.1 - shockRecoil * 0.25, 0, -0.68);
      rightLimbPivot.rotation.set(-1.1 - shockRecoil * 0.25, 0, 0.68);
      earDroop = -0.36;
      tailSpeed = 12;
      tailAmp = 0.12;
    } else if (reaction === 'scared') {
      const shiver = Math.sin(t * 28) * 0.035;
      headPivot.rotation.set(0.06, Math.sin(t * 6.5) * 0.16, shiver);
      bodyPivot.rotation.set(0.08, 0, shiver * 0.8);
      bodyPivot.position.y = 0.02 + Math.abs(shiver) * 0.4;
      leftLimbPivot.rotation.set(-0.7, 0.38, 0.16);
      rightLimbPivot.rotation.set(-0.7, -0.38, -0.16);
      earDroop = 0.42;
      tailSpeed = 14;
      tailAmp = 0.07;
    } else if (reaction === 'sleepy') {
      const nod = Math.sin(t * 1.15);
      headPivot.rotation.set(0.16 + nod * 0.12, Math.sin(t * 0.5) * 0.06, 0.1 + Math.cos(t * 0.8) * 0.06);
      bodyPivot.rotation.set(0.04, 0, Math.sin(t * 0.8) * 0.03);
      bodyPivot.position.y = 0.02 + Math.sin(t * 1.1) * 0.01;
      leftLimbPivot.rotation.set(0.15, 0, 0.12);
      rightLimbPivot.rotation.set(0.15, 0, -0.12);
      earDroop = 0.38;
      tailSpeed = 0.7;
      tailAmp = 0.04;
    } else {
      // Funny (default lively bouncy animation)
      const freq = isSpeaking ? 6.5 : 3.0;
      headPivot.rotation.set(Math.sin(t * freq) * (0.06 + talkBounce * 0.12), Math.sin(t * 2.2) * (0.14 + talkBounce * 0.15), Math.cos(t * 3.2) * (0.09 + talkBounce * 0.11));
      bodyPivot.rotation.set(0, 0, Math.sin(t * 2.4) * 0.055);
      bodyPivot.position.y = 0.02 + Math.abs(Math.sin(t * 3.4)) * (0.035 + talkBounce * 0.055);
      leftLimbPivot.rotation.set(-0.4 - Math.sin(t * 4.5) * (0.2 + talkBounce * 0.35), 0, -0.42 - talkBounce * 0.25);
      rightLimbPivot.rotation.set(-0.4 + Math.cos(t * 4.5) * (0.2 + talkBounce * 0.35), 0, 0.42 + talkBounce * 0.25);
      earDroop = -0.12;
      tailSpeed = 6.2;
      tailAmp = 0.32;
    }

    // Secondary animal ear / fan-ear flap animation
    if (leftEarPivot && rightEarPivot) {
      const flap =
        archetype === 'elephant'
          ? Math.sin(t * (reaction === 'party' || reaction === 'laughing' ? 6.5 : 2.6)) * (0.24 + talkBounce * 0.26)
          : Math.sin(t * 4.2) * (0.06 + talkBounce * 0.12);
      if (archetype === 'elephant') {
        leftEarPivot.rotation.y = 0.25 + flap;
        rightEarPivot.rotation.y = -0.25 - flap;
        leftEarPivot.rotation.z = earDroop * 0.4;
        rightEarPivot.rotation.z = -earDroop * 0.4;
      } else {
        leftEarPivot.rotation.z = earDroop + flap;
        rightEarPivot.rotation.z = -earDroop - flap;
      }
    }

    // Rooster/Hen comb & wattle swing, Goat beard wiggle, Whiskers twitch, Bell jingle, Tail wag
    if (combPivot) {
      combPivot.rotation.z = -headPivot.rotation.z * 0.65 + Math.sin(t * 8) * (0.04 + talkBounce * 0.08);
    }
    if (wattlePivot) {
      wattlePivot.rotation.z = -headPivot.rotation.z * 0.8 + Math.sin(t * 10) * (0.06 + talkBounce * 0.16);
      wattlePivot.rotation.x = smoothedOpen * 0.25;
    }
    if (beardPivot) {
      beardPivot.rotation.z = Math.sin(t * 9.5) * (0.06 + talkBounce * 0.18);
    }
    if (leftWhiskerPivot && rightWhiskerPivot) {
      const twitch = Math.sin(t * 11) * (0.05 + talkBounce * 0.14);
      leftWhiskerPivot.rotation.z = twitch;
      rightWhiskerPivot.rotation.z = -twitch;
    }
    if (bellPivot) {
      bellPivot.rotation.z = Math.sin(t * 6.5) * (0.08 + talkBounce * 0.24 + (reaction === 'party' ? 0.2 : 0));
    }
    tailPivot.rotation.y = Math.sin(t * tailSpeed) * (tailAmp + talkBounce * 0.15);

    // 5. Layer Full-Body Action & Locomotion Kinematics (Stand, Sit, Sit & Rise, Walk, Run, Dance, Wave, Jump)
    // + Speech Syllable Micro-Accents!
    const ap = updateActionPose(actionSmoother, activeAction, t, smoothedEnergy, safeDt, {
      hideStool: state.hideStool ?? hasCustomSeatFurniture(state.backgroundId),
      backgroundId: state.backgroundId,
      customPoseOverride: state.customPoseOverride,
    });
    const hasCustomMotion = Boolean(state.customPoseOverride);
    const sm = updateNaturalSpeechMotion(speechMotion, {
      timeSec: t,
      dt: safeDt,
      isSpeaking,
      energy: smoothedEnergy,
      onsetStrength: state.onsetStrength ?? 0,
      reaction,
      action: activeAction,
      intensity: state.talkingMotionIntensity,
      personality: 'animal',
      hasCustomMotion,
      hasRightProp: Boolean(state.prop && state.prop !== 'none'),
      seedOffset: 12.2,
      isAnimal: true,
      hasArms: false,
      variationIndex: state.actingCue?.variationIndex,
      isNeutral: state.actingCue?.isNeutral,
      isNamaste: state.actingCue?.isNamaste,
      isQuestion: state.actingCue?.isQuestion,
      isSentenceEnd: state.actingCue?.isSentenceEnd,
      isStressed: state.actingCue?.isStressed,
    });
    if (hasCustomMotion) {
      bodyPivot.position.y = 0.02 + ap.bodyY * 0.82;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.set(ap.bodyRotX, ap.bodyRotY, ap.bodyRotZ);
    } else {
      bodyPivot.position.y += ap.bodyY * 0.82 + sm.bodyBounceY;
      bodyPivot.position.z = ap.bodyZ;
      bodyPivot.rotation.x += ap.bodyRotX + sm.bodyLeanX;
      bodyPivot.rotation.y += ap.bodyRotY + sm.bodyTwistY;
      bodyPivot.rotation.z += ap.bodyRotZ + sm.bodySwayZ;
    }

    // Drive articulated animal hips & knees
    leftLeg.hipPivot.rotation.x = ap.leftHipX * 0.88 + sm.leftHipAddX * 0.85;
    rightLeg.hipPivot.rotation.x = ap.rightHipX * 0.88 + sm.rightHipAddX * 0.85;
    leftLeg.hipPivot.rotation.z = sm.leftHipAddZ * 0.85;
    rightLeg.hipPivot.rotation.z = sm.rightHipAddZ * 0.85;
    leftLeg.kneePivot.rotation.x = ap.leftKneeX * 0.85 + sm.leftKneeAddX * 0.85;
    rightLeg.kneePivot.rotation.x = ap.rightKneeX * 0.85 + sm.rightKneeAddX * 0.85;

    // Blend action wing/arm motion cleanly with reaction gestures & speech motion
    if (ap.armOverrideBlend > 0.01) {
      const b = ap.armOverrideBlend;
      leftLimbPivot.rotation.x = THREE.MathUtils.lerp(leftLimbPivot.rotation.x, ap.leftArmAddX * 0.85, b);
      leftLimbPivot.rotation.z = THREE.MathUtils.lerp(leftLimbPivot.rotation.z, ap.leftArmAddZ * 0.95, b);
      rightLimbPivot.rotation.x = THREE.MathUtils.lerp(rightLimbPivot.rotation.x, ap.rightArmAddX * 0.85, b);
      rightLimbPivot.rotation.z = THREE.MathUtils.lerp(rightLimbPivot.rotation.z, ap.rightArmAddZ * 0.95, b);
    } else {
      leftLimbPivot.rotation.x += sm.leftShoulderAddX * 0.7;
      leftLimbPivot.rotation.z += sm.leftShoulderAddZ * 0.7;
      rightLimbPivot.rotation.x += sm.rightShoulderAddX * 0.7;
      rightLimbPivot.rotation.z += sm.rightShoulderAddZ * 0.7;
    }

    // Speech syllable nods, gaze, eye widen & brow accents
    if (hasCustomMotion) {
      headPivot.rotation.set(
        ap.headAddX + speechAccent * 0.045,
        ap.headAddY + (state.lookAtYaw ?? 0),
        ap.headAddZ
      );
    } else {
      headPivot.rotation.x += ap.headAddX + sm.headPitch + speechAccent * 0.03;
      headPivot.rotation.y += ap.headAddY + sm.headYaw + (state.lookAtYaw ?? 0);
      headPivot.rotation.z += ap.headAddZ + sm.headRoll;
    }
    const eyeClose = Math.max(sm.blinkAmount, sm.eyeDroop * 0.55);
    leftEye.upperLid.rotation.x += eyeClose * 0.45 - sm.eyeWiden * 0.65;
    rightEye.upperLid.rotation.x += eyeClose * 0.45 - sm.eyeWiden * 0.65;
    leftEye.irisPivot.rotation.x -= sm.gazePitch * 0.7;
    leftEye.irisPivot.rotation.y += sm.gazeYaw * 0.7;
    rightEye.irisPivot.rotation.x -= sm.gazePitch * 0.7;
    rightEye.irisPivot.rotation.y += sm.gazeYaw * 0.7;
    leftBrow.position.y += sm.browLift + sm.browAsym * 0.016;
    rightBrow.position.y += sm.browLift - sm.browAsym * 0.016;
    leftBrow.rotation.z += sm.browAsym * 0.35;
    rightBrow.rotation.z += sm.browAsym * 0.35;

    // Update 3D Viral Props (Thug Shades, Crown, Cap, News Mic, Steaming Chai Cup)
    propRig.update(state.prop ?? 'none', t, smoothedEnergy);

    // Smoothly show/scale 3D Studio Stool underneath when sitting or rising!
    stoolProp.visible = ap.stoolScale > 0.02;
    if (stoolProp.visible) {
      stoolProp.scale.setScalar(Math.max(0.01, ap.stoolScale));
    }

    // 6. Update Universal 10-Reaction 3D VFX Particles
    vfx.update(reaction, t, smoothedEnergy, shockRecoil);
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
