import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { CharacterConfig } from '../types/talk3d';
import { buildTalkingCharacter } from './characterRig';
import { loadGlbModelForThumbnail } from './gltfCharacterAdapter';
import { createRestVisemes } from './lipSyncEngine';
import {
  createResilientWebGLRenderer,
  detectSoftwareWebGL,
  isWebGlAvailable,
} from './webglDetect';

const THUMB_WIDTH = 280;
const THUMB_HEIGHT = 308;
const GLB_THUMB_STORAGE_PREFIX = 'talk3d:glb-thumb-v2:';
const GLB_THUMB_STORAGE_MAX = 24;
const GLB_THUMB_TIMEOUT_MS = 10_000;

export function shouldUseGlbThumbnail(config: CharacterConfig): boolean {
  if (!config.glbUrl || config.thumbnailUrl) return false;
  return (
    config.source === 'github' ||
    config.glbUrl === '/models/chicken-brown.glb' ||
    config.glbUrl === '/models/donkey.glb' ||
    config.glbUrl === '/models/indian-saree-woman.glb'
  );
}

function getGlbThumbCacheKey(config: CharacterConfig): string {
  const rev = config.glbUrl === '/models/indian-saree-woman.glb' ? '|r3' : '';
  return `${config.id}|${config.glbUrl ?? ''}${rev}`;
}

export function readPersistedGlbThumbnail(config: CharacterConfig): string | null {
  if (!config.glbUrl) return null;
  const cacheKey = getGlbThumbCacheKey(config);
  const mem = snapshotCache.get(cacheKey);
  if (mem) return mem;
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GLB_THUMB_STORAGE_PREFIX + cacheKey);
    if (raw && raw.startsWith('data:image/')) {
      snapshotCache.set(cacheKey, raw);
      return raw;
    }
  } catch {
    // Ignore storage access errors in private/restricted iframes
  }
  return null;
}

function persistGlbThumbnail(cacheKey: string, dataUrl: string): void {
  if (typeof window === 'undefined' || dataUrl.length > 180_000) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(GLB_THUMB_STORAGE_PREFIX)) keys.push(k);
    }
    if (keys.length >= GLB_THUMB_STORAGE_MAX) {
      window.localStorage.removeItem(keys[0]);
    }
    window.localStorage.setItem(GLB_THUMB_STORAGE_PREFIX + cacheKey, dataUrl);
  } catch {
    // Ignore quota errors gracefully
  }
}

function encodeSnapshotDataUrl(canvas: HTMLCanvasElement): string {
  try {
    const webp = canvas.toDataURL('image/webp', 0.8);
    if (webp.startsWith('data:image/webp')) return webp;
  } catch {
    // Fallback to PNG below
  }
  return canvas.toDataURL('image/png');
}

function isObjectVisibleInHierarchy(obj: THREE.Object3D, stopAt: THREE.Object3D): boolean {
  let curr: THREE.Object3D | null = obj;
  while (curr && curr !== stopAt) {
    if (!curr.visible) return false;
    curr = curr.parent;
  }
  return Boolean(stopAt.visible);
}

function computeVisibleBounds(root: THREE.Object3D): THREE.Box3 {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const meshBox = new THREE.Box3();
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && isObjectVisibleInHierarchy(mesh, root)) {
      meshBox.setFromObject(mesh);
      if (!meshBox.isEmpty()) {
        box.union(meshBox);
      }
    }
  });
  return box;
}

const snapshotCache = new Map<string, string>();
let sharedRenderer: THREE.WebGLRenderer | null = null;
let sharedEnv: THREE.Texture | null = null;

export function getCachedCharacterSnapshot(characterId: string): string | null {
  return snapshotCache.get(characterId) ?? null;
}

export function invalidateCharacterSnapshot(characterId: string): void {
  snapshotCache.delete(characterId);
}

let rendererRetryAfterMs = 0;

function ensureRenderer(): { renderer: THREE.WebGLRenderer; env: THREE.Texture } | null {
  if (Date.now() < rendererRetryAfterMs) return null;
  if (!isWebGlAvailable()) return null;
  if (!sharedRenderer) {
    try {
      const isSoftware = detectSoftwareWebGL();
      const canvas = document.createElement('canvas');
      canvas.width = THUMB_WIDTH;
      canvas.height = THUMB_HEIGHT;
      const created = createResilientWebGLRenderer({
        canvas,
        antialias: !isSoftware,
        alpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'default',
      });
      if (!created) {
        rendererRetryAfterMs = Date.now() + 30_000;
        return null;
      }
      sharedRenderer = created;
      sharedRenderer.domElement.addEventListener(
        'webglcontextlost',
        (ev) => {
          ev.preventDefault();
          disposeThumbnailRenderer();
        },
        false
      );
      sharedRenderer.setSize(THUMB_WIDTH, THUMB_HEIGHT, false);
      sharedRenderer.setPixelRatio(1);
      sharedRenderer.outputColorSpace = THREE.SRGBColorSpace;
      sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
      sharedRenderer.toneMappingExposure = 1.1;
      sharedRenderer.setClearColor(0x000000, 0);

      const pmrem = new THREE.PMREMGenerator(sharedRenderer);
      const roomEnv = new RoomEnvironment();
      sharedEnv = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('[thumbnailRenderer] WebGL thumbnail initialization failed:', err);
      rendererRetryAfterMs = Date.now() + 30_000;
      disposeThumbnailRenderer();
      return null;
    }
  }
  return sharedRenderer && sharedEnv ? { renderer: sharedRenderer, env: sharedEnv } : null;
}

export function disposeThumbnailRenderer(): void {
  try {
    sharedEnv?.dispose();
  } catch {
    // Ignore
  }
  sharedEnv = null;
  if (sharedRenderer) {
    try {
      sharedRenderer.dispose();
      sharedRenderer.forceContextLoss();
    } catch {
      // Ignore
    }
    sharedRenderer = null;
  }
}

/**
 * Renders a crisp, genuine 3D WebGL portrait of a character using a single shared
 * offscreen renderer so mobile browsers never run out of WebGL contexts.
 */
export function renderCharacter3DSnapshot(config: CharacterConfig): string | null {
  const cached = snapshotCache.get(config.id);
  if (cached) return cached;

  const ctx = ensureRenderer();
  if (!ctx) return null;

  const { renderer, env } = ctx;
  const isSoftware = detectSoftwareWebGL();
  const scene = new THREE.Scene();
  scene.environment = env;

  const hemi = new THREE.HemisphereLight(0xc4d4ff, 0x262040, 0.95);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff0dc, 2.05);
  key.position.set(2.4, 3.6, 3.8);
  scene.add(key);

  const fill = new THREE.DirectionalLight(0xd6d3ff, 0.58);
  fill.position.set(-2.3, 1.4, 2.9);
  scene.add(fill);

  // Dual-glow TALK3D Style Guide rim lights (cool sky left + soft violet right)
  const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.35);
  rimCyan.position.set(-2.8, 2.3, -2.2);
  scene.add(rimCyan);

  const rimViolet = new THREE.DirectionalLight(0xa78bfa, 1.15);
  rimViolet.position.set(2.6, 2.0, -2.4);
  scene.add(rimViolet);

  const rig = buildTalkingCharacter(config, isSoftware);
  scene.add(rig.root);

  const archetype = config.archetype ?? config.emotion;
  const poseReaction = config.defaultReaction ?? config.emotion;
  const isAnimal = config.speciesGroup === 'animal';
  // Pose each character with an expressive signature thumbnail moment
  const poseVisemes = createRestVisemes();
  if (archetype === 'funny' || poseReaction === 'funny' || poseReaction === 'laughing') {
    poseVisemes.rest = 0.2;
    poseVisemes.AA = 0.6;
    poseVisemes.EE = 0.5;
  } else if (archetype === 'shocked' || poseReaction === 'shocked') {
    poseVisemes.rest = 0.2;
    poseVisemes.OH = 0.8;
  } else if (archetype === 'angry' || poseReaction === 'angry') {
    poseVisemes.rest = 0.4;
    poseVisemes.EE = 0.35;
  } else if (archetype === 'girl' || archetype === 'grandma' || isAnimal) {
    poseVisemes.rest = 0.45;
    poseVisemes.EE = 0.42;
    poseVisemes.IH = 0.24;
  } else if (archetype === 'grandpa') {
    poseVisemes.rest = 0.55;
    poseVisemes.IH = 0.28;
  }

  rig.update(
    {
      timeSec: 1.15,
      isSpeaking:
        isAnimal ||
        archetype === 'funny' ||
        archetype === 'shocked' ||
        archetype === 'girl' ||
        archetype === 'grandma',
      energy:
        archetype === 'funny'
          ? 0.65
          : archetype === 'shocked'
            ? 0.72
            : isAnimal
              ? 0.42
              : archetype === 'girl' || archetype === 'grandma'
                ? 0.36
                : 0.25,
      onsetStrength: archetype === 'shocked' ? 0.6 : 0,
      visemes: poseVisemes,
      reaction: poseReaction,
    },
    0.05
  );

  // Three-quarter angle so beaks, horns, ears, elephant trunk, lion mane, hair bun, iron mask & medallions read clearly
  rig.root.rotation.y =
    archetype === 'rooster' || archetype === 'parrot' || archetype === 'elephant'
      ? -0.28
      : archetype === 'love' || archetype === 'girl'
        ? -0.18
        : archetype === 'grandma'
          ? -0.22
          : archetype === 'doom'
            ? 0.08
            : archetype === 'angry' || archetype === 'grandpa' || archetype === 'goat' || archetype === 'cow'
              ? 0.2
              : 0.14;

  const isStudioHero =
    archetype.startsWith('studio-') ||
    archetype === 'veer' ||
    archetype === 'meera' ||
    archetype === 'krishna' ||
    archetype === 'shiva' ||
    archetype === 'hanuman' ||
    archetype === 'panda' ||
    archetype === 'snake-hero' ||
    archetype === 'monkey-hero' ||
    archetype === 'ganesha' ||
    archetype === 'ram' ||
    archetype === 'school-kid' ||
    archetype === 'doctor' ||
    archetype === 'boss' ||
    archetype === 'aunty' ||
    archetype === 'robot' ||
    archetype === 'santa' ||
    archetype === 'fox';
  const camera = new THREE.PerspectiveCamera(32, THUMB_WIDTH / THUMB_HEIGHT, 0.1, 30);
  if (archetype === 'panda' || archetype === 'monkey-hero' || archetype === 'snake-hero' || archetype === 'fox') {
    camera.position.set(0, archetype === 'snake-hero' ? 1.48 : 1.38, 3.12);
    camera.lookAt(0, archetype === 'snake-hero' ? 1.26 : 1.18, 0);
  } else if (isStudioHero) {
    camera.position.set(0, archetype === 'school-kid' ? 1.32 : 1.48, 3.05);
    camera.lookAt(0, archetype === 'school-kid' ? 1.14 : 1.28, 0);
  } else {
    camera.position.set(0, 1.46, isAnimal ? 3.55 : 3.38);
    camera.lookAt(0, isAnimal ? 1.24 : 1.32, 0);
  }

  renderer.render(scene, camera);
  const url = encodeSnapshotDataUrl(renderer.domElement);

  rig.dispose();
  snapshotCache.set(config.id, url);
  return url;
}

function loadGlbWithTimeout(glbUrl: string, timeoutMs: number) {
  return new Promise<Awaited<ReturnType<typeof loadGlbModelForThumbnail>>>((resolve, reject) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error(`GLB thumbnail load timed out after ${timeoutMs}ms`));
      }
    }, timeoutMs);

    loadGlbModelForThumbnail(glbUrl).then(
      (handle) => {
        window.clearTimeout(timer);
        if (settled) {
          handle.dispose();
        } else {
          settled = true;
          resolve(handle);
        }
      },
      (err) => {
        window.clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
    );
  });
}

/**
 * Automatically renders a real 3D WebGL thumbnail directly from any .glb model URL
 * (local or jsDelivr CDN GitHub model) with zero manual image uploads required.
 * Uses a lightweight loader, WebP compression, timeout guard, and localStorage caching.
 */
export async function renderGlbCharacter3DSnapshot(config: CharacterConfig): Promise<string | null> {
  if (!config.glbUrl) return null;
  const cacheKey = getGlbThumbCacheKey(config);
  const persisted = readPersistedGlbThumbnail(config);
  if (persisted) return persisted;

  let handle: Awaited<ReturnType<typeof loadGlbModelForThumbnail>> | null = null;
  try {
    handle = await loadGlbWithTimeout(config.glbUrl, GLB_THUMB_TIMEOUT_MS);
    const ctx = ensureRenderer();
    if (!ctx) return null;

    const { renderer, env } = ctx;
    const scene = new THREE.Scene();
    scene.environment = env;

    const hemi = new THREE.HemisphereLight(0xdce7ff, 0x262040, 1.05);
    scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfff4e4, 2.2);
    key.position.set(2.4, 3.6, 3.8);
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xd6d3ff, 0.72);
    fill.position.set(-2.4, 1.6, 2.8);
    scene.add(fill);

    const rimCyan = new THREE.DirectionalLight(0x38bdf8, 1.25);
    rimCyan.position.set(-2.8, 2.3, -2.2);
    scene.add(rimCyan);

    const rimViolet = new THREE.DirectionalLight(0xa78bfa, 1.05);
    rimViolet.position.set(2.6, 2.0, -2.4);
    scene.add(rimViolet);

    // Three-quarter showcase angle so beaks, wings, tails, faces & profiles read cleanly
    handle.root.rotation.y = config.speciesGroup === 'animal' ? 0.52 : 0.22;
    scene.add(handle.root);

    const box = computeVisibleBounds(handle.root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    if (box.isEmpty()) {
      size.set(1.2, 1.8, 1.2);
      center.set(0, 0.9, 0);
    } else {
      box.getSize(size);
      box.getCenter(center);
    }

    const camera = new THREE.PerspectiveCamera(32, THUMB_WIDTH / THUMB_HEIGHT, 0.05, 40);
    const maxSpan = Math.max(size.y, size.x * 1.08, size.z * 0.6, 0.5);
    const fovRad = THREE.MathUtils.degToRad(32);
    const dist = (maxSpan * 0.72) / Math.tan(fovRad / 2);
    camera.position.set(center.x, center.y + size.y * 0.08, center.z + dist);
    camera.lookAt(center.x, center.y, center.z);

    renderer.render(scene, camera);
    const url = encodeSnapshotDataUrl(renderer.domElement);
    snapshotCache.set(cacheKey, url);
    persistGlbThumbnail(cacheKey, url);
    return url;
  } catch (err) {
    console.warn('[thumbnailRenderer] GLB thumbnail render failed:', config.name, err);
    return null;
  } finally {
    try {
      handle?.dispose();
    } catch {
      // Ignore disposal errors
    }
  }
}
