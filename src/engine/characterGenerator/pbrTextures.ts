import * as THREE from 'three';
import type { GeneratorAnimalSpecies, GeneratorOutfitStyle } from './types';

export interface PbrTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeRng(seedInput: string): () => number {
  let seed = 2166136261;
  for (let i = 0; i < seedInput.length; i++) {
    seed ^= seedInput.charCodeAt(i);
    seed = Math.imul(seed, 16777619) >>> 0;
  }
  if (seed === 0) seed = 1337;
  return () => {
    seed = (Math.imul(seed, 16807) % 2147483647) >>> 0;
    return (seed - 1) / 2147483646;
  };
}

function finalizeTex(canvas: HTMLCanvasElement, isSrgb: boolean, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isSrgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function makeCanvases(size: number) {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return { canvas: c, ctx: c.getContext('2d')! };
  };
  return { albedo: mk(), bump: mk(), rough: mk() };
}

export function createSkinPbrTextures(skinHex: string): PbrTextureSet {
  const size = 256;
  const { albedo, bump, rough } = makeCanvases(size);
  const rand = makeRng(`skin:${skinHex}`);

  albedo.ctx.fillStyle = skinHex;
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#929292';
  rough.ctx.fillRect(0, 0, size, size);

  // Subtle subsurface warmth mottling & fine skin pore micro-grain
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 2;
    albedo.ctx.fillStyle = i % 3 === 0 ? 'rgba(244,114,102,0.035)' : 'rgba(255,255,255,0.03)';
    albedo.ctx.beginPath();
    albedo.ctx.arc(x, y, r * 3, 0, Math.PI * 2);
    albedo.ctx.fill();

    bump.ctx.fillStyle = i % 2 === 0 ? '#8C8C8C' : '#747474';
    bump.ctx.fillRect(x, y, r, r);
  }

  return {
    map: finalizeTex(albedo.canvas, true, 2, 2),
    bumpMap: finalizeTex(bump.canvas, false, 2, 2),
    roughnessMap: finalizeTex(rough.canvas, false, 2, 2),
  };
}

export function createHairPbrTextures(hairHex: string): PbrTextureSet {
  const size = 256;
  const { albedo, bump, rough } = makeCanvases(size);
  const rand = makeRng(`hair:${hairHex}`);

  const base = new THREE.Color(hairHex);
  const highlight = base.clone().lerp(new THREE.Color('#6B4423'), 0.16);
  const shadow = base.clone().multiplyScalar(0.72);

  albedo.ctx.fillStyle = hairHex;
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#C8C8C8';
  rough.ctx.fillRect(0, 0, size, size);

  for (let x = 0; x < size; x += 2) {
    const isLight = rand() > 0.64;
    albedo.ctx.strokeStyle = isLight ? `#${highlight.getHexString()}` : `#${shadow.getHexString()}`;
    albedo.ctx.globalAlpha = 0.22 + rand() * 0.18;
    albedo.ctx.lineWidth = 1.4 + rand() * 1.2;
    albedo.ctx.beginPath();
    albedo.ctx.moveTo(x, 0);
    albedo.ctx.bezierCurveTo(x + (rand() - 0.5) * 8, size * 0.35, x + (rand() - 0.5) * 8, size * 0.65, x, size);
    albedo.ctx.stroke();

    bump.ctx.strokeStyle = isLight ? '#9A9A9A' : '#646464';
    bump.ctx.lineWidth = 1.5;
    bump.ctx.beginPath();
    bump.ctx.moveTo(x, 0);
    bump.ctx.lineTo(x, size);
    bump.ctx.stroke();

    rough.ctx.strokeStyle = isLight ? '#B8B8B8' : '#DCDCDC';
    rough.ctx.lineWidth = 1.2;
    rough.ctx.beginPath();
    rough.ctx.moveTo(x, 0);
    rough.ctx.lineTo(x, size);
    rough.ctx.stroke();
  }
  albedo.ctx.globalAlpha = 1;

  return {
    map: finalizeTex(albedo.canvas, true, 2, 1),
    bumpMap: finalizeTex(bump.canvas, false, 2, 1),
    roughnessMap: finalizeTex(rough.canvas, false, 2, 1),
  };
}

export function createFabricPbrTextures(
  primaryHex: string,
  accentHex: string,
  style: GeneratorOutfitStyle
): PbrTextureSet {
  const size = 256;
  const { albedo, bump, rough } = makeCanvases(size);
  const rand = makeRng(`fabric:${style}:${primaryHex}:${accentHex}`);

  albedo.ctx.fillStyle = primaryHex;
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle =
    style === 'jacket'
      ? '#585858'
      : style === 'saree' || style === 'dress' || style === 'blouse'
        ? '#828282'
        : '#BEBEBE';
  rough.ctx.fillRect(0, 0, size, size);

  if (style === 'jacket') {
    // Soft pebbled leather grain
    for (let i = 0; i < 1200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      bump.ctx.fillStyle = rand() > 0.5 ? '#9E9E9E' : '#646464';
      bump.ctx.fillRect(x, y, 2.5, 2.5);
    }
  } else {
    // Woven cotton/silk/knit cross-threads
    const step = style === 'hoodie' ? 6 : 4;
    for (let y = 0; y < size; y += step) {
      albedo.ctx.fillStyle = y % (step * 2) === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.06)';
      albedo.ctx.fillRect(0, y, size, 1.5);
      bump.ctx.fillStyle = y % (step * 2) === 0 ? '#989898' : '#6C6C6C';
      bump.ctx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += step) {
      albedo.ctx.fillStyle = x % (step * 2) === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(15,23,42,0.05)';
      albedo.ctx.fillRect(x, 0, 1.5, size);
    }
  }

  // Ornate zari border for saree / embroidered trim for kurta
  if (style === 'saree' || style === 'kurta' || style === 'blouse') {
    albedo.ctx.fillStyle = accentHex;
    albedo.ctx.fillRect(0, size - 36, size, 28);
    albedo.ctx.fillStyle = 'rgba(255,255,255,0.32)';
    for (let x = 8; x < size; x += 22) {
      albedo.ctx.beginPath();
      albedo.ctx.moveTo(x, size - 22);
      albedo.ctx.lineTo(x + 6, size - 30);
      albedo.ctx.lineTo(x + 12, size - 22);
      albedo.ctx.lineTo(x + 6, size - 14);
      albedo.ctx.closePath();
      albedo.ctx.fill();
    }
    rough.ctx.fillStyle = '#484848';
    rough.ctx.fillRect(0, size - 36, size, 28);
  }

  return {
    map: finalizeTex(albedo.canvas, true, 1, 1),
    bumpMap: finalizeTex(bump.canvas, false, 1, 1),
    roughnessMap: finalizeTex(rough.canvas, false, 1, 1),
  };
}

export function createAnimalFurPbrTextures(
  species: GeneratorAnimalSpecies,
  furHex: string,
  secondaryHex: string
): PbrTextureSet {
  const size = 512;
  const { albedo, bump, rough } = makeCanvases(size);
  const rand = makeRng(`fur:${species}:${furHex}:${secondaryHex}`);

  albedo.ctx.fillStyle = furHex;
  albedo.ctx.fillRect(0, 0, size, size);
  bump.ctx.fillStyle = '#808080';
  bump.ctx.fillRect(0, 0, size, size);
  rough.ctx.fillStyle = '#C6C6C6';
  rough.ctx.fillRect(0, 0, size, size);

  if (species === 'cow') {
    albedo.ctx.fillStyle = secondaryHex;
    for (let i = 0; i < 6; i++) {
      const cx = rand() * size;
      const cy = rand() * size;
      albedo.ctx.save();
      albedo.ctx.translate(cx, cy);
      albedo.ctx.rotate(rand() * Math.PI);
      albedo.ctx.beginPath();
      albedo.ctx.ellipse(0, 0, 48 + rand() * 44, 34 + rand() * 32, 0, 0, Math.PI * 2);
      albedo.ctx.fill();
      albedo.ctx.restore();
    }
  } else if (species === 'cat') {
    albedo.ctx.fillStyle = '#9A3412';
    albedo.ctx.globalAlpha = 0.44;
    for (let y = 20; y < size; y += 38) {
      albedo.ctx.beginPath();
      albedo.ctx.moveTo(0, y);
      albedo.ctx.bezierCurveTo(size * 0.3, y + 18, size * 0.7, y - 18, size, y + 6);
      albedo.ctx.lineTo(size, y + 18);
      albedo.ctx.bezierCurveTo(size * 0.7, y - 4, size * 0.3, y + 32, 0, y + 14);
      albedo.ctx.closePath();
      albedo.ctx.fill();
    }
    albedo.ctx.globalAlpha = 1;
  } else if (species === 'fox' || species === 'lion' || species === 'dog') {
    // Rich warm multi-tone fur waves
    for (let i = 0; i < 36; i++) {
      const y = rand() * size;
      albedo.ctx.strokeStyle = i % 2 === 0 ? secondaryHex : '#7C2D12';
      albedo.ctx.globalAlpha = 0.14;
      albedo.ctx.lineWidth = 10 + rand() * 14;
      albedo.ctx.beginPath();
      albedo.ctx.moveTo(0, y);
      albedo.ctx.bezierCurveTo(size * 0.33, y + 16, size * 0.66, y - 16, size, y);
      albedo.ctx.stroke();
    }
    albedo.ctx.globalAlpha = 1;
  } else if (species === 'goat') {
    for (let i = 0; i < 20; i++) {
      const x = rand() * size;
      const y = rand() * size;
      albedo.ctx.fillStyle = secondaryHex;
      albedo.ctx.globalAlpha = 0.28;
      albedo.ctx.beginPath();
      albedo.ctx.ellipse(x, y, 28 + rand() * 24, 18 + rand() * 18, rand() * Math.PI, 0, Math.PI * 2);
      albedo.ctx.fill();
    }
    albedo.ctx.globalAlpha = 1;
  }

  // Tactile directional fur strands
  for (let i = 0; i < 2800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const h = 7 + rand() * 12;
    const dx = (rand() - 0.5) * 3.5;
    albedo.ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.085)' : 'rgba(15,23,42,0.075)';
    albedo.ctx.lineWidth = 1.2;
    albedo.ctx.beginPath();
    albedo.ctx.moveTo(x, y);
    albedo.ctx.lineTo(x + dx, y + h);
    albedo.ctx.stroke();

    bump.ctx.strokeStyle = i % 2 === 0 ? '#A8A8A8' : '#585858';
    bump.ctx.lineWidth = 1.2;
    bump.ctx.beginPath();
    bump.ctx.moveTo(x, y);
    bump.ctx.lineTo(x + dx, y + h);
    bump.ctx.stroke();
  }

  return {
    map: finalizeTex(albedo.canvas, true, 1, 1),
    bumpMap: finalizeTex(bump.canvas, false, 1, 1),
    roughnessMap: finalizeTex(rough.canvas, false, 1, 1),
  };
}

export function createDetailedIrisTexture(eyeHex: string): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const cx = size / 2;
  const cy = size / 2;
  const r = size / 2;

  ctx.clearRect(0, 0, size, size);
  const grad = ctx.createRadialGradient(cx, cy, r * 0.14, cx, cy, r);
  grad.addColorStop(0, eyeHex);
  grad.addColorStop(0.74, eyeHex);
  grad.addColorStop(0.92, '#111827');
  grad.addColorStop(1, '#090D16');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Radial iris striations
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.28)' : 'rgba(15,23,42,0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r * 0.3, Math.sin(a) * r * 0.3);
    ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88);
    ctx.stroke();
  }
  ctx.restore();

  // Warm lower iris bounce crescent
  const bounce = ctx.createRadialGradient(cx, cy + r * 0.36, 2, cx, cy + r * 0.36, r * 0.5);
  bounce.addColorStop(0, 'rgba(255,255,255,0.5)');
  bounce.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.88, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dark pupil
  ctx.fillStyle = '#090A0F';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.44, 0, Math.PI * 2);
  ctx.fill();

  return finalizeTex(c, true, 1, 1);
}
