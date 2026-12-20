import * as THREE from 'three';
import {
  createEyeTexture,
  createFabricBumpTexture,
  createHairBumpTexture,
  createSkinBumpTexture,
  createSkinColorTexture,
} from './textures';

/**
 * Shared lazy-cached PBR procedural textures derived from Talk3d-Charector-Studio.
 * Reusing these across all built-in characters, animals, Image-to-3D avatars, and
 * thumbnail renders slashes GPU/RAM allocations on mid/low-end Android devices.
 *
 * Callers MUST NOT dispose textures returned by these helpers.
 */
let cachedSkinBump: THREE.CanvasTexture | null = null;
let cachedHairBump: THREE.CanvasTexture | null = null;
let cachedFabricBump: THREE.CanvasTexture | null = null;
const cachedEyeMaps = new Map<string, THREE.CanvasTexture>();
const cachedSkinMaps = new Map<string, THREE.CanvasTexture>();

const hasDocument = () => typeof document !== 'undefined';

function darkenHex(hex: string, factor = 0.36): string {
  const c = new THREE.Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

export function getSharedSkinBumpTexture(anisotropy = 4): THREE.CanvasTexture | null {
  if (!hasDocument()) return null;
  if (!cachedSkinBump) {
    cachedSkinBump = createSkinBumpTexture(anisotropy);
  }
  return cachedSkinBump;
}

export function getSharedHairBumpTexture(anisotropy = 4): THREE.CanvasTexture | null {
  if (!hasDocument()) return null;
  if (!cachedHairBump) {
    cachedHairBump = createHairBumpTexture(anisotropy);
  }
  return cachedHairBump;
}

export function getSharedFabricBumpTexture(anisotropy = 4): THREE.CanvasTexture | null {
  if (!hasDocument()) return null;
  if (!cachedFabricBump) {
    cachedFabricBump = createFabricBumpTexture(anisotropy);
  }
  return cachedFabricBump;
}

/**
 * Returns a cached 512px soulful Pixar-style eye texture (white sclera + silky radial iris +
 * warm lower amber glow + upper lid shadow + dual catchlights).
 */
export function getSharedSoulfulEyeTexture(
  irisHex: string,
  anisotropy = 4,
  irisRimHex?: string
): THREE.CanvasTexture | null {
  if (!hasDocument()) return null;
  const rim = irisRimHex || darkenHex(irisHex, 0.38);
  const key = `${irisHex.toLowerCase()}|${rim.toLowerCase()}`;
  const existing = cachedEyeMaps.get(key);
  if (existing) return existing;
  const tex = createEyeTexture(irisHex, rim, anisotropy);
  cachedEyeMaps.set(key, tex);
  return tex;
}

/**
 * Returns a cached warm golden-peach blush skin albedo texture matched to any character skin hex.
 */
export function getSharedSkinColorTexture(
  baseHex: string,
  blushHex = '#d45450',
  blushStrength = 0.4,
  anisotropy = 4
): THREE.CanvasTexture | null {
  if (!hasDocument()) return null;
  const key = `${baseHex.toLowerCase()}|${blushHex.toLowerCase()}|${blushStrength.toFixed(2)}`;
  const existing = cachedSkinMaps.get(key);
  if (existing) return existing;
  const tex = createSkinColorTexture(baseHex, blushHex, blushStrength, anisotropy);
  cachedSkinMaps.set(key, tex);
  return tex;
}
